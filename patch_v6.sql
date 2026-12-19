-- ============================================================
-- NIRAX EWMS  patch_v6.sql   (run AFTER patch_v5)
-- Customer name (optional) in Inbound / Stock / Sales Order
-- Supabase > SQL Editor > New query > paste > Run
--
-- How it works (your existing w_receive / w_upload are NOT modified):
--   * adds a "cust" column to stock and so
--   * w_receive_c / w_upload_c  = thin wrappers: they remember the customer names of the
--     rows being saved, call the original w_receive / w_upload, and a trigger writes the
--     customer name into the new stock / so rows
--   * if a stock row has no customer name, it is taken from the matching SO line (if any)
--   * w_cust() = small read function the app uses to show customer names
-- ============================================================
alter table public.stock add column if not exists cust text;
alter table public.so    add column if not exists cust text;

-- find the customer for one row inside the JSON array sent by the app
create or replace function public.w_cust_pick(src jsonb, k_so text, k_item text, k_mat text, k_stk text)
returns text language sql immutable as $$
  select nullif(trim(e->>'cust'), '')
  from jsonb_array_elements(coalesce(src, '[]'::jsonb)) e
  where nullif(trim(e->>'cust'), '') is not null
    and ( (k_so is not null and upper(trim(coalesce(e->>'so',''))) = upper(trim(k_so))
           and upper(trim(coalesce(e->>'item',''))) = upper(trim(coalesce(k_item,''))))
       or (k_mat is not null and upper(trim(coalesce(e->>'mat',''))) = upper(trim(k_mat))
           and upper(trim(coalesce(e->>'stkno',''))) = upper(trim(coalesce(k_stk,'')))) )
  limit 1
$$;

create or replace function public.w_cust_trg_stock() returns trigger language plpgsql as $$
declare src jsonb; c text;
begin
  begin src := nullif(current_setting('ewms.cust', true), '')::jsonb; exception when others then src := null; end;
  c := public.w_cust_pick(src, new.so_no, new.item_no, new.mat, new.stkno);
  if c is not null then new.cust := c;
  elsif tg_op = 'INSERT' and new.cust is null and new.so_no is not null then
    select s.cust into new.cust from public.so s
     where upper(trim(s.so_no)) = upper(trim(new.so_no)) and upper(trim(coalesce(s.item_no,''))) = upper(trim(coalesce(new.item_no,'')))
       and s.cust is not null limit 1;
  end if;
  return new;
end $$;

create or replace function public.w_cust_trg_so() returns trigger language plpgsql as $$
declare src jsonb; c text;
begin
  begin src := nullif(current_setting('ewms.cust', true), '')::jsonb; exception when others then src := null; end;
  c := public.w_cust_pick(src, new.so_no, new.item_no, null, null);
  if c is not null then new.cust := c; end if;
  return new;
end $$;

drop trigger if exists w_cust_stock on public.stock;
create trigger w_cust_stock before insert or update on public.stock for each row execute function public.w_cust_trg_stock();
drop trigger if exists w_cust_so on public.so;
create trigger w_cust_so before insert or update on public.so for each row execute function public.w_cust_trg_so();

-- wrappers used by the app
create or replace function public.w_receive_c(p jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare r jsonb;
begin
  if auth.uid() is null then raise exception 'Please log in first'; end if;
  perform set_config('ewms.cust', p::text, true);
  select to_jsonb(public.w_receive(p)) into r;
  return r;
end $$;

create or replace function public.w_upload_c(p jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare r jsonb;
begin
  if auth.uid() is null then raise exception 'Please log in first'; end if;
  perform set_config('ewms.cust', p::text, true);
  select to_jsonb(public.w_upload(p)) into r;
  return r;
end $$;

-- read function: customer name per stock / so row
create or replace function public.w_cust()
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if auth.uid() is null then raise exception 'Please log in first'; end if;
  return jsonb_build_object(
    'stock', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'cust', cust)) from public.stock where cust is not null), '[]'::jsonb),
    'so',    coalesce((select jsonb_agg(jsonb_build_object('id', id, 'cust', cust)) from public.so    where cust is not null), '[]'::jsonb));
end $$;

grant execute on function public.w_receive_c(jsonb), public.w_upload_c(jsonb), public.w_cust() to authenticated;