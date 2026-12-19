-- ============================================================
-- NIRAX EWMS  patch_v4.sql   (patch_v3.sql ke BAAD run karo)
-- Supabase > SQL Editor > New query > paste > Run
--   1. Recycle Bin: approve hone ke baad bhi delete hua data kahin nahi jata, bin mein rehta hai
--      aur wapas restore ho sakta hai. Bin apne aap kabhi saaf nahi hota.
--   2. Koi apni hi request khud approve nahi kar sakta (superadmin ko chhodkar)
--   3. Jo pick ho chuki hai wo delete nahi hogi (pehle Reverse karo)
--   4. Delete request / Stock edit mein reason likhna zaroori
-- ============================================================

-- ---------- 1. Recycle bin table ----------
create table if not exists trash (
  id          bigserial primary key,
  tab         text not null,
  row_id      bigint,
  info        text not null default '',
  data        jsonb not null,
  note        text not null default '',
  req_by      text not null default '',
  del_by      text not null default '',
  at          timestamptz not null default now(),
  restored    boolean not null default false,
  restored_by text,
  restored_at timestamptz
);
alter table trash enable row level security;       -- seedha access band, sirf functions se

-- ---------- 2. w_perms: 'Recycle Bin' module add ----------
create or replace function public.w_perms(p uuid, p_perms text[])
returns text language plpgsql security definer set search_path to 'public' as $$
declare u text;
begin
  if me_role() <> 'superadmin' then raise exception 'Sirf superadmin ye kar sakta hai'; end if;
  if exists (select 1 from unnest(coalesce(p_perms, '{}'::text[])) x
             where x not in ('Home','Inbound','Putaway','Stock','Sales Order','Assign','Picking','Packing','Short Close','Approvals','Recycle Bin','Reports','Users',
                             'Stock:Edit','Stock:Delete','Putaway:Delete','Sales Order:Delete','Assign:Delete',
                             'Picking:Partial','Picking:Back','Picking:Reverse','Picking:Delete','Packing:Delete','Short Close:Delete')) then
    raise exception 'Galat module / button'; end if;
  update users set perms = coalesce(p_perms, '{}'::text[]) where id = p;
  if not found then raise exception 'User nahi mila'; end if;
  u := coalesce((select uid from users where id = auth.uid()), '');
  insert into log (action, so_no, uid) values ('PERMS', 'user: ' || coalesce((select uid from users where id = p), p::text), u);
  return 'ok';
end $$;

-- ---------- 3. w_data: bin ki list bhi (data jsonb nahi bhejte, sirf details) ----------
create or replace function public.w_data()
returns json language sql stable security definer set search_path to 'public' as $$
  select case when auth.uid() is null then '{}'::json else json_build_object(
    'me',    (select to_json(x) from (select id, uid, role, perms, sess from users where id = auth.uid()) x),
    'users', (select coalesce(json_agg(to_json(x)), '[]'::json) from (select id, uid, role, perms from users order by uid) x),
    'stock', (select coalesce(json_agg(to_json(x) order by x.id desc), '[]'::json) from (select * from stock) x),
    'so',    (select coalesce(json_agg(to_json(x) order by x.id desc), '[]'::json) from (select * from so) x),
    'picks', (select coalesce(json_agg(to_json(x) order by x.id desc), '[]'::json) from (select * from picks where me_role() <> 'picker' or picker = auth.uid()) x),
    'sc',    (select coalesce(json_agg(to_json(x) order by x.id desc), '[]'::json) from (select * from sc where me_role() <> 'picker' or picker = auth.uid()) x),
    'dels',  (select coalesce(json_agg(to_json(x) order by x.id desc), '[]'::json) from (select * from dels) x),
    'log',   (select coalesce(json_agg(to_json(x) order by x.id desc), '[]'::json) from (select * from log order by id desc limit 1500) x),
    'trash', (select coalesce(json_agg(to_json(x) order by x.id desc), '[]'::json)
              from (select id, tab, row_id, info, note, req_by, del_by, at, restored, restored_by, restored_at
                    from trash where has_perm('Recycle Bin') order by id desc limit 500) x)
  ) end
$$;

-- ---------- 4. Delete request: reason zaroori + picked pick delete nahi ----------
create or replace function public.w_del_req(p jsonb)
returns text language plpgsql security definer set search_path to 'public' as $$
declare v_tab text := p->>'tab'; v_id bigint; v_info text; u text;
begin
  if auth.uid() is null then raise exception 'Pehle login karo'; end if;
  if v_tab not in ('stock','so','pick','sc') then raise exception 'Galat type'; end if;
  if trim(coalesce(p->>'note','')) = '' then raise exception 'Delete ka reason likhna zaroori hai'; end if;
  v_id := (p->>'id')::bigint;
  if v_tab = 'stock' and not (has_act('Stock:Delete') or has_act('Putaway:Delete')) then raise exception 'Delete ki permission nahi hai'; end if;
  if v_tab = 'so' and not has_act('Sales Order:Delete') then raise exception 'Delete ki permission nahi hai'; end if;
  if v_tab = 'pick' and not (has_act('Assign:Delete') or has_act('Picking:Delete') or has_act('Packing:Delete')) then raise exception 'Delete ki permission nahi hai'; end if;
  if v_tab = 'sc' and not has_act('Short Close:Delete') then raise exception 'Delete ki permission nahi hai'; end if;
  if v_tab = 'so' and exists (select 1 from picks where so_id = v_id and (picker is not null or picked > 0)) then
    raise exception 'SO assign / pick ho chuki hai — delete nahi ho sakta'; end if;
  if v_tab = 'pick' and exists (select 1 from picks where id = v_id and picked > 0) then
    raise exception 'Ye pick ho chuki hai — pehle Reverse karo, phir delete'; end if;
  v_info := case v_tab
    when 'stock' then (select 'Stock: ' || case when coalesce(mat,'') <> '' then mat || ' • ' || coalesce(stkno,'') else so_no || '/' || item_no end || ' (bal ' || bal || ')' from stock where id = v_id)
    when 'so'    then (select 'SO: ' || so_no || '/' || item_no || ' (' || need || ')' from so where id = v_id)
    when 'pick'  then (select 'Pick: ' || so_no || '/' || item_no || ' (' || qty || ')' from picks where id = v_id)
    when 'sc'    then (select 'Short close: ' || so_no || '/' || item_no || ' — ' || cust from sc where id = v_id)
  end;
  if v_info is null then raise exception 'Entry nahi mili'; end if;
  if exists (select 1 from dels where tab = v_tab and row_id = v_id and status = 'pending') then
    raise exception 'Is entry ka request already pending hai'; end if;
  u := coalesce((select uid from users where id = auth.uid()), '');
  insert into dels (tab, row_id, info, note, by_uid, at) values (v_tab, v_id, v_info, trim(p->>'note'), u, now());
  insert into log (action, so_no, uid) values ('DEL REQ', v_info, u);
  return 'ok';
end $$;

-- ---------- 5. Approve / Reject: self-approval band, delete = bin mein move ----------
create or replace function public.w_del_act(p bigint, p_ok boolean)
returns text language plpgsql security definer set search_path to 'public' as $$
declare d record; r record; s record; u text; j jsonb; j2 jsonb;
begin
  if auth.uid() is null then raise exception 'Pehle login karo'; end if;
  if not has_perm('Approvals') then raise exception 'Approval permission nahi hai'; end if;
  select * into d from dels where id = p for update;
  if not found then raise exception 'Request nahi mili'; end if;
  if d.status <> 'pending' then raise exception 'Ye request already process ho chuki hai'; end if;
  u := coalesce((select uid from users where id = auth.uid()), '');
  if p_ok and d.by_uid = u and me_role() <> 'superadmin' then
    raise exception 'Apni hi request khud approve nahi kar sakte — kisi doosre admin se approve karwao'; end if;
  if p_ok then
    if d.kind = 'partial' then
      select * into r from picks where id = d.row_id for update;
      if not found then raise exception 'Pick entry ab nahi hai'; end if;
      if d.req_qty is null or d.req_qty <= 0 or d.req_qty >= r.qty - r.picked then
        raise exception 'Pending qty badal gayi hai — ye request reject karke dobara bhejo'; end if;
      perform w_consume(r.id, r.so_no, r.item_no, d.req_qty);
      update picks set picked = picked + d.req_qty, qty = picked + d.req_qty,
                       rack = coalesce(d.req_rack, rack) where id = r.id;
      insert into picks (so_id, so_no, item_no, qty, approved)
        values (r.so_id, r.so_no, r.item_no, r.qty - r.picked - d.req_qty, true);
      insert into log (action, so_no, item_no, qty, rack, uid) values ('PICK PARTIAL', r.so_no, r.item_no, d.req_qty, coalesce(d.req_rack,''), u);
    elsif d.kind = 'reverse' then
      select * into r from picks where id = d.row_id for update;
      if not found then raise exception 'Pick entry ab nahi hai'; end if;
      if r.packed > 0 then raise exception 'Packing ho chuki hai — reverse nahi ho sakta'; end if;
      if r.picked <= 0 then raise exception 'Ye pick pehle hi reverse ho chuki hai'; end if;
      for s in select stock_id, qty from pick_alloc where pick_id = r.id loop
        update stock set bal = bal + s.qty where id = s.stock_id;
      end loop;
      delete from pick_alloc where pick_id = r.id;
      update picks set picked = 0, picker = null, rack = null, approved = true where id = r.id;
      insert into log (action, so_no, item_no, qty, uid) values ('PICK REVERSE', r.so_no, r.item_no, r.picked, u);
    else
      -- DELETE: pehle bin mein copy, phir hatao
      if d.tab = 'stock' then
        select to_jsonb(k) into j from stock k where id = d.row_id;
        if j is null then raise exception 'Entry pehle hi hat chuki hai'; end if;
        insert into trash (tab, row_id, info, data, note, req_by, del_by) values ('stock', d.row_id, d.info, jsonb_build_object('row', j), d.note, d.by_uid, u);
        delete from stock where id = d.row_id;
      elsif d.tab = 'so' then
        if exists (select 1 from picks where so_id = d.row_id and (picker is not null or picked > 0)) then
          raise exception 'SO assign / pick ho chuki hai — delete nahi ho sakta'; end if;
        select to_jsonb(k) into j from so k where id = d.row_id;
        if j is null then raise exception 'Entry pehle hi hat chuki hai'; end if;
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into j2 from picks x where so_id = d.row_id;
        insert into trash (tab, row_id, info, data, note, req_by, del_by) values ('so', d.row_id, d.info, jsonb_build_object('row', j, 'picks', j2), d.note, d.by_uid, u);
        delete from picks where so_id = d.row_id; delete from so where id = d.row_id;
      elsif d.tab = 'pick' then
        if exists (select 1 from picks where id = d.row_id and picked > 0) then
          raise exception 'Ye pick ho chuki hai — pehle Reverse karo'; end if;
        select to_jsonb(k) into j from picks k where id = d.row_id;
        if j is null then raise exception 'Entry pehle hi hat chuki hai'; end if;
        insert into trash (tab, row_id, info, data, note, req_by, del_by) values ('pick', d.row_id, d.info, jsonb_build_object('row', j), d.note, d.by_uid, u);
        delete from pick_alloc where pick_id = d.row_id;
        delete from picks where id = d.row_id;
      elsif d.tab = 'sc' then
        select to_jsonb(k) into j from sc k where id = d.row_id;
        if j is null then raise exception 'Entry pehle hi hat chuki hai'; end if;
        insert into trash (tab, row_id, info, data, note, req_by, del_by) values ('sc', d.row_id, d.info, jsonb_build_object('row', j), d.note, d.by_uid, u);
        delete from sc where id = d.row_id;
      end if;
      insert into log (action, so_no, uid) values ('DELETE', d.info, u);
    end if;
    update dels set status = 'done', act_at = now() where id = p;
  else
    update dels set status = 'rejected', act_at = now() where id = p;
    insert into log (action, so_no, uid) values ('DEL REJECT', d.info, u);
  end if;
  return 'ok';
end $$;

-- ---------- 6. Restore (bin se wapas) ----------
create or replace function public.w_restore(p bigint)
returns text language plpgsql security definer set search_path to 'public' as $$
declare t record; u text;
begin
  if auth.uid() is null then raise exception 'Pehle login karo'; end if;
  if not has_perm('Recycle Bin') then raise exception 'Recycle Bin permission nahi hai'; end if;
  select * into t from trash where id = p for update;
  if not found then raise exception 'Bin entry nahi mili'; end if;
  if t.restored then raise exception 'Ye entry pehle hi restore ho chuki hai'; end if;
  begin
    if t.tab = 'stock' then
      insert into stock select * from jsonb_populate_record(null::stock, t.data->'row');
    elsif t.tab = 'so' then
      if exists (select 1 from so where so_no = t.data->'row'->>'so_no' and item_no = t.data->'row'->>'item_no') then
        raise exception 'Isi SO/Item ki nayi entry ban chuki hai — restore nahi ho sakta'; end if;
      insert into so select * from jsonb_populate_record(null::so, t.data->'row');
      insert into picks select * from jsonb_populate_recordset(null::picks, t.data->'picks');
    elsif t.tab = 'pick' then
      if not exists (select 1 from so where id = (t.data->'row'->>'so_id')::bigint) then
        raise exception 'Is pick ki SO ab nahi hai — pehle SO restore karo'; end if;
      insert into picks select * from jsonb_populate_record(null::picks, t.data->'row');
    elsif t.tab = 'sc' then
      insert into sc select * from jsonb_populate_record(null::sc, t.data->'row');
    end if;
  exception when unique_violation then
    raise exception 'Ye entry pehle se maujood hai — restore nahi ho sakta';
  end;
  u := coalesce((select uid from users where id = auth.uid()), '');
  update trash set restored = true, restored_by = u, restored_at = now() where id = p;
  insert into log (action, so_no, uid) values ('RESTORE', t.info, u);
  return 'ok';
end $$;

-- ---------- 7. Stock edit: reason zaroori ----------
create or replace function public.w_stock_edit(p jsonb)
returns text language plpgsql security definer set search_path to 'public' as $$
declare v_id bigint; v_q int; k record; used int; v_rack text; v_note text; u text;
begin
  if auth.uid() is null then raise exception 'Pehle login karo'; end if;
  if not has_act('Stock:Edit') then raise exception 'Stock edit ki permission nahi hai'; end if;
  v_id := (p->>'id')::bigint;
  v_note := trim(coalesce(p->>'note',''));
  if v_note = '' then raise exception 'Edit ka reason likhna zaroori hai'; end if;
  if coalesce(p->>'qty','') !~ '^\d+$' then raise exception 'Qty sahi likho'; end if;
  v_q := (p->>'qty')::int;
  select * into k from stock where id = v_id for update;
  if not found then raise exception 'Stock entry nahi mili'; end if;
  used := greatest(coalesce(k.qty, 0)::int - k.bal, 0);
  if v_q <= 0 then raise exception 'Qty 0 se zyada rakho — hatana ho to Delete use karo'; end if;
  if v_q < used then raise exception 'Itni qty (%) pick ho chuki hai — isse kam nahi kar sakte', used; end if;
  v_rack := nullif(trim(coalesce(p->>'rack','')), '');
  update stock set qty = v_q, bal = v_q - used, rack = v_rack where id = v_id;
  u := coalesce((select uid from users where id = auth.uid()), '');
  insert into log (action, so_no, item_no, qty, rack, uid) values (
    'STOCK EDIT',
    case when coalesce(k.mat,'') <> '' then k.mat else k.so_no end,
    (case when coalesce(k.mat,'') <> '' then k.stkno else k.item_no end) || ' (qty ' || coalesce(k.qty,0)::int || ' -> ' || v_q
      || coalesce(case when k.rack is distinct from v_rack then ', rack ' || coalesce(k.rack,'-') || ' -> ' || coalesce(v_rack,'-') end, '')
      || ') — ' || v_note,
    v_q, coalesce(v_rack,''), u);
  return 'ok';
end $$;
