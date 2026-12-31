-- Dealer (supplier) book: what goods each dealer gave, how much money was
-- paid to them, old paper-book dues, and dated notes.
--
-- Goods from a dealer = stock-ins of kind 'purchase' with that supplier
-- (already saved by record_stock_in). Opening stock is never counted.
-- What the shop owes a dealer:
--   due = old-book due + goods taken (qty x rate) - money paid
-- A negative due means the shop paid in advance.

alter table public.suppliers add column address text;
alter table public.suppliers add column note text;

-- Money paid to a dealer ('payment') or an old paper-book due ('opening').
create table public.supplier_entries (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  supplier_id uuid not null references public.suppliers (id),
  kind text not null check (kind in ('payment', 'opening')),
  amount numeric(12, 2) not null check (amount > 0),
  occurred_on date not null,
  note text,
  request_id uuid,                          -- stops a double tap from saving twice
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (shop_id, request_id)
);
create index supplier_entries_supplier_idx on public.supplier_entries (supplier_id);

-- Free notes about a dealer, with a date.
create table public.supplier_notes (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  supplier_id uuid not null references public.suppliers (id),
  note text not null check (length(btrim(note)) > 0),
  occurred_on date not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index supplier_notes_supplier_idx on public.supplier_notes (supplier_id);
create index purchases_supplier_idx on public.purchases (supplier_id);

alter table public.supplier_entries enable row level security;
alter table public.supplier_notes enable row level security;
create policy supplier_entries_select on public.supplier_entries for select to authenticated
  using (public.is_member(shop_id));
create policy supplier_notes_select on public.supplier_notes for select to authenticated
  using (public.is_member(shop_id));

-- Read only for the app; all writes go through the functions below.
revoke all on public.supplier_entries, public.supplier_notes from anon, authenticated;
grant select on public.supplier_entries, public.supplier_notes to authenticated;
grant insert (address, note) on public.suppliers to authenticated;
grant update (address, note) on public.suppliers to authenticated;

-- Checks that the dealer belongs to my shop; returns my shop id.
create function public.my_supplier_shop(p_supplier_id uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v_shop uuid := public.my_shop_id();
begin
  if v_shop is null then raise exception 'আপনার অ্যাকাউন্টে দোকান যুক্ত নেই।'; end if;
  if not exists (select 1 from public.suppliers where id = p_supplier_id and shop_id = v_shop) then
    raise exception 'ডিলার খুঁজে পাওয়া যায়নি।';
  end if;
  return v_shop;
end $$;

-- Pay a dealer, or write an old paper-book due. Idempotent by request id.
create function public.record_supplier_entry(
  p_request_id uuid,
  p_supplier_id uuid,
  p_kind text,
  p_amount numeric,
  p_date date,
  p_note text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := public.my_supplier_shop(p_supplier_id);
  v_today date := (now() at time zone 'Asia/Dhaka')::date;
  v_date date := coalesce(p_date, v_today);
  v_id uuid;
begin
  if p_kind not in ('payment', 'opening') then raise exception 'ধরন ঠিক নেই।'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'টাকার পরিমাণ ০ এর বেশি হতে হবে।'; end if;
  if v_date > v_today then raise exception 'আগামী দিনের তারিখ দেওয়া যাবে না।'; end if;

  select id into v_id from public.supplier_entries where shop_id = v_shop and request_id = p_request_id;
  if found then return v_id; end if;

  insert into public.supplier_entries (shop_id, supplier_id, kind, amount, occurred_on, note, request_id)
  values (v_shop, p_supplier_id, p_kind, round(p_amount, 2), v_date,
          nullif(btrim(coalesce(p_note, '')), ''), p_request_id)
  returning id into v_id;
  return v_id;
end $$;

-- Remove a payment or old due typed by mistake.
create function public.delete_supplier_entry(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_shop uuid := public.my_shop_id();
begin
  if v_shop is null then raise exception 'আপনার অ্যাকাউন্টে দোকান যুক্ত নেই।'; end if;
  delete from public.supplier_entries where id = p_id and shop_id = v_shop;
  if not found then raise exception 'হিসাবটি খুঁজে পাওয়া যায়নি।'; end if;
end $$;

create function public.add_supplier_note(p_supplier_id uuid, p_date date, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := public.my_supplier_shop(p_supplier_id);
  v_id uuid;
begin
  if length(btrim(coalesce(p_note, ''))) = 0 then raise exception 'নোট খালি রাখা যাবে না।'; end if;
  insert into public.supplier_notes (shop_id, supplier_id, note, occurred_on)
  values (v_shop, p_supplier_id, btrim(p_note), coalesce(p_date, (now() at time zone 'Asia/Dhaka')::date))
  returning id into v_id;
  return v_id;
end $$;

create function public.delete_supplier_note(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_shop uuid := public.my_shop_id();
begin
  if v_shop is null then raise exception 'আপনার অ্যাকাউন্টে দোকান যুক্ত নেই।'; end if;
  delete from public.supplier_notes where id = p_id and shop_id = v_shop;
  if not found then raise exception 'নোটটি খুঁজে পাওয়া যায়নি।'; end if;
end $$;

-- One row per dealer: goods taken, money paid, old due, what is owed now.
create function public.supplier_balances()
returns table (
  supplier_id uuid,
  name text,
  phone text,
  bought numeric,
  paid numeric,
  opening numeric,
  due numeric,
  purchases_count integer,
  last_purchase_on date,
  last_payment_on date
)
language sql stable security invoker set search_path = public as $$
  with b as (
    select supplier_id, sum(round(qty * unit_cost, 2)) amt, count(*)::int n, max(occurred_on) last_on
    from public.purchases where kind = 'purchase' and supplier_id is not null
    group by supplier_id
  ), e as (
    select supplier_id,
           sum(amount) filter (where kind = 'payment') paid,
           sum(amount) filter (where kind = 'opening') opening,
           max(occurred_on) filter (where kind = 'payment') last_paid
    from public.supplier_entries group by supplier_id
  )
  select s.id, s.name, s.phone,
         coalesce(b.amt, 0), coalesce(e.paid, 0), coalesce(e.opening, 0),
         coalesce(e.opening, 0) + coalesce(b.amt, 0) - coalesce(e.paid, 0),
         coalesce(b.n, 0), b.last_on, e.last_paid
  from public.suppliers s
  left join b on b.supplier_id = s.id
  left join e on e.supplier_id = s.id
  order by s.name
$$;

revoke execute on function public.my_supplier_shop(uuid) from public, anon, authenticated;
revoke execute on function public.record_supplier_entry(uuid, uuid, text, numeric, date, text) from public, anon;
revoke execute on function public.delete_supplier_entry(uuid) from public, anon;
revoke execute on function public.add_supplier_note(uuid, date, text) from public, anon;
revoke execute on function public.delete_supplier_note(uuid) from public, anon;
revoke execute on function public.supplier_balances() from public, anon;
grant execute on function public.record_supplier_entry(uuid, uuid, text, numeric, date, text) to authenticated;
grant execute on function public.delete_supplier_entry(uuid) to authenticated;
grant execute on function public.add_supplier_note(uuid, date, text) to authenticated;
grant execute on function public.delete_supplier_note(uuid) to authenticated;
grant execute on function public.supplier_balances() to authenticated;
