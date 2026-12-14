// Sunucu tarafı Supabase yardımcıları (bağımlılık yok, yalnızca fetch).
const URL_ = () => process.env.SUPABASE_URL;
const ANON = () => process.env.SUPABASE_ANON_KEY;
const SERVICE = () => process.env.SUPABASE_SERVICE_ROLE_KEY;

export const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...extra },
  });

// İsteği yapan kişinin giriş yapmış bir öğrenci olduğunu doğrular (API kotasını korur).
export async function requireUser(req) {
  const auth = req.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer ")) return null;
  const r = await fetch(`${URL_()}/auth/v1/user`, {
    headers: { apikey: ANON(), authorization: auth },
  });
  if (!r.ok) return null;
  return r.json();
}

// Service role ile PostgREST çağrısı (RLS'yi aşar; yalnızca sunucuda).
export async function rest(path, { method = "GET", body, prefer } = {}) {
  const headers = {
    apikey: SERVICE(),
    authorization: `Bearer ${SERVICE()}`,
    "content-type": "application/json",
  };
  if (prefer) headers.prefer = prefer;
  const r = await fetch(`${URL_()}/rest/v1/${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error(`Supabase ${method} ${path}: ${r.status} ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
