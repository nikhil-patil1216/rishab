-- Supabase SQL Editor mein poori file ek saath run karein (dobara run karna safe hai).
-- Pehle database.sql chal chuka hona chahiye (public.users table).
-- Koi check fail ho to kuch bhi nahi badalta.
begin;

-- 1. tables + saare columns
create table if not exists so_extra(so_id bigint primary key, mat text, descr text);
create table if not exists pick_lists(id bigint generated always as identity primary key, created_at timestamptz default now());
create table if not exists pick_list_lines(so_id bigint primary key, list_id bigint not null references pick_lists on delete cascade, remark text default '');
alter table pick_lists
  add column if not exists mode text default 'manual',
  add column if not exists remark text default '',
  add column if not exists partial_status text,
  add column if not exists partial_reason text,
  add column if not exists partial_by text,
  add column if not exists partial_at timestamptz,
  add column if not exists partial_ok_by text,
  add column if not exists partial_ok_at timestamptz;
alter table pick_list_lines add column if not exists remark text default '';
create index if not exists pick_list_lines_list on pick_list_lines(list_id);

-- 2. logged-in user kaun hai (users.id = login id, ya users.uid = login email ka naam)
create or replace function pl_me() returns jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(u) from public.users u
  where to_jsonb(u)->>'id' = auth.uid()::text
     or lower(to_jsonb(u)->>'uid') = split_part(lower(auth.jwt()->>'email'), '@', 1)
  order by (to_jsonb(u)->>'id' = auth.uid()::text) desc nulls last
  limit 1
$$;
create or replace function pl_active() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(pl_me()->>'role', 'pending') <> 'pending'
$$;
create or replace function pl_can(variadic mods text[]) returns boolean language sql stable security definer set search_path = public as $$
  select pl_active() and (pl_me()->>'role' = 'superadmin'
    or exists (select 1 from unnest(mods) m where coalesce(pl_me()->'perms', '[]'::jsonb) ? m))
$$;

-- safety check: super admin pehchana nahi gaya to ruk jao (warna sab lock ho jate)
do $$ begin
  if not exists (select 1 from auth.users a join public.users u
      on to_jsonb(u)->>'id' = a.id::text or lower(to_jsonb(u)->>'uid') = split_part(lower(a.email), '@', 1)
      where to_jsonb(u)->>'role' = 'superadmin') then
    raise exception 'Super admin ka login users table se match nahi hua - kuch nahi badla';
  end if;
end $$;

-- 3. purani "sab kuch allowed" policy hata kar permission wali policy
do $$ declare r record; begin
  for r in select tablename, policyname from pg_policies
           where schemaname = 'public' and tablename in ('so_extra', 'pick_lists', 'pick_list_lines') loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;
alter table so_extra enable row level security;
alter table pick_lists enable row level security;
alter table pick_list_lines enable row level security;
revoke all on so_extra, pick_lists, pick_list_lines from anon, authenticated;
grant select, insert, update, delete on so_extra, pick_lists, pick_list_lines to authenticated;

create policy see on so_extra for select to authenticated using (pl_active());
create policy add on so_extra for insert to authenticated with check (pl_can('Sales Order'));
create policy edit on so_extra for update to authenticated using (pl_can('Sales Order')) with check (pl_can('Sales Order'));

create policy see on pick_lists for select to authenticated using (pl_active());
create policy add on pick_lists for insert to authenticated
  with check (pl_can('Sales Order', 'Pick List') and partial_status is null);
create policy edit on pick_lists for update to authenticated
  using (pl_can('Pick List', 'Assign')) with check (pl_can('Pick List', 'Assign'));
-- delete: Pick List wale; ya Sales Order wale sirf khali list (save fail hone par safai)
create policy del on pick_lists for delete to authenticated using (
  pl_can('Pick List') or (pl_can('Sales Order') and not exists (select 1 from pick_list_lines l where l.list_id = pick_lists.id)));

create policy see on pick_list_lines for select to authenticated using (pl_active());
create policy add on pick_list_lines for insert to authenticated with check (pl_can('Sales Order', 'Pick List'));
create policy edit on pick_list_lines for update to authenticated using (pl_can('Pick List')) with check (pl_can('Pick List'));
create policy del on pick_list_lines for delete to authenticated using (pl_can('Pick List'));

-- 4. partial pick approve / reject sirf admin / store kar sake
create or replace function pl_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;   -- SQL editor / server
  if (new.partial_status is distinct from old.partial_status and coalesce(new.partial_status, '') <> 'pending'
      or old.partial_status = 'approved' and new.partial_status is distinct from old.partial_status
      or new.partial_ok_by is distinct from old.partial_ok_by or new.partial_ok_at is distinct from old.partial_ok_at)
     and coalesce(pl_me()->>'role', '') not in ('admin', 'superadmin', 'store') then
    raise exception 'Only admin can approve';
  end if;
  return new;
end $$;
drop trigger if exists pl_guard on pick_lists;
create trigger pl_guard before update on pick_lists for each row execute function pl_guard();

-- 5. live update
do $$ declare t text; begin
  foreach t in array array['so_extra', 'pick_lists', 'pick_list_lines'] loop
    begin execute format('alter publication supabase_realtime add table %I', t); exception when others then null; end;
  end loop;
end $$;
commit;
