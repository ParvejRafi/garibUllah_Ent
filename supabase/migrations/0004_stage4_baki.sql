-- Stage 4: baki khata. Payments, opening dues from the paper book,
-- customer dues with age and average days to pay.
-- Paste into the Supabase SQL Editor (after 0001, 0002 and 0003) and press Run.
--
-- Rules:
--  * A payment is applied to the customer's OLDEST unpaid bill first.
--  * An old baki from the paper book is stored as a bill of kind 'opening'
--    (no products, no stock, no profit). It is paid off like any other bill.
--  * A payment can never be more than what the customer owes.
--  * A repeated request id (double tap) saves nothing twice.

-- ---------------------------------------------------------------------
-- Opening dues are bills in the sales table with kind = 'opening'
-- ---------------------------------------------------------------------

alter table public.sales
  add column kind text not null default 'sale' check (kind in ('sale', 'opening')),
  add column note text;

alter table public.sales
  add constraint sales_opening_needs_customer check (kind = 'sale' or customer_id is not null);

-- ---------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  customer_id uuid not null references public.customers (id),
  amount numeric(12, 2) not null check (amount > 0),
  occurred_on date not null,
  request_id uuid,
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (shop_id, request_id)
);

create index payments_customer_idx on public.payments (customer_id);
create index payments_date_idx on public.payments (shop_id, occurred_on);

-- Which bill each payment went to.
create table public.payment_allocations (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  payment_id uuid not null references public.payments (id),
  sale_id uuid not null references public.sales (id),
  amount numeric(12, 2) not null check (amount > 0)
);

create index payment_allocations_sale_idx on public.payment_allocations (sale_id);
create index payment_allocations_payment_idx on public.payment_allocations (payment_id);

-- ---------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------

-- Old baki from the paper book.
create function public.record_opening_due(
  p_request_id uuid,
  p_customer_id uuid,
  p_amount numeric,
  p_date date,
  p_note text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := public.my_shop_id();
  v_today date := (now() at time zone 'Asia/Dhaka')::date;
  v_date date := coalesce(p_date, v_today);
  v_amount numeric := round(coalesce(p_amount, 0), 2);
  v_id uuid;
begin
  if v_shop is null then raise exception 'আপনার অ্যাকাউন্টে দোকান যুক্ত নেই।'; end if;
  if v_amount <= 0 then raise exception 'বাকির পরিমাণ ০ এর বেশি হতে হবে।'; end if;
  if v_date > v_today then raise exception 'ভবিষ্যতের তারিখ দেওয়া যাবে না।'; end if;
  if not exists (select 1 from public.customers where id = p_customer_id and shop_id = v_shop) then
    raise exception 'গ্রাহক খুঁজে পাওয়া যায়নি।';
  end if;

  select id into v_id from public.sales where shop_id = v_shop and request_id = p_request_id;
  if found then return v_id; end if;

  insert into public.sales
    (shop_id, customer_id, occurred_on, request_id, kind, gross, discount, total,
     paid_at_sale, paid, note)
  values
    (v_shop, p_customer_id, v_date, p_request_id, 'opening', v_amount, 0, v_amount,
     0, 0, nullif(btrim(coalesce(p_note, '')), ''))
  returning id into v_id;
  return v_id;
end $$;

-- Take a payment and apply it to the oldest unpaid bills first.
create function public.record_payment(
  p_request_id uuid,
  p_customer_id uuid,
  p_amount numeric,
  p_date date,
  p_note text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := public.my_shop_id();
  v_today date := (now() at time zone 'Asia/Dhaka')::date;
  v_date date := coalesce(p_date, v_today);
  v_amount numeric := round(coalesce(p_amount, 0), 2);
  v_id uuid;
  v_total_due numeric;
  v_left numeric;
  v_take numeric;
  r record;
begin
  if v_shop is null then raise exception 'আপনার অ্যাকাউন্টে দোকান যুক্ত নেই।'; end if;
  if v_amount <= 0 then raise exception 'টাকার পরিমাণ ০ এর বেশি হতে হবে।'; end if;
  if v_date > v_today then raise exception 'ভবিষ্যতের তারিখ দেওয়া যাবে না।'; end if;

  -- Lock the customer so two phones cannot take a payment at the same time.
  perform 1 from public.customers where id = p_customer_id and shop_id = v_shop for update;
  if not found then raise exception 'গ্রাহক খুঁজে পাওয়া যায়নি।'; end if;

  select id into v_id from public.payments where shop_id = v_shop and request_id = p_request_id;
  if found then return v_id; end if;

  perform 1 from public.sales
    where shop_id = v_shop and customer_id = p_customer_id and status = 'active' and due > 0
    order by occurred_on, created_at, id for update;

  select coalesce(sum(due), 0) into v_total_due from public.sales
    where shop_id = v_shop and customer_id = p_customer_id and status = 'active';

  if v_amount > v_total_due then
    if v_total_due = 0 then
      raise exception 'এই গ্রাহকের কোনো বাকি নেই।';
    end if;
    raise exception 'এই গ্রাহকের মোট বাকি % টাকা। এর বেশি নেওয়া যাবে না।', trim_scale(v_total_due);
  end if;

  insert into public.payments (shop_id, customer_id, amount, occurred_on, request_id, note)
  values (v_shop, p_customer_id, v_amount, v_date, p_request_id, nullif(btrim(coalesce(p_note, '')), ''))
  returning id into v_id;

  v_left := v_amount;
  for r in
    select id, due from public.sales
    where shop_id = v_shop and customer_id = p_customer_id and status = 'active' and due > 0
    order by occurred_on, created_at, id
  loop
    exit when v_left <= 0;
    v_take := least(v_left, r.due);
    update public.sales set paid = paid + v_take where id = r.id;
    insert into public.payment_allocations (shop_id, payment_id, sale_id, amount)
      values (v_shop, v_id, r.id, v_take);
    v_left := v_left - v_take;
  end loop;

  return v_id;
end $$;

-- Cancel a sale. (Replaces the Stage 3 version: a bill that already got
-- payments later cannot be cancelled, because money was collected on it.)
create or replace function public.cancel_sale(p_sale_id uuid, p_reason text, p_date date)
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
  if v_sale.paid > v_sale.paid_at_sale then
    raise exception 'এই বাকির টাকা আদায় হয়েছে, তাই বাতিল করা যাবে না।';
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

-- Today's numbers. Cash received now also counts payments taken that day.
-- Old-book dues are not sales: they never count as sales or profit.
create or replace function public.day_summary(p_date date)
returns table (sales numeric, profit numeric, cash_received numeric)
language sql stable security invoker set search_path = public as $$
  select
    coalesce((select sum(total) from public.sales
              where status = 'active' and kind = 'sale' and occurred_on = p_date), 0)
      - coalesce((select sum(total_value) from public.sale_returns where occurred_on = p_date), 0),
    coalesce((select sum(round(l.qty * l.unit_price, 2) - l.discount - l.qty * l.unit_cost)
              from public.sale_lines l join public.sales s on s.id = l.sale_id
              where s.status = 'active' and s.kind = 'sale' and s.occurred_on = p_date), 0)
      - coalesce((select sum(total_value - cost) from public.sale_returns where occurred_on = p_date), 0),
    coalesce((select sum(paid_at_sale) from public.sales
              where status = 'active' and kind = 'sale' and occurred_on = p_date), 0)
      + coalesce((select sum(amount) from public.payments where occurred_on = p_date), 0)
      - coalesce((select sum(refund_cash) from public.sale_returns where occurred_on = p_date), 0)
$$;

-- Every customer who owes money or has paid before:
-- total due, oldest unpaid date, days unpaid, and average days they take to pay.
create function public.customer_dues(p_today date)
returns table (
  customer_id uuid,
  name text,
  phone text,
  total_due numeric,
  oldest_unpaid_on date,
  days_unpaid integer,
  avg_days_to_pay numeric,
  payments_count integer
)
language sql stable security invoker set search_path = public as $$
  select
    c.id,
    c.name,
    c.phone,
    coalesce(d.due, 0),
    d.oldest,
    case when d.oldest is null then null else p_today - d.oldest end,
    a.avg_days,
    coalesce(a.n, 0)::integer
  from public.customers c
  left join (
    select customer_id,
           sum(due) as due,
           min(occurred_on) filter (where due > 0) as oldest
    from public.sales
    where status = 'active' and customer_id is not null
    group by customer_id
  ) d on d.customer_id = c.id
  left join (
    select s.customer_id,
           round(sum(al.amount * (pay.occurred_on - s.occurred_on)) / nullif(sum(al.amount), 0), 1) as avg_days,
           count(distinct pay.id) as n
    from public.payment_allocations al
    join public.payments pay on pay.id = al.payment_id
    join public.sales s on s.id = al.sale_id
    where s.status = 'active'
    group by s.customer_id
  ) a on a.customer_id = c.id
  where coalesce(d.due, 0) > 0 or a.n is not null
$$;

-- ---------------------------------------------------------------------
-- Security
-- ---------------------------------------------------------------------

alter table public.payments enable row level security;
alter table public.payment_allocations enable row level security;

create policy payments_select on public.payments for select to authenticated
  using (public.is_member(shop_id));
create policy payment_allocations_select on public.payment_allocations for select to authenticated
  using (public.is_member(shop_id));

revoke all on public.payments, public.payment_allocations from anon, authenticated;
grant select on public.payments, public.payment_allocations to authenticated;

revoke execute on function public.record_opening_due(uuid, uuid, numeric, date, text) from public, anon;
revoke execute on function public.record_payment(uuid, uuid, numeric, date, text) from public, anon;
revoke execute on function public.customer_dues(date) from public, anon;
grant execute on function public.record_opening_due(uuid, uuid, numeric, date, text) to authenticated;
grant execute on function public.record_payment(uuid, uuid, numeric, date, text) to authenticated;
grant execute on function public.customer_dues(date) to authenticated;
