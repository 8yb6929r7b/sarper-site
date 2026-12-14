// YouTube'da konuyla ilgili videoları bulur, izlenme ve beğeni sayısına göre sıralar.
// Sonuçlar 7 gün Supabase'de önbelleklenir (YouTube API günlük kotası 10.000 birim; bir arama ~101 birim).
import { json, requireUser, rest } from "./_lib/supabase.mjs";

const CACHE_DAYS = 7;
const YT = "https://www.googleapis.com/youtube/v3";

export function score(v) {
  // İzlenme ve beğeniyi logaritmik ölçekte birleştirir; beğeni/izlenme oranı kaliteyi ödüllendirir.
  const views = v.views || 0;
  const likes = v.likes || 0;
  const ratio = views > 0 ? Math.min(likes / views, 0.1) : 0;
  return 0.55 * Math.log10(views + 1) + 0.45 * Math.log10(likes + 1) + 10 * ratio;
}

function isoDurationToSec(iso) {
  const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso || "");
  if (!m) return 0;
  return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
}

async function searchYouTube(query, key) {
  const s = new URLSearchParams({
    part: "snippet", type: "video", q: query, maxResults: "25",
    relevanceLanguage: "tr", regionCode: "TR", safeSearch: "strict", key,
  });
  const sr = await fetch(`${YT}/search?${s}`);
  if (!sr.ok) throw new Error(`YouTube search ${sr.status}: ${await sr.text()}`);
  const ids = (await sr.json()).items.map((i) => i.id.videoId).filter(Boolean);
  if (!ids.length) return [];
  const v = new URLSearchParams({ part: "snippet,statistics,contentDetails", id: ids.join(","), key });
  const vr = await fetch(`${YT}/videos?${v}`);
  if (!vr.ok) throw new Error(`YouTube videos ${vr.status}: ${await vr.text()}`);
  return (await vr.json()).items
    .map((it) => ({
      id: it.id,
      title: it.snippet.title,
      channel: it.snippet.channelTitle,
      thumbnail: it.snippet.thumbnails?.medium?.url,
      publishedAt: it.snippet.publishedAt,
      views: Number(it.statistics.viewCount || 0),
      likes: Number(it.statistics.likeCount || 0),
      durationSec: isoDurationToSec(it.contentDetails?.duration),
    }))
    .filter((x) => x.durationSec >= 180) // Shorts ve çok kısa videoları ele
    .map((x) => ({ ...x, score: score(x) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);
}

export default async (req) => {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return json({ error: "YOUTUBE_API_KEY tanımlı değil" }, 503);
  if (!(await requireUser(req))) return json({ error: "Giriş gerekli" }, 401);

  const q = (new URL(req.url).searchParams.get("q") || "").trim().slice(0, 200);
  if (!q) return json({ error: "q parametresi gerekli" }, 400);
  const cacheKey = q.toLocaleLowerCase("tr");

  try {
    const cached = await rest(`video_cache?query=eq.${encodeURIComponent(cacheKey)}&select=results,fetched_at`);
    if (cached?.[0] && Date.now() - new Date(cached[0].fetched_at) < CACHE_DAYS * 864e5) {
      return json({ videos: cached[0].results, cached: true });
    }
  } catch (e) {
    console.error(e);
  }

  try {
    const videos = await searchYouTube(q, key);
    await rest("video_cache?on_conflict=query", {
      method: "POST",
      prefer: "resolution=merge-duplicates",
      body: { query: cacheKey, results: videos, fetched_at: new Date().toISOString() },
    }).catch((e) => console.error(e));
    return json({ videos, cached: false });
  } catch (e) {
    console.error(e);
    return json({ error: "Videolar alınamadı" }, 502);
  }
};

export const config = { path: "/api/videos" };
