import { test } from "node:test";
import assert from "node:assert/strict";
import handler from "../netlify/functions/videos.mjs";

test("videolar izlenme/beğeniye göre sıralanır, kısa videolar elenir ve önbelleğe yazılır", async () => {
  process.env.YOUTUBE_API_KEY = "k";
  process.env.SUPABASE_URL = "https://x.supabase.co";
  process.env.SUPABASE_ANON_KEY = "anon";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "svc";
  const writes = [];
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    const ok = (body) => new Response(JSON.stringify(body), { status: 200 });
    if (u.includes("/auth/v1/user")) return ok({ id: "u1" });
    if (u.includes("/rest/v1/video_cache") && (opts.method ?? "GET") === "GET") return ok([]);
    if (u.includes("/rest/v1/video_cache")) { writes.push(JSON.parse(opts.body)); return new Response("", { status: 201 }); }
    if (u.includes("/youtube/v3/search")) return ok({ items: [{ id: { videoId: "a" } }, { id: { videoId: "b" } }, { id: { videoId: "c" } }] });
    if (u.includes("/youtube/v3/videos")) return ok({ items: [
      { id: "a", snippet: { title: "A", channelTitle: "K", thumbnails: {} }, statistics: { viewCount: "1000", likeCount: "10" }, contentDetails: { duration: "PT10M" } },
      { id: "b", snippet: { title: "B", channelTitle: "K", thumbnails: {} }, statistics: { viewCount: "900000", likeCount: "30000" }, contentDetails: { duration: "PT20M5S" } },
      { id: "c", snippet: { title: "Shorts", channelTitle: "K", thumbnails: {} }, statistics: { viewCount: "9000000", likeCount: "500000" }, contentDetails: { duration: "PT45S" } },
    ] });
    throw new Error("beklenmeyen istek " + u);
  };
  const res = await handler(new Request("https://site/api/videos?q=LGS%20Matematik", { headers: { authorization: "Bearer t" } }));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.deepEqual(body.videos.map((v) => v.id), ["b", "a"]);
  assert.equal(writes[0].query, "lgs matematik");
});

test("giriş yapmamış kullanıcı reddedilir", async () => {
  globalThis.fetch = async () => new Response("{}", { status: 401 });
  const res = await handler(new Request("https://site/api/videos?q=x"));
  assert.equal(res.status, 401);
});
