// Stage 5 database rules: reports, rankings and bulk import,
// run on the real SQL in an in-memory Postgres.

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

const addDays = (d: string, n: number) => {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10);
};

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
  ]) {
    await db.exec(readFileSync(join(__dirname, "../../supabase/migrations", f), "utf8"));
  }
  await owner(() => db.query("select public.bootstrap_shop('টেস্ট দোকান')"));
  TODAY = (await db.query<{ d: string }>("select (now() at time zone 'Asia/Dhaka')::date::text as d")).rows[0].d;
});

async function product(name: string, qty = 0, rate = 100): Promise<string> {
  return owner(async () => {
    const r = await db.query<{ id: string }>(
      "insert into public.products (name, price) values ($1, 100) returning id",
      [name],
    );
    if (qty > 0) {
      await db.query("select public.record_stock_in($1,$2,$3,$4,$5,null,'purchase')", [rid(), r.rows[0].id, qty, rate, TODAY]);
    }
    return r.rows[0].id;
  });
}

async function sell(p: string, qty: number, price: number, date: string): Promise<string> {
  return owner(async () => {
    const r = await db.query<{ id: string }>("select public.record_sale($1,null,$2,$3::jsonb,0,$4) as id", [
      rid(), date, JSON.stringify([{ product_id: p, qty, unit_price: price }]), qty * price,
    ]);
    return r.rows[0].id;
  });
}

async function report(from: string, to: string, productId: string) {
  const r = await owner(() =>
    db.query<Record<string, string>>("select * from public.product_report($1,$2) where product_id=$3", [from, to, productId]),
  );
  const x = r.rows[0];
  return x
    ? {
        bought: Number(x.qty_bought),
        sold: Number(x.qty_sold),
        amount: Number(x.sales_amount),
        cost: Number(x.cost_of_sold),
        profit: Number(x.profit),
        stock: Number(x.stock),
      }
    : null;
}

describe("profit per product", () => {
  it("shows bought, sold, sales amount, cost, profit and stock left", async () => {
    const p = await product("ফ্যান", 10, 100);
    await sell(p, 4, 150, TODAY);
    expect(await report(TODAY, TODAY, p)).toEqual({ bought: 10, sold: 4, amount: 600, cost: 400, profit: 200, stock: 6 });
  });

  it("only counts the chosen dates", async () => {
    const p = await product("বাল্ব", 10, 100);
    await sell(p, 2, 150, addDays(TODAY, -10));
    await sell(p, 3, 150, TODAY);
    expect((await report(TODAY, TODAY, p))?.sold).toBe(3);
    expect((await report(addDays(TODAY, -20), TODAY, p))?.sold).toBe(5);
    expect((await report(addDays(TODAY, -30), addDays(TODAY, -20), p))?.sold ?? 0).toBe(0);
  });

  it("a return reduces sold quantity, amount and profit", async () => {
    const p = await product("চার্জার", 10, 100);
    const sale = await sell(p, 4, 150, TODAY);
    const line = (await db.query<{ id: string }>("select id from public.sale_lines where sale_id=$1", [sale])).rows[0].id;
    await owner(() =>
      db.query("select public.record_return($1,$2,$3,$4::jsonb,null)", [
        rid(), sale, TODAY, JSON.stringify([{ sale_line_id: line, qty: 1 }]),
      ]),
    );
    expect(await report(TODAY, TODAY, p)).toMatchObject({ sold: 3, amount: 450, cost: 300, profit: 150 });
  });

  it("a cancelled sale is left out", async () => {
    const p = await product("স্পিকার", 10, 100);
    const sale = await sell(p, 2, 150, TODAY);
    await owner(() => db.query("select public.cancel_sale($1,null,null)", [sale]));
    expect((await report(TODAY, TODAY, p))?.sold ?? 0).toBe(0);
  });

  it("the average cost saved on the sale is used, not today's average", async () => {
    const p = await product("তার", 10, 100);
    await sell(p, 2, 150, TODAY);
    await owner(() => db.query("select public.record_stock_in($1,$2,10,500,$3,null,'purchase')", [rid(), p, TODAY]));
    expect((await report(TODAY, TODAY, p))?.profit).toBe(100);
  });
});

describe("slow products", () => {
  const back = (id: string, days: number) =>
    db.query("update public.products set created_at = now() - ($2 || ' days')::interval where id=$1", [id, days]);

  it("lists products in stock with no sale for 30, 60 and 90 days, with the money stuck", async () => {
    const old = await product("পুরোনো মাল", 5, 200);
    await back(old, 100);
    for (const d of [30, 60, 90]) {
      const r = await owner(() => db.query<{ product_id: string; stuck_value: string }>("select * from public.slow_products($1,$2)", [TODAY, d]));
      const row = r.rows.find((x) => x.product_id === old);
      expect(row, `slow for ${d} days`).toBeTruthy();
      expect(Number(row!.stuck_value)).toBe(1000);
    }
  });

  it("does not mark a newly added product as slow", async () => {
    const fresh = await product("নতুন মাল", 5, 200);
    const r = await owner(() => db.query<{ product_id: string }>("select * from public.slow_products($1,30)", [TODAY]));
    expect(r.rows.find((x) => x.product_id === fresh)).toBeUndefined();
  });

  it("does not list a product that sold recently, or one with no stock", async () => {
    const hot = await product("চলছে", 5, 100);
    await back(hot, 100);
    await sell(hot, 1, 150, addDays(TODAY, -3));
    const empty = await product("শেষ", 0, 100);
    await back(empty, 100);
    const r = await owner(() => db.query<{ product_id: string }>("select * from public.slow_products($1,30)", [TODAY]));
    expect(r.rows.find((x) => x.product_id === hot)).toBeUndefined();
    expect(r.rows.find((x) => x.product_id === empty)).toBeUndefined();
  });

  it("counts days from the last sale", async () => {
    const p = await product("৪০ দিন আগে", 5, 100);
    await back(p, 200);
    await sell(p, 1, 150, addDays(TODAY, -40));
    const r30 = await owner(() => db.query<{ product_id: string; days_idle: number }>("select * from public.slow_products($1,30)", [TODAY]));
    const r60 = await owner(() => db.query<{ product_id: string }>("select * from public.slow_products($1,60)", [TODAY]));
    expect(r30.rows.find((x) => x.product_id === p)?.days_idle).toBe(40);
    expect(r60.rows.find((x) => x.product_id === p)).toBeUndefined();
  });
});

describe("likely to run out soon", () => {
  it("uses the recent daily sales speed", async () => {
    const p = await product("দ্রুত বিক্রি", 20, 100);
    await db.query("update public.products set created_at = now() - interval '60 days' where id=$1", [p]);
    await sell(p, 15, 150, addDays(TODAY, -5)); // 15 in 30 days = 0.5 a day; 5 left -> 10 days
    const r = await owner(() =>
      db.query<{ product_id: string; per_day: string; days_left: string }>("select * from public.running_out($1,14)", [TODAY]),
    );
    const row = r.rows.find((x) => x.product_id === p);
    expect(Number(row?.per_day)).toBe(0.5);
    expect(Number(row?.days_left)).toBe(10);
  });

  it("leaves out products that do not sell or have plenty of stock", async () => {
    const idle = await product("বিক্রি নেই", 5, 100);
    const plenty = await product("অনেক স্টক", 1000, 100);
    await db.query("update public.products set created_at = now() - interval '60 days' where id=$1", [plenty]);
    await sell(plenty, 3, 150, TODAY);
    const r = await owner(() => db.query<{ product_id: string }>("select * from public.running_out($1,14)", [TODAY]));
    expect(r.rows.find((x) => x.product_id === idle)).toBeUndefined();
    expect(r.rows.find((x) => x.product_id === plenty)).toBeUndefined();
  });
});

describe("popular products", () => {
  it("counts quantity and last sale date over 90 days", async () => {
    const p = await product("জনপ্রিয়", 20, 100);
    await sell(p, 2, 150, addDays(TODAY, -2));
    await sell(p, 3, 150, TODAY);
    const r = await owner(() =>
      db.query<{ product_id: string; qty: string; last: string }>(
        "select product_id, qty, last_sold_on::text as last from public.product_popularity($1)",
        [TODAY],
      ),
    );
    const row = r.rows.find((x) => x.product_id === p);
    expect(Number(row?.qty)).toBe(5);
    expect(row?.last).toBe(TODAY);
  });
});

describe("import products", () => {
  const rows = (list: Record<string, unknown>[]) => JSON.stringify(list);
  const run = (req: string, list: Record<string, unknown>[]) =>
    owner(() => db.query<{ n: number }>("select public.import_products($1,$2::jsonb) as n", [req, rows(list)]));
  const count = async () => Number((await db.query<{ n: string }>("select count(*) n from public.products")).rows[0].n);

  it("saves products with codes, opening stock and a supplier made once", async () => {
    const before = await count();
    await run(rid(), [
      { name: "ইম্পোর্ট ১", price: 500, category: "ফ্যান", brand: "A", unit: "টি", low_stock_limit: 2, barcode: "111", supplier: "রহমান ট্রেডার্স", opening_qty: 10, opening_cost: 300 },
      { name: "ইম্পোর্ট ২", price: 100, supplier: "রহমান ট্রেডার্স" },
    ]);
    expect(await count()).toBe(before + 2);
    const p = (await db.query<{ stock: string; avg_cost: string; code: string }>("select * from public.products where name='ইম্পোর্ট ১'")).rows[0];
    expect(Number(p.stock)).toBe(10);
    expect(Number(p.avg_cost)).toBe(300);
    expect(p.code).toMatch(/^P-\d{4}$/);
    const sup = (await db.query<{ n: string }>("select count(*) n from public.suppliers where name='রহমান ট্রেডার্স'")).rows[0].n;
    expect(Number(sup)).toBe(1);
    const mism = await owner(() => db.query("select * from public.stock_mismatches()"));
    expect(mism.rows).toHaveLength(0);
  });

  it("saves nothing at all if one row is wrong", async () => {
    const before = await count();
    const msg = await errorOf(
      run(rid(), [
        { name: "ভালো", price: 100 },
        { name: "খারাপ", price: "" },
      ]),
    );
    expect(msg).toContain("সারি 3"); // the app turns the digit into Bengali when it shows the message
    expect(await count()).toBe(before);
    expect((await db.query("select * from public.products where name='ভালো'")).rows).toHaveLength(0);
  });

  it("a repeated request is saved once", async () => {
    const req = rid();
    const list = [{ name: "একবারই", price: 10 }];
    await run(req, list);
    await run(req, list);
    expect(Number((await db.query<{ n: string }>("select count(*) n from public.products where name='একবারই'")).rows[0].n)).toBe(1);
  });

  it("refuses a name or barcode that already exists", async () => {
    await run(rid(), [{ name: "আগেই আছে", price: 10, barcode: "999" }]);
    expect(await errorOf(run(rid(), [{ name: "আগেই আছে", price: 10 }]))).toContain("আগেই আছে");
    expect(await errorOf(run(rid(), [{ name: "অন্য নাম", price: 10, barcode: "999" }]))).toContain("বারকোড");
  });

  it("opening stock needs a buying rate", async () => {
    expect(await errorOf(run(rid(), [{ name: "দাম নেই", price: 10, opening_qty: 5 }]))).toContain("কেনা দাম");
  });
});

describe("security", () => {
  it("others see no report rows and cannot import", async () => {
    await asUser(STRANGER, async () => {
      expect((await db.query("select * from public.product_report('2020-01-01','2999-01-01')")).rows).toHaveLength(0);
      expect((await db.query("select * from public.import_batches")).rows).toHaveLength(0);
      expect(await errorOf(db.query("select public.import_products($1,$2::jsonb)", [rid(), JSON.stringify([{ name: "x", price: 1 }])]))).not.toBe("");
    });
  });

  it("logged-out visitors get nothing", async () => {
    await asUser(null, async () => {
      expect(await errorOf(db.query("select * from public.product_report('2020-01-01','2999-01-01')"))).not.toBe("");
      expect(await errorOf(db.query("select * from public.slow_products('2026-01-01',30)"))).not.toBe("");
      expect(await errorOf(db.query("select * from public.import_batches"))).not.toBe("");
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
