-- Cod poștal (postal code) should be optional, same as CUI -- per
-- explicit request, this was missed when the form fields were first
-- implemented.
alter table public.avize_requests alter column pf_zip drop not null;
alter table public.avize_requests alter column wk_zip drop not null;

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
    -- see its own migration (avize_disable_captcha_for_testing).
  elsif public.staff_permission('proiecte') <> 'write' then
    raise exception 'Nu aveți permisiunea de a adăuga solicitări de avize.'
      using errcode = 'P0001';
  end if;

  insert into public.avize_requests (
    pf_name, pf_cui, pf_street, pf_zip, pf_city, pf_county, pf_email, pf_phone,
    wk_user, wk_type, wk_street, wk_zip, wk_city, wk_county
  ) values (
    p_pf_name, nullif(trim(p_pf_cui), ''), p_pf_street, nullif(trim(p_pf_zip), ''), p_pf_city, p_pf_county, p_pf_email, p_pf_phone,
    p_wk_user, p_wk_type, p_wk_street, nullif(trim(p_wk_zip), ''), p_wk_city, p_wk_county
  )
  returning id into v_id;

  return v_id;
end;
$$;
