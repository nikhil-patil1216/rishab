-- ============================================================
-- NIRAX EWMS  patch_v5.sql   (patch_v3 aur patch_v4 ke BAAD run karo)
-- User delete (sirf superadmin). Supabase > SQL Editor > New query > paste > Run
-- Rules:
--   * apna khud ka user ya superadmin delete nahi hota
--   * jis user ke paas abhi pending picking hai use delete nahi karte (pehle Back / re-assign)
--   * delete ke baad uska login hamesha ke liye band; purana log (kisne kya kiya) safe rehta hai
-- ============================================================
create or replace function public.w_user_del(p uuid)
returns text language plpgsql security definer set search_path to 'public' as $$
declare v_uid text; v_role text; u text;
begin
  if auth.uid() is null then raise exception 'Pehle login karo'; end if;
  if me_role() <> 'superadmin' then raise exception 'Sirf superadmin ye kar sakta hai'; end if;
  if p = auth.uid() then raise exception 'Apna khud ka user delete nahi kar sakte'; end if;
  select uid, role into v_uid, v_role from users where id = p;
  if not found then raise exception 'User nahi mila'; end if;
  if v_role = 'superadmin' then raise exception 'Superadmin user delete nahi ho sakta'; end if;
  if exists (select 1 from picks where picker = p and picked < qty)
     or exists (select 1 from sc where picker = p and status = 'picking') then
    raise exception 'Is user ke paas pending picking hai — pehle Back karwao ya doosre picker ko assign karo'; end if;
  u := coalesce((select uid from users where id = auth.uid()), '');
  delete from users where id = p;
  delete from auth.users where id = p;
  insert into log (action, so_no, uid) values ('USER DELETE', 'user: ' || coalesce(v_uid, p::text), u);
  return 'ok';
end $$;
