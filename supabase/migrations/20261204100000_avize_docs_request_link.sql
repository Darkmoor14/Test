-- Lets staff ask a customer for additional/better documents after
-- their Avize de amplasament request is already paid, via a unique,
-- unguessable link that only allows uploading documents for that one
-- request -- same posture as calendar_feed_tokens
-- (20261025103110_calendar_feed_tokens.sql): the token is the only
-- gate, and it's a separate secret from the request's own id, always
-- server-generated via a SECURITY DEFINER function, never
-- client-supplied.

alter table public.avize_requests
  add column docs_request_token text unique,
  add column docs_requested_at timestamptz;

-- Staff-only: (re)issues the link for a request. Idempotent -- a
-- token already in place is kept (so a link already sent to a
-- customer keeps working if staff click the button again), just
-- refreshes docs_requested_at.
create or replace function public.request_additional_avize_documents(p_id uuid)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_token text;
begin
  if not public.is_staff() then
    raise exception 'Trebuie să fii autentificat ca personal.';
  end if;

  select docs_request_token into v_token
  from public.avize_requests where id = p_id;
  if not found then
    raise exception 'Solicitarea nu a fost găsită.';
  end if;

  if v_token is null then
    v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  end if;

  update public.avize_requests
  set docs_request_token = v_token, docs_requested_at = now()
  where id = p_id;

  return v_token;
end;
$$;

grant execute on function public.request_additional_avize_documents(uuid) to authenticated;

-- Public: resolves a docs-request token to the minimal info the
-- customer-facing upload page needs (its own id, to hand to
-- avize-upload, plus the registration number so the page can confirm
-- which request this is). Nothing else about the request is exposed --
-- no RLS select policy on avize_requests covers anon at all, so this
-- function is the only way in from that page.
create or replace function public.get_avize_request_by_docs_token(p_token text)
returns table(id uuid, registration_number text)
language sql
security definer
set search_path to 'public'
stable
as $$
  select r.id, r.registration_number
  from public.avize_requests r
  where p_token is not null and r.docs_request_token = p_token;
$$;

grant execute on function public.get_avize_request_by_docs_token(text) to anon, authenticated;
