-- Each topic belongs to one channel and can have a planned publish date.
alter table public.studio_topics
  add column if not exists channel text not null default 'life' check (channel in ('life', 'story')),
  add column if not exists publish_on date;
