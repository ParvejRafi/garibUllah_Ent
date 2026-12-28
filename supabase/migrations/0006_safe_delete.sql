-- Stage 5b: delete a product or customer that was added by mistake.
-- Paste into the Supabase SQL Editor (after 0001 to 0005) and press Run.
--
-- Safe rules (old accounts can never be damaged):
--  * A product can be deleted only if it was NEVER sold. Its stock-in rows
--    (opening stock / purchases) are removed with it. A product that was sold
--    must be archived instead.
--  * A customer can be deleted only if they have NO sale and NO payment.
--    Old-book dues (opening baki) entered for them are removed with them.

-- Movement history stays locked, except inside delete_product below.
create or replace function public.block_change() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' and coalesce(current_setting('app.allow_movement_delete', true), '') = 'on' then
    return old;
  end if;
  raise exception 'এই হিসাব বদলানো বা মোছা যায় না।';
end $$;

-- Returns the photo path (if any) so the app can remove the photo file too.
create function public.delete_product(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := public.my_shop_id();
  v_photo text;
begin
  if v_shop is null then raise exception 'আপনার অ্যাকাউন্টে দোকান যুক্ত নেই।'; end if;
  select photo_path into v_photo from public.products where id = p_id and shop_id = v_shop for update;
  if not found then raise exception 'পণ্যটি পাওয়া যায়নি।'; end if;
  if exists (select 1 from public.sale_lines where product_id = p_id) then
    raise exception 'এই পণ্য আগে বিক্রি হয়েছে, তাই মোছা যাবে না। বিক্রির তালিকা থেকে সরাতে "আর্কাইভ করুন" চাপুন।';
  end if;

  perform set_config('app.allow_movement_delete', 'on', true);
  delete from public.stock_movements where product_id = p_id and shop_id = v_shop;
  perform set_config('app.allow_movement_delete', 'off', true);
  delete from public.purchases where product_id = p_id and shop_id = v_shop;
  delete from public.products where id = p_id and shop_id = v_shop;
  return v_photo;
end $$;

create function public.delete_customer(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_shop uuid := public.my_shop_id();
begin
  if v_shop is null then raise exception 'আপনার অ্যাকাউন্টে দোকান যুক্ত নেই।'; end if;
  perform 1 from public.customers where id = p_id and shop_id = v_shop for update;
  if not found then raise exception 'গ্রাহককে পাওয়া যায়নি।'; end if;
  if exists (select 1 from public.sales where customer_id = p_id and kind = 'sale') then
    raise exception 'এই গ্রাহকের কাছে বিক্রির হিসাব আছে, তাই মোছা যাবে না।';
  end if;
  if exists (select 1 from public.payments where customer_id = p_id) then
    raise exception 'এই গ্রাহকের টাকা জমার হিসাব আছে, তাই মোছা যাবে না।';
  end if;
  delete from public.sales where customer_id = p_id and kind = 'opening' and shop_id = v_shop;
  delete from public.customers where id = p_id and shop_id = v_shop;
end $$;

revoke execute on function public.delete_product(uuid) from public, anon;
revoke execute on function public.delete_customer(uuid) from public, anon;
grant execute on function public.delete_product(uuid) to authenticated;
grant execute on function public.delete_customer(uuid) to authenticated;
