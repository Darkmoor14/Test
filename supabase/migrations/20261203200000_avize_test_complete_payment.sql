-- TEMPORARY, testing phase only: lets the public wizard itself simulate
-- a successful payment (step 3's "Continuă (testare)" button), so the
-- whole workflow -- including the real confirmation emails -- can be
-- exercised end to end before a real payment provider exists. Deliberately
-- callable by anon (unlike mark_avize_request_paid, which this mirrors)
-- -- anyone who has a request_id could mark it paid early, which is an
-- acceptable risk only because the site isn't live yet.
-- MUST BE DROPPED before this goes live -- also remove the button/panel
-- on solicitare.html's step 3 (see its own comment there).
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
    url := 'https://ebuigyyjifnjiuzsgpih.supabase.co/functions/v1/bright-processor',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', v_secret),
    body := jsonb_build_object('type', 'avize_paid', 'avize_request_id', p_id)
  );
end;
$$;
