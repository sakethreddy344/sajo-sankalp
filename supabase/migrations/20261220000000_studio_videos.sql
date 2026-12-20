create table if not exists public.studio_videos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 200),
  category text not null check (char_length(category) <= 100),
  format text not null check (format in ('Long video', 'Short / Reel', 'Both')),
  status text not null default 'Idea'
    check (status in ('Idea', 'Script', 'Voice', 'Editing', 'Review', 'Published')),
  link text not null default '' check (link = '' or (link ~* '^https?://' and char_length(link) <= 500)),
  notes text not null default '' check (char_length(notes) <= 5000),
  created_at timestamptz not null default now()
);

alter table public.studio_videos enable row level security;

create policy "Users can read their own studio videos"
  on public.studio_videos
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can create their own studio videos"
  on public.studio_videos
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own studio videos"
  on public.studio_videos
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own studio videos"
  on public.studio_videos
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete
  on public.studio_videos
  to authenticated;
