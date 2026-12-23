-- Link-only access: the anon key is public (it ships in the web page), so it must
-- grant nothing by itself. Tables are locked; every operation goes through a
-- function that first checks the secret key carried in the family's link.

create table public.trips (
  id          uuid primary key default gen_random_uuid(),
  arrive      date not null,
  depart      date not null,
  members     text[] not null default '{}',
  guests      int not null default 0,
  guest_label text not null default '',
  note        text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint depart_after_arrive check (depart > arrive),
  constraint stay_under_a_year   check (depart - arrive <= 366),
  constraint known_members       check (members <@ array['Will','Charlotte','Tom','Ed','Katie']),
  constraint sensible_guests     check (guests between 0 and 30),
  constraint somebody_is_going   check (cardinality(members) + guests > 0),
  constraint short_text          check (length(guest_label) <= 80 and length(note) <= 500)
);

create table public.app_secret (
  only_row boolean primary key default true check (only_row),
  key_hash text not null
);

alter table public.trips enable row level security;
alter table public.app_secret enable row level security;
revoke all on public.trips, public.app_secret from public, anon, authenticated;

-- 'PTxyz' error codes make PostgREST answer with HTTP status xyz.
create function public.require_key(p_key text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_key is null or not exists (
    select 1 from public.app_secret
    where key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex')
  ) then
    raise exception 'This link is not valid' using errcode = 'PT403';
  end if;
end $$;

create function public.list_trips(p_key text) returns setof public.trips
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_key(p_key);
  return query select * from public.trips order by arrive, depart, created_at;
end $$;

create function public.save_trip(
  p_key text, p_id uuid, p_arrive date, p_depart date,
  p_members text[], p_guests int, p_guest_label text, p_note text
) returns public.trips
language plpgsql security definer set search_path = '' as $$
declare
  result public.trips;
  -- De-duplicate so nobody can take up two beds in one trip.
  who text[] := array(select distinct unnest(p_members) order by 1);
begin
  perform public.require_key(p_key);
  if p_id is null then
    insert into public.trips (arrive, depart, members, guests, guest_label, note)
    values (p_arrive, p_depart, who, p_guests, coalesce(p_guest_label, ''), coalesce(p_note, ''))
    returning * into result;
  else
    update public.trips set
      arrive = p_arrive, depart = p_depart, members = who, guests = p_guests,
      guest_label = coalesce(p_guest_label, ''), note = coalesce(p_note, ''), updated_at = now()
    where id = p_id returning * into result;
    if not found then
      raise exception 'That trip has already been deleted' using errcode = 'PT404';
    end if;
  end if;
  return result;
end $$;

create function public.delete_trip(p_key text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_key(p_key);
  delete from public.trips where id = p_id;
  if not found then
    raise exception 'That trip has already been deleted' using errcode = 'PT404';
  end if;
end $$;

revoke all on function public.require_key(text) from public, anon, authenticated;
revoke all on function public.list_trips(text) from public;
revoke all on function public.save_trip(text, uuid, date, date, text[], int, text, text) from public;
revoke all on function public.delete_trip(text, uuid) from public;
grant execute on function public.list_trips(text) to anon;
grant execute on function public.save_trip(text, uuid, date, date, text[], int, text, text) to anon;
grant execute on function public.delete_trip(text, uuid) to anon;
