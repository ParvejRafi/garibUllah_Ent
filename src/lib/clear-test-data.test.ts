// The one-time "clear all test data" script (supabase/clear_test_data.sql).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const OWNER = "11111111-1111-1111-1111-111111111111";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
let seq = 9000;
const rid = () => uuid(seq++);

let db: PGlite;
let TODAY = "";

async function owner<T>(fn: () => Promise<T>): Promise<T> {
  await db.exec("set role authenticated");
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [OWNER]);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
  }
}
const count = async (table: string) => Number((await db.query<{ n: string }>(`select count(*) n from public.${table}`)).rows[0].n);

const TABLES = [
  "payment_allocations", "payments", "sale_return_lines", "sale_returns", "sale_lines", "sales",
  "customers", "stock_movements", "purchases", "import_batches", "products", "supplier_entries", "supplier_notes", "suppliers",
];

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
    insert into auth.users values ('${OWNER}');
  `);
  for (const f of [
    "0001_stage2_core.sql", "0003_stage3_sales.sql", "0004_stage4_baki.sql",
    "0005_stage5_reports.sql", "0006_safe_delete.sql", "0007_delete_customer_anyway.sql", "0008_quick_sale_reports.sql",
    "0009_cancel_today.sql", "0010_dealers.sql",
  ]) {
    await db.exec(readFileSync(join(__dirname, "../../supabase/migrations", f), "utf8"));
  }
  await owner(() => db.query("select public.bootstrap_shop('টেস্ট দোকান')"));
  TODAY = (await db.query<{ d: string }>("select (now() at time zone 'Asia/Dhaka')::date::text as d")).rows[0].d;

  // Test data: product with stock, a baki sale, a part payment, a return, an old-book due.
  await owner(async () => {
    const p = (await db.query<{ id: string }>("insert into public.products (name, price) values ('ফ্যান', 2400) returning id")).rows[0].id;
    await db.query("select public.record_stock_in($1,$2,10,2000,$3,null,'opening')", [rid(), p, TODAY]);
    const d = (await db.query<{ id: string }>("insert into public.suppliers (name) values ('ডিলার') returning id")).rows[0].id;
    await db.query("select public.record_stock_in($1,$2,2,1900,$3,$4,'purchase')", [rid(), p, TODAY, d]);
    await db.query("select public.record_supplier_entry($1,$2,'payment',1000,null,null)", [rid(), d]);
    await db.query("select public.add_supplier_note($1,null,'নোট')", [d]);
    const c = (await db.query<{ id: string }>("insert into public.customers (name) values ('করিম') returning id")).rows[0].id;
    const sale = (await db.query<{ id: string }>("select public.record_sale($1,$2,$3,$4::jsonb,0,0) as id", [
      rid(), c, TODAY, JSON.stringify([{ product_id: p, qty: 3, unit_price: 2400 }]),
    ])).rows[0].id;
    await db.query("select public.record_payment($1,$2,1000,$3,null)", [rid(), c, TODAY]);
    const line = (await db.query<{ id: string }>("select id from public.sale_lines where sale_id=$1", [sale])).rows[0].id;
    await db.query("select public.record_return($1,$2,$3,$4::jsonb,null)", [rid(), sale, TODAY, JSON.stringify([{ sale_line_id: line, qty: 1 }])]);
    await db.query("select public.record_opening_due($1,$2,500,$3,null)", [rid(), c, TODAY]);
    await db.query("select public.record_quick_sale($1,$2,700,200,null,null)", [rid(), c]);
  });
});

describe("clear test data script", () => {
  it("removes every business row and keeps the shop and login", async () => {
    expect(await count("sales")).toBeGreaterThan(0);
    await db.exec(readFileSync(join(__dirname, "../../supabase/clear_test_data.sql"), "utf8"));
    for (const t of TABLES) expect(await count(t)).toBe(0);
    expect(await count("shops")).toBe(1);
    expect(await count("shop_members")).toBe(1);
  });

  it("the app works normally afterwards, codes restart at P-0001", async () => {
    await owner(async () => {
      const r = await db.query<{ id: string; code: string }>("insert into public.products (name, price) values ('নতুন', 100) returning id, code");
      expect(r.rows[0].code).toBe("P-0001");
      await db.query("select public.record_stock_in($1,$2,5,80,$3,null,'opening')", [rid(), r.rows[0].id, TODAY]);
      await db.query("select public.record_sale($1,null,$2,$3::jsonb,0,150)", [
        rid(), TODAY, JSON.stringify([{ product_id: r.rows[0].id, qty: 1, unit_price: 150 }]),
      ]);
      const s = (await db.query<{ sales: string; profit: string }>("select * from public.day_summary($1)", [TODAY])).rows[0];
      expect(Number(s.sales)).toBe(150);
      expect(Number(s.profit)).toBe(70);
      expect(Number((await db.query<{ n: string }>("select count(*) n from public.stock_mismatches()")).rows[0].n)).toBe(0);
    });
  });
});
