-- ---------------------------------------------------------------
-- Crew tablet app (crew/index.html)
--
-- Field crews log in on a tablet with one shared account per car.
-- That account is NOT a staff_roles row, so every existing
-- is_staff()-gated policy keeps it out of the rest of the admin
-- data. It can only:
--   * list open tickets (ticket number, name, phone, address,
--     details) through crew_list_open_tickets()
--   * list the crew names through crew_list_members()
--   * mark one ticket solved through crew_mark_solved()
-- Live updates reach the tablet as an empty "changed" ping on the
-- private realtime topic 'crew-tickets'; the tablet then re-reads
-- the list through the RPC, so no ticket data travels over realtime.
-- ---------------------------------------------------------------

-- Which logins are crew tablets (matched on the JWT email, the same
-- way is_staff() matches staff_roles). Crew usernames are mapped to
-- <username>@echipe.insta-grup.ro by the tablet's login screen.
create table if not exists public.crew_accounts (
  email      text primary key,
  label      text,
  created_at timestamptz not null default now()
);
alter table public.crew_accounts enable row level security;
-- No policies: only security definer functions and staff via SQL.

create or replace function public.is_crew()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (
    select 1 from public.crew_accounts where email = auth.jwt()->>'email'
  );
$$;

-- Names the crew pick from at the start of a shift.
create table if not exists public.crew_members (
  id         uuid primary key default gen_random_uuid(),
  full_name  text not null unique,
  active     boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.crew_members enable row level security;

drop policy if exists "Staff can read crew_members" on public.crew_members;
create policy "Staff can read crew_members" on public.crew_members
  for select to authenticated using (is_staff());
drop policy if exists "Ticket writers can manage crew_members" on public.crew_members;
create policy "Ticket writers can manage crew_members" on public.crew_members
  for all to authenticated
  using (is_staff() and staff_permission('tickets') = 'write')
  with check (is_staff() and staff_permission('tickets') = 'write');

create or replace function public.crew_list_members()
returns table (id uuid, full_name text)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  if not (public.is_crew() or public.is_staff()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
    select m.id, m.full_name from public.crew_members m
    where m.active
    order by m.sort_order, m.full_name;
end;
$$;

create or replace function public.crew_list_open_tickets()
returns table (
  id uuid,
  ticket_number text,
  name text,
  phone text,
  address text,
  description text,
  submitted_on timestamptz
)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  if not (public.is_crew() or public.is_staff()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
    select t.id, t.ticket_number, t.name, t.phone, t.address, t.description, t.submitted_on
    from public.tickets t
    where t.status is distinct from 'Terminat'
      and not coalesce(t.archived, false)
      and t.duplicate_of is null
    order by t.submitted_on desc nulls last;
end;
$$;

-- Marks one ticket solved. p_names must be 1-2 names from the active
-- crew_members list; they are stored in resolved_by exactly like the
-- admin panel's "Soluționat de" field. Sends the same report_needed
-- email (vlasbogdan@) the admin panel sends on close, server-side.
create or replace function public.crew_mark_solved(p_ticket_id uuid, p_names text[])
returns text
language plpgsql
volatile
security definer
set search_path to 'public', 'extensions'
as $$
declare
  v_names    text[];
  v_resolver text;
  v_ticket   public.tickets%rowtype;
  v_secret   text;
begin
  if not public.is_crew() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select array_agg(distinct n) into v_names
  from unnest(coalesce(p_names, '{}')) as n
  where n is not null and btrim(n) <> '';

  if v_names is null or array_length(v_names, 1) < 1 or array_length(v_names, 1) > 2 then
    raise exception 'Alegeți unul sau doi membri ai echipei.';
  end if;
  if exists (
    select 1 from unnest(v_names) n
    where not exists (select 1 from public.crew_members m where m.full_name = n and m.active)
  ) then
    raise exception 'Nume necunoscut în listă.';
  end if;

  -- Keep the order the crew picked them in.
  select string_agg(n, ', ' order by ord) into v_resolver
  from (
    select distinct on (n) n, ord
    from unnest(p_names) with ordinality as x(n, ord)
    where n = any(v_names)
    order by n, ord
  ) s;

  select * into v_ticket from public.tickets where id = p_ticket_id for update;
  if not found or v_ticket.duplicate_of is not null or coalesce(v_ticket.archived, false) then
    raise exception 'Sesizarea nu mai este disponibilă.';
  end if;
  if v_ticket.status = 'Terminat' then
    -- Already closed (by HQ or another car): nothing to do.
    return v_ticket.ticket_number;
  end if;

  update public.tickets
     set status = 'Terminat',
         resolved_by = v_resolver
   where id = p_ticket_id;

  insert into public.entity_log (entity_type, entity_id, kind, text, user_email)
  values ('ticket', p_ticket_id, 'activity',
          format('Tichetul %s a fost marcat rezolvat din aplicația echipelor de %s.',
                 coalesce(v_ticket.ticket_number, ''), v_resolver),
          auth.jwt()->>'email');

  -- Same rule as the admin panel: report email only when "Ce s-a
  -- făcut" is still empty. Fire-and-forget through pg_net.
  if coalesce(v_ticket.resolution_note, '') = '' then
    select decrypted_secret into v_secret
    from vault.decrypted_secrets where name = 'notify_shared_secret';
    if v_secret is not null then
      perform net.http_post(
        url := 'https://ebuigyyjifnjiuzsgpih.supabase.co/functions/v1/bright-processor',
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', v_secret),
        body := jsonb_build_object('type', 'report_needed', 'ticket_id', p_ticket_id)
      );
    else
      raise warning 'notify_shared_secret is not configured -- no report email for %', v_ticket.ticket_number;
    end if;
  end if;

  return v_ticket.ticket_number;
end;
$$;

revoke all on function public.crew_list_members() from public, anon;
revoke all on function public.crew_list_open_tickets() from public, anon;
revoke all on function public.crew_mark_solved(uuid, text[]) from public, anon;
revoke all on function public.is_crew() from public, anon;
grant execute on function public.crew_list_members() to authenticated;
grant execute on function public.crew_list_open_tickets() to authenticated;
grant execute on function public.crew_mark_solved(uuid, text[]) to authenticated;
grant execute on function public.is_crew() to authenticated;

-- Live "something changed" ping for the tablets. Statement-level so a
-- bulk update sends one ping; never lets a realtime hiccup block a
-- ticket save.
create or replace function public.ping_crew_tickets()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  begin
    perform realtime.send('{}'::jsonb, 'changed', 'crew-tickets', true);
  exception when others then
    raise warning 'crew-tickets ping failed: %', sqlerrm;
  end;
  return null;
end;
$$;

drop trigger if exists trg_ping_crew_tickets on public.tickets;
create trigger trg_ping_crew_tickets
  after insert or update or delete on public.tickets
  for each statement execute function public.ping_crew_tickets();

drop policy if exists "Crew and staff can receive crew-tickets pings" on realtime.messages;
create policy "Crew and staff can receive crew-tickets pings" on realtime.messages
  for select to authenticated
  using (realtime.topic() = 'crew-tickets' and (public.is_crew() or public.is_staff()));

-- Storage: several bucket policies allow any logged-in user. Crew
-- tablets get no storage access at all.
drop policy if exists "Crew accounts have no storage access" on storage.objects;
create policy "Crew accounts have no storage access" on storage.objects
  as restrictive for all to authenticated
  using (not public.is_crew())
  with check (not public.is_crew());
