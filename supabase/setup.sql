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
  event_id    uuid not null references public.events(id),
  descr       text not null check (length(trim(descr)) between 1 and 200),
  amount      numeric(14,2) not null check (amount > 0 and amount < 100000000),
  bill_date   date not null,
  category    text not null default 'Other' check (length(category) <= 60),
  mode        text not null default '' check (length(mode) <= 40),
  inv         text not null default '' check (length(inv) <= 80),
  note        text not null default '' check (length(note) <= 600),
  nobill      boolean not null default false,
  files       jsonb not null default '[]'::jsonb,
  status      text not null check (status in ('pending_head', 'pending_finance', 'approved', 'paid', 'rejected', 'withdrawn')),
  back        text not null default '',
  back_at     text not null default '',
  paid_ref    text not null default '',
  paid_on     date,
  hist        jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists claims_by_email_idx on public.claims (by_email);
create index if not exists claims_event_idx    on public.claims (event_id);
create index if not exists claims_status_idx   on public.claims (status);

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

create or replace function private.heads_event(ev uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.events e where e.id = ev and e.head_email = private.my_email() and private.my_email() <> '')
$$;

create or replace function private.can_see_file(path text) returns boolean
language sql stable security definer set search_path = public as $$
  select private.is_fin() or exists (
    select 1 from public.claims c join public.events e on e.id = c.event_id
    where e.head_email = private.my_email() and private.my_email() <> ''
      and c.files @> jsonb_build_array(jsonb_build_object('path', path))
  )
$$;

-- ---------------------------------------------------------------------
--  Security rules (row-level security)
-- ---------------------------------------------------------------------
alter table public.members enable row level security;
alter table public.events  enable row level security;
alter table public.claims  enable row level security;

revoke all on public.members, public.events, public.claims from anon;
grant select, insert, update, delete on public.members to authenticated;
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

drop policy if exists events_read   on public.events;
drop policy if exists events_add    on public.events;
drop policy if exists events_change on public.events;
create policy events_read   on public.events for select to authenticated using (private.is_member());
create policy events_add    on public.events for insert to authenticated with check (private.is_fin());
create policy events_change on public.events for update to authenticated using (private.is_fin()) with check (private.is_fin());

drop policy if exists claims_read on public.claims;
create policy claims_read on public.claims for select to authenticated
  using (by_email = private.my_email() or private.is_fin() or private.heads_event(event_id));
-- Claims are never written directly: only through the functions below,
-- which check every step of the approval flow.

-- ---------------------------------------------------------------------
--  Approval flow
-- ---------------------------------------------------------------------
create or replace function private._now_ms() returns bigint
language sql stable set search_path = public as $$ select (extract(epoch from now()) * 1000)::bigint $$;

create or replace function private._h(a text, n text default '') returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_array(jsonb_build_object('a', a, 'by', private.my_email(), 'at', private._now_ms(), 'n', coalesce(n, '')))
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

create or replace function private._first_stage(ev public.events) returns text
language sql stable set search_path = public as $$
  select case when ev.head_email is not null and ev.head_email <> private.my_email() then 'pending_head' else 'pending_finance' end
$$;

create or replace function private._route_note(ev public.events) returns text
language sql stable set search_path = public as $$
  select case when ev.head_email is null then 'This event has no event head, so it went straight to Finance.'
              else 'You head this event, so it went straight to Finance.' end
$$;

create or replace function private._validate(p jsonb, allow_closed uuid default null) returns public.events
language plpgsql stable set search_path = public as $$
declare ev public.events;
begin
  select * into ev from public.events where id = nullif(p ->> 'event_id', '')::uuid;
  if not found then raise exception 'Choose the event this bill belongs to.'; end if;
  if not ev.open and ev.id is distinct from allow_closed then raise exception 'That event is closed. Choose another one.'; end if;
  if length(trim(coalesce(p ->> 'descr', ''))) = 0 then raise exception 'Say what the expense was for.'; end if;
  if coalesce((p ->> 'amount')::numeric, 0) <= 0 then raise exception 'Enter the amount in rupees.'; end if;
  if (p ->> 'bill_date') is null then raise exception 'Add the bill date.'; end if;
  if (p ->> 'bill_date')::date > (now() at time zone 'Asia/Kolkata')::date + 1 then raise exception 'The bill date can''t be in the future.'; end if;
  return ev;
end $$;

create or replace function public.submit_claim(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare me text := private.my_email(); ev public.events; st text; h jsonb; new_id uuid; r text; f jsonb; tries int := 0;
begin
  if not private.is_member() then raise exception 'You are not on this tracker''s team yet. Ask the owner to add you.'; end if;
  ev := private._validate(p);
  f := private._check_files(p -> 'files');
  if jsonb_array_length(f) = 0 and not coalesce((p ->> 'nobill')::boolean, false) then
    raise exception 'Attach at least one bill, or tick "I don''t have a bill".';
  end if;
  if jsonb_array_length(f) = 0 and length(trim(coalesce(p ->> 'note', ''))) = 0 then
    raise exception 'Add a note explaining why there''s no bill.';
  end if;
  st := private._first_stage(ev);
  h := private._h('submitted');
  if st = 'pending_finance' then h := h || private._h('auto', private._route_note(ev)); end if;
  loop
    r := 'EX-' || to_char(now() at time zone 'Asia/Kolkata', 'YYMM') || '-' ||
         upper(substr(md5(random()::text || clock_timestamp()::text), 1, 4));
    exit when length(r) = 12 and not exists (select 1 from public.claims where ref = r);
    tries := tries + 1;
    if tries > 20 then raise exception 'Please try again.'; end if;
  end loop;
  insert into public.claims (ref, by_email, event_id, descr, amount, bill_date, category, mode, inv, note, nobill, files, status, hist)
  values (r, me, ev.id, left(trim(p ->> 'descr'), 200), round((p ->> 'amount')::numeric, 2), (p ->> 'bill_date')::date,
          left(coalesce(nullif(p ->> 'category', ''), 'Other'), 60), left(coalesce(p ->> 'mode', ''), 40),
          left(trim(coalesce(p ->> 'inv', '')), 80), left(trim(coalesce(p ->> 'note', '')), 600),
          jsonb_array_length(f) = 0, f, st, h)
  returning id into new_id;
  return new_id;
end $$;

create or replace function public.edit_claim(p_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare me text := private.my_email(); c public.claims; ev public.events; f jsonb; st text; h jsonb; resub boolean;
begin
  select * into c from public.claims where id = p_id for update;
  if not found or c.by_email <> me then raise exception 'You can only edit your own claims.'; end if;
  if c.status not in ('pending_head', 'rejected') then raise exception 'This claim has already moved on and can''t be edited.'; end if;
  ev := private._validate(p, c.event_id);
  f := private._check_files(p -> 'files');
  if jsonb_array_length(f) = 0 and not coalesce((p ->> 'nobill')::boolean, false) then
    raise exception 'Attach at least one bill, or tick "I don''t have a bill".';
  end if;
  if jsonb_array_length(f) = 0 and length(trim(coalesce(p ->> 'note', ''))) = 0 then
    raise exception 'Add a note explaining why there''s no bill.';
  end if;
  resub := c.status = 'rejected';
  st := case when resub or ev.id <> c.event_id then private._first_stage(ev) else c.status end;
  h := c.hist || private._h(case when resub then 'resubmitted' else 'edited' end);
  if (resub or ev.id <> c.event_id) and st = 'pending_finance' then h := h || private._h('auto', private._route_note(ev)); end if;
  update public.claims set
    event_id = ev.id, descr = left(trim(p ->> 'descr'), 200), amount = round((p ->> 'amount')::numeric, 2),
    bill_date = (p ->> 'bill_date')::date, category = left(coalesce(nullif(p ->> 'category', ''), 'Other'), 60),
    mode = left(coalesce(p ->> 'mode', ''), 40), inv = left(trim(coalesce(p ->> 'inv', '')), 80),
    note = left(trim(coalesce(p ->> 'note', '')), 600), nobill = jsonb_array_length(f) = 0, files = f,
    status = st, back = case when resub then '' else back end, back_at = case when resub then '' else back_at end,
    hist = h, updated_at = now()
  where id = p_id;
end $$;

create or replace function public.withdraw_claim(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.claims;
begin
  select * into c from public.claims where id = p_id for update;
  if not found or c.by_email <> private.my_email() then raise exception 'You can only withdraw your own claims.'; end if;
  if c.status not in ('pending_head', 'pending_finance', 'rejected') then raise exception 'This claim can''t be withdrawn any more.'; end if;
  update public.claims set status = 'withdrawn', hist = hist || private._h('withdrawn'), updated_at = now() where id = p_id;
end $$;

create or replace function public.approve_claim(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare me text := private.my_email(); c public.claims; head text;
begin
  select * into c from public.claims where id = p_id for update;
  if not found then raise exception 'Claim not found.'; end if;
  select head_email into head from public.events where id = c.event_id;
  if c.status = 'pending_head' and head = me and c.by_email <> me and private.is_member() then
    update public.claims set status = 'pending_finance', hist = hist || private._h('head_ok'), updated_at = now() where id = p_id;
    return 'pending_finance';
  elsif c.status = 'pending_finance' and private.is_fin() and (c.by_email <> me or private.is_owner()) then
    update public.claims set status = 'approved', hist = hist || private._h('fin_ok'), updated_at = now() where id = p_id;
    return 'approved';
  end if;
  raise exception 'This claim has already moved on, or it isn''t yours to approve.';
end $$;

create or replace function public.send_back(p_id uuid, reason text) returns void
language plpgsql security definer set search_path = public as $$
declare me text := private.my_email(); c public.claims; head text; at_stage text;
begin
  if length(trim(coalesce(reason, ''))) = 0 then raise exception 'Add a short reason so they know what to fix.'; end if;
  select * into c from public.claims where id = p_id for update;
  if not found then raise exception 'Claim not found.'; end if;
  select head_email into head from public.events where id = c.event_id;
  if c.status = 'pending_head' and head = me and c.by_email <> me and private.is_member() then at_stage := 'head';
  elsif c.status = 'pending_finance' and private.is_fin() and (c.by_email <> me or private.is_owner()) then at_stage := 'finance';
  else raise exception 'This claim has already moved on, or it isn''t yours to send back.';
  end if;
  update public.claims set status = 'rejected', back = left(trim(reason), 300), back_at = at_stage,
    hist = hist || private._h('sent_back', left(trim(reason), 300)), updated_at = now() where id = p_id;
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
  where id = any(p_ids) and status = 'approved';
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.set_my_name(n text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not private.is_member() then raise exception 'You are not on this tracker''s team yet.'; end if;
  update public.members set name = left(trim(coalesce(n, '')), 60) where email = private.my_email();
end $$;

-- Only signed-in people can call the functions; the functions check the rest.
do $$
declare f text;
begin
  foreach f in array array[
    'public.submit_claim(jsonb)', 'public.edit_claim(uuid, jsonb)', 'public.withdraw_claim(uuid)', 'public.approve_claim(uuid)',
    'public.send_back(uuid, text)', 'public.mark_paid(uuid[], text, date)', 'public.set_my_name(text)',
    'private._validate(jsonb, uuid)', 'private._check_files(jsonb)', 'private._first_stage(public.events)', 'private._route_note(public.events)',
    'private._h(text, text)', 'private._now_ms()', 'private.my_role()', 'private.is_member()', 'private.is_fin()', 'private.is_owner()',
    'private.heads_event(uuid)', 'private.can_see_file(text)', 'private.my_email()'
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
  foreach t in array array['claims', 'events', 'members'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object or undefined_object then null;
    end;
  end loop;
end $$;

-- Remove helper functions left in the public schema by an earlier version of this script.
drop function if exists public.can_see_file(text), public.heads_event(uuid), public.is_owner(), public.is_fin(),
  public.is_member(), public.my_role(), public._validate(jsonb, uuid), public._check_files(jsonb),
  public._first_stage(public.events), public._route_note(public.events), public._h(text, text), public._now_ms(), public.my_email();

-- ---------------------------------------------------------------------
--  You, as the owner
-- ---------------------------------------------------------------------
insert into public.members (email, name, role)
values (current_setting('setup.owner'), '', 'owner')
on conflict (email) do update set role = 'owner';

select 'Done. ' || current_setting('setup.owner') || ' is the owner. Now open your website and sign in with this email.' as result;
