-- Stage 7: quick sale (only the total amount) and day-by-day sales numbers.
-- Paste into the Supabase SQL Editor (after 0001 to 0007) and press Run.
--
-- Quick sale (kind 'quick'):
--  * For a busy moment: only the total amount is typed, no products are chosen.
--  * It counts as a sale on its date, the cash/baki is the same as a normal sale,
--    and a baki needs a customer, as always.
--  * It does NOT change stock (no products are known).
--  * Profit: if the buying cost is typed, profit = amount - cost. If it is left
--    empty, the sale's profit is unknown: it is left out of profit and reported
--    separately, so profit is never made up.
--  * A quick sale can be cancelled like any sale (no returns: it has no products).

-- ---------------------------------------------------------------------
-- Table changes
-- ---------------------------------------------------------------------

alter table public.sales drop constraint sales_kind_check;
alter table public.sales
  add constraint sales_kind_check check (kind in ('sale', 'opening', 'quick'));

alter table public.sales drop constraint sales_opening_needs_customer;
alter table public.sales
  add constraint sales_opening_needs_customer check (kind <> 'opening' or customer_id is not null);

alter table public.sales
  add column quick_cost numeric(12, 2) check (quick_cost >= 0);

-- ---------------------------------------------------------------------
-- Quick sale
-- ---------------------------------------------------------------------

create function public.record_quick_sale(
  p_request_id uuid,
  p_customer_id uuid,
  p_amount numeric,
  p_paid numeric,
  p_cost numeric,
  p_note text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := public.my_shop_id();
  v_date date := (now() at time zone 'Asia/Dhaka')::date;
  v_amount numeric := round(coalesce(p_amount, 0), 2);
  v_paid numeric := round(coalesce(p_paid, 0), 2);
  v_cost numeric := round(p_cost, 2);
  v_id uuid;
begin
  if v_shop is null then raise exception 'আপনার অ্যাকাউন্টে দোকান যুক্ত নেই।'; end if;
  if v_amount <= 0 then raise exception 'বিক্রির টাকা ০ এর বেশি হতে হবে।'; end if;
  if v_paid < 0 or v_paid > v_amount then
    raise exception 'পাওয়া টাকা মোট দামের বেশি হতে পারে না।';
  end if;
  if v_cost is not null and v_cost < 0 then raise exception 'কেনা দাম ঠিক নেই।'; end if;
  if v_amount - v_paid > 0 and p_customer_id is null then
    raise exception 'বাকি থাকলে গ্রাহক বেছে নিতে হবে। গ্রাহক যোগ করুন।';
  end if;
  if p_customer_id is not null and not exists (
    select 1 from public.customers where id = p_customer_id and shop_id = v_shop
  ) then
    raise exception 'গ্রাহক খুঁজে পাওয়া যায়নি।';
  end if;

  -- Same request again (double tap or retry): return the first result.
  select id into v_id from public.sales where shop_id = v_shop and request_id = p_request_id;
  if found then return v_id; end if;

  insert into public.sales
    (shop_id, customer_id, occurred_on, request_id, kind, gross, discount, total,
     paid_at_sale, paid, quick_cost, note)
  values
    (v_shop, p_customer_id, v_date, p_request_id, 'quick', v_amount, 0, v_amount,
     v_paid, v_paid, v_cost, nullif(btrim(coalesce(p_note, '')), ''))
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Numbers per day
-- ---------------------------------------------------------------------

-- One row per Dhaka date from p_from to p_to (at most 400 days), days with
-- no sales included as zeros. Cancelled sales are left out (as if they never
-- happened); returns reduce the day they were made; old-book dues are not sales.
--   sales           money of goods sold (after discount, minus returns)
--   profit          gross profit (before rent and salaries); quick sales
--                   without a buying cost are not in it
--   cash_received   cash at sale + baki collected - cash refunded
--   cash_at_sale    cash taken at the counter for that day's sales
--   baki_given      part of that day's sales not paid at the counter
--   collected       baki collected that day
--   refunded        cash handed back for returns that day
--   returns_value   value of goods returned that day
--   bills           number of sales that day
--   no_cost_sales   quick sales of that day with no buying cost (profit unknown)
create function public.period_summary(p_from date, p_to date)
returns table (
  day date,
  sales numeric,
  profit numeric,
  cash_received numeric,
  cash_at_sale numeric,
  baki_given numeric,
  collected numeric,
  refunded numeric,
  returns_value numeric,
  bills integer,
  no_cost_sales numeric
)
language plpgsql stable security invoker set search_path = public as $$
begin
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'শুরুর তারিখ শেষ তারিখের আগে হতে হবে।';
  end if;
  if p_to - p_from > 400 then
    raise exception 'একবারে সর্বোচ্চ ৪০০ দিনের হিসাব দেখা যায়।';
  end if;

  return query
  with days as (
    select d::date as day from generate_series(p_from, p_to, interval '1 day') d
  ),
  s as (
    select occurred_on as day,
           sum(total) as total,
           sum(paid_at_sale) as cash,
           sum(total - paid_at_sale) as baki,
           count(*) as n,
           sum(case when kind = 'quick' and quick_cost is not null then total - quick_cost else 0 end) as quick_profit,
           sum(case when kind = 'quick' and quick_cost is null then total else 0 end) as no_cost
    from public.sales
    where status = 'active' and kind in ('sale', 'quick') and occurred_on between p_from and p_to
    group by occurred_on
  ),
  lp as (
    select s2.occurred_on as day,
           sum(round(l.qty * l.unit_price, 2) - l.discount - l.qty * l.unit_cost) as profit
    from public.sale_lines l
    join public.sales s2 on s2.id = l.sale_id
    where s2.status = 'active' and s2.kind = 'sale' and s2.occurred_on between p_from and p_to
    group by s2.occurred_on
  ),
  r as (
    select occurred_on as day,
           sum(total_value) as value,
           sum(total_value - cost) as profit,
           sum(refund_cash) as refund
    from public.sale_returns
    where occurred_on between p_from and p_to
    group by occurred_on
  ),
  p as (
    select occurred_on as day, sum(amount) as amount
    from public.payments
    where occurred_on between p_from and p_to
    group by occurred_on
  )
  select
    days.day,
    coalesce(s.total, 0) - coalesce(r.value, 0),
    round(coalesce(lp.profit, 0) + coalesce(s.quick_profit, 0) - coalesce(r.profit, 0), 2),
    coalesce(s.cash, 0) + coalesce(p.amount, 0) - coalesce(r.refund, 0),
    coalesce(s.cash, 0),
    coalesce(s.baki, 0),
    coalesce(p.amount, 0),
    coalesce(r.refund, 0),
    coalesce(r.value, 0),
    coalesce(s.n, 0)::integer,
    coalesce(s.no_cost, 0)
  from days
  left join s on s.day = days.day
  left join lp on lp.day = days.day
  left join r on r.day = days.day
  left join p on p.day = days.day
  order by days.day;
end $$;

-- The home screen numbers now include quick sales too (same rules as above).
create or replace function public.day_summary(p_date date)
returns table (sales numeric, profit numeric, cash_received numeric)
language sql stable security invoker set search_path = public as $$
  select ps.sales, ps.profit, ps.cash_received from public.period_summary(p_date, p_date) ps
$$;

-- ---------------------------------------------------------------------
-- Security
-- ---------------------------------------------------------------------

revoke execute on function public.record_quick_sale(uuid, uuid, numeric, numeric, numeric, text) from public, anon;
revoke execute on function public.period_summary(date, date) from public, anon;
grant execute on function public.record_quick_sale(uuid, uuid, numeric, numeric, numeric, text) to authenticated;
grant execute on function public.period_summary(date, date) to authenticated;
