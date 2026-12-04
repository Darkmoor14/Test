-- Review workflow for paid Avize de amplasament requests, surfaced in
-- admin-3's table as a status pill:
--   in_progress (default) -> "In curs" (orange)
--   docs_missing          -> "Documente lipsă" (yellow) -- set when staff
--                             click "Cere documente"
--   approved / rejected    -> "Aprobat" (green) / "Respins" (red) -- set
--                             by set_avize_review_decision() below
--
-- due_date is a placeholder column only -- nothing sets it yet, per
-- explicit request ("this will come" later).
alter table public.avize_requests
  add column review_status text not null default 'in_progress'
    check (review_status in ('in_progress', 'docs_missing', 'approved', 'rejected')),
  add column review_note text,
  add column review_decided_at timestamptz,
  add column review_decided_by text,
  add column due_date date;

-- Distinguishes a document uploaded with the original request
-- (solicitare.html, via request_id) from one added later through a
-- "Solicită documente" link (documente-suplimentare.html, via token) --
-- shown as two separate groups in admin-3's Documente cell. Existing
-- rows backfill to 'initial', which is correct: 'supplementary' never
-- existed before the docs-request-link feature.
alter table public.avize_request_documents
  add column uploaded_via text not null default 'initial'
    check (uploaded_via in ('initial', 'supplementary'));

-- Re-created to also flip review_status to 'docs_missing' on every call
-- (even a re-click after an earlier approve/reject -- the latest staff
-- action always wins), and to match mark_avize_request_paid's stricter
-- write-permission check rather than just is_staff().
create or replace function public.request_additional_avize_documents(p_id uuid)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_token text;
begin
  if not public.is_staff() or public.staff_permission('proiecte') <> 'write' then
    raise exception 'Nu aveți permisiunea de a solicita documente.' using errcode = 'P0001';
  end if;

  select docs_request_token into v_token
  from public.avize_requests where id = p_id;
  if not found then
    raise exception 'Solicitarea nu a fost găsită.' using errcode = 'P0001';
  end if;

  if v_token is null then
    v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  end if;

  update public.avize_requests
  set docs_request_token = v_token, docs_requested_at = now(), review_status = 'docs_missing'
  where id = p_id;

  return v_token;
end;
$$;

grant execute on function public.request_additional_avize_documents(uuid) to authenticated;

-- Staff approve/reject a request, with an optional note (shown in the
-- table and included in the notification email). Same net.http_post +
-- shared-secret pattern as mark_avize_request_paid/
-- request_additional_avize_documents.
create or replace function public.set_avize_review_decision(p_id uuid, p_decision text, p_note text default null)
returns void
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $$
declare
  v_secret text;
begin
  if not public.is_staff() or public.staff_permission('proiecte') <> 'write' then
    raise exception 'Nu aveți permisiunea de a răspunde la această solicitare.' using errcode = 'P0001';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Decizie invalidă.' using errcode = 'P0001';
  end if;

  update public.avize_requests
  set review_status = p_decision,
      review_note = nullif(trim(p_note), ''),
      review_decided_at = now(),
      review_decided_by = auth.jwt()->>'email'
  where id = p_id;

  if not found then
    raise exception 'Solicitarea nu a fost găsită.' using errcode = 'P0001';
  end if;

  select decrypted_secret into v_secret
  from vault.decrypted_secrets
  where name = 'notify_shared_secret';

  if v_secret is not null then
    perform net.http_post(
      url := 'https://ebuigyyjifnjiuzsgpih.supabase.co/functions/v1/avize-notify',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', v_secret),
      body := jsonb_build_object('type', 'avize_decision', 'avize_request_id', p_id)
    );
  else
    raise warning 'notify_shared_secret is not configured -- skipping avize_decision notification for %', p_id;
  end if;
end;
$$;

grant execute on function public.set_avize_review_decision(uuid, text, text) to authenticated;
