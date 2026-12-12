alter table public.money_entries
  add column if not exists spending_category text
  check (spending_category is null or char_length(spending_category) <= 100);
