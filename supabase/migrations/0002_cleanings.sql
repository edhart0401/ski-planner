-- Days the cleaners are booked. Purely additive: trips are untouched.
-- Same access model as trips: closed table, key-checked functions.

create table public.cleanings (
  id         uuid primary key default gen_random_uuid(),
  day        date not null,
  note       text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint one_cleaning_per_day unique (day),
  constraint short_cleaning_note  check (length(note) <= 500)
);

alter table public.cleanings enable row level security;
revoke all on public.cleanings from public, anon, authenticated;

create function public.list_cleanings(p_key text) returns setof public.cleanings
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_key(p_key);
  return query select * from public.cleanings order by day;
end $$;

create function public.save_cleaning(p_key text, p_id uuid, p_day date, p_note text)
returns public.cleanings
language plpgsql security definer set search_path = '' as $$
declare
  result public.cleanings;
begin
  perform public.require_key(p_key);
  if p_id is null then
    insert into public.cleanings (day, note) values (p_day, coalesce(p_note, ''))
    returning * into result;
  else
    update public.cleanings set day = p_day, note = coalesce(p_note, ''), updated_at = now()
    where id = p_id returning * into result;
    if not found then
      raise exception 'That cleaning has already been deleted' using errcode = 'PT404';
    end if;
  end if;
  return result;
exception when unique_violation then
  raise exception 'The cleaners are already booked for that day' using errcode = 'PT409';
end $$;

create function public.delete_cleaning(p_key text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_key(p_key);
  delete from public.cleanings where id = p_id;
  if not found then
    raise exception 'That cleaning has already been deleted' using errcode = 'PT404';
  end if;
end $$;

revoke all on function public.list_cleanings(text) from public;
revoke all on function public.save_cleaning(text, uuid, date, text) from public;
revoke all on function public.delete_cleaning(text, uuid) from public;
grant execute on function public.list_cleanings(text) to anon;
grant execute on function public.save_cleaning(text, uuid, date, text) to anon;
grant execute on function public.delete_cleaning(text, uuid) to anon;
