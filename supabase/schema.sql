-- SARPER çalışma paketi: Supabase şeması
-- Supabase Dashboard > SQL Editor'de bir kez çalıştırın, sonra seed.sql'i çalıştırın.

create extension if not exists pgcrypto;

-- Müfredat konuları (MEB programı). grade: 5-12 sınıf, exam: LGS / TYT / AYT.
create table if not exists public.topics (
  id bigserial primary key,
  grade smallint check (grade between 1 and 12),
  exam text check (exam in ('LGS','TYT','AYT')),
  subject text not null,
  unit text,
  name text not null,
  sort int not null default 0,
  unique nulls not distinct (grade, exam, subject, name)
);

-- Konu anlatımı (elle yazılmış ya da yapay zekâ ile üretilip saklanmış)
create table if not exists public.topic_content (
  topic_id bigint primary key references public.topics(id) on delete cascade,
  summary text not null,
  key_points text[] not null default '{}',
  source text not null default 'manual',
  updated_at timestamptz not null default now()
);

-- Örnek sorular
create table if not exists public.questions (
  id bigserial primary key,
  topic_id bigint not null references public.topics(id) on delete cascade,
  kind text not null default 'test' check (kind in ('test','klasik')),
  difficulty smallint not null default 2 check (difficulty between 1 and 3),
  stem text not null,
  choices text[],
  answer text not null,
  explanation text,
  source text not null default 'manual'
);
create index if not exists questions_topic_idx on public.questions(topic_id);

-- Kaynaklar: e-kitap / PDF / site bağlantıları (yayınevlerinin içeriği KOPYALANMAZ, yalnızca resmî bağlantısı verilir)
create table if not exists public.resources (
  id bigserial primary key,
  topic_id bigint references public.topics(id) on delete cascade,
  grade smallint,
  exam text,
  subject text,
  kind text not null default 'site' check (kind in ('ekitap','pdf','site')),
  publisher text,
  title text not null,
  url text not null,
  note text
);

-- Öğrenci profili
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  grade text,
  created_at timestamptz not null default now()
);

-- Öğrencinin oluşturduğu paketler
create table if not exists public.packages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  grade text not null,
  study_type text not null check (study_type in ('yazili','tekrar','lgs','yks')),
  subject text not null,
  topic_ids bigint[] not null,
  content jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists packages_user_idx on public.packages(user_id, created_at desc);

-- YouTube sonuç önbelleği (API kotasını korumak için; yalnızca sunucu fonksiyonu yazar)
create table if not exists public.video_cache (
  query text primary key,
  results jsonb not null,
  fetched_at timestamptz not null default now()
);

-- Satır düzeyi güvenlik
alter table public.topics enable row level security;
alter table public.topic_content enable row level security;
alter table public.questions enable row level security;
alter table public.resources enable row level security;
alter table public.profiles enable row level security;
alter table public.packages enable row level security;
alter table public.video_cache enable row level security;

drop policy if exists "herkes okur" on public.topics;
create policy "herkes okur" on public.topics for select using (true);
drop policy if exists "herkes okur" on public.topic_content;
create policy "herkes okur" on public.topic_content for select using (true);
drop policy if exists "herkes okur" on public.questions;
create policy "herkes okur" on public.questions for select using (true);
drop policy if exists "herkes okur" on public.resources;
create policy "herkes okur" on public.resources for select using (true);

drop policy if exists "kendi profili" on public.profiles;
create policy "kendi profili" on public.profiles for all
  using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "kendi paketleri" on public.packages;
create policy "kendi paketleri" on public.packages for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
-- video_cache için politika yok: yalnızca service role (Netlify fonksiyonu) erişir.

-- Yeni kayıt olan kullanıcıya otomatik profil
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, grade)
  values (new.id, new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'grade')
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Data API erişim izinleri (RLS politikaları ayrıca satırları sınırlar)
grant usage on schema public to anon, authenticated;
grant select on public.topics, public.topic_content, public.questions, public.resources to anon, authenticated;
grant select, insert, update, delete on public.packages, public.profiles to authenticated;
