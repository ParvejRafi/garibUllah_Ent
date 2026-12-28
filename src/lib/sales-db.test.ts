// Stage 3 database rules, run on the real SQL in an in-memory Postgres.
// Money examples from the project brief are checked here.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const OWNER = "11111111-1111-1111-1111-111111111111";
const STRANGER = "22222222-2222-2222-2222-222222222222";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const DAY = "2026-12-27";

let db: PGlite;
let seq = 1000;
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
  for (const f of ["0001_stage2_core.sql", "0003_stage3_sales.sql"]) {
    await db.exec(readFileSync(join(__dirname, "../../supabase/migrations", f), "utf8"));
  }
  await owner(() => db.query("select public.bootstrap_shop('টেস্ট দোকান')"));
});

/** New product with stock bought at the given rates (list of [qty, rate]). */
async function product(name: string, buys: [number, number][]): Promise<string> {
  return owner(async () => {
    const r = await db.query<{ id: string }>(
      "insert into public.products (name, price) values ($1, 100) returning id",
      [name],
    );
    const id = r.rows[0].id;
    for (const [qty, rate] of buys) {
      await db.query("select public.record_stock_in($1,$2,$3,$4,null,null,'purchase')", [rid(), id, qty, rate]);
    }
    return id;
  });
}

async function customer(name = "রহিম"): Promise<string> {
  return owner(async () => {
    const r = await db.query<{ id: string }>(
      "insert into public.customers (name, phone) values ($1, '01711000000') returning id",
      [name],
    );
    return r.rows[0].id;
  });
}

interface L {
  p: string;
  qty: number;
  price: number;
}

async function sell(
  lines: L[],
  opts: { date?: string; customer?: string | null; discount?: number; paid: number; request?: string },
): Promise<string> {
  return owner(async () => {
    const r = await db.query<{ id: string }>(
      "select public.record_sale($1,$2,$3,$4::jsonb,$5,$6) as id",
      [
        opts.request ?? rid(),
        opts.customer ?? null,
        opts.date ?? DAY,
        JSON.stringify(lines.map((l) => ({ product_id: l.p, qty: l.qty, unit_price: l.price }))),
        opts.discount ?? 0,
        opts.paid,
      ],
    );
    return r.rows[0].id;
  });
}

const stockOf = async (id: string) =>
  Number((await db.query<{ s: string }>("select stock s from public.products where id=$1", [id])).rows[0].s);
const avgOf = async (id: string) =>
  Number((await db.query<{ a: string }>("select avg_cost a from public.products where id=$1", [id])).rows[0].a);
const saleRow = async (id: string) =>
  (await db.query<Record<string, string>>("select * from public.sales where id=$1", [id])).rows[0];

async function summary(date: string) {
  return owner(async () => {
    const r = await db.query<{ sales: string; profit: string; cash_received: string }>(
      "select * from public.day_summary($1)",
      [date],
    );
    return {
      sales: Number(r.rows[0].sales),
      profit: Number(r.rows[0].profit),
      cash: Number(r.rows[0].cash_received),
    };
  });
}

const baki = async () =>
  Number((await owner(() => db.query<{ t: string }>("select public.total_baki() t"))).rows[0].t);

describe("profit examples from the brief", () => {
  it("10 fans bought at 2000, all sold at 2400: profit is 4000", async () => {
    const fan = await product("সিলিং ফ্যান", [[10, 2000]]);
    await sell([{ p: fan, qty: 10, price: 2400 }], { paid: 24000, date: "2026-01-05" });
    expect(await summary("2026-01-05")).toEqual({ sales: 24000, profit: 4000, cash: 24000 });
    expect(await stockOf(fan)).toBe(0);
  });

  it("buy 10 at 100 and 10 at 120 (average 110), sell 5 at 150: profit is 200", async () => {
    const p = await product("তার", [[10, 100], [10, 120]]);
    expect(await avgOf(p)).toBe(110);
    await sell([{ p, qty: 5, price: 150 }], { paid: 750, date: "2026-01-06" });
    expect((await summary("2026-01-06")).profit).toBe(200);
    expect(await stockOf(p)).toBe(15);
  });

  it("later purchases never change the profit of an old sale", async () => {
    const p = await product("চার্জার", [[10, 100]]);
    await sell([{ p, qty: 2, price: 150 }], { paid: 300, date: "2026-01-07" });
    await owner(() => db.query("select public.record_stock_in($1,$2,10,500,null,null,'purchase')", [rid(), p]));
    expect(await avgOf(p)).not.toBe(100);
    expect((await summary("2026-01-07")).profit).toBe(100);
  });
});

describe("discount", () => {
  it("is spread by value and reduces profit by exactly the discount", async () => {
    const a = await product("আইটেম এ", [[10, 100]]);
    const b = await product("আইটেম বি", [[10, 100]]);
    const id = await sell(
      [{ p: a, qty: 3, price: 100 }, { p: b, qty: 1, price: 100 }],
      { paid: 390, discount: 10, date: "2026-01-08" },
    );
    const shares = (
      await db.query<{ discount: string }>("select discount from public.sale_lines where sale_id=$1 order by line_no", [id])
    ).rows.map((r) => Number(r.discount));
    expect(shares).toEqual([7.5, 2.5]);
    // 4 units cost 400 and sold for 400 - 10 discount = 390, so profit is -10
    expect((await summary("2026-01-08")).profit).toBe(-10);
  });

  it("odd discounts still add up to the poisha", async () => {
    const r = await db.query<{ s: number[] }>("select public.allocate_discount(array[100,100,100]::numeric[], 1) as s");
    const sum = (r.rows[0].s as unknown as string[]).reduce((t, x) => t + Number(x), 0);
    expect(Math.round(sum * 100)).toBe(100);
  });
});

describe("stock and payment rules", () => {
  it("refuses to oversell and says why in Bengali", async () => {
    const p = await product("স্পিকার", [[3, 100]]);
    const msg = await errorOf(sell([{ p, qty: 4, price: 150 }], { paid: 600 }));
    expect(msg).toContain("স্টকে মাত্র 3");
    expect(await stockOf(p)).toBe(3);
  });

  it("counts the same product on two lines together", async () => {
    const p = await product("হেডফোন", [[3, 100]]);
    const msg = await errorOf(sell([{ p, qty: 2, price: 150 }, { p, qty: 2, price: 150 }], { paid: 600 }));
    expect(msg).toContain("স্টকে মাত্র");
  });

  it("says when the stock is finished", async () => {
    const p = await product("ইস্ত্রি", []);
    expect(await errorOf(sell([{ p, qty: 1, price: 150 }], { paid: 150 }))).toContain("স্টক শেষ");
  });

  it("baki needs a customer, part payment leaves the rest as baki", async () => {
    const p = await product("বাল্ব", [[10, 100]]);
    expect(await errorOf(sell([{ p, qty: 2, price: 150 }], { paid: 100 }))).toContain("গ্রাহক");
    const c = await customer();
    const before = await baki();
    const id = await sell([{ p, qty: 2, price: 150 }], { paid: 100, customer: c, date: "2026-01-09" });
    const s = await saleRow(id);
    expect(Number(s.due)).toBe(200);
    expect(Number(s.paid_at_sale)).toBe(100);
    expect(await baki()).toBe(before + 200);
  });

  it("a baki sale counts as sale and profit on its date; cash is separate", async () => {
    const p = await product("টিউব লাইট", [[10, 100]]);
    const c = await customer("করিম");
    await sell([{ p, qty: 2, price: 150 }], { paid: 0, customer: c, date: "2026-01-10" });
    expect(await summary("2026-01-10")).toEqual({ sales: 300, profit: 100, cash: 0 });
  });

  it("a repeated request id (double tap) saves one sale only", async () => {
    const p = await product("ক্যাবল", [[5, 100]]);
    const req = rid();
    const a = await sell([{ p, qty: 1, price: 150 }], { paid: 150, request: req });
    const b = await sell([{ p, qty: 1, price: 150 }], { paid: 150, request: req });
    expect(a).toBe(b);
    expect(await stockOf(p)).toBe(4);
  });

  it("rejects bad discount or too much payment", async () => {
    const p = await product("প্লাগ", [[5, 100]]);
    expect(await errorOf(sell([{ p, qty: 1, price: 150 }], { paid: 150, discount: 200 }))).toContain("ছাড়");
    expect(await errorOf(sell([{ p, qty: 1, price: 150 }], { paid: 500 }))).toContain("মোট দামের বেশি");
  });
});

describe("customer return", () => {
  it("goes back to stock at the saved cost, reduces profit, and refunds cash if paid", async () => {
    const p = await product("রাইস কুকার", [[10, 100]]);
    const id = await sell([{ p, qty: 4, price: 150 }], { paid: 600, date: "2026-02-01" });
    const line = (await db.query<{ id: string }>("select id from public.sale_lines where sale_id=$1", [id])).rows[0].id;
    await owner(() =>
      db.query("select public.record_return($1,$2,$3,$4::jsonb,'নষ্ট')", [
        rid(), id, "2026-02-02", JSON.stringify([{ sale_line_id: line, qty: 1 }]),
      ]),
    );
    expect(await stockOf(p)).toBe(7);
    // original day is untouched; the return reduces its own day
    expect(await summary("2026-02-01")).toEqual({ sales: 600, profit: 200, cash: 600 });
    expect(await summary("2026-02-02")).toEqual({ sales: -150, profit: -50, cash: -150 });
    const s = await saleRow(id);
    expect(Number(s.refunded)).toBe(150);
    expect(Number(s.due)).toBe(0);
  });

  it("reduces baki first and refunds nothing when the sale is unpaid", async () => {
    const p = await product("মাল্টিপ্লাগ", [[10, 100]]);
    const c = await customer("ফাতেমা");
    const id = await sell([{ p, qty: 4, price: 150 }], { paid: 100, customer: c, date: "2026-02-03" });
    const line = (await db.query<{ id: string }>("select id from public.sale_lines where sale_id=$1", [id])).rows[0].id;
    await owner(() =>
      db.query("select public.record_return($1,$2,$3,$4::jsonb,null)", [
        rid(), id, "2026-02-04", JSON.stringify([{ sale_line_id: line, qty: 2 }]),
      ]),
    );
    const s = await saleRow(id);
    // total 600, returned 300, paid 100 -> still owes 200, no refund
    expect(Number(s.due)).toBe(200);
    expect(Number(s.refunded)).toBe(0);
  });

  it("cannot return more than was sold, and a repeated request is saved once", async () => {
    const p = await product("পাওয়ার ব্যাংক", [[10, 100]]);
    const id = await sell([{ p, qty: 2, price: 150 }], { paid: 300 });
    const line = (await db.query<{ id: string }>("select id from public.sale_lines where sale_id=$1", [id])).rows[0].id;
    const bad = await errorOf(
      owner(() =>
        db.query("select public.record_return($1,$2,null,$3::jsonb,null)", [
          rid(), id, JSON.stringify([{ sale_line_id: line, qty: 3 }]),
        ]),
      ),
    );
    expect(bad).toContain("ফেরত নেওয়া যায়");
    const req = rid();
    const args = [req, id, JSON.stringify([{ sale_line_id: line, qty: 1 }])];
    await owner(() => db.query("select public.record_return($1,$2,null,$3::jsonb,null)", args));
    await owner(() => db.query("select public.record_return($1,$2,null,$3::jsonb,null)", args));
    expect(await stockOf(p)).toBe(9);
  });
});

describe("cancel a sale", () => {
  it("puts back stock, removes profit and baki, and cannot be done twice", async () => {
    const p = await product("ব্যাটারি", [[10, 100]]);
    const c = await customer("জামাল");
    const id = await sell([{ p, qty: 3, price: 150 }], { paid: 0, customer: c, date: "2026-03-01" });
    expect(await stockOf(p)).toBe(7);
    const before = await baki();
    await owner(() => db.query("select public.cancel_sale($1,'ভুল হয়েছে',$2)", [id, "2026-03-01"]));
    expect(await stockOf(p)).toBe(10);
    expect(await avgOf(p)).toBe(100);
    expect(await summary("2026-03-01")).toEqual({ sales: 0, profit: 0, cash: 0 });
    expect(await baki()).toBe(before - 450);
    await owner(() => db.query("select public.cancel_sale($1,null,null)", [id]));
    expect(await stockOf(p)).toBe(10);
  });

  it("cannot cancel a sale that has returns", async () => {
    const p = await product("এডাপ্টার", [[10, 100]]);
    const id = await sell([{ p, qty: 2, price: 150 }], { paid: 300 });
    const line = (await db.query<{ id: string }>("select id from public.sale_lines where sale_id=$1", [id])).rows[0].id;
    await owner(() =>
      db.query("select public.record_return($1,$2,null,$3::jsonb,null)", [
        rid(), id, JSON.stringify([{ sale_line_id: line, qty: 1 }]),
      ]),
    );
    expect(await errorOf(owner(() => db.query("select public.cancel_sale($1,null,null)", [id])))).toContain("ফেরত");
  });
});

describe("integrity and security", () => {
  it("current stock always matches the movement records", async () => {
    const r = await owner(() => db.query("select * from public.stock_mismatches()"));
    expect(r.rows).toHaveLength(0);
  });

  it("owner cannot edit sales or lines directly", async () => {
    const p = await product("টেস্ট", [[5, 100]]);
    const id = await sell([{ p, qty: 1, price: 150 }], { paid: 150 });
    await asUser(OWNER, async () => {
      expect(await errorOf(db.query("update public.sales set total = 1 where id=$1", [id]))).not.toBe("");
      expect(await errorOf(db.query("update public.sale_lines set unit_cost = 0"))).not.toBe("");
      expect(await errorOf(db.query("delete from public.sales"))).not.toBe("");
      expect(await errorOf(db.query("insert into public.sales (gross,discount,total,paid_at_sale,paid,occurred_on) values (1,0,1,1,1,'2026-01-01')"))).not.toBe("");
    });
  });

  it("another user sees nothing and cannot sell", async () => {
    const p = await product("গোপন", [[5, 100]]);
    await asUser(STRANGER, async () => {
      expect((await db.query("select * from public.sales")).rows).toHaveLength(0);
      expect((await db.query("select * from public.customers")).rows).toHaveLength(0);
      const msg = await errorOf(
        db.query("select public.record_sale($1,null,null,$2::jsonb,0,150)", [
          rid(), JSON.stringify([{ product_id: p, qty: 1, unit_price: 150 }]),
        ]),
      );
      expect(msg).not.toBe("");
    });
  });

  it("logged-out visitors get nothing", async () => {
    await asUser(null, async () => {
      expect(await errorOf(db.query("select * from public.sales"))).not.toBe("");
      expect(await errorOf(db.query("select public.total_baki()"))).not.toBe("");
    });
  });

  it("every table has row level security turned on", async () => {
    const r = await db.query<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(r.rows).toEqual([]);
  });
});
