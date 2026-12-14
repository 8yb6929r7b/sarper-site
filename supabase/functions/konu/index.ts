// Supabase Edge Function: bir konunun anlatımını ve örnek sorularını Claude ile üretir,
// veritabanına kaydeder (bir kez üretilir, sonra herkes hazır içeriği görür).
// İsteğe bağlıdır: ANTHROPIC_API_KEY sırrı tanımlı değilse site yalnızca elle girilen içeriği gösterir.
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "key_points", "questions"],
  properties: {
    summary: { type: "string" },
    key_points: { type: "array", items: { type: "string" } },
    questions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "difficulty", "stem", "choices", "answer", "explanation"],
        properties: {
          kind: { type: "string", enum: ["test", "klasik"] },
          difficulty: { type: "integer", enum: [1, 2, 3] },
          stem: { type: "string" },
          choices: { type: "array", items: { type: "string" } },
          answer: { type: "string" },
          explanation: { type: "string" },
        },
      },
    },
  },
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return reply("ok");
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) return reply({ error: "ANTHROPIC_API_KEY tanımlı değil" }, 503);

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // Yalnızca giriş yapmış öğrenciler üretim tetikleyebilir.
  const token = (req.headers.get("authorization") || "").replace("Bearer ", "");
  const { data: userData } = await admin.auth.getUser(token);
  if (!userData?.user) return reply({ error: "Giriş gerekli" }, 401);

  const { topic_id } = await req.json().catch(() => ({}));
  if (!Number.isInteger(topic_id)) return reply({ error: "topic_id gerekli" }, 400);

  const { data: existing } = await admin.from("topic_content").select("*").eq("topic_id", topic_id).maybeSingle();
  if (existing) return reply({ content: existing, cached: true });

  const { data: topic } = await admin.from("topics").select("*").eq("id", topic_id).maybeSingle();
  if (!topic) return reply({ error: "Konu bulunamadı" }, 404);

  const level = topic.exam === "TYT" || topic.exam === "AYT"
    ? `YKS ${topic.exam} hazırlık`
    : `${topic.grade}. sınıf${topic.exam === "LGS" ? " (LGS kapsamında)" : ""}`;

  const prompt = `Türkiye'de MEB öğretim programına göre ${level} düzeyindeki bir öğrenci için
"${topic.subject}" dersinin "${topic.name}" konusunu hazırla.

- summary: 250-400 kelimelik, sade ve doğru bir konu anlatımı. Tanımlar, kurallar ve bir çözümlü örnek içersin. Düz metin, paragraflar arasında boş satır.
- key_points: 5-8 madde, formül ve sık yapılan hatalar dahil.
- questions: 6 soru. 4 tanesi "test" (tam 4 seçenek, answer "A"/"B"/"C"/"D"), 2 tanesi "klasik" (yazılı sınav tarzı, choices boş dizi, answer tam çözüm). Zorluk 1-3 karışık olsun. ${topic.exam === "LGS" ? "Test soruları LGS tarzı, beceri temelli ve günlük hayatla ilişkili olsun." : ""}${topic.exam === "TYT" || topic.exam === "AYT" ? "Test soruları ÖSYM tarzında olsun." : ""}
- explanation: her soru için kısa çözüm.
Bilgilerin doğruluğundan emin ol; emin olmadığın bir bilgiyi yazma. Telif hakkı olan kitaplardan metin kopyalama.`;

  const client = new Anthropic({ apiKey });
  let parsed: any;
  try {
    const res: any = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
      messages: [{ role: "user", content: prompt }],
    } as any);
    if (res.stop_reason === "refusal") return reply({ error: "İçerik üretilemedi" }, 502);
    const text = res.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
    parsed = JSON.parse(text);
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return reply({ error: "Yoğunluk var, biraz sonra deneyin" }, 429);
    if (e instanceof Anthropic.APIError) {
      console.error("Claude API", e.status, e.message);
      return reply({ error: "İçerik üretilemedi" }, 502);
    }
    console.error(e);
    return reply({ error: "İçerik üretilemedi" }, 502);
  }

  const content = {
    topic_id,
    summary: parsed.summary,
    key_points: parsed.key_points,
    source: "ai",
  };
  const { error: insErr } = await admin.from("topic_content").upsert(content);
  if (insErr) console.error(insErr);
  const qs = (parsed.questions || []).map((q: any) => ({
    topic_id,
    kind: q.kind,
    difficulty: q.difficulty,
    stem: q.stem,
    choices: q.kind === "test" ? q.choices : null,
    answer: q.answer,
    explanation: q.explanation,
    source: "ai",
  }));
  if (qs.length) {
    const { error } = await admin.from("questions").insert(qs);
    if (error) console.error(error);
  }
  return reply({ content, questions: qs, cached: false });
});
