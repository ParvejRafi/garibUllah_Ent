-- Stage 3: customers, sales, returns, cancellation, profit.
-- Paste into the Supabase SQL Editor (after 0001 and 0002) and press Run.
--
-- Rules implemented here:
--  * Every sale / return / cancel is ONE transaction (one function call).
--  * The average buying cost at the time of sale is saved on every sale line
--    (sale_lines.unit_cost), so later purchases never change old profit.
--  * Profit = price x qty - discount share - saved cost  (gross profit,
--    before rent and salaries).
--  * Whole-sale discount is spread over the lines by value (exact to the poisha).
--  * A repeated request id (double tap) saves nothing twice.
--  * Products are locked while selling, so two phones cannot sell the last item.
--  * Returns are dated adjustments (they reduce that day's sales and profit and
--    reduce the baki first). A cancel removes the sale completely.

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null default public.my_shop_id() references public.shops (id),
  name text not null check (length(btrim(name)) > 0),
  phone text,
  created_at timestamptz not null default now()
);

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  customer_id uuid references public.customers (id),
  occurred_on date not null,
  request_id uuid,
  gross numeric(12, 2) not null check (gross >= 0),       -- before discount
  discount numeric(12, 2) not null default 0 check (discount >= 0),
  total numeric(12, 2) not null check (total >= 0),       -- gross - discount
  paid_at_sale numeric(12, 2) not null check (paid_at_sale >= 0),
  paid numeric(12, 2) not null check (paid >= 0),         -- settled so far (later collections add here)
  returned_total numeric(12, 2) not null default 0 check (returned_total >= 0),
  refunded numeric(12, 2) not null default 0 check (refunded >= 0),
  status text not null default 'active' check (status in ('active', 'cancelled')),
  cancelled_on date,
  cancel_reason text,
  cancel_refund numeric(12, 2) not null default 0,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  due numeric(12, 2) generated always as (
    case when status = 'cancelled' then 0
         else total - returned_total - paid + refunded end
  ) stored,
  check (due >= 0),
  unique (shop_id, request_id)
);

create index sales_date_idx on public.sales (shop_id, occurred_on);
create index sales_customer_idx on public.sales (customer_id);

create table public.sale_lines (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  sale_id uuid not null references public.sales (id),
  line_no integer not null,
  product_id uuid not null references public.products (id),
  product_name text not null,
  qty numeric(12, 3) not null check (qty > 0),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  discount numeric(12, 2) not null default 0 check (discount >= 0),   -- share of the whole-sale discount
  unit_cost numeric(14, 4) not null check (unit_cost >= 0),           -- average cost SAVED at sale time
  returned_qty numeric(12, 3) not null default 0,
  returned_value numeric(12, 2) not null default 0,
  check (returned_qty >= 0 and returned_qty <= qty)
);

create index sale_lines_sale_idx on public.sale_lines (sale_id);
create index sale_lines_product_idx on public.sale_lines (product_id);

create table public.sale_returns (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  sale_id uuid not null references public.sales (id),
  occurred_on date not null,
  request_id uuid,
  total_value numeric(12, 2) not null check (total_value >= 0),   -- value of returned goods
  cost numeric(14, 4) not null,                                    -- saved cost of returned goods
  refund_cash numeric(12, 2) not null default 0,                   -- cash handed back to the customer
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (shop_id, request_id)
);

create index sale_returns_date_idx on public.sale_returns (shop_id, occurred_on);

create table public.sale_return_lines (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  return_id uuid not null references public.sale_returns (id),
  sale_line_id uuid not null references public.sale_lines (id),
  qty numeric(12, 3) not null check (qty > 0),
  value numeric(12, 2) not null,
  cost numeric(14, 4) not null
);

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------

-- Spread a discount over amounts by value so the shares add up exactly
-- (largest remainder, to the poisha).
create function public.allocate_discount(p_amounts numeric[], p_discount numeric)
returns numeric[]
language plpgsql immutable as $$
declare
  n integer := coalesce(array_length(p_amounts, 1), 0);
  s numeric := 0;
  d numeric;
  shares numeric[] := '{}';
  fracs numeric[] := '{}';
  raw numeric;
  left_ numeric;
  best integer;
  i integer;
begin
  if n = 0 then return '{}'::numeric[]; end if;
  for i in 1..n loop
    s := s + round(p_amounts[i] * 100);
  end loop;
  d := round(coalesce(p_discount, 0) * 100);
  if d <= 0 or s <= 0 then
    for i in 1..n loop shares := shares || 0::numeric; end loop;
    return shares;
  end if;
  d := least(d, s);
  for i in 1..n loop
    raw := round(p_amounts[i] * 100) * d / s;
    shares := shares || floor(raw);
    fracs := fracs || (raw - floor(raw));
  end loop;
  left_ := d;
  for i in 1..n loop left_ := left_ - shares[i]; end loop;
  while left_ > 0 loop
    best := 1;
    for i in 2..n loop
      if fracs[i] > fracs[best] then best := i; end if;
    end loop;
    shares[best] := shares[best] + 1;
    fracs[best] := -1;
    left_ := left_ - 1;
  end loop;
  for i in 1..n loop shares[i] := shares[i] / 100; end loop;
  return shares;
end $$;

-- Put goods back into stock at their original cost (weighted average).
-- Call BEFORE inserting the stock movement. Internal: not callable by users.
create function public.restore_avg_cost(p_product uuid, p_qty numeric, p_cost numeric)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.products
    set avg_cost = round((stock * avg_cost + p_qty * p_cost) / (stock + p_qty), 4)
    where id = p_product;
end $$;

-- ---------------------------------------------------------------------
-- Sale
-- ---------------------------------------------------------------------

-- p_lines: [{"product_id": "...", "qty": 2, "unit_price": 150}, ...]
create function public.record_sale(
  p_request_id uuid,
  p_customer_id uuid,
  p_date date,
  p_lines jsonb,
  p_discount numeric,
  p_paid numeric
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := public.my_shop_id();
  v_date date := coalesce(p_date, (now() at time zone 'Asia/Dhaka')::date);
  v_discount numeric := coalesce(p_discount, 0);
  v_paid numeric := coalesce(p_paid, 0);
  v_n integer;
  i integer;
  v_pid uuid[] := '{}';
  v_qty numeric[] := '{}';
  v_price numeric[] := '{}';
  v_gross numeric[] := '{}';
  v_shares numeric[];
  v_gross_total numeric := 0;
  v_total numeric;
  v_id uuid;
  v_found integer;
  v_expected integer;
  r record;
  v_prod public.products;
begin
  if v_shop is null then raise exception 'আপনার অ্যাকাউন্টে দোকান যুক্ত নেই।'; end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'কোনো পণ্য নেওয়া হয়নি। আগে পণ্য বেছে নিন।';
  end if;

  v_n := jsonb_array_length(p_lines);
  for i in 0..v_n - 1 loop
    v_pid := v_pid || (p_lines -> i ->> 'product_id')::uuid;
    v_qty := v_qty || (p_lines -> i ->> 'qty')::numeric;
    v_price := v_price || (p_lines -> i ->> 'unit_price')::numeric;
    if v_qty[i + 1] is null or v_qty[i + 1] <= 0 then
      raise exception 'পরিমাণ ০ এর বেশি হতে হবে।';
    end if;
    if v_price[i + 1] is null or v_price[i + 1] < 0 then
      raise exception 'বিক্রির দাম ঠিক নেই।';
    end if;
    v_gross := v_gross || round(v_qty[i + 1] * v_price[i + 1], 2);
    v_gross_total := v_gross_total + v_gross[i + 1];
  end loop;

  if v_discount < 0 or v_discount > v_gross_total then
    raise exception 'ছাড়ের পরিমাণ ঠিক নেই। ছাড় মোট দামের বেশি হতে পারে না।';
  end if;
  v_total := v_gross_total - v_discount;
  if v_paid < 0 or v_paid > v_total then
    raise exception 'পাওয়া টাকা মোট দামের বেশি হতে পারে না।';
  end if;
  if v_total - v_paid > 0 and p_customer_id is null then
    raise exception 'বাকি থাকলে গ্রাহক বেছে নিতে হবে। গ্রাহক যোগ করুন।';
  end if;
  if p_customer_id is not null and not exists (
    select 1 from public.customers where id = p_customer_id and shop_id = v_shop
  ) then
    raise exception 'গ্রাহক খুঁজে পাওয়া যায়নি।';
  end if;

  -- Lock every product in a fixed order: two phones selling the last item
  -- take turns, and the second one sees the real remaining stock.
  select count(*) into v_found from (
    select id from public.products
    where id = any (v_pid) and shop_id = v_shop
    order by id for update
  ) locked;
  select count(distinct x) into v_expected from unnest(v_pid) as x;
  if v_found <> v_expected then raise exception 'একটি পণ্য খুঁজে পাওয়া যায়নি।'; end if;

  -- Same request again (double tap or retry): return the first result.
  select id into v_id from public.sales where shop_id = v_shop and request_id = p_request_id;
  if found then return v_id; end if;

  for r in
    select p.id, p.name, p.unit, p.stock, p.archived, sum(q.qty) as wanted
    from public.products p
    join (select unnest(v_pid) as pid, unnest(v_qty) as qty) q on q.pid = p.id
    group by p.id
  loop
    if r.archived then raise exception '"%" আর্কাইভ করা আছে, বিক্রি করা যাবে না।', r.name; end if;
    if r.wanted > r.stock then
      if r.stock <= 0 then
        raise exception '"%" এর স্টক শেষ। বিক্রি করা যাবে না।', r.name;
      else
        raise exception '"%" এর স্টকে মাত্র % % আছে। % % বিক্রি করা যাবে না।',
          r.name, trim_scale(r.stock), r.unit, trim_scale(r.wanted), r.unit;
      end if;
    end if;
  end loop;

  v_shares := public.allocate_discount(v_gross, v_discount);

  insert into public.sales
    (shop_id, customer_id, occurred_on, request_id, gross, discount, total, paid_at_sale, paid)
  values
    (v_shop, p_customer_id, v_date, p_request_id, v_gross_total, v_discount, v_total, v_paid, v_paid)
  returning id into v_id;

  for i in 1..v_n loop
    select * into v_prod from public.products where id = v_pid[i];
    insert into public.sale_lines
      (shop_id, sale_id, line_no, product_id, product_name, qty, unit_price, discount, unit_cost)
    values
      (v_shop, v_id, i, v_pid[i], v_prod.name, v_qty[i], v_price[i], v_shares[i], v_prod.avg_cost);
    insert into public.stock_movements
      (shop_id, product_id, kind, qty_change, unit_cost, ref_id, occurred_on)
    values
      (v_shop, v_pid[i], 'sale', -v_qty[i], v_prod.avg_cost, v_id, v_date);
  end loop;

  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Customer return
-- ---------------------------------------------------------------------

-- p_lines: [{"sale_line_id": "...", "qty": 1}, ...]
-- The returned goods go back to stock at the cost saved on the sale.
-- The value first reduces the baki of that sale; any extra is handed back as cash.
create function public.record_return(
  p_request_id uuid,
  p_sale_id uuid,
  p_date date,
  p_lines jsonb,
  p_note text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := public.my_shop_id();
  v_date date := coalesce(p_date, (now() at time zone 'Asia/Dhaka')::date);
  v_sale public.sales;
  v_line public.sale_lines;
  v_id uuid;
  v_n integer;
  i integer;
  v_ids uuid[] := '{}';
  v_qty numeric[] := '{}';
  v_val numeric[] := '{}';
  v_cost numeric[] := '{}';
  v_net numeric;
  v_total_value numeric := 0;
  v_total_cost numeric := 0;
  v_extra numeric;
  v_refund numeric;
begin
  if v_shop is null then raise exception 'আপনার অ্যাকাউন্টে দোকান যুক্ত নেই।'; end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'কোন পণ্য ফেরত এসেছে তা বেছে নিন।';
  end if;

  select * into v_sale from public.sales where id = p_sale_id and shop_id = v_shop for update;
  if not found then raise exception 'বিক্রি খুঁজে পাওয়া যায়নি।'; end if;

  select id into v_id from public.sale_returns where shop_id = v_shop and request_id = p_request_id;
  if found then return v_id; end if;

  if v_sale.status <> 'active' then raise exception 'বাতিল করা বিক্রিতে ফেরত নেওয়া যায় না।'; end if;

  v_n := jsonb_array_length(p_lines);
  for i in 0..v_n - 1 loop
    v_ids := v_ids || (p_lines -> i ->> 'sale_line_id')::uuid;
    v_qty := v_qty || (p_lines -> i ->> 'qty')::numeric;
  end loop;
  if (select count(distinct x) from unnest(v_ids) as x) <> v_n then
    raise exception 'একই পণ্য দুইবার দেওয়া হয়েছে।';
  end if;

  for i in 1..v_n loop
    select * into v_line from public.sale_lines
      where id = v_ids[i] and sale_id = p_sale_id for update;
    if not found then raise exception 'এই বিক্রিতে পণ্যটি পাওয়া যায়নি।'; end if;
    if v_qty[i] is null or v_qty[i] <= 0 then raise exception 'ফেরতের পরিমাণ ০ এর বেশি হতে হবে।'; end if;
    if v_qty[i] > v_line.qty - v_line.returned_qty then
      raise exception '"%" এর আর মাত্র % টি ফেরত নেওয়া যায়।',
        v_line.product_name, trim_scale(v_line.qty - v_line.returned_qty);
    end if;
    v_net := round(v_line.qty * v_line.unit_price, 2) - v_line.discount;
    if v_qty[i] = v_line.qty - v_line.returned_qty then
      v_val := v_val || (v_net - v_line.returned_value);   -- last part: no rounding leftover
    else
      v_val := v_val || round(v_net * v_qty[i] / v_line.qty, 2);
    end if;
    v_cost := v_cost || round(v_qty[i] * v_line.unit_cost, 4);
    v_total_value := v_total_value + v_val[i];
    v_total_cost := v_total_cost + v_cost[i];
  end loop;

  -- Lock the products before changing stock and average cost.
  perform 1 from public.products
    where id in (select product_id from public.sale_lines where id = any (v_ids))
    order by id for update;

  -- Value reduces baki first; anything beyond that is cash given back.
  v_extra := (v_sale.paid - v_sale.refunded) - (v_sale.total - v_sale.returned_total - v_total_value);
  v_refund := greatest(0, v_extra);

  insert into public.sale_returns
    (shop_id, sale_id, occurred_on, request_id, total_value, cost, refund_cash, note)
  values
    (v_shop, p_sale_id, v_date, p_request_id, v_total_value, v_total_cost, v_refund, nullif(btrim(coalesce(p_note, '')), ''))
  returning id into v_id;

  for i in 1..v_n loop
    select * into v_line from public.sale_lines where id = v_ids[i];
    insert into public.sale_return_lines (shop_id, return_id, sale_line_id, qty, value, cost)
      values (v_shop, v_id, v_ids[i], v_qty[i], v_val[i], v_cost[i]);
    update public.sale_lines
      set returned_qty = returned_qty + v_qty[i], returned_value = returned_value + v_val[i]
      where id = v_ids[i];
    perform public.restore_avg_cost(v_line.product_id, v_qty[i], v_line.unit_cost);
    insert into public.stock_movements
      (shop_id, product_id, kind, qty_change, unit_cost, ref_id, occurred_on)
    values
      (v_shop, v_line.product_id, 'return', v_qty[i], v_line.unit_cost, v_id, v_date);
  end loop;

  update public.sales
    set returned_total = returned_total + v_total_value,
        refunded = refunded + v_refund
    where id = p_sale_id;

  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Cancel a whole sale (for a mistake). Stock, profit and baki are put right.
-- ---------------------------------------------------------------------

create function public.cancel_sale(p_sale_id uuid, p_reason text, p_date date)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := public.my_shop_id();
  v_date date := coalesce(p_date, (now() at time zone 'Asia/Dhaka')::date);
  v_sale public.sales;
  r public.sale_lines;
begin
  if v_shop is null then raise exception 'আপনার অ্যাকাউন্টে দোকান যুক্ত নেই।'; end if;
  select * into v_sale from public.sales where id = p_sale_id and shop_id = v_shop for update;
  if not found then raise exception 'বিক্রি খুঁজে পাওয়া যায়নি।'; end if;
  if v_sale.status = 'cancelled' then return p_sale_id; end if;   -- already done
  if v_sale.returned_total > 0 then
    raise exception 'এই বিক্রিতে ফেরত নেওয়া হয়েছে, তাই পুরো বিক্রি বাতিল করা যাবে না।';
  end if;

  perform 1 from public.products
    where id in (select product_id from public.sale_lines where sale_id = p_sale_id)
    order by id for update;

  for r in select * from public.sale_lines where sale_id = p_sale_id order by line_no loop
    perform public.restore_avg_cost(r.product_id, r.qty, r.unit_cost);
    insert into public.stock_movements
      (shop_id, product_id, kind, qty_change, unit_cost, ref_id, occurred_on)
    values
      (v_shop, r.product_id, 'sale_cancel', r.qty, r.unit_cost, p_sale_id, v_date);
  end loop;

  update public.sales
    set status = 'cancelled',
        cancelled_on = v_date,
        cancel_reason = nullif(btrim(coalesce(p_reason, '')), ''),
        cancel_refund = paid - refunded
    where id = p_sale_id;
  return p_sale_id;
end $$;

-- ---------------------------------------------------------------------
-- Numbers for the dashboard
-- ---------------------------------------------------------------------

-- Sales, gross profit and cash received for one Dhaka date.
-- Cancelled sales are left out. Returns reduce the day they were made.
create function public.day_summary(p_date date)
returns table (sales numeric, profit numeric, cash_received numeric)
language sql stable security invoker set search_path = public as $$
  select
    coalesce((select sum(total) from public.sales
              where status = 'active' and occurred_on = p_date), 0)
      - coalesce((select sum(total_value) from public.sale_returns where occurred_on = p_date), 0),
    coalesce((select sum(round(l.qty * l.unit_price, 2) - l.discount - l.qty * l.unit_cost)
              from public.sale_lines l join public.sales s on s.id = l.sale_id
              where s.status = 'active' and s.occurred_on = p_date), 0)
      - coalesce((select sum(total_value - cost) from public.sale_returns where occurred_on = p_date), 0),
    coalesce((select sum(paid_at_sale) from public.sales
              where status = 'active' and occurred_on = p_date), 0)
      - coalesce((select sum(refund_cash) from public.sale_returns where occurred_on = p_date), 0)
$$;

-- Total baki (money customers still owe).
create function public.total_baki() returns numeric
language sql stable security invoker set search_path = public as $$
  select coalesce(sum(due), 0) from public.sales where status = 'active'
$$;

-- ---------------------------------------------------------------------
-- Security
-- ---------------------------------------------------------------------

alter table public.customers enable row level security;
alter table public.sales enable row level security;
alter table public.sale_lines enable row level security;
alter table public.sale_returns enable row level security;
alter table public.sale_return_lines enable row level security;

create policy customers_select on public.customers for select to authenticated
  using (public.is_member(shop_id));
create policy customers_insert on public.customers for insert to authenticated
  with check (public.is_member(shop_id));
create policy customers_update on public.customers for update to authenticated
  using (public.is_member(shop_id)) with check (public.is_member(shop_id));
create policy sales_select on public.sales for select to authenticated
  using (public.is_member(shop_id));
create policy sale_lines_select on public.sale_lines for select to authenticated
  using (public.is_member(shop_id));
create policy sale_returns_select on public.sale_returns for select to authenticated
  using (public.is_member(shop_id));
create policy sale_return_lines_select on public.sale_return_lines for select to authenticated
  using (public.is_member(shop_id));

revoke all on public.customers, public.sales, public.sale_lines,
  public.sale_returns, public.sale_return_lines from anon, authenticated;
grant select on public.customers, public.sales, public.sale_lines,
  public.sale_returns, public.sale_return_lines to authenticated;
grant insert (name, phone) on public.customers to authenticated;
grant update (name, phone) on public.customers to authenticated;

revoke execute on function public.allocate_discount(numeric[], numeric) from public, anon;
revoke execute on function public.restore_avg_cost(uuid, numeric, numeric) from public, anon, authenticated;
revoke execute on function public.record_sale(uuid, uuid, date, jsonb, numeric, numeric) from public, anon;
revoke execute on function public.record_return(uuid, uuid, date, jsonb, text) from public, anon;
revoke execute on function public.cancel_sale(uuid, text, date) from public, anon;
revoke execute on function public.day_summary(date) from public, anon;
revoke execute on function public.total_baki() from public, anon;
grant execute on function public.allocate_discount(numeric[], numeric) to authenticated;
grant execute on function public.record_sale(uuid, uuid, date, jsonb, numeric, numeric) to authenticated;
grant execute on function public.record_return(uuid, uuid, date, jsonb, text) to authenticated;
grant execute on function public.cancel_sale(uuid, text, date) to authenticated;
grant execute on function public.day_summary(date) to authenticated;
grant execute on function public.total_baki() to authenticated;
