-- TEMPORARY, testing phase only: skip the Turnstile captcha check in
-- submit_avize_request() -- per explicit request, while Avize de
-- amplasament is being tested and the widget keeps rejecting real
-- submissions. Rate-limiting (check_and_log_rate_limit) stays in place.
-- MUST be reverted (restore the verify_captcha() call) before this
-- form goes live to the public.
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
    -- Captcha check intentionally skipped here for the testing phase --
    -- see migration comment above.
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
