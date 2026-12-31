// Backup -> encrypt -> decrypt -> restore into a brand new database, on the real SQL migrations.
// The dump uses the same pg_dump options as the nightly GitHub backup.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgDump } from "@electric-sql/pglite-tools/pg_dump";
import { beforeAll, describe, expect, it } from "vitest";
import { DATA_TABLES, decryptBackup, encryptBackup, prepareRestoreSql } from "./restore";

const OLD_OWNER = "11111111-1111-1111-1111-111111111111";
const NEW_OWNER = "33333333-3333-3333-3333-333333333333";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
let seq = 100;
const rid = () => uuid(seq++);

const MIGRATIONS = [
  "0001_stage2_core.sql",
  "0003_stage3_sales.sql",
  "0004_stage4_baki.sql",
  "0005_stage5_reports.sql",
  "0006_safe_delete.sql",
  "0007_delete_customer_anyway.sql",
  "0008_quick_sale_reports.sql",
  "0009_cancel_today.sql",
  "0010_dealers.sql",
];

async function freshDb(users: string[]): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    ${users.map((u) => `insert into auth.users values ('${u}');`).join("\n")}
  `);
  for (const f of MIGRATIONS) await db.exec(readFileSync(join(__dirname, "../../supabase/migrations", f), "utf8"));
  return db;
}

async function as<T>(db: PGlite, user: string, fn: () => Promise<T>): Promise<T> {
  await db.exec("set role authenticated");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
  }
}

const counts = async (db: PGlite) => {
  const out: Record<string, number> = {};
  for (const t of [...DATA_TABLES, "sale_lines", "sale_returns", "sale_return_lines", "payment_allocations", "purchases"]) {
    out[t] = Number((await db.query<{ n: string }>(`select count(*) n from public.${t}`)).rows[0].n);
  }
  return out;
};

let source: PGlite;
let target: PGlite;
let encrypted: Buffer;
const PASS = "test-passphrase-অ";
let TODAY = "";

beforeAll(async () => {
  source = await freshDb([OLD_OWNER]);
  await as(source, OLD_OWNER, () => source.query("select public.bootstrap_shop('গরিব উল্লাহ এন্টারপ্রাইজ')"));
  TODAY = (await source.query<{ d: string }>("select (now() at time zone 'Asia/Dhaka')::date::text as d")).rows[0].d;

  await as(source, OLD_OWNER, async () => {
    const p1 = (await source.query<{ id: string }>("insert into public.products (name, price, barcode) values ('ফ্যান', 2400, '8901234567890') returning id")).rows[0].id;
    const p2 = (await source.query<{ id: string }>("insert into public.products (name, price) values ('তার', 150) returning id")).rows[0].id;
    await source.query("select public.record_stock_in($1,$2,10,2000,$3,null,'purchase')", [rid(), p1, TODAY]);
    await source.query("select public.record_stock_in($1,$2,20,100,$3,null,'purchase')", [rid(), p2, TODAY]);
    await source.query("select public.record_stock_in($1,$2,20,120,$3,null,'purchase')", [rid(), p2, TODAY]);
    const c = (await source.query<{ id: string }>("insert into public.customers (name, phone) values ('করিম', '01711111111') returning id")).rows[0].id;
    const lines = JSON.stringify([{ product_id: p1, qty: 3, unit_price: 2400 }, { product_id: p2, qty: 5, unit_price: 150 }]);
    const sale = (await source.query<{ id: string }>("select public.record_sale($1,$2,$3,$4::jsonb,100,3000) as id", [rid(), c, TODAY, lines])).rows[0].id;
    await source.query("select public.record_payment($1,$2,500,$3,'কিস্তি')", [rid(), c, TODAY]);
    const line = (await source.query<{ id: string }>("select id from public.sale_lines where sale_id=$1 limit 1", [sale])).rows[0].id;
    await source.query("select public.record_return($1,$2,$3,$4::jsonb,null)", [rid(), sale, TODAY, JSON.stringify([{ sale_line_id: line, qty: 1 }])]);
    await source.query("select public.record_opening_due($1,$2,700,$3,'পুরোনো খাতা')", [rid(), c, TODAY]);
    await source.query("select public.record_quick_sale($1,$2,1000,400,800,'তাড়াতাড়ি বিক্রি')", [rid(), c]);
    await source.query("select public.record_quick_sale($1,null,300,300,null,null)", [rid()]);
  });

  // Same options as .github/workflows/backup.yml
  const dump = await pgDump({
    pg: source,
    args: ["--data-only", "--schema=public", "--exclude-table-data=public.shop_members", "--column-inserts", "--rows-per-insert=500"],
  });
  encrypted = encryptBackup(await dump.text(), PASS);

  target = await freshDb([NEW_OWNER]);
  const sql = prepareRestoreSql(decryptBackup(encrypted, PASS));
  await target.exec(sql);
  // The dump sets "row_security = off" for its own session; in this test the session is shared.
  await target.exec("reset row_security; reset search_path");
  await source.exec("reset row_security; reset search_path");
  // Step 4 of docs/RESTORE.md: connect the new login to the restored shop.
  await target.exec(
    `insert into public.shop_members (shop_id, user_id, role) select id, '${NEW_OWNER}', 'owner' from public.shops`,
  );
}, 60_000); // two databases + dump + restore: slow when every test file runs at once

describe("backup and restore", () => {
  it("the backup file is encrypted (no readable shop data inside)", () => {
    expect(encrypted.subarray(0, 8).toString()).toBe("Salted__");
    expect(encrypted.toString("utf8")).not.toContain("করিম");
  });

  it("a wrong password is refused with a clear message", () => {
    expect(() => decryptBackup(encrypted, "wrong")).toThrow("পাসওয়ার্ড ভুল");
    expect(() => decryptBackup(Buffer.from("not a backup file at all"), PASS)).toThrow("ঠিক ব্যাকআপ ফাইল নয়");
  });

  it("every row comes back", async () => {
    const a = await counts(source);
    const b = await counts(target);
    expect(b).toEqual(a);
    expect(a.sales).toBeGreaterThan(1);
    expect(a.payments).toBe(1);
    expect(a.sale_returns).toBe(1);
  });

  it("stock equals the movements and averages are unchanged", async () => {
    const mismatch = await as(target, NEW_OWNER, () => target.query<{ n: string }>("select count(*) n from public.stock_mismatches()"));
    expect(Number(mismatch.rows[0].n)).toBe(0);
    const q = "select name, stock::text, avg_cost::text, code from public.products order by name";
    expect((await target.query(q)).rows).toEqual((await source.query(q)).rows);
  });

  it("sales, profit, cash and baki numbers are identical", async () => {
    const q = (db: PGlite, user: string) =>
      as(db, user, async () => ({
        day: (await db.query("select * from public.day_summary($1)", [TODAY])).rows,
        period: (await db.query("select * from public.period_summary($1,$1)", [TODAY])).rows,
        baki: (await db.query("select public.total_baki()::text as t")).rows,
        dues: (await db.query("select customer_id, total_due::text from public.customer_dues($1)", [TODAY])).rows,
        report: (await db.query("select name, qty_sold::text, profit::text from public.product_report($1,$2) order by name", [TODAY, TODAY])).rows,
      }));
    expect(await q(target, NEW_OWNER)).toEqual(await q(source, OLD_OWNER));
  });

  it("the new login works: can sell, and the next product code continues", async () => {
    await as(target, NEW_OWNER, async () => {
      const p = (await target.query<{ id: string; code: string }>("insert into public.products (name, price) values ('নতুন', 10) returning id, code")).rows[0];
      expect(p.code).toBe("P-0003");
      await target.query("select public.record_stock_in($1,$2,2,5,$3,null,'purchase')", [rid(), p.id, TODAY]);
      const r = await target.query<{ stock: string }>("select stock::text from public.products where id=$1", [p.id]);
      expect(r.rows[0].stock).toBe("2.000");
    });
  });

  it("a restored double-tap id still counts as already saved", async () => {
    const old = (await source.query<{ request_id: string }>("select request_id from public.sales limit 1")).rows[0].request_id;
    const n = await as(target, NEW_OWNER, async () =>
      Number((await target.query<{ n: string }>("select count(*) n from public.sales where request_id=$1", [old])).rows[0].n),
    );
    expect(n).toBe(1);
  });
});
