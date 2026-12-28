-- Stage 5: reports and rankings, plus bulk product import.
-- Paste into the Supabase SQL Editor (after 0001 to 0004) and press Run.
--
-- Report rules (same as the dashboard):
--  * Cancelled sales are left out. Old-book dues (kind 'opening') are not sales.
--  * A return reduces quantity, sales amount, cost and profit of the day it was made.
--  * Profit is gross profit: sales - discount - the cost saved on each sale line.
--  * All dates are Asia/Dhaka dates given by the app.

-- ---------------------------------------------------------------------
-- Per product: bought, sold, sales amount, cost, profit, stock left.
-- Best sellers are this list sorted by quantity, amount or profit.
-- ---------------------------------------------------------------------
create function public.product_report(p_from date, p_to date)
returns table (
  product_id uuid,
  code text,
  name text,
  unit text,
  qty_bought numeric,
  qty_sold numeric,
  sales_amount numeric,
  cost_of_sold numeric,
  profit numeric,
  stock numeric
)
language sql stable security invoker set search_path = public as $$
  with sold as (
    select l.product_id,
           sum(l.qty) as q,
           sum(round(l.qty * l.unit_price, 2) - l.discount) as amt,
           sum(l.qty * l.unit_cost) as cost
    from public.sale_lines l
    join public.sales s on s.id = l.sale_id
    where s.status = 'active' and s.kind = 'sale' and s.occurred_on between p_from and p_to
    group by l.product_id
  ),
  ret as (
    select sl.product_id, sum(rl.qty) as q, sum(rl.value) as amt, sum(rl.cost) as cost
    from public.sale_return_lines rl
    join public.sale_returns r on r.id = rl.return_id
    join public.sale_lines sl on sl.id = rl.sale_line_id
    where r.occurred_on between p_from and p_to
    group by sl.product_id
  ),
  bought as (
    select product_id, sum(qty) as q
    from public.purchases
    where kind = 'purchase' and occurred_on between p_from and p_to
    group by product_id
  )
  select
    p.id, p.code, p.name, p.unit,
    coalesce(b.q, 0),
    coalesce(s.q, 0) - coalesce(r.q, 0),
    coalesce(s.amt, 0) - coalesce(r.amt, 0),
    coalesce(s.cost, 0) - coalesce(r.cost, 0),
    (coalesce(s.amt, 0) - coalesce(r.amt, 0)) - (coalesce(s.cost, 0) - coalesce(r.cost, 0)),
    p.stock
  from public.products p
  left join sold s on s.product_id = p.id
  left join ret r on r.product_id = p.id
  left join bought b on b.product_id = p.id
  where p.stock > 0 or s.q is not null or r.q is not null or b.q is not null
$$;

-- ---------------------------------------------------------------------
-- Slow products: in stock, nothing sold for p_days days.
-- A product with no sale yet counts from the day it was added,
-- so a new product is never shown as slow.
-- ---------------------------------------------------------------------
create function public.slow_products(p_today date, p_days integer)
returns table (
  product_id uuid,
  code text,
  name text,
  unit text,
  stock numeric,
  avg_cost numeric,
  stuck_value numeric,
  last_sold_on date,
  days_idle integer
)
language sql stable security invoker set search_path = public as $$
  select
    p.id, p.code, p.name, p.unit, p.stock, p.avg_cost,
    round(p.stock * p.avg_cost, 2),
    ls.last_sold,
    p_today - coalesce(ls.last_sold, (p.created_at at time zone 'Asia/Dhaka')::date)
  from public.products p
  left join (
    select l.product_id, max(s.occurred_on) as last_sold
    from public.sale_lines l
    join public.sales s on s.id = l.sale_id
    where s.status = 'active' and s.kind = 'sale'
    group by l.product_id
  ) ls on ls.product_id = p.id
  where p.stock > 0
    and not p.archived
    and p_today - coalesce(ls.last_sold, (p.created_at at time zone 'Asia/Dhaka')::date) >= p_days
  order by 9 desc, 7 desc
$$;

-- ---------------------------------------------------------------------
-- Likely to run out soon: stock divided by the average daily sales of
-- the last 30 days (a product added recently uses its age instead).
-- ---------------------------------------------------------------------
create function public.running_out(p_today date, p_within integer)
returns table (
  product_id uuid,
  code text,
  name text,
  unit text,
  stock numeric,
  per_day numeric,
  days_left numeric
)
language sql stable security invoker set search_path = public as $$
  select p.id, p.code, p.name, p.unit, p.stock,
         round(rate.r, 3),
         round(p.stock / rate.r, 1)
  from public.products p
  join (
    select l.product_id, sum(l.qty) as q
    from public.sale_lines l
    join public.sales s on s.id = l.sale_id
    where s.status = 'active' and s.kind = 'sale'
      and s.occurred_on > p_today - 30 and s.occurred_on <= p_today
    group by l.product_id
  ) sold on sold.product_id = p.id
  cross join lateral (
    select sold.q / greatest(1, least(30, p_today - (p.created_at at time zone 'Asia/Dhaka')::date + 1)) as r
  ) rate
  where p.stock > 0 and not p.archived and rate.r > 0 and p.stock / rate.r <= p_within
  order by 7
$$;

-- What sold in the last 90 days (used to show popular products first).
create function public.product_popularity(p_today date)
returns table (product_id uuid, qty numeric, last_sold_on date)
language sql stable security invoker set search_path = public as $$
  select l.product_id, sum(l.qty), max(s.occurred_on)
  from public.sale_lines l
  join public.sales s on s.id = l.sale_id
  where s.status = 'active' and s.kind = 'sale'
    and s.occurred_on > p_today - 90 and s.occurred_on <= p_today
  group by l.product_id
$$;

-- ---------------------------------------------------------------------
-- Import many products at once (all or nothing).
-- p_rows: [{"name","price","category","brand","unit","low_stock_limit",
--           "barcode","supplier","opening_qty","opening_cost"}, ...]
-- ---------------------------------------------------------------------

create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  request_id uuid,
  rows_count integer not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (shop_id, request_id)
);

create function public.import_products(p_request_id uuid, p_rows jsonb)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := public.my_shop_id();
  v_n integer;
  i integer;
  r jsonb;
  v_row integer;
  v_name text;
  v_price numeric;
  v_low numeric;
  v_barcode text;
  v_sup_name text;
  v_sup uuid;
  v_pid uuid;
  v_qty numeric;
  v_cost numeric;
  v_done integer;
begin
  if v_shop is null then raise exception 'আপনার অ্যাকাউন্টে দোকান যুক্ত নেই।'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'ইমপোর্ট করার মতো কোনো সারি নেই।';
  end if;
  v_n := jsonb_array_length(p_rows);
  if v_n > 2000 then raise exception 'একবারে সর্বোচ্চ ২০০০টি পণ্য ইমপোর্ট করা যায়।'; end if;

  -- Same request again (double tap or retry): nothing is saved twice.
  perform 1 from public.shops where id = v_shop for update;
  select rows_count into v_done from public.import_batches
    where shop_id = v_shop and request_id = p_request_id;
  if found then return v_done; end if;

  for i in 0..v_n - 1 loop
    r := p_rows -> i;
    v_row := i + 2;   -- row number in the sheet (row 1 is the heading)
    v_name := btrim(coalesce(r ->> 'name', ''));
    if v_name = '' then raise exception 'সারি %: পণ্যের নাম নেই।', v_row; end if;
    if exists (select 1 from public.products where shop_id = v_shop and lower(name) = lower(v_name)) then
      raise exception 'সারি %: "%" নামে পণ্য আগেই আছে।', v_row, v_name;
    end if;
    v_price := nullif(r ->> 'price', '')::numeric;
    if v_price is null or v_price < 0 then raise exception 'সারি %: বিক্রির দাম ঠিক নেই।', v_row; end if;
    v_low := coalesce(nullif(r ->> 'low_stock_limit', '')::numeric, 0);
    if v_low < 0 then raise exception 'সারি %: স্টক কমের সীমা ঠিক নেই।', v_row; end if;
    v_barcode := nullif(btrim(coalesce(r ->> 'barcode', '')), '');
    v_qty := nullif(r ->> 'opening_qty', '')::numeric;
    v_cost := nullif(r ->> 'opening_cost', '')::numeric;
    if coalesce(v_qty, 0) < 0 then raise exception 'সারি %: শুরুর স্টক ঠিক নেই।', v_row; end if;
    if coalesce(v_qty, 0) > 0 and (v_cost is null or v_cost < 0) then
      raise exception 'সারি %: শুরুর স্টক দিলে কেনা দামও দিতে হবে।', v_row;
    end if;

    -- Supplier by name; a new name creates the supplier once.
    v_sup := null;
    v_sup_name := nullif(btrim(coalesce(r ->> 'supplier', '')), '');
    if v_sup_name is not null then
      select id into v_sup from public.suppliers
        where shop_id = v_shop and lower(name) = lower(v_sup_name) limit 1;
      if v_sup is null then
        insert into public.suppliers (shop_id, name) values (v_shop, v_sup_name) returning id into v_sup;
      end if;
    end if;

    begin
      insert into public.products
        (shop_id, name, category, brand, unit, price, low_stock_limit, barcode, supplier_id)
      values
        (v_shop, v_name,
         btrim(coalesce(r ->> 'category', '')),
         btrim(coalesce(r ->> 'brand', '')),
         coalesce(nullif(btrim(coalesce(r ->> 'unit', '')), ''), 'টি'),
         v_price, v_low, v_barcode, v_sup)
      returning id into v_pid;
    exception when unique_violation then
      raise exception 'সারি %: এই বারকোড দিয়ে আরেকটি পণ্য আছে।', v_row;
    end;

    if coalesce(v_qty, 0) > 0 then
      perform public.record_stock_in(gen_random_uuid(), v_pid, v_qty, v_cost, null, v_sup, 'opening');
    end if;
  end loop;

  insert into public.import_batches (shop_id, request_id, rows_count) values (v_shop, p_request_id, v_n);
  return v_n;
end $$;

-- ---------------------------------------------------------------------
-- Security
-- ---------------------------------------------------------------------

alter table public.import_batches enable row level security;
create policy import_batches_select on public.import_batches for select to authenticated
  using (public.is_member(shop_id));
revoke all on public.import_batches from anon, authenticated;
grant select on public.import_batches to authenticated;

revoke execute on function public.product_report(date, date) from public, anon;
revoke execute on function public.slow_products(date, integer) from public, anon;
revoke execute on function public.running_out(date, integer) from public, anon;
revoke execute on function public.product_popularity(date) from public, anon;
revoke execute on function public.import_products(uuid, jsonb) from public, anon;
grant execute on function public.product_report(date, date) to authenticated;
grant execute on function public.slow_products(date, integer) to authenticated;
grant execute on function public.running_out(date, integer) to authenticated;
grant execute on function public.product_popularity(date) to authenticated;
grant execute on function public.import_products(uuid, jsonb) to authenticated;
