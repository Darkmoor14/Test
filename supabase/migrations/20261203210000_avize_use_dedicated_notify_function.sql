-- Avize de amplasament's payment notification now goes to its own
-- edge function (avize-notify, sending through avize@insta-grup.ro's
-- own mailbox) instead of bright-processor's shared one -- per
-- explicit request, to keep the two separate.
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
    url := 'https://ebuigyyjifnjiuzsgpih.supabase.co/functions/v1/avize-notify',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', v_secret),
    body := jsonb_build_object('type', 'avize_paid', 'avize_request_id', p_id)
  );
end;
$$;

create or replace function public.test_complete_avize_payment(p_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $$
declare
  v_row public.avize_requests%rowtype;
  v_secret text;
begin
  select * into v_row from public.avize_requests where id = p_id for update;
  if v_row.id is null then
    raise exception 'Solicitarea nu a fost găsită.' using errcode = 'P0001';
  end if;
  if v_row.status <> 'pending_payment' then
    raise exception 'Solicitarea nu este în starea "în așteptare plată".' using errcode = 'P0001';
  end if;

  update public.avize_requests
  set status = 'paid', paid_at = now(), paid_by = 'test-workflow (anon)'
  where id = p_id;

  select decrypted_secret into v_secret
  from vault.decrypted_secrets
  where name = 'notify_shared_secret';

  if v_secret is null then
    raise warning 'notify_shared_secret is not configured -- skipping avize_paid notification for %', p_id;
    return;
  end if;

  perform net.http_post(
    url := 'https://ebuigyyjifnjiuzsgpih.supabase.co/functions/v1/avize-notify',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', v_secret),
    body := jsonb_build_object('type', 'avize_paid', 'avize_request_id', p_id)
  );
end;
$$;
