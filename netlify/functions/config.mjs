// Tarayıcıya yalnızca herkese açık ayarları verir (anon key zaten herkese açıktır).
import { json } from "./_lib/supabase.mjs";

export default async () =>
  json(
    {
      supabaseUrl: process.env.SUPABASE_URL || null,
      supabaseAnonKey: process.env.SUPABASE_ANON_KEY || null,
      youtube: Boolean(process.env.YOUTUBE_API_KEY),
      ai: Boolean(process.env.ANTHROPIC_API_KEY),
    },
    200,
    { "cache-control": "public, max-age=300" }
  );

export const config = { path: "/api/config" };
