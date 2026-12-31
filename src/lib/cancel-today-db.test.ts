// "Start today again": cancel every sale made today, run on the real SQL in PGlite.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const OWNER = "11111111-1111-1111-1111-111111111111";
const STRANGER = "22222222-2222-2222-2222-222222222222";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

let db: PGlite;
let seq = 9000;
const rid = () => uuid(seq++);
let TODAY = "";

async function asUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  await db.exec("set role authenticated");
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId]);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
  }
}
const owner = <T>(fn: () => Promise<T>) => asUser(OWNER, fn);

async function errorOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return (e as Error).message;
  }
  return "";
}

interface Day {
  day: string;
  sales: number;
  profit: number;
  cash_received: number;
  cash_at_sale: number;
  baki_given: number;
  collected: number;
  refunded: number;
  returns_value: number;
  bills: number;
  no_cost_sales: number;
}

async function period(from: string, to: string, user = OWNER): Promise<Day[]> {
  return asUser(user, async () => {
    const r = await db.query<Record<string, string | number>>(
      "select day::text, sales, profit, cash_received, cash_at_sale, baki_given, collected, refunded, returns_value, bills, no_cost_sales from public.period_summary($1,$2)",
      [from, to],
    );
    return r.rows.map((x) => ({
      day: String(x.day),
      sales: Number(x.sales),
      profit: Number(x.profit),
      cash_received: Number(x.cash_received),
      cash_at_sale: Number(x.cash_at_sale),
      baki_given: Number(x.baki_given),
      collected: Number(x.collected),
      refunded: Number(x.refunded),
      returns_value: Number(x.returns_value),
      bills: Number(x.bills),
      no_cost_sales: Number(x.no_cost_sales),
    }));
  });
}
const today = async () => (await period(TODAY, TODAY))[0];
const addDays = (d: string, n: number) => {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

async function product(name: string, qty: number, rate: number): Promise<string> {
  return owner(async () => {
    const r = await db.query<{ id: string }>("insert into public.products (name, price) values ($1, 100) returning id", [name]);
    await db.query("select public.record_stock_in($1,$2,$3,$4,$5,null,'purchase')", [rid(), r.rows[0].id, qty, rate, addDays(TODAY, -30)]);
    return r.rows[0].id;
  });
}
async function customer(name: string): Promise<string> {
  return owner(async () => {
    const r = await db.query<{ id: string }>("insert into public.customers (name, phone) values ($1, '01711000000') returning id", [name]);
    return r.rows[0].id;
  });
}
const quick = (amount: number, paid: number, cost: number | null, customerId: string | null = null, id = rid()) =>
  owner(() =>
    db.query<{ id: string }>("select public.record_quick_sale($1,$2,$3,$4,$5,'ফ্যান ২টা') as id", [id, customerId, amount, paid, cost]),
  ).then((r) => r.rows[0].id);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    insert into auth.users values ('${OWNER}'), ('${STRANGER}');
  `);
  for (const f of [
    "0001_stage2_core.sql",
    "0003_stage3_sales.sql",
    "0004_stage4_baki.sql",
    "0005_stage5_reports.sql",
    "0006_safe_delete.sql",
    "0007_delete_customer_anyway.sql",
    "0008_quick_sale_reports.sql",
    "0009_cancel_today.sql",
  ]) {
    await db.exec(readFileSync(join(__dirname, "../../supabase/migrations", f), "utf8"));
  }
  await owner(() => db.query("select public.bootstrap_shop('টেস্ট দোকান')"));
  TODAY = (await db.query<{ d: string }>("select (now() at time zone 'Asia/Dhaka')::date::text as d")).rows[0].d;
});


async function sell(p: string, qty: number, price: number, paid: number, customerId: string | null = null, date: string | null = null) {
  return owner(async () => {
    const r = await db.query<{ id: string }>("select public.record_sale($1,$2,$3,$4::jsonb,0,$5) as id", [
      rid(), customerId, date, JSON.stringify([{ product_id: p, qty, unit_price: price }]), paid,
    ]);
    return r.rows[0].id;
  });
}
const stockOf = (p: string) =>
  owner(async () => {
    const r = await db.query<{ s: string; a: string }>("select stock::text s, avg_cost::text a from public.products where id=$1", [p]);
    return { stock: Number(r.rows[0].s), avg: Number(r.rows[0].a) };
  });
const clearToday = () =>
  owner(async () => {
    const r = await db.query<{ cancelled: number; skipped: number }>("select * from public.cancel_today_sales(null)");
    return r.rows[0];
  });
const dueOf = (c: string) =>
  owner(async () => {
    const r = await db.query<{ d: string }>("select total_due::text d from public.customer_dues($1) where customer_id=$2", [TODAY, c]);
    return Number(r.rows[0]?.d ?? 0);
  });

describe("cancel all of today's sales", () => {
  it("makes today blank, puts stock and average cost back, keeps other days and old-book baki", async () => {
    const fan = await product("ফ্যান", 10, 2000);
    const c = await customer("করিম");
    await owner(() => db.query("select public.record_opening_due($1,$2,500,$3,null)", [rid(), c, addDays(TODAY, -40)]));
    const yesterday = addDays(TODAY, -1);
    await sell(fan, 1, 2400, 2400, null, yesterday);
    const before = await stockOf(fan);
    const dayBefore = await period(yesterday, yesterday);

    // A purchase today at a new price, then several kinds of sale.
    await owner(() => db.query("select public.record_stock_in($1,$2,5,2600,$3,null,'purchase')", [rid(), fan, TODAY]));
    const afterBuy = await stockOf(fan);
    await sell(fan, 2, 2400, 4800);
    await sell(fan, 1, 2500, 1000, c); // part baki
    await quick(3000, 3000, null);
    await quick(700, 0, 400, c); // quick baki
    expect((await today()).bills).toBe(4);

    expect(await clearToday()).toEqual({ cancelled: 4, skipped: 0 });
    const t = await today();
    expect(t.sales).toBe(0);
    expect(t.profit).toBe(0);
    expect(t.cash_received).toBe(0);
    expect(t.baki_given).toBe(0);
    expect(t.bills).toBe(0);
    expect(t.no_cost_sales).toBe(0);
    expect(await stockOf(fan)).toEqual(afterBuy); // today's purchase stays
    expect(afterBuy.stock).toBe(before.stock + 5);
    expect(await dueOf(c)).toBe(500); // only the old-book baki is left
    expect(await period(yesterday, yesterday)).toEqual(dayBefore);

    // The bills stay in history as cancelled, with the reason.
    const rows = await owner(() =>
      db.query<{ n: number }>("select count(*)::int n from public.sales where occurred_on=$1 and status='cancelled' and cancel_reason is not null", [TODAY]),
    );
    expect(rows.rows[0].n).toBe(4);
    // Stock still equals the sum of its movements.
    const mm = await owner(() => db.query("select * from public.stock_mismatches()"));
    expect(mm.rows).toHaveLength(0);
  });

  it("running it again does nothing", async () => {
    expect(await clearToday()).toEqual({ cancelled: 0, skipped: 0 });
  });

  it("leaves bills with a return or a later collection, and says how many", async () => {
    const p = await product("বাল্ব", 20, 100);
    const c = await customer("জলিল");
    const returned = await sell(p, 3, 150, 450);
    const line = await owner(() => db.query<{ id: string }>("select id from public.sale_lines where sale_id=$1", [returned]));
    await owner(() =>
      db.query("select public.record_return($1,$2,$3,$4::jsonb,null)", [rid(), returned, TODAY, JSON.stringify([{ sale_line_id: line.rows[0].id, qty: 1 }])]),
    );
    await sell(p, 2, 150, 0, c);
    await owner(() => db.query("select public.record_payment($1,$2,100,$3,null)", [rid(), c, TODAY]));
    const plain = await sell(p, 1, 150, 150);

    expect(await clearToday()).toEqual({ cancelled: 1, skipped: 2 });
    const st = await owner(() => db.query<{ status: string }>("select status from public.sales where id=$1", [plain]));
    expect(st.rows[0].status).toBe("cancelled");
    expect((await today()).bills).toBe(2);
  });

  it("another login without this shop cannot use it", async () => {
    expect(await errorOf(asUser(STRANGER, () => db.query("select * from public.cancel_today_sales(null)")))).toContain("দোকান");
  });
});
