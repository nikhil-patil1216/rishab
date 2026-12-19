-- ============================================================
-- NIRAX EWMS  patch_v3.sql
-- Supabase > SQL Editor > New query > paste > Run   (ek hi baar, poori file)
-- Kya karta hai:
--   1. Stock lock: pick karte waqt stock rows lock hoti hain, jitni qty chahiye utni hi
--      balance se katti hai (do log ek saath pick karein to pehle wale ko milta hai)
--   2. Partial pick (approval) + Back + Reverse (approval)
--   3. Stock edit, SO delete sirf assign se pehle
--   4. Button permissions (Stock:Edit, Stock:Delete, Picking:Partial ...)
--   5. Short close pick ke turant baad qty Stock mein (Putaway pending) dikhti hai
-- ============================================================

-- ---------- 1. naye columns / table ----------
alter table dels add column if not exists kind text not null default 'delete';
alter table dels add column if not exists req_qty int;
alter table dels add column if not exists req_rack text;
alter table sc   add column if not exists stock_id bigint;

create table if not exists pick_alloc (          -- kis pick ne kis stock row se kitna liya
  id       bigserial primary key,
  pick_id  bigint not null,
  stock_id bigint not null,
  qty      int    not null check (qty > 0),
  at       timestamptz not null default now()
);
create index if not exists pick_alloc_pick on pick_alloc(pick_id);
alter table pick_alloc enable row level security;  -- seedha access band, sirf functions se

-- ---------- 2. helpers ----------
create or replace function public.has_act(k text) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select coalesce((select role = 'superadmin' or k = any(perms) from users where id = auth.uid()), false)
$$;

-- stock lock: matching stock rows (pehle rack wali, phir putaway-pending) lock karke exactly p_qty kaatta hai
create or replace function public.w_consume(p_pick bigint, p_so text, p_item text, p_qty int)
returns void language plpgsql security definer set search_path to 'public' as $$
declare s record; need int := p_qty; t int;
begin
  for s in select id, bal from stock
           where so_no = p_so and item_no = p_item and bal > 0
           order by (rack is null), id for update loop
    exit when need <= 0;
    t := least(need, s.bal);
    update stock set bal = bal - t where id = s.id;
    insert into pick_alloc (pick_id, stock_id, qty) values (p_pick, s.id, t);
    need := need - t;
  end loop;
  if need > 0 then
    raise exception 'Stock kam hai — % chahiye, sirf % mila (%/%)', p_qty, p_qty - need, p_so, p_item;
  end if;
end $$;
revoke execute on function public.w_consume(bigint, text, text, int) from public, anon, authenticated;

-- ---------- 3. permissions (button level bhi allowed) ----------
create or replace function public.w_perms(p uuid, p_perms text[])
returns text language plpgsql security definer set search_path to 'public' as $$
declare u text;
begin
  if me_role() <> 'superadmin' then raise exception 'Sirf superadmin ye kar sakta hai'; end if;
  if exists (select 1 from unnest(coalesce(p_perms, '{}'::text[])) x
             where x not in ('Home','Inbound','Putaway','Stock','Sales Order','Assign','Picking','Packing','Short Close','Approvals','Reports','Users',
                             'Stock:Edit','Stock:Delete','Putaway:Delete','Sales Order:Delete','Assign:Delete',
                             'Picking:Partial','Picking:Back','Picking:Reverse','Picking:Delete','Packing:Delete','Short Close:Delete')) then
    raise exception 'Galat module / button'; end if;
  update users set perms = coalesce(p_perms, '{}'::text[]) where id = p;
  if not found then raise exception 'User nahi mila'; end if;
  u := coalesce((select uid from users where id = auth.uid()), '');
  insert into log (action, so_no, uid) values ('PERMS', 'user: ' || coalesce((select uid from users where id = p), p::text), u);
  return 'ok';
end $$;

-- ---------- 4. SO upload: do log ek saath same SO daalein to duplicate na bane ----------
create or replace function public.w_upload(p jsonb)
returns integer language plpgsql security definer set search_path to 'public' as $$
declare r jsonb; v_id bigint; n int := 0; u text;
begin
  if auth.uid() is null then raise exception 'Pehle login karo'; end if;
  if not has_perm('Sales Order') then raise exception 'Sales Order permission nahi hai'; end if;
  u := coalesce((select uid from users where id = auth.uid()), '');
  for r in select * from jsonb_array_elements(p) loop
    perform pg_advisory_xact_lock(hashtext(coalesce(r->>'so','') || '/' || coalesce(r->>'item','')));
    if coalesce(r->>'so','') <> '' and coalesce(r->>'item','') <> ''
       and coalesce(r->>'qty','') ~ '^\d+$' and (r->>'qty')::int > 0
       and not exists (select 1 from so where so_no = r->>'so' and item_no = r->>'item') then
      insert into so (so_no, item_no, need, d) values (r->>'so', r->>'item', (r->>'qty')::int, current_date) returning id into v_id;
      insert into picks (so_id, so_no, item_no, qty) values (v_id, r->>'so', r->>'item', (r->>'qty')::int);
      insert into log (action, so_no, item_no, qty, uid) values ('SO ENTRY', r->>'so', r->>'item', (r->>'qty')::int, u);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- ---------- 5. picking: full submit (stock lock ke saath) ----------
create or replace function public.w_pick(p bigint, p_rack text, p_qty integer)
returns text language plpgsql security definer set search_path to 'public' as $$
declare v_qty int; v_picked int; v_so text; v_it text; v_picker uuid; v_appr boolean; u text;
begin
  if auth.uid() is null then raise exception 'Pehle login karo'; end if;
  if not has_perm('Picking') then raise exception 'Picking permission nahi hai'; end if;
  select qty, picked, so_no, item_no, picker, approved into v_qty, v_picked, v_so, v_it, v_picker, v_appr
    from picks where id = p for update;
  if not found then raise exception 'Pick entry nahi mili'; end if;
  if not v_appr then raise exception 'Admin approval pending hai'; end if;
  if me_role() not in ('admin','superadmin') and (v_picker is null or v_picker <> auth.uid()) then
    raise exception 'Ye picking aapko assign nahi hai'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'Qty likho'; end if;
  if p_qty <> v_qty - v_picked then
    raise exception 'Poori pending qty (%) submit karo — kam pick hui ho to Partial request bhejo', v_qty - v_picked; end if;
  perform w_consume(p, v_so, v_it, p_qty);                       -- stock lock + balance se kaato
  update picks set picked = picked + p_qty, rack = nullif(trim(coalesce(p_rack,'')),'') where id = p;
  u := coalesce((select uid from users where id = auth.uid()), '');
  insert into log (action, so_no, item_no, qty, rack, uid) values ('PICKED', v_so, v_it, p_qty, coalesce(p_rack,''), u);
  return 'ok';
end $$;

-- ---------- 6. Back: task wapas Assign pending ----------
create or replace function public.w_pick_back(p bigint)
returns text language plpgsql security definer set search_path to 'public' as $$
declare v_qty int; v_picked int; v_so text; v_it text; v_picker uuid; v_soid bigint; u text;
begin
  if auth.uid() is null then raise exception 'Pehle login karo'; end if;
  if not has_act('Picking:Back') then raise exception 'Back ki permission nahi hai'; end if;
  select qty, picked, so_no, item_no, picker, so_id into v_qty, v_picked, v_so, v_it, v_picker, v_soid
    from picks where id = p for update;
  if not found then raise exception 'Pick entry nahi mili'; end if;
  if me_role() not in ('admin','superadmin') and (v_picker is null or v_picker <> auth.uid()) then
    raise exception 'Ye picking aapko assign nahi hai'; end if;
  if v_picked >= v_qty then raise exception 'Ye pick poori ho chuki hai'; end if;
  if v_picked = 0 then
    update picks set picker = null where id = p;
  else                                             -- jitni pick ho chuki wo rakho, baaki naya Assign pending
    update picks set qty = v_picked where id = p;
    insert into picks (so_id, so_no, item_no, qty, approved) values (v_soid, v_so, v_it, v_qty - v_picked, true);
  end if;
  u := coalesce((select uid from users where id = auth.uid()), '');
  insert into log (action, so_no, item_no, qty, uid) values ('PICK BACK', v_so, v_it, v_qty - v_picked, u);
  return 'ok';
end $$;

-- ---------- 7. Partial / Reverse request (approval ke liye) ----------
create or replace function public.w_req(p jsonb)
returns text language plpgsql security definer set search_path to 'public' as $$
declare v_kind text := p->>'kind'; v_id bigint; v_q int; v_info text; u text; r record;
begin
  if auth.uid() is null then raise exception 'Pehle login karo'; end if;
  if v_kind not in ('partial','reverse') then raise exception 'Galat request type'; end if;
  v_id := (p->>'id')::bigint;
  select * into r from picks where id = v_id;
  if not found then raise exception 'Pick entry nahi mili'; end if;
  if exists (select 1 from dels where tab = 'pick' and row_id = v_id and status = 'pending') then
    raise exception 'Is entry ka request already pending hai'; end if;
  if v_kind = 'partial' then
    if not has_act('Picking:Partial') then raise exception 'Partial pick ki permission nahi hai'; end if;
    if me_role() not in ('admin','superadmin') and (r.picker is null or r.picker <> auth.uid()) then
      raise exception 'Ye picking aapko assign nahi hai'; end if;
    v_q := nullif(p->>'qty','')::int;
    if v_q is null or v_q <= 0 or v_q >= r.qty - r.picked then
      raise exception 'Partial qty 1 se % ke beech rakho', r.qty - r.picked - 1; end if;
    v_info := 'Partial pick: ' || r.so_no || '/' || r.item_no || ' (' || v_q || ' of ' || (r.qty - r.picked) || ')';
  else
    if not has_act('Picking:Reverse') then raise exception 'Reverse ki permission nahi hai'; end if;
    if r.picked <= 0 then raise exception 'Abhi pick hui hi nahi'; end if;
    if r.packed > 0 then raise exception 'Packing ho chuki hai — reverse nahi ho sakta'; end if;
    v_info := 'Pick reverse: ' || r.so_no || '/' || r.item_no || ' (' || r.picked || ')';
  end if;
  u := coalesce((select uid from users where id = auth.uid()), '');
  insert into dels (tab, row_id, info, note, by_uid, at, kind, req_qty, req_rack)
    values ('pick', v_id, v_info, coalesce(p->>'note',''), u, now(), v_kind, v_q, nullif(trim(coalesce(p->>'rack','')),''));
  insert into log (action, so_no, uid) values ('DEL REQ', v_info, u);
  return 'ok';
end $$;

-- ---------- 8. Delete request: button permission + SO sirf assign se pehle ----------
create or replace function public.w_del_req(p jsonb)
returns text language plpgsql security definer set search_path to 'public' as $$
declare v_tab text := p->>'tab'; v_id bigint; v_info text; u text;
begin
  if auth.uid() is null then raise exception 'Pehle login karo'; end if;
  if v_tab not in ('stock','so','pick','sc') then raise exception 'Galat type'; end if;
  v_id := (p->>'id')::bigint;
  if v_tab = 'stock' and not (has_act('Stock:Delete') or has_act('Putaway:Delete')) then raise exception 'Delete ki permission nahi hai'; end if;
  if v_tab = 'so' and not has_act('Sales Order:Delete') then raise exception 'Delete ki permission nahi hai'; end if;
  if v_tab = 'pick' and not (has_act('Assign:Delete') or has_act('Picking:Delete') or has_act('Packing:Delete')) then raise exception 'Delete ki permission nahi hai'; end if;
  if v_tab = 'sc' and not has_act('Short Close:Delete') then raise exception 'Delete ki permission nahi hai'; end if;
  if v_tab = 'so' and exists (select 1 from picks where so_id = v_id and (picker is not null or picked > 0)) then
    raise exception 'SO assign / pick ho chuki hai — delete nahi ho sakta'; end if;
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
  insert into dels (tab, row_id, info, note, by_uid, at) values (v_tab, v_id, v_info, coalesce(p->>'note',''), u, now());
  insert into log (action, so_no, uid) values ('DEL REQ', v_info, u);
  return 'ok';
end $$;

-- ---------- 9. Approve / Reject (delete + partial + reverse) ----------
create or replace function public.w_del_act(p bigint, p_ok boolean)
returns text language plpgsql security definer set search_path to 'public' as $$
declare d record; r record; s record; u text;
begin
  if auth.uid() is null then raise exception 'Pehle login karo'; end if;
  if not has_perm('Approvals') then raise exception 'Approval permission nahi hai'; end if;
  select * into d from dels where id = p for update;
  if not found then raise exception 'Request nahi mili'; end if;
  if d.status <> 'pending' then raise exception 'Ye request already process ho chuki hai'; end if;
  u := coalesce((select uid from users where id = auth.uid()), '');
  if p_ok then
    if d.kind = 'partial' then
      select * into r from picks where id = d.row_id for update;
      if not found then raise exception 'Pick entry ab nahi hai'; end if;
      if d.req_qty is null or d.req_qty <= 0 or d.req_qty >= r.qty - r.picked then
        raise exception 'Pending qty badal gayi hai — ye request reject karke dobara bhejo'; end if;
      perform w_consume(r.id, r.so_no, r.item_no, d.req_qty);                 -- stock lock
      update picks set picked = picked + d.req_qty, qty = picked + d.req_qty,
                       rack = coalesce(d.req_rack, rack) where id = r.id;       -- jitni pick hui utni close
      insert into picks (so_id, so_no, item_no, qty, approved)                  -- baaki: Assign pending
        values (r.so_id, r.so_no, r.item_no, r.qty - r.picked - d.req_qty, true);
      insert into log (action, so_no, item_no, qty, rack, uid) values ('PICK PARTIAL', r.so_no, r.item_no, d.req_qty, coalesce(d.req_rack,''), u);
    elsif d.kind = 'reverse' then
      select * into r from picks where id = d.row_id for update;
      if not found then raise exception 'Pick entry ab nahi hai'; end if;
      if r.packed > 0 then raise exception 'Packing ho chuki hai — reverse nahi ho sakta'; end if;
      if r.picked <= 0 then raise exception 'Ye pick pehle hi reverse ho chuki hai'; end if;
      for s in select stock_id, qty from pick_alloc where pick_id = r.id loop
        update stock set bal = bal + s.qty where id = s.stock_id;             -- stock wapas
      end loop;
      delete from pick_alloc where pick_id = r.id;
      update picks set picked = 0, picker = null, rack = null, approved = true where id = r.id;   -- Assign pending
      insert into log (action, so_no, item_no, qty, uid) values ('PICK REVERSE', r.so_no, r.item_no, r.picked, u);
    else
      if d.tab = 'stock' then delete from stock where id = d.row_id;
      elsif d.tab = 'so' then
        if exists (select 1 from picks where so_id = d.row_id and (picker is not null or picked > 0)) then
          raise exception 'SO assign / pick ho chuki hai — delete nahi ho sakta'; end if;
        delete from picks where so_id = d.row_id; delete from so where id = d.row_id;
      elsif d.tab = 'pick' then
        for s in select stock_id, qty from pick_alloc where pick_id = d.row_id loop
          update stock set bal = bal + s.qty where id = s.stock_id;
        end loop;
        delete from pick_alloc where pick_id = d.row_id;
        delete from picks where id = d.row_id;
      elsif d.tab = 'sc' then delete from sc where id = d.row_id;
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

-- ---------- 10. Stock edit ----------
create or replace function public.w_stock_edit(p jsonb)
returns text language plpgsql security definer set search_path to 'public' as $$
declare v_id bigint; v_q int; k record; used int; v_rack text; v_note text; u text;
begin
  if auth.uid() is null then raise exception 'Pehle login karo'; end if;
  if not has_act('Stock:Edit') then raise exception 'Stock edit ki permission nahi hai'; end if;
  v_id := (p->>'id')::bigint;
  if coalesce(p->>'qty','') !~ '^\d+$' then raise exception 'Qty sahi likho'; end if;
  v_q := (p->>'qty')::int;
  select * into k from stock where id = v_id for update;
  if not found then raise exception 'Stock entry nahi mili'; end if;
  used := greatest(coalesce(k.qty, 0)::int - k.bal, 0);              -- ab tak pick ho chuki qty
  if v_q <= 0 then raise exception 'Qty 0 se zyada rakho — hatana ho to Delete use karo'; end if;
  if v_q < used then raise exception 'Itni qty (%) pick ho chuki hai — isse kam nahi kar sakte', used; end if;
  v_rack := nullif(trim(coalesce(p->>'rack','')), '');
  v_note := trim(coalesce(p->>'note',''));
  update stock set qty = v_q, bal = v_q - used, rack = v_rack where id = v_id;
  u := coalesce((select uid from users where id = auth.uid()), '');
  insert into log (action, so_no, item_no, qty, rack, uid) values (
    'STOCK EDIT',
    case when coalesce(k.mat,'') <> '' then k.mat else k.so_no end,
    (case when coalesce(k.mat,'') <> '' then k.stkno else k.item_no end) || ' (qty ' || coalesce(k.qty,0)::int || ' -> ' || v_q || ')'
      || case when v_note <> '' then ' — ' || v_note else '' end,
    v_q, coalesce(v_rack,''), u);
  return 'ok';
end $$;

-- ---------- 11. Short close: pick hote hi stock mein dikhe (Putaway pending) ----------
create or replace function public.w_sc_pick(p bigint, p_rack text, p_qty integer)
returns text language plpgsql security definer set search_path to 'public' as $$
declare v_qty int; v_so text; v_it text; v_picker uuid; v_status text; v_sid bigint; u text;
begin
  if auth.uid() is null then raise exception 'Pehle login karo'; end if;
  select qty, so_no, item_no, picker, status into v_qty, v_so, v_it, v_picker, v_status from sc where id = p for update;
  if not found then raise exception 'Entry nahi mili'; end if;
  if v_status <> 'picking' then raise exception 'Pehle picker assign karo (ya ye pick ho chuki hai)'; end if;
  if me_role() not in ('admin','superadmin','store') and (v_picker is null or v_picker <> auth.uid()) then
    raise exception 'Ye short close aapko assign nahi hai'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'Qty likho'; end if;
  if p_qty > v_qty then raise exception 'Qty zyada hai (max %)', v_qty; end if;
  insert into stock (so_no, item_no, qty, bal, rack, d) values (v_so, v_it, p_qty, p_qty, null, current_date)
    returning id into v_sid;                                         -- rack khali = Putaway pending
  update sc set picked = p_qty, rack = nullif(trim(coalesce(p_rack,'')),''), status = 'picked', picked_at = now(), stock_id = v_sid where id = p;
  u := coalesce((select uid from users where id = auth.uid()), '');
  insert into log (action, so_no, item_no, qty, rack, uid) values ('SC PICK', v_so, v_it, p_qty, coalesce(p_rack,''), u);
  return 'ok';
end $$;

create or replace function public.w_sc_put(p bigint, p_rack text)
returns text language plpgsql security definer set search_path to 'public' as $$
declare v_so text; v_it text; v_picked int; v_sid bigint; u text;
begin
  if auth.uid() is null then raise exception 'Pehle login karo'; end if;
  if me_role() not in ('admin','superadmin','store') then raise exception 'Putaway permission nahi hai'; end if;
  if trim(coalesce(p_rack, '')) = '' then raise exception 'Rack likho / scan karo'; end if;
  select so_no, item_no, picked, stock_id into v_so, v_it, v_picked, v_sid from sc where id = p and status = 'picked' for update;
  if not found then raise exception 'Entry nahi mili (pehle pick karo)'; end if;
  update sc set put_rack = trim(p_rack), status = 'done', put_at = now() where id = p;
  if v_sid is not null and exists (select 1 from stock where id = v_sid) then
    update stock set rack = trim(p_rack) where id = v_sid;           -- wahi stock row, nayi duplicate nahi
  else
    insert into stock (so_no, item_no, qty, bal, rack, d) values (v_so, v_it, v_picked, v_picked, trim(p_rack), current_date);
  end if;
  u := coalesce((select uid from users where id = auth.uid()), '');
  insert into log (action, so_no, item_no, qty, rack, uid) values ('SC PUTAWAY', v_so, v_it, v_picked, trim(p_rack), u);
  return 'ok';
end $$;
