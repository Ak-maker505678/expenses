-- =====================================================================
--  Event Expenses — database setup for Supabase
--
--  1. Put YOUR email address on the line marked "CHANGE THIS" below.
--     You become the owner: you manage the team and act as Finance.
--  2. In Supabase, open SQL Editor > New query, paste this whole file
--     and click Run.
--
--  Safe to run again later (for example after an update): it keeps
--  your data and only refreshes the rules and functions.
--
--  Approval flow (expense policy, section 9):
--    employee submits  ->  functional head of their department reviews
--    ->  Finance checks  ->  Management approves (only above Rs 15,000,
--    over a policy cap, gifts or "other")  ->  Finance pays.
--  Nobody can act on their own claim, and the Finance checker and the
--  Management approver must be different people from earlier steps.
-- =====================================================================

select set_config('setup.owner', lower(trim(
  'you@example.com'   -- <<< CHANGE THIS to the email you will sign in with
)), false);

do $$
begin
  if current_setting('setup.owner') in ('you@example.com', '') or position('@' in current_setting('setup.owner')) = 0 then
    raise exception 'Put your own email address on the line marked CHANGE THIS (near the top), then click Run again.';
  end if;
end $$;

-- Helper checks live in a private schema that the website's API can't call directly.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------
--  Tables
-- ---------------------------------------------------------------------
create table if not exists public.members (
  email     text primary key check (email = lower(email) and position('@' in email) > 1),
  name      text not null default '' check (length(name) <= 60),
  role      text not null default 'member' check (role in ('owner', 'finance', 'member')),
  added_at  timestamptz not null default now()
);
alter table public.members add column if not exists dept          text not null default '';
alter table public.members add column if not exists grade         text not null default '';
alter table public.members add column if not exists emp_id        text not null default '';
alter table public.members add column if not exists approver      boolean not null default false;
alter table public.members add column if not exists policy_ack_at timestamptz;
alter table public.members drop constraint if exists members_grade_check;
alter table public.members add constraint members_grade_check check (grade in ('', 'mgmt', 'head', 'exec', 'ops'));
alter table public.members drop constraint if exists members_extra_check;
alter table public.members add constraint members_extra_check check (length(dept) <= 80 and length(emp_id) <= 40);

create table if not exists public.departments (
  name       text primary key check (length(name) between 1 and 80),
  head_email text references public.members(email) on update cascade on delete set null,
  alt_email  text references public.members(email) on update cascade on delete set null,
  sort       int not null default 0
);
insert into public.departments (name, sort) values
  ('Retail and Retail Operations', 1),
  ('Marketing and Social Media', 2),
  ('Management and Founder''s Office', 3),
  ('Events, Weddings and Event Production', 4),
  ('Florists and Floral Operations', 5),
  ('Drivers, Logistics and Dispatch', 6),
  ('Finance and Accounts', 7),
  ('Purchase and Administration', 8),
  ('Customer Service and Order Management', 9)
on conflict (name) do nothing;

-- Shared settings readable by team members only (for example the policy text).
create table if not exists public.app_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.events (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) between 1 and 120),
  client      text not null default '' check (length(client) <= 120),
  code        text not null default '' check (length(code) <= 60),
  event_date  date,
  budget      numeric(14,2) not null default 0 check (budget >= 0),
  head_email  text references public.members(email) on update cascade on delete set null,
  open        boolean not null default true,
  created_at  timestamptz not null default now(),
  created_by  text not null default ''
);

create table if not exists public.claims (
  id          uuid primary key default gen_random_uuid(),
  ref         text not null unique,
  by_email    text not null,
  event_id    uuid references public.events(id),
  descr       text not null check (length(trim(descr)) between 1 and 200),
  amount      numeric(14,2) not null check (amount > 0 and amount < 100000000),
  bill_date   date not null,
  category    text not null default 'other' check (length(category) <= 60),
  mode        text not null default '' check (length(mode) <= 40),
  inv         text not null default '' check (length(inv) <= 80),
  note        text not null default '' check (length(note) <= 600),
  nobill      boolean not null default false,
  files       jsonb not null default '[]'::jsonb,
  status      text not null,
  back        text not null default '',
  back_at     text not null default '',
  paid_ref    text not null default '',
  paid_on     date,
  hist        jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.claims alter column event_id drop not null;
alter table public.claims add column if not exists location         text not null default '';
alter table public.claims add column if not exists cost_centre      text not null default '';
alter table public.claims add column if not exists date_from        date;
alter table public.claims add column if not exists date_to          date;
alter table public.claims add column if not exists km               numeric(10,1);
alter table public.claims add column if not exists route_from       text not null default '';
alter table public.claims add column if not exists route_to         text not null default '';
alter table public.claims add column if not exists meal             text not null default '';
alter table public.claims add column if not exists attendees        text not null default '';
alter table public.claims add column if not exists preapproval      text not null default '';
alter table public.claims add column if not exists exception        boolean not null default false;
alter table public.claims add column if not exists exception_reason text not null default '';
alter table public.claims add column if not exists cap_amount       numeric(14,2);
alter table public.claims add column if not exists late_reason      text not null default '';
alter table public.claims add column if not exists dept             text not null default '';
alter table public.claims add column if not exists grade            text not null default '';
alter table public.claims add column if not exists needs_mgmt       boolean not null default false;
alter table public.claims add column if not exists rev_kind         text not null default '';
alter table public.claims add column if not exists reviewed_by      text not null default '';
alter table public.claims add column if not exists checked_by       text not null default '';
alter table public.claims add column if not exists mgmt_by          text not null default '';
alter table public.claims drop constraint if exists claims_status_check;
alter table public.claims add constraint claims_status_check
  check (status in ('pending_head', 'pending_finance', 'pending_mgmt', 'approved', 'paid', 'rejected', 'declined', 'withdrawn'));
alter table public.claims drop constraint if exists claims_text_check;
alter table public.claims add constraint claims_text_check check (
  length(location) <= 120 and length(cost_centre) <= 60 and length(route_from) <= 120 and length(route_to) <= 120 and
  length(meal) <= 20 and length(attendees) <= 400 and length(preapproval) <= 300 and length(exception_reason) <= 400 and
  length(late_reason) <= 300 and length(dept) <= 80);
create index if not exists claims_by_email_idx on public.claims (by_email);
create index if not exists claims_event_idx    on public.claims (event_id);
create index if not exists claims_status_idx   on public.claims (status);
create index if not exists claims_dept_idx     on public.claims (dept);

-- ---------------------------------------------------------------------
--  Who is asking? (used by the security rules below)
-- ---------------------------------------------------------------------
create or replace function private.my_email() returns text
language sql stable set search_path = public as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

create or replace function private.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.members where email = private.my_email()
$$;

create or replace function private.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select private.my_role() is not null
$$;

create or replace function private.is_fin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(private.my_role() in ('owner', 'finance'), false)
$$;

create or replace function private.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(private.my_role() = 'owner', false)
$$;

create or replace function private.is_approver() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select approver from public.members where email = private.my_email()), false)
$$;

create or replace function private.heads_dept(d text) returns boolean
language sql stable security definer set search_path = public as $$
  select private.my_email() <> '' and exists (
    select 1 from public.departments x where x.name = d and private.my_email() in (coalesce(x.head_email, ''), coalesce(x.alt_email, '')))
$$;

-- 'head' when the claim goes to the department's functional head (or alternate);
-- 'mgmt' when the department has no head, or the claimant is its head or alternate.
create or replace function private.review_path(c public.claims) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when d.head_email is not null and c.by_email not in (coalesce(d.head_email, ''), coalesce(d.alt_email, ''))
                then 'head' else 'mgmt' end
    from public.departments d where d.name = c.dept), 'mgmt')
$$;

create or replace function private.can_see_claim(by_email text, dept text) returns boolean
language sql stable security definer set search_path = public as $$
  select by_email = private.my_email() or private.is_fin() or private.is_approver() or private.heads_dept(dept)
$$;

create or replace function private.can_see_file(path text) returns boolean
language sql stable security definer set search_path = public as $$
  select private.is_fin() or private.is_approver() or exists (
    select 1 from public.claims c
    where c.files @> jsonb_build_array(jsonb_build_object('path', path)) and private.heads_dept(c.dept))
$$;

-- Which step (if any) the signed-in person may act on: 'head', 'finance' or 'mgmt'.
create or replace function private.my_step(c public.claims) returns text
language plpgsql stable security definer set search_path = public as $$
declare me text := private.my_email();
begin
  if me = '' or me = c.by_email or not private.is_member() then return null; end if;
  if c.status = 'pending_head' then
    if private.review_path(c) = 'head' then
      if exists (select 1 from public.departments d where d.name = c.dept and me in (coalesce(d.head_email, ''), coalesce(d.alt_email, ''))) then return 'head'; end if;
    elsif private.is_approver() then return 'head';
    end if;
  elsif c.status = 'pending_finance' then
    if private.is_fin() and me <> c.reviewed_by then return 'finance'; end if;
  elsif c.status = 'pending_mgmt' then
    if private.is_approver() and me not in (c.reviewed_by, c.checked_by) then return 'mgmt'; end if;
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------------
--  Security rules (row-level security)
-- ---------------------------------------------------------------------
alter table public.members      enable row level security;
alter table public.departments  enable row level security;
alter table public.app_settings enable row level security;
alter table public.events       enable row level security;
alter table public.claims       enable row level security;

revoke all on public.members, public.departments, public.app_settings, public.events, public.claims from anon;
grant select, insert, update, delete on public.members to authenticated;
grant select, update on public.departments to authenticated;
revoke insert, delete on public.departments from authenticated;
grant select on public.app_settings to authenticated;
revoke insert, update, delete on public.app_settings from authenticated;
grant select, insert, update on public.events to authenticated;
grant select on public.claims to authenticated;
revoke insert, update, delete on public.claims from authenticated;

drop policy if exists members_read   on public.members;
drop policy if exists members_add    on public.members;
drop policy if exists members_change on public.members;
drop policy if exists members_remove on public.members;
create policy members_read   on public.members for select to authenticated using (private.is_member());
create policy members_add    on public.members for insert to authenticated with check (private.is_owner() and role <> 'owner');
create policy members_change on public.members for update to authenticated
  using (private.is_owner())
  with check (private.is_owner() and (email = private.my_email()) = (role = 'owner'));
create policy members_remove on public.members for delete to authenticated using (private.is_owner() and email <> private.my_email());

drop policy if exists departments_read   on public.departments;
drop policy if exists departments_change on public.departments;
create policy departments_read   on public.departments for select to authenticated using (private.is_member());
create policy departments_change on public.departments for update to authenticated using (private.is_owner()) with check (private.is_owner());

drop policy if exists settings_read on public.app_settings;
create policy settings_read on public.app_settings for select to authenticated using (private.is_member());

drop policy if exists events_read   on public.events;
drop policy if exists events_add    on public.events;
drop policy if exists events_change on public.events;
create policy events_read   on public.events for select to authenticated using (private.is_member());
create policy events_add    on public.events for insert to authenticated with check (private.is_fin());
create policy events_change on public.events for update to authenticated using (private.is_fin()) with check (private.is_fin());

drop policy if exists claims_read on public.claims;
create policy claims_read on public.claims for select to authenticated using (private.can_see_claim(by_email, dept));
-- Claims are never written directly: only through the functions below,
-- which check every step of the approval flow.

-- ---------------------------------------------------------------------
--  Policy rules: categories and caps (1 Magnolia Lane expense policy)
-- ---------------------------------------------------------------------
create or replace function private.cats() returns text[]
language sql immutable set search_path = '' as $$
  select array['travel_air', 'travel_rail', 'travel_bus', 'hotel', 'meal', 'client_meal',
               'local_public', 'local_cab', 'local_auto', 'transfer', 'mileage_2w', 'mileage_car', 'parking', 'interloc',
               'flowers', 'logistics', 'porterage', 'venue_transport', 'hospitality', 'emergency', 'gifts',
               'communication', 'other']
$$;

-- Maximum claim per ticket, per night (hotel) or per meal, by grade. NULL = actual amount, no cap.
create or replace function private.cap_for(cat text, grade text, meal text) returns numeric
language sql immutable set search_path = '' as $$
  select case cat
    when 'travel_air'  then case grade when 'ops' then 5000 else 7500 end
    when 'travel_rail' then case grade when 'mgmt' then 3500 when 'head' then 3000 else 1800 end
    when 'hotel'       then case grade when 'mgmt' then 10000 when 'head' then 7500 when 'exec' then 4000 else 2000 end
    when 'meal' then case meal
      when 'breakfast' then case grade when 'mgmt' then 500 when 'head' then 200 when 'exec' then 150 else 100 end
      when 'lunch'     then case grade when 'mgmt' then 750 when 'head' then 500 when 'exec' then 250 else 150 end
      when 'dinner'    then case grade when 'mgmt' then 750 when 'head' then 500 when 'exec' then 250 else 150 end
      when 'day'       then case grade when 'mgmt' then 2000 when 'head' then 1200 when 'exec' then 650 else 400 end
    end
  end::numeric
$$;

create or replace function private._now_ms() returns bigint
language sql stable set search_path = public as $$ select (extract(epoch from now()) * 1000)::bigint $$;

create or replace function private._h(a text, n text default '') returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_array(jsonb_build_object('a', a, 'by', private.my_email(), 'at', private._now_ms(), 'n', coalesce(n, '')))
$$;

create or replace function private._money(n numeric) returns text
language sql immutable set search_path = '' as $$
  select 'Rs ' || case when n >= 100000 then to_char(trunc(n / 100000), 'FM999999') || ',' || to_char(trunc(mod(n, 100000) / 1000), 'FM00') || ',' || to_char(mod(n, 1000), 'FM000')
                       when n >= 1000 then to_char(trunc(n / 1000), 'FM99') || ',' || to_char(mod(n, 1000), 'FM000')
                       else to_char(n, 'FM990') end
$$;

create or replace function private._check_files(f jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare x jsonb; uid text := coalesce(auth.uid()::text, ''); out jsonb := '[]'::jsonb; p text;
begin
  if f is null or jsonb_typeof(f) <> 'array' then return '[]'::jsonb; end if;
  if jsonb_array_length(f) > 10 then raise exception 'Attach at most 10 bills to one claim.'; end if;
  for x in select * from jsonb_array_elements(f) loop
    p := x ->> 'path';
    if uid = '' or p is null or p not like uid || '/%' or p like '%..%' then
      raise exception 'A bill could not be attached. Upload it again.';
    end if;
    out := out || jsonb_build_array(jsonb_build_object(
      'path', p, 'type', left(coalesce(x ->> 'type', ''), 60), 'name', left(coalesce(x ->> 'name', ''), 120)));
  end loop;
  return out;
end $$;

-- Builds a checked claim (not saved) from what the website sends, applying the policy.
create or replace function private._build(p jsonb, allow_closed uuid default null) returns public.claims
language plpgsql stable security definer set search_path = public as $$
declare
  m public.members; c public.claims; ev public.events; f jsonb; cap numeric; nights int;
  cat text := coalesce(p ->> 'category', '');
  today date := (now() at time zone 'Asia/Kolkata')::date;
  t text;
begin
  select * into m from public.members where email = private.my_email();
  if not found then raise exception 'You are not on this tracker''s team yet. Ask the owner to add you.'; end if;
  if m.dept = '' or m.grade = '' then raise exception 'Your department and grade aren''t set yet. Ask the tracker''s owner to set them on the Team tab.'; end if;
  if m.policy_ack_at is null and exists (select 1 from public.app_settings where key = 'policy') then
    raise exception 'Please read and accept the expense policy first.';
  end if;
  if not (cat = any (private.cats())) then raise exception 'Choose an expense category.'; end if;

  c.by_email := m.email; c.dept := m.dept; c.grade := m.grade; c.category := cat;

  t := nullif(p ->> 'event_id', '');
  if t is not null then
    select * into ev from public.events where id = t::uuid;
    if not found then raise exception 'Choose the event or project this belongs to.'; end if;
    if not ev.open and ev.id is distinct from allow_closed then raise exception 'That event is closed. Choose another one.'; end if;
    c.event_id := ev.id;
  elsif cat in ('flowers', 'logistics', 'venue_transport') then
    raise exception 'Choose the event or project this expense belongs to (it must be within an approved budget).';
  end if;

  c.descr := left(trim(coalesce(p ->> 'descr', '')), 200);
  if c.descr = '' then raise exception 'Add the business purpose.'; end if;
  c.bill_date := nullif(p ->> 'bill_date', '')::date;
  if c.bill_date is null then raise exception 'Add the bill date.'; end if;
  if c.bill_date > today + 1 then raise exception 'The bill date can''t be in the future.'; end if;

  c.location := left(trim(coalesce(p ->> 'location', '')), 120);
  c.cost_centre := left(trim(coalesce(p ->> 'cost_centre', '')), 60);
  c.mode := left(coalesce(p ->> 'mode', ''), 40);
  c.inv := left(trim(coalesce(p ->> 'inv', '')), 80);
  c.note := left(trim(coalesce(p ->> 'note', '')), 600);
  c.route_from := left(trim(coalesce(p ->> 'route_from', '')), 120);
  c.route_to := left(trim(coalesce(p ->> 'route_to', '')), 120);
  c.meal := left(coalesce(p ->> 'meal', ''), 20);
  c.attendees := left(trim(coalesce(p ->> 'attendees', '')), 400);
  c.preapproval := left(trim(coalesce(p ->> 'preapproval', '')), 300);
  c.exception_reason := left(trim(coalesce(p ->> 'exception_reason', '')), 400);
  c.late_reason := left(trim(coalesce(p ->> 'late_reason', '')), 300);
  c.date_from := nullif(p ->> 'date_from', '')::date;
  c.date_to := nullif(p ->> 'date_to', '')::date;

  if cat in ('travel_air', 'travel_rail', 'travel_bus', 'mileage_2w', 'mileage_car', 'interloc') and (c.route_from = '' or c.route_to = '') then
    raise exception 'Add where the journey started and where it ended.';
  end if;
  if cat in ('travel_air', 'travel_rail', 'travel_bus', 'hotel', 'meal', 'client_meal', 'mileage_2w', 'mileage_car') and c.location = '' then
    raise exception 'Add the location (city, store or venue).';
  end if;
  if cat = 'hotel' then
    if c.date_from is null or c.date_to is null or c.date_to <= c.date_from then raise exception 'Add the check-in and check-out dates.'; end if;
    nights := c.date_to - c.date_from;
    if nights > 60 then raise exception 'A hotel claim can cover at most 60 nights.'; end if;
  else
    c.date_to := null;
  end if;
  if cat = 'meal' and c.meal not in ('breakfast', 'lunch', 'dinner', 'day') then raise exception 'Choose which meal this was.'; end if;
  if cat <> 'meal' then c.meal := ''; end if;
  if cat in ('client_meal', 'hospitality') and c.attendees = '' then raise exception 'List who attended (clients and colleagues).'; end if;

  if cat in ('mileage_2w', 'mileage_car') then
    c.km := round(coalesce(nullif(p ->> 'km', '')::numeric, 0), 1);
    if c.km <= 0 or c.km > 5000 then raise exception 'Enter the kilometres travelled.'; end if;
    c.amount := round(c.km * case cat when 'mileage_2w' then 4 else 10 end, 2);
  else
    c.km := null;
    c.amount := round(coalesce(nullif(p ->> 'amount', '')::numeric, 0), 2);
  end if;
  if c.amount <= 0 then raise exception 'Enter the amount in rupees.'; end if;

  cap := private.cap_for(cat, m.grade, c.meal);
  if cap is not null and cat = 'hotel' then cap := cap * nights; end if;
  c.cap_amount := cap;
  c.exception := cap is not null and c.amount > cap;
  if c.exception and c.exception_reason = '' then
    raise exception 'This is above the policy cap of % for your grade. Add an exception reason; the claim will also need Management approval.', private._money(cap);
  end if;
  if not c.exception then c.exception_reason := ''; end if;

  if (cat in ('client_meal', 'hospitality', 'emergency', 'gifts') or c.amount > 30000 or (cat = 'travel_air' and m.grade = 'ops'))
     and c.preapproval = '' then
    raise exception 'This needs approval in advance. Add who approved it and when.';
  end if;

  if today - coalesce(c.date_to, c.bill_date) > 7 and c.late_reason = '' then
    raise exception 'This is more than 7 days after the expense. Add a reason for the late claim.';
  end if;

  f := private._check_files(p -> 'files');
  c.files := f;
  if jsonb_array_length(f) = 0 then
    if cat in ('mileage_2w', 'mileage_car') then null;
    elsif cat in ('local_public', 'local_auto', 'porterage', 'parking') then
      if c.note = '' then raise exception 'No bill? Add a note explaining the expense.'; end if;
    else
      raise exception 'Attach the bill or receipt. It''s required for this category.';
    end if;
  end if;
  c.nobill := jsonb_array_length(f) = 0 and cat not in ('mileage_2w', 'mileage_car');
  c.needs_mgmt := c.amount > 15000 or c.exception or cat in ('gifts', 'other');
  return c;
end $$;

-- ---------------------------------------------------------------------
--  Actions the website can call
-- ---------------------------------------------------------------------
create or replace function public.submit_claim(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare c public.claims; new_id uuid; r text; tries int := 0;
begin
  c := private._build(p);
  loop
    r := 'EX-' || to_char(now() at time zone 'Asia/Kolkata', 'YYMM') || '-' ||
         upper(substr(md5(random()::text || clock_timestamp()::text), 1, 4));
    exit when not exists (select 1 from public.claims where ref = r);
    tries := tries + 1;
    if tries > 20 then raise exception 'Please try again.'; end if;
  end loop;
  insert into public.claims (ref, by_email, event_id, descr, amount, bill_date, category, mode, inv, note, nobill, files,
    status, hist, location, cost_centre, date_from, date_to, km, route_from, route_to, meal, attendees, preapproval,
    exception, exception_reason, cap_amount, late_reason, dept, grade, needs_mgmt)
  values (r, c.by_email, c.event_id, c.descr, c.amount, c.bill_date, c.category, c.mode, c.inv, c.note, c.nobill, c.files,
    'pending_head', private._h('submitted'), c.location, c.cost_centre, c.date_from, c.date_to, c.km, c.route_from, c.route_to,
    c.meal, c.attendees, c.preapproval, c.exception, c.exception_reason, c.cap_amount, c.late_reason, c.dept, c.grade, c.needs_mgmt)
  returning id into new_id;
  return new_id;
end $$;

create or replace function public.edit_claim(p_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare old public.claims; c public.claims; resub boolean;
begin
  select * into old from public.claims where id = p_id for update;
  if not found or old.by_email <> private.my_email() then raise exception 'You can only edit your own claims.'; end if;
  if old.status not in ('pending_head', 'rejected') then raise exception 'This claim has already moved on and can''t be edited.'; end if;
  c := private._build(p, old.event_id);
  resub := old.status = 'rejected';
  update public.claims set
    event_id = c.event_id, descr = c.descr, amount = c.amount, bill_date = c.bill_date, category = c.category, mode = c.mode,
    inv = c.inv, note = c.note, nobill = c.nobill, files = c.files, location = c.location, cost_centre = c.cost_centre,
    date_from = c.date_from, date_to = c.date_to, km = c.km, route_from = c.route_from, route_to = c.route_to, meal = c.meal,
    attendees = c.attendees, preapproval = c.preapproval, exception = c.exception, exception_reason = c.exception_reason,
    cap_amount = c.cap_amount, late_reason = c.late_reason, dept = c.dept, grade = c.grade, needs_mgmt = c.needs_mgmt,
    status = 'pending_head', rev_kind = '', reviewed_by = '', checked_by = '', mgmt_by = '',
    back = case when resub then '' else back end, back_at = case when resub then '' else back_at end,
    hist = hist || private._h(case when resub then 'resubmitted' else 'edited' end), updated_at = now()
  where id = p_id;
end $$;

create or replace function public.withdraw_claim(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.claims;
begin
  select * into c from public.claims where id = p_id for update;
  if not found or c.by_email <> private.my_email() then raise exception 'You can only withdraw your own claims.'; end if;
  if c.status not in ('pending_head', 'pending_finance', 'pending_mgmt', 'rejected') then raise exception 'This claim can''t be withdrawn any more.'; end if;
  update public.claims set status = 'withdrawn', hist = hist || private._h('withdrawn'), updated_at = now() where id = p_id;
end $$;

create or replace function public.approve_claim(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare me text := private.my_email(); c public.claims; step text; nxt text;
begin
  select * into c from public.claims where id = p_id for update;
  if not found then raise exception 'Claim not found.'; end if;
  step := private.my_step(c);
  if step = 'head' then
    update public.claims set status = 'pending_finance', rev_kind = private.review_path(c), reviewed_by = me,
      hist = hist || private._h('head_ok'), updated_at = now() where id = p_id;
    return 'pending_finance';
  elsif step = 'finance' then
    nxt := case when c.needs_mgmt and c.rev_kind <> 'mgmt' then 'pending_mgmt' else 'approved' end;
    update public.claims set status = nxt, checked_by = me, hist = hist || private._h('fin_ok'), updated_at = now() where id = p_id;
    return nxt;
  elsif step = 'mgmt' then
    update public.claims set status = 'approved', mgmt_by = me, hist = hist || private._h('mgmt_ok'), updated_at = now() where id = p_id;
    return 'approved';
  end if;
  raise exception 'This claim has already moved on, or it isn''t yours to approve. Nobody can approve their own claim or approve it twice.';
end $$;

create or replace function public.send_back(p_id uuid, reason text) returns void
language plpgsql security definer set search_path = public as $$
declare c public.claims; step text;
begin
  if length(trim(coalesce(reason, ''))) = 0 then raise exception 'Add a short reason so they know what to fix.'; end if;
  select * into c from public.claims where id = p_id for update;
  if not found then raise exception 'Claim not found.'; end if;
  step := private.my_step(c);
  if step is null then raise exception 'This claim has already moved on, or it isn''t yours to send back.'; end if;
  update public.claims set status = 'rejected', back = left(trim(reason), 300), back_at = step,
    hist = hist || private._h('sent_back', left(trim(reason), 300)), updated_at = now() where id = p_id;
end $$;

create or replace function public.decline_claim(p_id uuid, reason text) returns void
language plpgsql security definer set search_path = public as $$
declare c public.claims; step text;
begin
  if length(trim(coalesce(reason, ''))) = 0 then raise exception 'Add the reason for rejecting this claim.'; end if;
  select * into c from public.claims where id = p_id for update;
  if not found then raise exception 'Claim not found.'; end if;
  step := private.my_step(c);
  if step is null then raise exception 'This claim has already moved on, or it isn''t yours to reject.'; end if;
  update public.claims set status = 'declined', back = left(trim(reason), 300), back_at = step,
    hist = hist || private._h('declined', left(trim(reason), 300)), updated_at = now() where id = p_id;
end $$;

create or replace function public.mark_paid(p_ids uuid[], p_ref text, p_on date) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not private.is_fin() then raise exception 'Only Finance can record payments.'; end if;
  if length(trim(coalesce(p_ref, ''))) = 0 then raise exception 'Add the payment reference so the record can be traced.'; end if;
  update public.claims set status = 'paid', paid_ref = left(trim(p_ref), 80), paid_on = coalesce(p_on, (now() at time zone 'Asia/Kolkata')::date),
    hist = hist || private._h('paid', 'Ref ' || left(trim(p_ref), 80) || ' · paid ' || to_char(coalesce(p_on, current_date), 'DD Mon YYYY')),
    updated_at = now()
  where id = any(p_ids) and status = 'approved' and by_email <> private.my_email();
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.set_my_name(n text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not private.is_member() then raise exception 'You are not on this tracker''s team yet.'; end if;
  update public.members set name = left(trim(coalesce(n, '')), 60) where email = private.my_email();
end $$;

create or replace function public.ack_policy() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not private.is_member() then raise exception 'You are not on this tracker''s team yet.'; end if;
  update public.members set policy_ack_at = now() where email = private.my_email();
end $$;

-- Only signed-in people can call the functions; the functions check the rest.
do $$
declare f text;
begin
  foreach f in array array[
    'public.submit_claim(jsonb)', 'public.edit_claim(uuid, jsonb)', 'public.withdraw_claim(uuid)', 'public.approve_claim(uuid)',
    'public.send_back(uuid, text)', 'public.decline_claim(uuid, text)', 'public.mark_paid(uuid[], text, date)',
    'public.set_my_name(text)', 'public.ack_policy()',
    'private._build(jsonb, uuid)', 'private._check_files(jsonb)', 'private._money(numeric)', 'private._h(text, text)',
    'private._now_ms()', 'private.cats()', 'private.cap_for(text, text, text)', 'private.my_step(public.claims)',
    'private.review_path(public.claims)', 'private.can_see_claim(text, text)', 'private.can_see_file(text)',
    'private.heads_dept(text)', 'private.is_approver()', 'private.my_role()', 'private.is_member()', 'private.is_fin()',
    'private.is_owner()', 'private.my_email()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------
--  Bills (file storage). Private: nobody can open a bill without
--  signing in and passing the same rules as the claim it belongs to.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bills', 'bills', false, 33554432, array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "bills: upload own"  on storage.objects;
drop policy if exists "bills: read"        on storage.objects;
drop policy if exists "bills: delete own"  on storage.objects;
create policy "bills: upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'bills' and (storage.foldername(name))[1] = auth.uid()::text and private.is_member());
create policy "bills: read" on storage.objects for select to authenticated
  using (bucket_id = 'bills' and ((storage.foldername(name))[1] = auth.uid()::text or private.can_see_file(name)));
create policy "bills: delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'bills' and (storage.foldername(name))[1] = auth.uid()::text
         and not exists (select 1 from public.claims c where c.files @> jsonb_build_array(jsonb_build_object('path', name))
                                                       and c.status not in ('pending_head', 'rejected')));

-- ---------------------------------------------------------------------
--  Live updates
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['claims', 'events', 'members', 'departments'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object or undefined_object then null;
    end;
  end loop;
end $$;

-- Remove functions left by earlier versions of this script.
drop function if exists public.can_see_file(text), public.heads_event(uuid), public.is_owner(), public.is_fin(),
  public.is_member(), public.my_role(), public._validate(jsonb, uuid), public._check_files(jsonb),
  public._first_stage(public.events), public._route_note(public.events), public._h(text, text), public._now_ms(), public.my_email(),
  private.heads_event(uuid), private._validate(jsonb, uuid), private._first_stage(public.events), private._route_note(public.events);

-- ---------------------------------------------------------------------
--  You, as the owner
-- ---------------------------------------------------------------------
insert into public.members (email, name, role)
values (current_setting('setup.owner'), '', 'owner')
on conflict (email) do update set role = 'owner';

select 'Done. ' || current_setting('setup.owner') || ' is the owner. Now open your website and sign in with this email.' as result;
