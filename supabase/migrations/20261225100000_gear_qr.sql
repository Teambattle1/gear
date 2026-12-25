-- GEAR-QR, «Dagens opgave» og fejl-log på gear (Thomas 25/12-2026). Kan køres igen uden skade.
-- Koder (6 tegn uden 0/O og 1/I/L): gear G…, bokse i sæt K…, tablets T…, paller/bokse på lageret P…,
-- løse enheder på lageret E…, reoler R… (en reolplads er reolens kode + række + palle: R7K3PA-2-3).
-- Koden laves og LÅSES af databasen, for labelen (QR eller NFC) sidder på udstyret.

-- 1) UNIKKE KODER ------------------------------------------------------------------------------
create or replace function public.gear_qr_new(p_prefix text)
returns text language sql volatile set search_path to '' as $$
  select p_prefix || string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
  from generate_series(1, 5)
$$;

create or replace function public.gear_qr_guard()
returns trigger language plpgsql set search_path to '' as $$
declare taken boolean;
begin
  if tg_op = 'UPDATE' then
    new.qr_code := old.qr_code;
    return new;
  end if;
  loop -- altid ny kode ved oprettelse, også når en række er kopieret fra andet gear
    new.qr_code := public.gear_qr_new(tg_argv[0]);
    execute format('select exists (select 1 from %I.%I where qr_code = $1)', tg_table_schema, tg_table_name)
      into taken using new.qr_code;
    exit when not taken;
  end loop;
  return new;
end $$;

do $$
declare t record; r record;
begin
  for t in select * from (values ('gear','G'), ('gear_boxes','K'), ('tablets','T'), ('pallets','P'),
                                  ('warehouse_items','E'), ('warehouse_racks','R')) v(tbl, prefix) loop
    execute format('alter table public.%I add column if not exists qr_code text', t.tbl);
    execute format('create unique index if not exists %I on public.%I (qr_code)', t.tbl || '_qr_code_key', t.tbl);
    for r in execute format('select id from public.%I where qr_code is null', t.tbl) loop
      loop
        begin
          execute format('update public.%I set qr_code = public.gear_qr_new($1) where id = $2', t.tbl) using t.prefix, r.id;
          exit;
        exception when unique_violation then null; -- prøv en ny kode
        end;
      end loop;
    end loop;
    execute format('alter table public.%I alter column qr_code set not null', t.tbl);
    execute format('drop trigger if exists gear_qr_guard on public.%I', t.tbl);
    execute format('create trigger gear_qr_guard before insert or update of qr_code on public.%I
                    for each row execute function public.gear_qr_guard(%L)', t.tbl, t.prefix);
  end loop;
end $$;

-- 2) TABELLER ----------------------------------------------------------------------------------
-- Fejl-loggen ligger i de tabeller GEAR allerede bruger (gear_issues + vedhæftninger = video/billeder)
alter table public.gear_issues
  add column if not exists qr_code text,
  add column if not exists job_id uuid references public.task_jobs(id) on delete set null,
  add column if not exists phase text,
  add column if not exists put_aside boolean not null default false, -- lagt fra på lageret
  add column if not exists reporter_name text,
  add column if not exists fm_id uuid,                               -- samme fejl i «Fejl & mangler»
  alter column gear_id drop not null;                                -- tablets og paller har ingen række i gear
create index if not exists gear_issues_qr_code_idx on public.gear_issues (qr_code);

-- Pakkelistens linjer: hvem og hvornår pr. trin
alter table public.job_packing_items add column if not exists marks jsonb not null default '{}'::jsonb;

-- QR/NFC på ting, der kun står som tekst på pakkelisterne (Kaster, Kegler …). Koden hører til aktivitet + tekst,
-- så samme label virker på alle lister og opgaver. Samme nøgle regnes i flowRules.ts (itemKey).
create or replace function public.check_item_key(p text)
returns text language sql immutable set search_path to '' as $$ select regexp_replace(lower(p), '[^a-z0-9æøåäöü]', '', 'g') $$;
create table if not exists public.check_item_tags (
  code text primary key,
  activity text not null, -- slug, fx teamlazer
  label text not null,
  key text generated always as (public.check_item_key(label)) stored,
  unique (activity, key)
);

create table if not exists public.job_gear_scans (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.task_jobs(id) on delete cascade,
  phase text not null check (phase in ('pack', 'location', 'unpack')), -- pak bil · på stedet · pak ud
  qr_code text not null,
  gear_id uuid,
  label text not null,
  ok boolean not null default true,                                   -- false = fejl, lagt fra
  issue_id uuid references public.gear_issues(id) on delete set null,
  scanned_by text,
  scanned_at timestamptz not null default now(),
  unique (job_id, phase, qr_code)
);
create index if not exists job_gear_scans_qr_code_idx on public.job_gear_scans (qr_code);

create table if not exists public.job_flow_done (
  job_id uuid not null references public.task_jobs(id) on delete cascade,
  phase text not null check (phase in ('pack', 'location', 'unpack')),
  done_at timestamptz not null default now(),
  done_by text,
  missing text[] not null default '{}',
  primary key (job_id, phase)
);

-- «Mærk gear»: hvad der allerede har fået QR-label eller NFC-tag på
create table if not exists public.gear_tags (
  code text primary key,
  qr_at timestamptz, qr_by text,
  nfc_at timestamptz, nfc_by text
);

alter table public.check_item_tags enable row level security;
alter table public.job_gear_scans enable row level security;
alter table public.job_flow_done enable row level security;
alter table public.gear_tags enable row level security;
do $$
declare t text;
begin
  foreach t in array array['job_gear_scans', 'job_flow_done', 'gear_tags', 'check_item_tags'] loop
    execute format('drop policy if exists %I on public.%I', t || '_staff_all', t);
    execute format('create policy %I on public.%I for all using ((select public.is_staff())) with check ((select public.is_staff()))', t || '_staff_all', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to anon, authenticated', t);
  end loop;
end $$;
-- De åbne pakkelister i CHECK (uden login) skal også kunne scannes; tabellen har kun kode og tekst
drop policy if exists check_item_tags_read on public.check_item_tags;
create policy check_item_tags_read on public.check_item_tags for select using (true);

-- Koder til alle punkter på en CHECK-liste (laves første gang). Bruges af «Mærk» i GEAR.
create or replace function public.check_list_tags(p_list uuid)
returns table (code text, label text, activity text) language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
#variable_conflict use_column
declare v_act text; v_items jsonb; v_label text;
begin
  if not coalesce(is_staff(), false) then raise exception 'not_allowed'; end if;
  select c.activity, c.items into v_act, v_items from check_checklists c where c.id = p_list;
  for v_label in
    select btrim(e->>'text') || case when btrim(coalesce(e->>'subtext', '')) <> '' then ' (' || btrim(e->>'subtext') || ')' else '' end
      from jsonb_array_elements(v_items) e
     where not coalesce((e->>'isDivider')::boolean, false) and btrim(coalesce(e->>'text', '')) <> ''
  loop
    loop
      begin
        insert into check_item_tags (code, activity, label) values (gear_qr_new('L'), v_act, v_label) on conflict (activity, key) do nothing;
        exit;
      exception when unique_violation then null; -- koden var brugt: prøv en ny
      end;
    end loop;
    return query select t.code, v_label, v_act from check_item_tags t where t.activity = v_act and t.key = check_item_key(v_label);
  end loop;
end $$;

-- 3) ÉT OPSLAG FOR ALLE KODER ------------------------------------------------------------------
-- security_invoker: tabellernes egne regler gælder (kun medarbejdere). fault = seneste åbne fejl.
create or replace view public.gear_qr_v with (security_invoker = true) as
  with g as (
    select g.*, t.name as type_name,
           case when t.name is null or lower(t.name) in ('sæt', 'box', 'tablet-box') or strpos(lower(g.name), lower(t.name)) > 0
                then btrim(g.name) else t.name || ' ' || btrim(g.name) end as label
    from public.gear g left join public.geartypes t on t.id = g.geartype_id
  ), u as (
    select g.qr_code, 'gear'::text as kind, g.id as item_id, g.id as gear_id, g.label, g.type_name, g.activity_slug as act,
           g.location, g.color_code, g.image_url, coalesce(g.out_of_service, false) as oos, g.out_of_service_reason as why,
           g.crew_note as note,
           (select count(*)::int from public.gear_set_assignments s where s.set_gear_id = g.id and s.assigned_gear_id is not null) as parts
    from g
    union all
    select b.qr_code, 'box', b.id, b.gear_id, g.label || ' · ' || b.name, 'Boks', g.activity_slug,
           g.location, g.color_code, null, coalesce(b.out_of_service, false), b.out_of_service_reason, null, 0
    from public.gear_boxes b join g on g.id = b.gear_id
    union all
    select t.qr_code, 'tablet', t.id, null, 'Tablet ' || t.number, 'Tablet', 'Tablet',
           t.placering, t.color, null, false, null, null, 0
    from public.tablets t
    union all
    select p.qr_code, 'pallet', p.id, null, p.nr || coalesce(' · ' || nullif(btrim(p.name), ''), ''), p.slags, 'Lager',
           replace(p.warehouse, 'Lager ', ''), null, null, false, null, null, 0
    from (select x.qr_code, x.id, x.warehouse::text, case when x.type = 'box' then 'Box' else 'Palle' end as slags,
                 case when x.type = 'box' then 'Box ' || ltrim(substr(x.pallet_id, 2), '0') else 'Palle ' || x.pallet_id end as nr,
                 case when upper(x.name) = 'BOX ' || ltrim(substr(x.pallet_id, 2), '0') then null else x.name::text end as name
          from public.pallets x where coalesce(x.status, '') <> 'archived') p
    union all
    select e.qr_code, 'item', e.id, null, btrim(e.name), 'Enhed', 'Lager',
           replace(e.warehouse, 'Lager ', ''), null, e.image_url, false, null, null, 0
    from public.warehouse_items e
    union all
    select r.qr_code || '-' || l || '-' || p, 'slot', r.id, null, 'Reol ' || r.name || ' · Række ' || l || ' · Palle ' || p, 'Reolplads', 'Lager',
           replace(r.warehouse, 'Lager ', ''), r.color, null, false, null, null, 0
    from public.warehouse_racks r, generate_series(1, r.levels) l, generate_series(1, r.positions) p
  )
  select u.qr_code, u.kind, u.item_id, u.gear_id, u.label, u.type_name,
         a.id as activity_id, coalesce(a.name, initcap(u.act)) as activity_name, u.location, u.color_code, u.image_url,
         u.oos or coalesce(f.put_aside, false) as out_of_service,
         coalesce(u.why, case when f.put_aside then f.txt end) as out_of_service_reason,
         u.note, u.parts, f.fault
  from u
  left join public.activities a on a.id = u.act
  left join lateral (
    select i.put_aside, coalesce(i.description, i.title) as txt,
           jsonb_build_object('id', i.id, 'text', coalesce(i.description, i.title), 'at', i.reported_at, 'by', i.reporter_name,
             'put_aside', i.put_aside,
             'video', (select m.url from public.gear_issue_attachments m where m.issue_id = i.id order by m.created_at limit 1)) as fault
    from public.gear_issues i
    where i.qr_code = u.qr_code and i.status is distinct from 'resolved'
    order by i.reported_at desc nulls last limit 1) f on true;

-- 4) TEST KUN PÅ SJÆLLAND ----------------------------------------------------------------------
-- Når Jylland skal med: ret linjen herunder til array['ost','vest'] og kør kun denne funktion.
create or replace function public.gear_scan_regions()
returns text[] language sql immutable set search_path to '' as $$ select array['ost'] $$;

-- Lageret opgaven køres fra: EventDays km-depot, ellers postnr. i adressen (under 5000 = øst)
create or replace function public.job_region(p_job uuid)
returns text language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select coalesce(
    (select o.km_depot from ef_offers o
      where o.taskmaster_job_id = p_job and o.retired is not true and o.km_depot in ('ost', 'vest')
      order by o.updated_at desc nulls last limit 1),
    (select case when m.nr::int < 5000 then 'ost' else 'vest' end
       from task_jobs t, lateral (select (regexp_match(t.location_address, '(\d{4})\s+[[:alpha:]]'))[1] as nr) m
      where t.id = p_job and m.nr is not null))
$$;

-- 5) DAGENS OPGAVE ------------------------------------------------------------------------------
-- Alt til instruktørens tre lister i ét kald (MY, CHECK). Crew kun egne opgaver; {"on": false} = ikke med i testen.
create or replace function public.job_flow(p_job uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public', 'pg_temp' as $$
declare j record; r text;
begin
  if not (coalesce(is_office_staff(), false) or p_job in (select my_sso_job_ids())) then return null; end if;
  select t.opgave_id, t.event_date, t.activities into j from task_jobs t where t.id = p_job;
  if not found then return null; end if;
  r := job_region(p_job);
  if r is null or not r = any (gear_scan_regions()) then return jsonb_build_object('on', false, 'region', r); end if;
  return (
    with want as ( -- gear valgt på opgaven; et anlæg (TeamLazer) deles op i sine dele, så hver del scannes
      select coalesce(s.assigned_gear_id, a.gear_id) as gid, min(btrim(g.name)) as set_name, min(s.set_gear_id::text) as set_id
      from job_gear_assignments a
      left join gear_set_assignments s on s.set_gear_id = a.gear_id and s.assigned_gear_id is not null
      left join gear g on g.id = s.set_gear_id
      where a.job_id = p_job and a.gear_id is not null
      group by 1
    )
    select jsonb_build_object('on', true, 'region', r, 'event_id', j.opgave_id, 'date', j.event_date,
      'units', coalesce((
        select jsonb_agg(to_jsonb(v) || jsonb_build_object('wanted', w.gid is not null, 'set_name', w.set_name, 'set_id', w.set_id))
        from gear_qr_v v left join want w on w.gid = v.item_id and v.kind = 'gear'
        where w.gid is not null or v.qr_code in (select x.qr_code from job_gear_scans x where x.job_id = p_job)), '[]'::jsonb),
      'scans', coalesce((
        select jsonb_agg(jsonb_build_object('phase', x.phase, 'qr_code', x.qr_code, 'gear_id', x.gear_id, 'label', x.label, 'ok', x.ok,
                 'by', x.scanned_by, 'at', x.scanned_at) order by x.scanned_at desc)
        from job_gear_scans x where x.job_id = p_job), '[]'::jsonb),
      'packing', coalesce((
        select jsonb_agg(jsonb_build_object('id', p.id, 'text', p.item_name, 'qty', p.quantity, 'unit', p.unit, 'activity', p.activity_id,
                 'checked', coalesce(p.checked, false), 'marks', p.marks) order by p.created_at, p.id)
        from job_packing_items p where p.job_id = p_job), '[]'::jsonb),
      'lists', coalesce((
        select jsonb_agg(jsonb_build_object('id', l.id, 'kind', l.kind, 'source_name', l.source_name, 'items', l.items, 'checked', l.checked))
        from job_checklists l where l.job_id = p_job), '[]'::jsonb),
      'tags', coalesce((
        select jsonb_agg(jsonb_build_object('code', g.code, 'key', g.key)) from check_item_tags g
        where g.activity in (select lower(regexp_replace(a.name, '[^A-Za-z0-9]', '', 'g')) from activities a where a.id = any (j.activities))), '[]'::jsonb),
      'faults', coalesce((
        select jsonb_agg(jsonb_build_object('id', i.id, 'qr_code', i.qr_code, 'label', i.title, 'text', coalesce(i.description, i.title), 'by', i.reporter_name,
                 'at', i.reported_at, 'phase', i.phase, 'put_aside', i.put_aside, 'resolved', i.status = 'resolved',
                 'video', (select m.url from gear_issue_attachments m where m.issue_id = i.id order by (m.name = 'video') desc, m.created_at limit 1)) order by i.reported_at)
        from gear_issues i where i.job_id = p_job and i.qr_code is not null), '[]'::jsonb),
      'done', coalesce((
        select jsonb_object_agg(d.phase, jsonb_build_object('at', d.done_at, 'by', d.done_by, 'missing', d.missing))
        from job_flow_done d where d.job_id = p_job), '{}'::jsonb)));
end $$;

-- Scan ét stykke gear. Ukendt kode → {"found": false}. Samme kode igen → "already": true.
-- Gear, der ikke var valgt i EventDay, lægges på opgaven dér, så begge steder viser det samme.
create or replace function public.job_gear_scan(p_job uuid, p_phase text, p_code text, p_by text default null)
returns jsonb language plpgsql set search_path to '' as $$
declare v public.gear_qr_v; who text := nullif(left(btrim(coalesce(p_by, '')), 80), ''); had boolean;
begin
  select * into v from public.gear_qr_v where qr_code = upper(btrim(p_code)) and kind <> 'slot'; -- en reolplads kan ikke pakkes
  if not found then return jsonb_build_object('found', false); end if;
  select true into had from public.job_gear_scans s where s.job_id = p_job and s.phase = p_phase and s.qr_code = v.qr_code and s.ok;
  if had is null then
    insert into public.job_gear_scans (job_id, phase, qr_code, gear_id, label, scanned_by)
    values (p_job, p_phase, v.qr_code, v.gear_id, v.label, who)
    on conflict (job_id, phase, qr_code) do update
      set ok = true, issue_id = null, scanned_by = excluded.scanned_by, scanned_at = now();
    if p_phase = 'pack' and v.gear_id is not null and not exists (
         select 1 from public.job_gear_assignments a where a.job_id = p_job and (a.gear_id = v.gear_id
           or a.gear_id in (select s.set_gear_id from public.gear_set_assignments s where s.assigned_gear_id = v.gear_id))) then
      insert into public.job_gear_assignments (job_id, gear_id, quantity, notes)
      values (p_job, v.gear_id, 1, 'Scannet med ud' || coalesce(' af ' || who, ''));
    end if;
  end if;
  return jsonb_build_object('found', true, 'already', coalesce(had, false), 'label', v.label,
                            'out_of_service', v.out_of_service, 'reason', v.out_of_service_reason);
end $$;

-- Fortryd et scan (og gearet, hvis det kun kom på opgaven ved scanningen)
create or replace function public.job_gear_unscan(p_job uuid, p_phase text, p_code text)
returns void language sql set search_path to '' as $$
  delete from public.job_gear_assignments a using public.job_gear_scans s
   where p_phase = 'pack' and s.job_id = p_job and s.phase = 'pack' and s.qr_code = p_code
     and a.job_id = p_job and a.gear_id = s.gear_id and a.notes like 'Scannet med ud%';
  delete from public.job_gear_scans s where s.job_id = p_job and s.phase = p_phase and s.qr_code = p_code;
$$;

-- Kryds en pakkelinje af på et trin. Trinnet «pack» er det samme flueben som i EventDay.
create or replace function public.job_packing_mark(p_id uuid, p_phase text, p_on boolean, p_by text default null)
returns void language sql set search_path to '' as $$
  update public.job_packing_items
     set marks = case when p_on then marks || jsonb_build_object(p_phase, jsonb_build_object('at', now(), 'by', p_by)) else marks - p_phase end,
         checked = case when p_phase = 'pack' then p_on else checked end
   where id = p_id;
$$;

-- 6) FEJL PÅ GEAR -------------------------------------------------------------------------------
-- p: code, text, by, media [{url,type}], put_aside, haster, job, phase
-- → log under gearet + ude af drift, hvis det er lagt fra + den fælles liste «Fejl & mangler».
create or replace function public.gear_fault_report(p jsonb)
returns jsonb language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare
  v gear_qr_v; j record; v_issue uuid; v_fm uuid;
  v_text  text := coalesce(nullif(left(btrim(coalesce(p->>'text', '')), 1000), ''), 'Se videoen');
  v_by    text := nullif(left(btrim(coalesce(p->>'by', '')), 80), '');
  v_aside boolean := coalesce((p->>'put_aside')::boolean, false);
  v_job   uuid := nullif(p->>'job', '')::uuid;
  v_media jsonb;
begin
  if not coalesce(is_staff(), false) then raise exception 'not_allowed'; end if;
  select * into v from gear_qr_v where qr_code = upper(btrim(p->>'code'));
  if not found then return jsonb_build_object('found', false); end if;
  -- Kun filer fra vores egen mappe
  select coalesce(jsonb_agg(m), '[]'::jsonb) into v_media
    from jsonb_array_elements(coalesce(p->'media', '[]'::jsonb)) m
   where m->>'url' like 'https://ilbjytyukicbssqftmma.supabase.co/storage/v1/object/public/fejl-media/%';
  if v_text = 'Se videoen' and v_media = '[]'::jsonb then raise exception 'missing_description'; end if;
  select t.opgave_id, t.event_date, t.client_name into j from task_jobs t where t.id = v_job;

  begin -- den fælles liste (opgave til Maria + mail). Fejler den, gemmes fejlen alligevel på gearet.
    v_fm := (fm_submit(jsonb_build_object('reporter_name', v_by, 'activity_id', v.activity_id, 'activity_name', v.activity_name,
      'component', left(v.label, 71) || ' [' || v.qr_code || ']', 'description', v_text, 'media', v_media,
      'haster', coalesce((p->>'haster')::boolean, false), 'job_label', 'Event-ID ' || lpad(j.opgave_id::text, 4, '0'),
      'customer_name', j.client_name, 'job_date', j.event_date::date)) ->> 'id')::uuid;
  exception when others then v_fm := null;
  end;

  insert into gear_issues (gear_id, qr_code, title, description, status, priority, reported_at, reporter_name, job_id, phase, put_aside, fm_id)
  values (v.gear_id, v.qr_code, v.label, v_text, 'open', case when (p->>'haster')::boolean then 'high' else 'medium' end,
          now(), v_by, v_job, p->>'phase', v_aside, v_fm)
  returning id into v_issue;
  insert into gear_issue_attachments (issue_id, url, name)
  select v_issue, m->>'url', coalesce(m->>'type', 'image') from jsonb_array_elements(v_media) m;

  if v_aside then
    if v.kind = 'gear' then update gear set out_of_service = true, out_of_service_reason = v_text where id = v.item_id;
    elsif v.kind = 'box' then update gear_boxes set out_of_service = true, out_of_service_reason = v_text where id = v.item_id;
    end if;
    if v_job is not null and p->>'phase' is not null then
      insert into job_gear_scans (job_id, phase, qr_code, gear_id, label, scanned_by, ok, issue_id)
      values (v_job, p->>'phase', v.qr_code, v.gear_id, v.label, v_by, false, v_issue)
      on conflict (job_id, phase, qr_code) do update
        set ok = false, issue_id = excluded.issue_id, scanned_by = excluded.scanned_by, scanned_at = now();
    end if;
  end if;
  return jsonb_build_object('found', true, 'id', v_issue, 'shared', v_fm is not null);
end $$;

-- Løst ét sted = løst alle steder: fejl-loggen ↔ «Fejl & mangler»/TODO ↔ gearet i drift igen
create or replace function public.gear_fault_sync()
returns trigger language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
begin
  if tg_table_name = 'gear_issues' then
    if new.status = 'resolved' and old.status is distinct from 'resolved' then
      update fejl_mangler set status = 'loest', resolved_at = now() where id = new.fm_id and status <> 'loest';
      if new.put_aside and not exists (select 1 from gear_issues i where i.qr_code = new.qr_code and i.put_aside and i.status is distinct from 'resolved') then
        update gear set out_of_service = false, out_of_service_reason = null where qr_code = new.qr_code and out_of_service;
        update gear_boxes set out_of_service = false, out_of_service_reason = null where qr_code = new.qr_code and out_of_service;
      end if;
    end if;
  elsif tg_table_name = 'fejl_mangler' then
    if new.status = 'loest' and old.status is distinct from 'loest' then
      update gear_issues set status = 'resolved', resolved_at = now() where fm_id = new.id and status is distinct from 'resolved';
    end if;
  elsif old.out_of_service and not coalesce(new.out_of_service, false) then -- gear / gear_boxes sat i drift
    update gear_issues set status = 'resolved', resolved_at = now()
     where qr_code = new.qr_code and put_aside and status is distinct from 'resolved';
  end if;
  return null;
end $$;

drop trigger if exists gear_fault_sync on public.gear_issues;
create trigger gear_fault_sync after update of status on public.gear_issues for each row execute function public.gear_fault_sync();
drop trigger if exists gear_fault_sync on public.fejl_mangler;
create trigger gear_fault_sync after update of status on public.fejl_mangler for each row execute function public.gear_fault_sync();
drop trigger if exists gear_fault_sync on public.gear;
create trigger gear_fault_sync after update of out_of_service on public.gear for each row execute function public.gear_fault_sync();
drop trigger if exists gear_fault_sync on public.gear_boxes;
create trigger gear_fault_sync after update of out_of_service on public.gear_boxes for each row execute function public.gear_fault_sync();

-- Loggen under gearet: alle fejl med video + hvilke opgaver det har været på (scannet eller valgt i EventDay)
create or replace function public.gear_log(p_code text)
returns jsonb language plpgsql stable security definer set search_path to 'public', 'pg_temp' as $$
declare v gear_qr_v;
begin
  if not coalesce(is_staff(), false) then return null; end if;
  select * into v from gear_qr_v where qr_code = upper(btrim(p_code));
  if not found then return null; end if;
  return jsonb_build_object(
    'faults', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'text', coalesce(i.description, i.title), 'at', coalesce(i.reported_at, i.created_at),
               'by', i.reporter_name, 'status', i.status, 'put_aside', i.put_aside, 'resolved_at', i.resolved_at, 'note', i.resolution_note,
               'event_id', t.opgave_id,
               'media', coalesce((select jsonb_agg(jsonb_build_object('url', m.url, 'type', m.name) order by m.created_at)
                                    from gear_issue_attachments m where m.issue_id = i.id), '[]'::jsonb))
             order by coalesce(i.reported_at, i.created_at) desc)
      from gear_issues i left join task_jobs t on t.id = i.job_id
      where i.qr_code = v.qr_code or (i.qr_code is null and v.kind = 'gear' and i.gear_id = v.item_id)), '[]'::jsonb),
    'uses', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.date desc) from (
        select t.id as job_id, t.opgave_id as event_id, t.event_date::date as date, t.location_city as city,
               case when is_office_staff() then t.client_name end as customer,
               s.out_at, s.out_by, s.home_at, s.home_by, coalesce(s.faulty, false) as faulty
        from task_jobs t
        left join (select g.job_id, min(g.scanned_at) filter (where g.phase = 'pack') as out_at, min(g.scanned_by) filter (where g.phase = 'pack') as out_by,
                          min(g.scanned_at) filter (where g.phase = 'unpack') as home_at, min(g.scanned_by) filter (where g.phase = 'unpack') as home_by,
                          bool_or(not g.ok) as faulty
                     from job_gear_scans g where g.qr_code = v.qr_code group by 1) s on s.job_id = t.id
        where t.event_date::date <= (now() at time zone 'Europe/Copenhagen')::date
          and (s.job_id is not null or (v.kind = 'gear' and exists (
                select 1 from job_gear_assignments a where a.job_id = t.id and (a.gear_id = v.item_id
                  or a.gear_id in (select q.set_gear_id from gear_set_assignments q where q.assigned_gear_id = v.item_id)))))
        order by t.event_date desc limit 100) x), '[]'::jsonb));
end $$;

-- 7) MORGENBRIEFEN (Thomas og Maria): gear med åbne fejl, video først -----------------------------
create or replace function public.gear_briefing_faults()
returns table (label text, qr_code text, activity text, location text, fault text, reported_by text, reported_at timestamptz,
               days_open int, put_aside boolean, event_id int, customer text, video_link text, gear_link text)
language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select v.label, v.qr_code, v.activity_name, v.location, coalesce(i.description, i.title), i.reporter_name, i.reported_at,
         ((now() at time zone 'Europe/Copenhagen')::date - (i.reported_at at time zone 'Europe/Copenhagen')::date)::int,
         i.put_aside, t.opgave_id::int, t.client_name,
         (select m.url from gear_issue_attachments m where m.issue_id = i.id order by (m.name = 'video') desc, m.created_at limit 1),
         'https://gear.eventday.dk/q/' || v.qr_code || '?vis=log'
  from gear_issues i join gear_qr_v v on v.qr_code = i.qr_code left join task_jobs t on t.id = i.job_id
  where i.status is distinct from 'resolved'
  order by i.put_aside desc, i.reported_at;
$$;
revoke all on function public.gear_briefing_faults() from public, anon, authenticated;

notify pgrst, 'reload schema';
