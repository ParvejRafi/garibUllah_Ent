-- ONE-TIME: clear ALL test data and start fresh.
-- This is NOT a migration. Paste into the Supabase SQL Editor and press Run
-- only when you want to wipe everything you typed while testing.
--
-- Removes: all products, dealers (with their payments and notes), stock-ins, stock history, customers,
-- sales, returns, baki, payments and import history. Product codes restart at P-0001.
-- Keeps: your login, your shop, and all the app's rules and functions.
-- Product photo files stay in Storage (delete them there if you want).
--
-- It cannot be undone. Download a backup first if you want a copy
-- (app Settings -> ব্যাকআপ ডাউনলোড).

begin;

truncate table
  public.payment_allocations,
  public.payments,
  public.sale_return_lines,
  public.sale_returns,
  public.sale_lines,
  public.sales,
  public.customers,
  public.stock_movements,
  public.purchases,
  public.import_batches,
  public.products,
  public.supplier_entries,
  public.supplier_notes,
  public.suppliers;

update public.shops set next_product_no = 1;

commit;
