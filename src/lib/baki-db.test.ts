// Stage 4 database rules (baki khata), run on the real SQL in an in-memory Postgres.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const OWNER = "11111111-1111-1111-1111-111111111111";
const STRANGER = "22222222-2222-2222-2222-222222222222";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

let db: PGlite;
let seq = 5000;
const rid = () => uuid(seq++);

async function asUser(userId: string | null, fn: () => Promise<void>) {
  await db.exec(`set role ${userId ? "authenticated" : "anon"}`);
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId ?? ""]);
  try {
    await fn();
  } finally {
    await db.exec("reset role");
  }
}

async function owner<T>(fn: () => Promise<T>): Promise<T> {
  let out!: T;
  await asUser(OWNER, async () => {
    out = await fn();
  });
  return out;
}

async function errorOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return (e as Error).message;
  }
  return "";
}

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
  for (const f of ["0001_stage2_core.sql", "0003_stage3_sales.sql", "0004_stage4_baki.sql"]) {
    await db.exec(readFileSync(join(__dirname, "../../supabase/migrations", f), "utf8"));
  }
  await owner(() => db.query("select public.bootstrap_shop('টেস্ট দোকান')"));
});

async function product(name: string, qty = 100, rate = 100): Promise<string> {
  return owner(async () => {
    const r = await db.query<{ id: string }>(
      "insert into public.products (name, price) values ($1, 100) returning id",
      [name],
    );
    await db.query("select public.record_stock_in($1,$2,$3,$4,null,null,'purchase')", [rid(), r.rows[0].id, qty, rate]);
    return r.rows[0].id;
  });
}

async function customer(name: string): Promise<string> {
  return owner(async () => {
    const r = await db.query<{ id: string }>(
      "insert into public.customers (name, phone) values ($1, '01711000000') returning id",
      [name],
    );
    return r.rows[0].id;
  });
}

/** A baki sale of `amount` taka (1 item at that price), nothing paid. */
async function bakiSale(p: string, c: string, amount: number, date: string, paid = 0): Promise<string> {
  return owner(async () => {
    const r = await db.query<{ id: string }>("select public.record_sale($1,$2,$3,$4::jsonb,0,$5) as id", [
      rid(), c, date, JSON.stringify([{ product_id: p, qty: 1, unit_price: amount }]), paid,
    ]);
    return r.rows[0].id;
  });
}

const dueOf = async (saleId: string) =>
  Number((await db.query<{ d: string }>("select due d from public.sales where id=$1", [saleId])).rows[0].d);

const pay = (c: string, amount: number, date: string | null = null, request = rid()) =>
  owner(async () => {
    const r = await db.query<{ id: string }>("select public.record_payment($1,$2,$3,$4,null) as id", [
      request, c, amount, date,
    ]);
    return r.rows[0].id;
  });

const bakiTotal = async () =>
  Number((await owner(() => db.query<{ t: string }>("select public.total_baki() t"))).rows[0].t);

describe("payments go to the oldest bill first", () => {
  it("part payment, then more, across three bills", async () => {
    const p = await product("ফ্যান");
    const c = await customer("রহিম");
    const s1 = await bakiSale(p, c, 100, "2026-04-01");
    const s2 = await bakiSale(p, c, 200, "2026-04-05");
    const s3 = await bakiSale(p, c, 300, "2026-04-09");

    await pay(c, 150, "2026-04-10"); // clears s1 (100) and 50 of s2
    expect(await dueOf(s1)).toBe(0);
    expect(await dueOf(s2)).toBe(150);
    expect(await dueOf(s3)).toBe(300);

    await pay(c, 450, "2026-04-11"); // clears s2 (150) and s3 (300)
    expect(await dueOf(s2)).toBe(0);
    expect(await dueOf(s3)).toBe(0);

    const allocs = (await db.query<{ n: string }>("select count(*) n from public.payment_allocations")).rows[0].n;
    expect(Number(allocs)).toBeGreaterThanOrEqual(4);
  });

  it("a bill created earlier is paid first even if it was entered later", async () => {
    const p = await product("বাল্ব");
    const c = await customer("করিম");
    const newer = await bakiSale(p, c, 100, "2026-05-10");
    const older = await bakiSale(p, c, 100, "2026-05-01");
    await pay(c, 100, "2026-05-11");
    expect(await dueOf(older)).toBe(0);
    expect(await dueOf(newer)).toBe(100);
  });

  it("cannot take more than the customer owes", async () => {
    const p = await product("চার্জার");
    const c = await customer("জামাল");
    await bakiSale(p, c, 100, "2026-06-01");
    const msg = await errorOf(pay(c, 150));
    expect(msg).toContain("মোট বাকি 100");
    expect(await errorOf(pay(await customer("ফাঁকা"), 10))).toContain("কোনো বাকি নেই");
    expect(await errorOf(pay(c, 0))).toContain("০ এর বেশি");
  });

  it("a repeated request id (double tap) is taken once", async () => {
    const p = await product("ক্যাবল");
    const c = await customer("সালমা");
    const s = await bakiSale(p, c, 100, "2026-06-02");
    const req = rid();
    const a = await pay(c, 40, null, req);
    const b = await pay(c, 40, null, req);
    expect(a).toBe(b);
    expect(await dueOf(s)).toBe(60);
  });

  it("total baki goes down and cash received counts the collection", async () => {
    const p = await product("স্পিকার");
    const c = await customer("ফারুক");
    await bakiSale(p, c, 500, "2026-07-01");
    const before = await bakiTotal();
    await pay(c, 200, "2026-07-03");
    expect(await bakiTotal()).toBe(before - 200);
    const day = await owner(() => db.query<{ cash_received: string; sales: string }>("select * from public.day_summary('2026-07-03')"));
    expect(Number(day.rows[0].cash_received)).toBe(200);
    expect(Number(day.rows[0].sales)).toBe(0); // a collection is not a sale
  });
});

describe("opening due from the paper book", () => {
  it("counts in baki and age, but never as sales or profit", async () => {
    const c = await customer("পুরোনো গ্রাহক");
    await owner(() => db.query("select public.record_opening_due($1,$2,1000,'2026-01-01','খাতার বাকি')", [rid(), c]));
    const rows = await owner(() =>
      db.query<{ total_due: string; oldest_unpaid_on: string; days_unpaid: number }>(
        "select * from public.customer_dues('2026-01-31') where customer_id=$1", [c]),
    );
    expect(Number(rows.rows[0].total_due)).toBe(1000);
    expect(rows.rows[0].days_unpaid).toBe(30);
    const day = await owner(() => db.query<{ sales: string; profit: string }>("select * from public.day_summary('2026-01-01')"));
    expect(Number(day.rows[0].sales)).toBe(0);
    expect(Number(day.rows[0].profit)).toBe(0);
  });

  it("is paid off like any bill, and rejects future dates and double entry", async () => {
    const c = await customer("খাতার গ্রাহক");
    const req = rid();
    const args = [req, c, 500, "2026-02-01", null];
    await owner(() => db.query("select public.record_opening_due($1,$2,$3,$4,$5)", args));
    await owner(() => db.query("select public.record_opening_due($1,$2,$3,$4,$5)", args));
    await pay(c, 500, "2026-02-10");
    const left = await owner(() => db.query<{ total_due: string }>("select * from public.customer_dues('2026-02-10') where customer_id=$1", [c]));
    expect(Number(left.rows[0]?.total_due ?? 0)).toBe(0);
    expect(await errorOf(owner(() => db.query("select public.record_opening_due($1,$2,100,'2999-01-01',null)", [rid(), c])))).toContain("ভবিষ্যতের");
  });
});

describe("customer dues, age and average days to pay", () => {
  it("shows oldest unpaid date, days unpaid and the average days to pay", async () => {
    const p = await product("ইস্ত্রি");
    const c = await customer("হিসাবের গ্রাহক");
    await bakiSale(p, c, 100, "2026-08-01");
    await pay(c, 60, "2026-08-11"); // 10 days
    await pay(c, 40, "2026-08-21"); // 20 days
    // (60*10 + 40*20) / 100 = 14 days
    await bakiSale(p, c, 300, "2026-08-25");
    const r = await owner(() =>
      db.query<{ total_due: string; oldest_unpaid_on: string; days_unpaid: number; avg_days_to_pay: string; payments_count: number }>(
        "select * from public.customer_dues('2026-09-04') where customer_id=$1", [c]),
    );
    expect(Number(r.rows[0].total_due)).toBe(300);
    expect(r.rows[0].days_unpaid).toBe(10);
    expect(Number(r.rows[0].avg_days_to_pay)).toBe(14);
    expect(r.rows[0].payments_count).toBe(2);
  });

  it("customers with nothing owed and no payments are not listed", async () => {
    const c = await customer("কিছুই না");
    const r = await owner(() => db.query("select * from public.customer_dues('2026-09-04') where customer_id=$1", [c]));
    expect(r.rows).toHaveLength(0);
  });
});

describe("cancel and return with payments", () => {
  it("cannot cancel a bill that already got a payment", async () => {
    const p = await product("পাওয়ার ব্যাংক");
    const c = await customer("রশিদ");
    const s = await bakiSale(p, c, 100, "2026-09-01");
    await pay(c, 30, "2026-09-02");
    expect(await errorOf(owner(() => db.query("select public.cancel_sale($1,null,null)", [s])))).toContain("আদায় হয়েছে");
  });

  it("can still cancel an unpaid baki sale", async () => {
    const p = await product("মাল্টিপ্লাগ");
    const c = await customer("তাহমিনা");
    const s = await bakiSale(p, c, 100, "2026-09-03");
    const before = await bakiTotal();
    await owner(() => db.query("select public.cancel_sale($1,null,null)", [s]));
    expect(await bakiTotal()).toBe(before - 100);
  });

  it("returning goods whose baki was already collected hands the money back", async () => {
    const p = await product("রাইস কুকার");
    const c = await customer("নাসির");
    const s = await bakiSale(p, c, 100, "2026-09-05");
    await pay(c, 100, "2026-09-06");
    const line = (await db.query<{ id: string }>("select id from public.sale_lines where sale_id=$1", [s])).rows[0].id;
    await owner(() =>
      db.query("select public.record_return($1,$2,'2026-09-07',$3::jsonb,null)", [
        rid(), s, JSON.stringify([{ sale_line_id: line, qty: 1 }]),
      ]),
    );
    const row = (await db.query<{ refunded: string; due: string }>("select refunded, due from public.sales where id=$1", [s])).rows[0];
    expect(Number(row.refunded)).toBe(100);
    expect(Number(row.due)).toBe(0);
  });
});

describe("security", () => {
  it("others cannot take payments or see customers' dues", async () => {
    const p = await product("গোপন পণ্য");
    const c = await customer("গোপন গ্রাহক");
    await bakiSale(p, c, 100, "2026-10-01");
    await asUser(STRANGER, async () => {
      expect((await db.query("select * from public.customer_dues('2026-10-02')")).rows).toHaveLength(0);
      expect((await db.query("select * from public.payments")).rows).toHaveLength(0);
      expect(await errorOf(db.query("select public.record_payment($1,$2,10,null,null)", [rid(), c]))).not.toBe("");
    });
  });

  it("owner cannot write payments or sales directly, and visitors get nothing", async () => {
    await asUser(OWNER, async () => {
      expect(await errorOf(db.query("insert into public.payments (customer_id, amount, occurred_on) values (null, 1, '2026-01-01')"))).not.toBe("");
      expect(await errorOf(db.query("update public.sales set paid = 0"))).not.toBe("");
      expect(await errorOf(db.query("delete from public.payments"))).not.toBe("");
    });
    await asUser(null, async () => {
      expect(await errorOf(db.query("select * from public.payments"))).not.toBe("");
      expect(await errorOf(db.query("select * from public.customer_dues('2026-01-01')"))).not.toBe("");
    });
  });

  it("every table has row level security turned on", async () => {
    const r = await db.query<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(r.rows).toEqual([]);
  });

  it("stock still matches the movement records", async () => {
    const r = await owner(() => db.query("select * from public.stock_mismatches()"));
    expect(r.rows).toHaveLength(0);
  });
});
