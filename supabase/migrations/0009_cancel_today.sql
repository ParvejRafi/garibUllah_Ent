-- Stage 7 follow-up: "start today again".
-- Cancels every sale made TODAY (Dhaka date) in one transaction, using the
-- normal cancel_sale rules: stock goes back at the saved cost, baki and
-- cash are removed, and the bills stay in history marked as cancelled.
-- Bills that cannot be cancelled (goods were returned, or baki was later
-- collected on them) are left as they are and counted in `skipped`.
-- Old-book dues (kind = 'opening') are never touched.

create function public.cancel_today_sales(p_reason text)
returns table (cancelled integer, skipped integer)
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := public.my_shop_id();
  v_today date := (now() at time zone 'Asia/Dhaka')::date;
  v_done integer := 0;
  v_skip integer := 0;
  s public.sales;
begin
  if v_shop is null then raise exception 'আপনার অ্যাকাউন্টে দোকান যুক্ত নেই।'; end if;

  -- Newest first, so average costs unwind in the reverse order they were made.
  for s in
    select * from public.sales
    where shop_id = v_shop and occurred_on = v_today
      and status = 'active' and kind in ('sale', 'quick')
    order by created_at desc, id desc
    for update
  loop
    if s.returned_total > 0 or s.paid > s.paid_at_sale then
      v_skip := v_skip + 1;
    else
      perform public.cancel_sale(s.id, coalesce(nullif(btrim(p_reason), ''), 'আজকের সব বিক্রি মুছে নতুন করে শুরু'), v_today);
      v_done := v_done + 1;
    end if;
  end loop;

  return query select v_done, v_skip;
end $$;

revoke execute on function public.cancel_today_sales(text) from public, anon;
grant execute on function public.cancel_today_sales(text) to authenticated;
