create table if not exists public.studio_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 100),
  description text not null default '' check (char_length(description) <= 500),
  mix_percent smallint not null default 0 check (mix_percent between 0 and 100),
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create table if not exists public.studio_topics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 200),
  category text not null check (char_length(category) <= 100),
  format text not null default '' check (format in ('', 'Long', 'Reel/Short', 'Long + Reel')),
  status text not null default 'Idea'
    check (status in ('Idea', 'Planned', 'In progress', 'Done', 'Posted')),
  notes text not null default '' check (char_length(notes) <= 5000),
  created_at timestamptz not null default now()
);

create table if not exists public.studio_shows (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 200),
  categories text not null default '' check (char_length(categories) <= 300),
  notes text not null default '' check (char_length(notes) <= 5000),
  created_at timestamptz not null default now()
);

create index if not exists studio_topics_user_id_idx on public.studio_topics (user_id);
create index if not exists studio_shows_user_id_idx on public.studio_shows (user_id);

alter table public.studio_categories enable row level security;
alter table public.studio_topics enable row level security;
alter table public.studio_shows enable row level security;

create policy "Users can manage their own studio categories"
  on public.studio_categories
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can manage their own studio topics"
  on public.studio_topics
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can manage their own studio shows"
  on public.studio_shows
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete
  on public.studio_categories, public.studio_topics, public.studio_shows
  to authenticated;

-- Renaming a category renames it in that user's topics and videos too.
create or replace function public.rename_studio_category()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.studio_topics set category = new.name
    where user_id = new.user_id and category = old.name;
  update public.studio_videos set category = new.name
    where user_id = new.user_id and category = old.name;
  return new;
end;
$$;

create trigger rename_studio_category
  after update of name on public.studio_categories
  for each row
  when (old.name is distinct from new.name)
  execute function public.rename_studio_category();
