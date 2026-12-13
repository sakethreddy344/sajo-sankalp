create extension if not exists pgcrypto with schema extensions;

create table if not exists public.user_finance_pins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  pin_hash text not null,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.user_finance_pins enable row level security;
revoke all on public.user_finance_pins from anon, authenticated;

create or replace function public.has_finance_pin()
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_finance_pins
    where user_id = auth.uid()
  );
$$;

create or replace function public.verify_finance_pin(p_pin text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_record public.user_finance_pins%rowtype;
  v_failed_attempts integer;
begin
  if v_user_id is null then
    raise exception 'Sign in to verify your finance PIN.' using errcode = '42501';
  end if;

  if p_pin is null or p_pin !~ '^[0-9]{4}$' then
    return false;
  end if;

  select *
    into v_record
    from public.user_finance_pins
    where user_id = v_user_id
    for update;

  if not found then
    return false;
  end if;

  if v_record.locked_until > now() then
    return false;
  end if;

  if v_record.locked_until is not null then
    v_record.failed_attempts := 0;
  end if;

  if extensions.crypt(p_pin, v_record.pin_hash) = v_record.pin_hash then
    update public.user_finance_pins
      set failed_attempts = 0, locked_until = null, updated_at = now()
      where user_id = v_user_id;
    return true;
  end if;

  v_failed_attempts := v_record.failed_attempts + 1;
  update public.user_finance_pins
    set failed_attempts = v_failed_attempts,
        locked_until = case when v_failed_attempts >= 5 then now() + interval '15 minutes' else null end,
        updated_at = now()
    where user_id = v_user_id;
  return false;
end;
$$;

create or replace function public.set_finance_pin(p_pin text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_auth_time bigint;
  v_pin_exists boolean;
begin
  if v_user_id is null then
    raise exception 'Sign in to set your finance PIN.' using errcode = '42501';
  end if;

  if p_pin is null or p_pin !~ '^[0-9]{4}$' then
    raise exception 'Finance PIN must contain exactly four digits.' using errcode = '22023';
  end if;

  select exists (
    select 1
    from public.user_finance_pins
    where user_id = v_user_id
  ) into v_pin_exists;

  if v_pin_exists then
    v_auth_time := nullif(auth.jwt() ->> 'auth_time', '')::bigint;
    if v_auth_time is null or to_timestamp(v_auth_time) < now() - interval '10 minutes' then
      raise exception 'Verify your email again before resetting your finance PIN.' using errcode = '42501';
    end if;
  end if;

  insert into public.user_finance_pins (user_id, pin_hash, failed_attempts, locked_until, updated_at)
    values (v_user_id, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)), 0, null, now())
    on conflict (user_id) do update
      set pin_hash = excluded.pin_hash,
          failed_attempts = 0,
          locked_until = null,
          updated_at = now();
  return true;
end;
$$;

revoke all on function public.has_finance_pin() from public, anon;
revoke all on function public.verify_finance_pin(text) from public, anon;
revoke all on function public.set_finance_pin(text) from public, anon;
grant execute on function public.has_finance_pin() to authenticated;
grant execute on function public.verify_finance_pin(text) to authenticated;
grant execute on function public.set_finance_pin(text) to authenticated;
