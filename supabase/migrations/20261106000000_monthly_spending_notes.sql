create table if not exists public.monthly_spending_notes (
  user_id uuid not null references auth.users(id) on delete cascade,
  month_key text not null
    check (month_key ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  content text not null default ''
    check (char_length(content) <= 5000),
  updated_at timestamptz not null default now(),
  primary key (user_id, month_key)
);

alter table public.monthly_spending_notes enable row level security;

create policy "Users can read their own monthly spending notes"
  on public.monthly_spending_notes
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can create their own monthly spending notes"
  on public.monthly_spending_notes
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own monthly spending notes"
  on public.monthly_spending_notes
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own monthly spending notes"
  on public.monthly_spending_notes
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete
  on public.monthly_spending_notes
  to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'monthly_spending_notes'
    )
  then
    alter publication supabase_realtime add table public.monthly_spending_notes;
  end if;
end $$;
