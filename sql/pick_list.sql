-- Supabase SQL Editor mein ek baar run karein
create table if not exists so_extra(so_id bigint primary key, mat text, descr text);
create table if not exists pick_lists(id bigint generated always as identity primary key, created_at timestamptz default now());
create table if not exists pick_list_lines(so_id bigint primary key, list_id bigint not null references pick_lists on delete cascade, remark text default '');
do $$ declare t text; begin
  foreach t in array array['so_extra','pick_lists','pick_list_lines'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists p on %I', t);
    execute format('create policy p on %I for all to authenticated using (true) with check (true)', t);
    execute format('grant all on %I to authenticated', t);
    begin execute format('alter publication supabase_realtime add table %I', t); exception when others then null; end;
  end loop;
end $$;
