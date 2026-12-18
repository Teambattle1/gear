-- GEAR: bremse på den anonyme TeamBox-rapport (fund 17 i Ponytail-audit 2026-12-18).
-- Samme funktion som 20261117130000_gear_rpcs.sql, plus: højst 20 TeamBox-rapporter
-- i alt pr. minut, så et script ikke kan oversvømme fejlsogning_reports.

create or replace function public.gear_submit_teambox_report(
  p_activity_name text,
  p_date date,
  p_gear text,
  p_description text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(btrim(p_gear), '') = '' or coalesce(btrim(p_description), '') = '' then
    raise exception 'gear and description are required' using errcode = '22023';
  end if;
  if p_activity_name not in ('TeamBox', 'TeamBox - Nulstilling') then
    raise exception 'unsupported activity_name' using errcode = '22023';
  end if;
  if (select count(*) from public.fejlsogning_reports
      where activity = 'teambox' and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'For mange rapporter lige nu – prøv igen om et minut' using errcode = '54000';
  end if;

  insert into public.fejlsogning_reports
    (activity, activity_name, date, gear, description, reported_by, reported_by_name, created_at)
  values
    ('teambox', p_activity_name, coalesce(p_date, current_date),
     left(p_gear, 200), left(p_description, 5000), 'gear', 'GEAR', now());
end;
$$;

revoke all on function public.gear_submit_teambox_report(text, date, text, text) from public;
grant execute on function public.gear_submit_teambox_report(text, date, text, text) to anon, authenticated;
