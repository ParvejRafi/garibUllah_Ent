// Stage 7 database rules: quick sale (total only) and day-by-day numbers,
// run on the real SQL in an in-memory Postgres.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const OWNER = "11111111-1111-1111-1111-111111111111";
const STRANGER = "22222222-2222-2222-2222-222222222222";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

let db: PGlite;
let seq = 7000;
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
  ]) {
    await db.exec(readFileSync(join(__dirname, "../../supabase/migrations", f), "utf8"));
  }
  await owner(() => db.query("select public.bootstrap_shop('টেস্ট দোকান')"));
  TODAY = (await db.query<{ d: string }>("select (now() at time zone 'Asia/Dhaka')::date::text as d")).rows[0].d;
});

describe("quick sale", () => {
  it("cash quick sale without cost: counts as sale and cash, profit unknown, stock untouched", async () => {
    const p = await product("ফ্যান", 10, 2000);
    const before = await today();
    await quick(5000, 5000, null);
    const after = await today();
    expect(after.sales - before.sales).toBe(5000);
    expect(after.cash_received - before.cash_received).toBe(5000);
    expect(after.profit - before.profit).toBe(0);
    expect(after.no_cost_sales - before.no_cost_sales).toBe(5000);
    expect(after.bills - before.bills).toBe(1);
    const stock = await owner(() => db.query<{ s: string }>("select stock::text s from public.products where id=$1", [p]));
    expect(Number(stock.rows[0].s)).toBe(10);
  });

  it("with buying cost: profit = amount - cost", async () => {
    const before = await today();
    await quick(2400, 2400, 2000);
    const after = await today();
    expect(after.profit - before.profit).toBe(400);
    expect(after.no_cost_sales - before.no_cost_sales).toBe(0);
  });

  it("baki needs a customer; the baki is given that day and can be collected", async () => {
    expect(await errorOf(quick(1000, 0, null))).toContain("গ্রাহক");
    const c = await customer("রহিম");
    const before = await today();
    await quick(1000, 300, null, c);
    const mid = await today();
    expect(mid.baki_given - before.baki_given).toBe(700);
    expect(mid.cash_received - before.cash_received).toBe(300);
    const due = await owner(() => db.query<{ d: string }>("select total_due::text d from public.customer_dues($1) where customer_id=$2", [TODAY, c]));
    expect(Number(due.rows[0].d)).toBe(700);
    await owner(() => db.query("select public.record_payment($1,$2,700,$3,null)", [rid(), c, TODAY]));
    const after = await today();
    expect(after.collected - mid.collected).toBe(700);
    expect(after.cash_received - mid.cash_received).toBe(700);
    expect(after.sales - mid.sales).toBe(0); // collecting baki is not a new sale
  });

  it("a double tap saves only once", async () => {
    const id = rid();
    const before = await today();
    const a = await quick(150, 150, null, null, id);
    const b = await quick(150, 150, null, null, id);
    expect(a).toBe(b);
    expect((await today()).bills - before.bills).toBe(1);
  });

  it("refuses wrong amounts", async () => {
    expect(await errorOf(quick(0, 0, null))).toContain("০ এর বেশি");
    expect(await errorOf(quick(100, 200, null))).toContain("বেশি হতে পারে না");
    expect(await errorOf(quick(100, 100, -5))).toContain("কেনা দাম");
  });

  it("a cancelled quick sale disappears from the numbers", async () => {
    const before = await today();
    const id = await quick(999, 999, 500);
    await owner(() => db.query("select public.cancel_sale($1,'ভুল',null)", [id]));
    expect(await today()).toEqual(before);
  });

  it("another shop cannot see or use it", async () => {
    const other = await period(TODAY, TODAY, STRANGER);
    expect(other[0].sales).toBe(0);
    expect(other[0].bills).toBe(0);
  });

  it("deleting the customer also removes their quick sales", async () => {
    const c = await customer("মুছবো");
    const before = await today();
    await quick(800, 0, null, c);
    await owner(() => db.query("select public.delete_customer($1)", [c]));
    expect(await today()).toEqual(before);
  });
});

describe("day-by-day numbers", () => {
  it("normal sales: the fan example gives ৳4,000 profit; returns and payments land on their own day", async () => {
    const d1 = addDays(TODAY, -10);
    const d2 = addDays(TODAY, -9);
    const p = await product("টেবিল ফ্যান", 10, 2000);
    const c = await customer("করিম");
    await owner(async () => {
      const lines = JSON.stringify([{ product_id: p, qty: 10, unit_price: 2400 }]);
      const sale = (await db.query<{ id: string }>("select public.record_sale($1,$2,$3,$4::jsonb,0,20000) as id", [rid(), c, d1, lines])).rows[0].id;
      const line = (await db.query<{ id: string }>("select id from public.sale_lines where sale_id=$1", [sale])).rows[0].id;
      await db.query("select public.record_return($1,$2,$3,$4::jsonb,null)", [rid(), sale, d2, JSON.stringify([{ sale_line_id: line, qty: 1 }])]);
      await db.query("select public.record_payment($1,$2,1000,$3,null)", [rid(), c, d2]);
    });
    const [a, b] = await period(d1, d2);
    expect(a).toEqual({
      day: d1, sales: 24000, profit: 4000, cash_received: 20000, cash_at_sale: 20000, baki_given: 4000,
      collected: 0, refunded: 0, returns_value: 0, bills: 1, no_cost_sales: 0,
    });
    // return of one fan: sale and profit go down that day; it reduces baki (no cash back)
    expect(b).toEqual({
      day: d2, sales: -2400, profit: -400, cash_received: 1000, cash_at_sale: 0, baki_given: 0,
      collected: 1000, refunded: 0, returns_value: 2400, bills: 0, no_cost_sales: 0,
    });
  });

  it("weighted average example: buy 10 at ৳100 and 10 at ৳120, sell 5 at ৳150 → profit ৳200", async () => {
    const d = addDays(TODAY, -5);
    const p = await product("তার", 10, 100);
    await owner(async () => {
      await db.query("select public.record_stock_in($1,$2,10,120,$3,null,'purchase')", [rid(), p, addDays(TODAY, -20)]);
      await db.query("select public.record_sale($1,null,$2,$3::jsonb,0,750)", [rid(), d, JSON.stringify([{ product_id: p, qty: 5, unit_price: 150 }])]);
    });
    expect((await period(d, d))[0].profit).toBe(200);
  });

  it("gives every day in the range, empty days as zero", async () => {
    const rows = await period(addDays(TODAY, -29), TODAY);
    expect(rows).toHaveLength(30);
    expect(rows[0].day).toBe(addDays(TODAY, -29));
    expect(rows[29].day).toBe(TODAY);
    expect(rows[0]).toMatchObject({ sales: 0, profit: 0, bills: 0 });
  });

  it("old paper-book baki is never a sale", async () => {
    const c = await customer("পুরোনো");
    const before = await today();
    await owner(() => db.query("select public.record_opening_due($1,$2,500,$3,null)", [rid(), c, TODAY]));
    expect(await today()).toEqual(before);
  });

  it("the home screen numbers match the day row", async () => {
    const d = await today();
    const h = await owner(() => db.query<Record<string, string>>("select * from public.day_summary($1)", [TODAY]));
    expect(Number(h.rows[0].sales)).toBe(d.sales);
    expect(Number(h.rows[0].profit)).toBe(d.profit);
    expect(Number(h.rows[0].cash_received)).toBe(d.cash_received);
  });

  it("refuses a wrong or too long range", async () => {
    expect(await owner(() => errorOf(db.query("select * from public.period_summary($1,$2)", [TODAY, addDays(TODAY, -1)])))).toContain("আগে হতে হবে");
    expect(await owner(() => errorOf(db.query("select * from public.period_summary($1,$2)", [addDays(TODAY, -500), TODAY])))).toContain("৪০০");
  });

  it("stock still equals the movements", async () => {
    const r = await owner(() => db.query<{ n: string }>("select count(*) n from public.stock_mismatches()"));
    expect(Number(r.rows[0].n)).toBe(0);
  });
});
