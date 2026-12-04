-- Sends a confirmation email (to the customer and to staff) once the
-- customer uploads documents through the "Solicită documente" link
-- (documente-suplimentare.html, 20261204100000). Reuses avize-notify,
-- same net.http_post + shared-secret pattern as mark_avize_request_paid
-- and test_complete_avize_payment.
--
-- Anon-callable (that page has no staff session), gated purely by the
-- token itself -- same posture as get_avize_request_by_docs_token.
create or replace function public.notify_avize_docs_uploaded(p_token text)
returns void
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $$
declare
  v_id uuid;
  v_secret text;
begin
  select id into v_id from public.avize_requests where p_token is not null and docs_request_token = p_token;
  if not found then
    raise exception 'Link invalid.' using errcode = 'P0001';
  end if;

  select decrypted_secret into v_secret
  from vault.decrypted_secrets
  where name = 'notify_shared_secret';

  if v_secret is not null then
    perform net.http_post(
      url := 'https://ebuigyyjifnjiuzsgpih.supabase.co/functions/v1/avize-notify',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', v_secret),
      body := jsonb_build_object('type', 'avize_docs_uploaded', 'avize_request_id', v_id)
    );
  else
    raise warning 'notify_shared_secret is not configured -- skipping avize_docs_uploaded notification for %', v_id;
  end if;
end;
$$;

grant execute on function public.notify_avize_docs_uploaded(text) to anon, authenticated;
