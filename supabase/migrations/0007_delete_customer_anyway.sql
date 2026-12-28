-- Owner's right to delete ANY customer, even one who still owes money.
-- Paste into the Supabase SQL Editor (after 0001 to 0006) and press Run.
--
-- Deleting a customer wipes everything of theirs, as if it never happened:
--  * their bills (sales and old-book dues), returns and payments are removed,
--  * goods still sold to them go back into stock (at the saved cost),
--  * so sales, profit, cash and baki numbers no longer include them.
-- The app asks for a clear confirmation first. This cannot be undone.

create or replace function public.delete_customer(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := public.my_shop_id();
  v_today date := (now() at time zone 'Asia/Dhaka')::date;
  r record;
begin
  if v_shop is null then raise exception 'আপনার অ্যাকাউন্টে দোকান যুক্ত নেই।'; end if;
  perform 1 from public.customers where id = p_id and shop_id = v_shop for update;
  if not found then raise exception 'গ্রাহককে পাওয়া যায়নি।'; end if;

  -- Lock the products involved (in id order, same as every other function).
  perform 1 from public.products
    where id in (
      select l.product_id from public.sale_lines l
      join public.sales s on s.id = l.sale_id
      where s.customer_id = p_id and s.shop_id = v_shop)
    order by id for update;

  -- Goods of still-active sales go back to stock (returned part is already back).
  for r in
    select l.product_id, l.qty - l.returned_qty as qty, l.unit_cost, s.id as sale_id
    from public.sale_lines l
    join public.sales s on s.id = l.sale_id
    where s.customer_id = p_id and s.shop_id = v_shop and s.status = 'active' and s.kind = 'sale'
      and l.qty - l.returned_qty > 0
    order by l.sale_id, l.line_no
  loop
    perform public.restore_avg_cost(r.product_id, r.qty, r.unit_cost);
    insert into public.stock_movements
      (shop_id, product_id, kind, qty_change, unit_cost, ref_id, reason, occurred_on)
    values
      (v_shop, r.product_id, 'sale_cancel', r.qty, r.unit_cost, r.sale_id, 'গ্রাহক মুছে ফেলা হয়েছে', v_today);
  end loop;

  delete from public.sale_return_lines
    where return_id in (select id from public.sale_returns
      where sale_id in (select id from public.sales where customer_id = p_id and shop_id = v_shop));
  delete from public.sale_returns
    where sale_id in (select id from public.sales where customer_id = p_id and shop_id = v_shop);
  delete from public.payment_allocations
    where payment_id in (select id from public.payments where customer_id = p_id and shop_id = v_shop)
       or sale_id in (select id from public.sales where customer_id = p_id and shop_id = v_shop);
  delete from public.payments where customer_id = p_id and shop_id = v_shop;
  delete from public.sale_lines
    where sale_id in (select id from public.sales where customer_id = p_id and shop_id = v_shop);
  delete from public.sales where customer_id = p_id and shop_id = v_shop;
  delete from public.customers where id = p_id and shop_id = v_shop;
end $$;
