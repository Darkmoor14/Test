-- Avize de amplasament (siting permit) public requests.
--
-- Submitted anonymously in 3 steps on the public site: 1) contact
-- details (Date personale + Date despre lucrari), 2) two PDF documents
-- (Parte scrisa + Parte desenata), 3) payment -- not wired to a real
-- payment provider yet (per explicit decision: that will be a future
-- API integration; for now a staff member confirms payment manually in
-- admin-3). The registration number and both notification emails are
-- only ever issued once status reaches 'paid', whichever way that
-- happens.
create table public.avize_requests (
  id uuid primary key default gen_random_uuid(),
  registration_number text,
  reg_year int,
  reg_seq int,
  status text not null default 'pending_documents'
    check (status in ('pending_documents', 'pending_payment', 'paid')),
  paid_at timestamptz,
  paid_by text,

  -- Date personale
  pf_name text not null,
  pf_cui text,
  pf_street text not null,
  pf_zip text not null,
  pf_city text not null,
  pf_county text not null,
  pf_email text not null,
  pf_phone text not null,

  -- Date despre lucrari
  wk_user text not null,
  wk_type text not null,
  wk_street text not null,
  wk_zip text not null,
  wk_city text not null,
  wk_county text not null,

  -- Storage paths in the private avize-documents bucket -- null until
  -- avize-upload (edge function, service-role) fills them in.
  doc_written_path text,
  doc_drawn_path text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index avize_requests_status_idx on public.avize_requests (status);

-- A row-locked, atomic per-year counter -- a plain "select max(reg_seq)+1"
-- in the trigger below would race under concurrent submissions and could
-- hand out the same number twice; an upsert against a dedicated counter
-- row does the increment as a single atomic statement instead.
create table public.avize_request_counters (
  year int primary key,
  last_seq int not null default 0
);

create or replace function public.set_avize_registration_number()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_year int := extract(year from now())::int;
  v_seq int;
begin
  insert into public.avize_request_counters (year, last_seq)
  values (v_year, 1)
  on conflict (year) do update set last_seq = avize_request_counters.last_seq + 1
  returning last_seq into v_seq;

  new.reg_year := v_year;
  new.reg_seq := v_seq;
  -- e.g. "0001-A/02.12.2026" -- "A" is a fixed series marker (same for
  -- every request, not a category code), per explicit confirmation.
  new.registration_number := lpad(v_seq::text, 4, '0') || '-A/' || to_char(now(), 'DD.MM.YYYY');
  return new;
end;
$$;

create trigger trg_set_avize_registration_number
  before insert on public.avize_requests
  for each row execute function public.set_avize_registration_number();

alter table public.avize_requests enable row level security;

-- No anon policies at all, matching tickets' own pattern -- the only way
-- in is submit_avize_request() (SECURITY DEFINER, below), which bypasses
-- RLS entirely rather than being granted a policy. This table carries
-- real personal data (address, phone, email, CUI), so unlike
-- current_projects there is deliberately no public SELECT either.
create policy "Staff with proiecte permission can read avize_requests"
  on public.avize_requests for select
  to authenticated
  using (is_staff() and staff_permission('proiecte') = 'write');

create policy "Staff with proiecte permission can update avize_requests"
  on public.avize_requests for update
  to authenticated
  using (is_staff() and staff_permission('proiecte') = 'write')
  with check (is_staff() and staff_permission('proiecte') = 'write');

-- Anonymous submission entry point -- mirrors create_ticket()'s own
-- captcha + rate-limit + SECURITY DEFINER pattern exactly. Returns only
-- the new row's id (needed client-side to upload the two documents
-- against it) -- never the registration_number, which isn't revealed to
-- the submitter until payment is confirmed.
create or replace function public.submit_avize_request(
  p_pf_name text, p_pf_cui text, p_pf_street text, p_pf_zip text, p_pf_city text, p_pf_county text,
  p_pf_email text, p_pf_phone text,
  p_wk_user text, p_wk_type text, p_wk_street text, p_wk_zip text, p_wk_city text, p_wk_county text,
  p_captcha_token text default null
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_is_anon boolean := auth.role() = 'anon';
  v_id uuid;
begin
  if v_is_anon then
    perform public.check_and_log_rate_limit();

    if not public.verify_captcha(p_captcha_token) then
      raise exception 'CAPTCHA verification failed. Please try again.'
        using errcode = 'P0001';
    end if;
  elsif public.staff_permission('proiecte') <> 'write' then
    raise exception 'Nu aveți permisiunea de a adăuga solicitări de avize.'
      using errcode = 'P0001';
  end if;

  insert into public.avize_requests (
    pf_name, pf_cui, pf_street, pf_zip, pf_city, pf_county, pf_email, pf_phone,
    wk_user, wk_type, wk_street, wk_zip, wk_city, wk_county
  ) values (
    p_pf_name, nullif(trim(p_pf_cui), ''), p_pf_street, p_pf_zip, p_pf_city, p_pf_county, p_pf_email, p_pf_phone,
    p_wk_user, p_wk_type, p_wk_street, p_wk_zip, p_wk_city, p_wk_county
  )
  returning id into v_id;

  return v_id;
end;
$$;

-- Staff-only: confirms a request's payment (today: a manual interim
-- step clicked in admin-3; later, a real payment provider's webhook can
-- call this same function instead, so nothing downstream has to change).
-- Fires the two notification emails via the existing bright-processor
-- function, same async fire-and-forget pg_net pattern
-- notify_new_public_ticket() already uses.
create or replace function public.mark_avize_request_paid(p_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $$
declare
  v_row public.avize_requests%rowtype;
  v_secret text;
begin
  if not is_staff() or staff_permission('proiecte') <> 'write' then
    raise exception 'Nu aveți permisiunea de a confirma plata.'
      using errcode = 'P0001';
  end if;

  select * into v_row from public.avize_requests where id = p_id for update;
  if v_row.id is null then
    raise exception 'Solicitarea nu a fost găsită.' using errcode = 'P0001';
  end if;
  if v_row.status <> 'pending_payment' then
    raise exception 'Solicitarea nu este în starea "în așteptare plată".' using errcode = 'P0001';
  end if;

  update public.avize_requests
  set status = 'paid', paid_at = now(), paid_by = auth.jwt()->>'email'
  where id = p_id;

  select decrypted_secret into v_secret
  from vault.decrypted_secrets
  where name = 'notify_shared_secret';

  if v_secret is null then
    raise warning 'notify_shared_secret is not configured -- skipping avize_paid notification for %', p_id;
    return;
  end if;

  perform net.http_post(
    url := 'https://ebuigyyjifnjiuzsgpih.supabase.co/functions/v1/bright-processor',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', v_secret),
    body := jsonb_build_object('type', 'avize_paid', 'avize_request_id', p_id)
  );
end;
$$;

-- Private bucket for the two uploaded PDFs -- no public/anon storage
-- policies at all (see avize-upload edge function: uploads go through
-- it, using the service role, which bypasses these policies entirely).
-- Only staff can read/manage the objects directly.
insert into storage.buckets (id, name, public)
values ('avize-documents', 'avize-documents', false);

create policy "Staff can read avize documents"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'avize-documents');

create policy "Staff can delete avize documents"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'avize-documents');
