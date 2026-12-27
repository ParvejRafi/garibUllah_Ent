-- Stage 2: shop, members, suppliers, products, stock movements, stock-in.
-- Paste this whole file into the Supabase SQL Editor and press Run.
-- Money is numeric (exact), never floating point.
-- Stock only changes through stock_movements, written by the functions below.

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------

create table public.shops (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  next_product_no integer not null default 1,
  created_at timestamptz not null default now()
);

-- Who may use which shop. Staff accounts can be added later with role 'staff'.
create table public.shop_members (
  shop_id uuid not null references public.shops (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'staff')),
  primary key (shop_id, user_id)
);

-- Helpers used by the security rules and column defaults.
create function public.my_shop_id() returns uuid
language sql stable security definer set search_path = public as $$
  select shop_id from public.shop_members where user_id = auth.uid() limit 1
$$;

create function public.is_member(p_shop uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.shop_members
    where shop_id = p_shop and user_id = auth.uid()
  )
$$;

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null default public.my_shop_id() references public.shops (id),
  name text not null check (length(btrim(name)) > 0),
  phone text,
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null default public.my_shop_id() references public.shops (id),
  code text not null,                       -- P-0001, set automatically
  name text not null check (length(btrim(name)) > 0),
  category text not null default '',
  brand text not null default '',           -- brand / model
  photo_path text,                          -- path in the private product-photos bucket
  unit text not null default 'টি',
  price numeric(12, 2) not null check (price >= 0),
  avg_cost numeric(14, 4) not null default 0 check (avg_cost >= 0),
  stock numeric(12, 3) not null default 0 check (stock >= 0),
  low_stock_limit numeric(12, 3) not null default 0 check (low_stock_limit >= 0),
  barcode text,
  supplier_id uuid references public.suppliers (id),
  archived boolean not null default false,  -- archive instead of delete
  created_at timestamptz not null default now(),
  unique (shop_id, code)
);

create unique index products_barcode_unique
  on public.products (shop_id, barcode) where barcode is not null;

-- Every stock change is one row here. products.stock is kept equal to the sum.
create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  product_id uuid not null references public.products (id),
  kind text not null check (kind in
    ('opening', 'purchase', 'sale', 'sale_cancel', 'return', 'correction')),
  qty_change numeric(12, 3) not null check (qty_change <> 0),
  unit_cost numeric(14, 4),
  reason text,
  ref_id uuid,
  request_id uuid,                          -- stops a double tap from saving twice
  occurred_on date not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (shop_id, request_id)
);

create index stock_movements_product_idx on public.stock_movements (product_id);

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  product_id uuid not null references public.products (id),
  supplier_id uuid references public.suppliers (id),
  kind text not null check (kind in ('purchase', 'opening')),
  qty numeric(12, 3) not null check (qty > 0),
  unit_cost numeric(14, 4) not null check (unit_cost >= 0),
  occurred_on date not null,
  request_id uuid,
  created_at timestamptz not null default now(),
  unique (shop_id, request_id)
);

-- ---------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------

-- Automatic short product code per shop: P-0001, P-0002, ...
create function public.assign_product_code() returns trigger
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update public.shops set next_product_no = next_product_no + 1
    where id = new.shop_id
    returning next_product_no - 1 into n;
  new.code := 'P-' || lpad(n::text, 4, '0');
  return new;
end $$;

create trigger products_assign_code before insert on public.products
  for each row execute function public.assign_product_code();

-- A stock movement changes the product stock in the same transaction.
create function public.apply_stock_movement() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.products set stock = stock + new.qty_change where id = new.product_id;
  return new;
end $$;

create trigger stock_movements_apply after insert on public.stock_movements
  for each row execute function public.apply_stock_movement();

-- Movement history can never be edited or deleted.
create function public.block_change() returns trigger
language plpgsql as $$
begin
  raise exception 'এই হিসাব বদলানো বা মোছা যায় না।';
end $$;

create trigger stock_movements_immutable before update or delete on public.stock_movements
  for each row execute function public.block_change();

-- ---------------------------------------------------------------------
-- Functions (each one is a single transaction)
-- ---------------------------------------------------------------------

-- First login only: creates the shop and makes the caller its owner.
create function public.bootstrap_shop(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'আগে লগইন করুন।'; end if;
  if exists (select 1 from public.shops) then
    raise exception 'দোকান আগেই তৈরি করা আছে।';
  end if;
  if p_name is null or length(btrim(p_name)) = 0 then
    raise exception 'দোকানের নাম লিখুন।';
  end if;
  insert into public.shops (name) values (btrim(p_name)) returning id into v_id;
  insert into public.shop_members (shop_id, user_id, role) values (v_id, auth.uid(), 'owner');
  return v_id;
end $$;

-- Buy stock (or enter opening stock) and update the weighted average cost:
-- new average = (old qty x old average + new qty x new rate) / total qty
create function public.record_stock_in(
  p_request_id uuid,
  p_product_id uuid,
  p_qty numeric,
  p_unit_cost numeric,
  p_date date,
  p_supplier_id uuid,
  p_kind text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := public.my_shop_id();
  v_prod public.products;
  v_id uuid;
  v_new_avg numeric;
begin
  if v_shop is null then raise exception 'আপনার অ্যাকাউন্টে দোকান যুক্ত নেই।'; end if;
  if p_kind not in ('purchase', 'opening') then raise exception 'ধরন ঠিক নেই।'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'পরিমাণ ০ এর বেশি হতে হবে।'; end if;
  if p_unit_cost is null or p_unit_cost < 0 then raise exception 'কেনা দাম ঠিক নেই।'; end if;

  -- Lock the product so two phones cannot change its stock at the same time.
  select * into v_prod from public.products
    where id = p_product_id and shop_id = v_shop for update;
  if not found then raise exception 'পণ্য খুঁজে পাওয়া যায়নি।'; end if;

  -- Same request again (double tap or retry): return the first result.
  select id into v_id from public.purchases
    where shop_id = v_shop and request_id = p_request_id;
  if found then return v_id; end if;

  if p_supplier_id is not null and not exists (
    select 1 from public.suppliers where id = p_supplier_id and shop_id = v_shop
  ) then
    raise exception 'সাপ্লায়ার খুঁজে পাওয়া যায়নি।';
  end if;

  v_new_avg := round(
    (v_prod.stock * v_prod.avg_cost + p_qty * p_unit_cost) / (v_prod.stock + p_qty), 4);

  insert into public.purchases
    (shop_id, product_id, supplier_id, kind, qty, unit_cost, occurred_on, request_id)
  values
    (v_shop, p_product_id, p_supplier_id, p_kind, p_qty, p_unit_cost,
     coalesce(p_date, (now() at time zone 'Asia/Dhaka')::date), p_request_id)
  returning id into v_id;

  insert into public.stock_movements
    (shop_id, product_id, kind, qty_change, unit_cost, ref_id, request_id, occurred_on)
  values
    (v_shop, p_product_id, p_kind, p_qty, p_unit_cost, v_id, p_request_id,
     coalesce(p_date, (now() at time zone 'Asia/Dhaka')::date));

  update public.products set avg_cost = v_new_avg where id = p_product_id;
  return v_id;
end $$;

-- Fix stock for damaged / lost / miscounted items. A reason is required.
create function public.record_stock_correction(
  p_request_id uuid,
  p_product_id uuid,
  p_qty_change numeric,
  p_reason text,
  p_date date
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := public.my_shop_id();
  v_prod public.products;
  v_id uuid;
begin
  if v_shop is null then raise exception 'আপনার অ্যাকাউন্টে দোকান যুক্ত নেই।'; end if;
  if p_qty_change is null or p_qty_change = 0 then
    raise exception 'কতটা বাড়বে বা কমবে তা লিখুন।';
  end if;
  if p_reason is null or length(btrim(p_reason)) = 0 then
    raise exception 'কারণ লিখুন (যেমন নষ্ট, হারিয়ে গেছে, গণনায় ভুল)।';
  end if;

  select * into v_prod from public.products
    where id = p_product_id and shop_id = v_shop for update;
  if not found then raise exception 'পণ্য খুঁজে পাওয়া যায়নি।'; end if;

  select id into v_id from public.stock_movements
    where shop_id = v_shop and request_id = p_request_id;
  if found then return v_id; end if;

  if v_prod.stock + p_qty_change < 0 then
    raise exception 'স্টক ০ এর নিচে নামানো যাবে না। এখন স্টকে আছে %।', v_prod.stock::numeric(12, 3)::float8;
  end if;

  insert into public.stock_movements
    (shop_id, product_id, kind, qty_change, reason, request_id, occurred_on)
  values
    (v_shop, p_product_id, 'correction', p_qty_change, btrim(p_reason), p_request_id,
     coalesce(p_date, (now() at time zone 'Asia/Dhaka')::date))
  returning id into v_id;
  return v_id;
end $$;

-- Health check: products whose stock differs from the sum of their movements.
-- Should always return zero rows.
create function public.stock_mismatches()
returns table (product_id uuid, stock numeric, movements_total numeric)
language sql stable security invoker set search_path = public as $$
  select p.id, p.stock, coalesce(sum(m.qty_change), 0)
  from public.products p
  left join public.stock_movements m on m.product_id = p.id
  group by p.id, p.stock
  having p.stock <> coalesce(sum(m.qty_change), 0)
$$;

-- ---------------------------------------------------------------------
-- Security: Row Level Security on every table
-- ---------------------------------------------------------------------

alter table public.shops enable row level security;
alter table public.shop_members enable row level security;
alter table public.suppliers enable row level security;
alter table public.products enable row level security;
alter table public.stock_movements enable row level security;
alter table public.purchases enable row level security;

create policy shops_select on public.shops for select to authenticated
  using (public.is_member(id));
create policy members_select on public.shop_members for select to authenticated
  using (user_id = auth.uid());
create policy suppliers_select on public.suppliers for select to authenticated
  using (public.is_member(shop_id));
create policy suppliers_insert on public.suppliers for insert to authenticated
  with check (public.is_member(shop_id));
create policy suppliers_update on public.suppliers for update to authenticated
  using (public.is_member(shop_id)) with check (public.is_member(shop_id));
create policy products_select on public.products for select to authenticated
  using (public.is_member(shop_id));
create policy products_insert on public.products for insert to authenticated
  with check (public.is_member(shop_id));
create policy products_update on public.products for update to authenticated
  using (public.is_member(shop_id)) with check (public.is_member(shop_id));
create policy movements_select on public.stock_movements for select to authenticated
  using (public.is_member(shop_id));
create policy purchases_select on public.purchases for select to authenticated
  using (public.is_member(shop_id));

-- Table privileges: logged-in users get only what the app needs.
-- No delete anywhere. Stock, average cost and code cannot be written directly.
revoke all on public.shops, public.shop_members, public.suppliers, public.products,
  public.stock_movements, public.purchases from anon, authenticated;

grant select on public.shops, public.shop_members, public.suppliers, public.products,
  public.stock_movements, public.purchases to authenticated;
grant insert (name, phone) on public.suppliers to authenticated;
grant update (name, phone) on public.suppliers to authenticated;
grant insert (name, category, brand, photo_path, unit, price, low_stock_limit,
  barcode, supplier_id) on public.products to authenticated;
grant update (name, category, brand, photo_path, unit, price, low_stock_limit,
  barcode, supplier_id, archived) on public.products to authenticated;

-- Functions: only logged-in users, never the public.
revoke execute on function public.my_shop_id() from public, anon;
revoke execute on function public.is_member(uuid) from public, anon;
revoke execute on function public.bootstrap_shop(text) from public, anon;
revoke execute on function public.record_stock_in(uuid, uuid, numeric, numeric, date, uuid, text) from public, anon;
revoke execute on function public.record_stock_correction(uuid, uuid, numeric, text, date) from public, anon;
revoke execute on function public.stock_mismatches() from public, anon;
grant execute on function public.my_shop_id() to authenticated;
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.bootstrap_shop(text) to authenticated;
grant execute on function public.record_stock_in(uuid, uuid, numeric, numeric, date, uuid, text) to authenticated;
grant execute on function public.record_stock_correction(uuid, uuid, numeric, text, date) to authenticated;
grant execute on function public.stock_mismatches() to authenticated;
