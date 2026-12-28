// Safe delete of a product or customer added by mistake (migration 0006).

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
  ]) {
    await db.exec(readFileSync(join(__dirname, "../../supabase/migrations", f), "utf8"));
  }
  await owner(() => db.query("select public.bootstrap_shop('টেস্ট দোকান')"));
  TODAY = (await db.query<{ d: string }>("select (now() at time zone 'Asia/Dhaka')::date::text as d")).rows[0].d;
});

async function product(name: string, qty = 0): Promise<string> {
  return owner(async () => {
    const r = await db.query<{ id: string }>("insert into public.products (name, price) values ($1, 100) returning id", [name]);
    if (qty > 0) await db.query("select public.record_stock_in($1,$2,$3,100,$4,null,'opening')", [rid(), r.rows[0].id, qty, TODAY]);
    return r.rows[0].id;
  });
}
async function customer(name: string): Promise<string> {
  return owner(async () => {
    const r = await db.query<{ id: string }>("insert into public.customers (name) values ($1) returning id", [name]);
    return r.rows[0].id;
  });
}
const count = async (sql: string, args: unknown[] = []) => Number((await db.query<{ n: string }>(sql, args)).rows[0].n);

describe("delete product", () => {
  it("deletes a never-sold product together with its stock rows", async () => {
    const p = await product("ভুল পণ্য", 5);
    await owner(() => db.query("select public.delete_product($1)", [p]));
    expect(await count("select count(*) n from public.products where id=$1", [p])).toBe(0);
    expect(await count("select count(*) n from public.stock_movements where product_id=$1", [p])).toBe(0);
    expect(await count("select count(*) n from public.purchases where product_id=$1", [p])).toBe(0);
  });

  it("refuses a product that was sold", async () => {
    const p = await product("বিক্রি হয়েছে", 5);
    await owner(() =>
      db.query("select public.record_sale($1,null,$2,$3::jsonb,0,$4)", [rid(), TODAY, JSON.stringify([{ product_id: p, qty: 1, unit_price: 100 }]), 100]),
    );
    expect(await owner(() => errorOf(db.query("select public.delete_product($1)", [p])))).toContain("আগে বিক্রি হয়েছে");
    expect(await count("select count(*) n from public.products where id=$1", [p])).toBe(1);
  });

  it("movement history stays locked for everyone else", async () => {
    const p = await product("লক", 3);
    expect(await errorOf(db.query("delete from public.stock_movements where product_id=$1", [p]))).toContain("মোছা যায় না");
    expect(await count("select count(*) n from public.stock_movements where product_id=$1", [p])).toBe(1);
  });

  it("stock still matches movements after a delete", async () => {
    const r = await owner(() => db.query<{ n: string }>("select count(*) n from public.stock_mismatches()"));
    expect(Number(r.rows[0].n)).toBe(0);
  });

  it("another shop's user cannot delete it", async () => {
    const p = await product("অন্যের", 1);
    const msg = await asUser(STRANGER, () => errorOf(db.query("select public.delete_product($1)", [p])));
    expect(msg).not.toBe("");
    expect(await count("select count(*) n from public.products where id=$1", [p])).toBe(1);
  });
});

describe("delete customer", () => {
  it("deletes a customer with only an old-book due", async () => {
    const c = await customer("ভুল গ্রাহক");
    await owner(() => db.query("select public.record_opening_due($1,$2,500,$3,null)", [rid(), c, TODAY]));
    await owner(() => db.query("select public.delete_customer($1)", [c]));
    expect(await count("select count(*) n from public.customers where id=$1", [c])).toBe(0);
    expect(await count("select count(*) n from public.sales where customer_id=$1", [c])).toBe(0);
  });

  it("deletes a customer who paid part of an old due, wiping the payment too", async () => {
    const c = await customer("টাকা দিয়েছে");
    await owner(() => db.query("select public.record_opening_due($1,$2,500,$3,null)", [rid(), c, TODAY]));
    await owner(() => db.query("select public.record_payment($1,$2,100,$3,null)", [rid(), c, TODAY]));
    await owner(() => db.query("select public.delete_customer($1)", [c]));
    expect(await count("select count(*) n from public.customers where id=$1", [c])).toBe(0);
    expect(await count("select count(*) n from public.payments where customer_id=$1", [c])).toBe(0);
    expect(await count("select count(*) n from public.sales where customer_id=$1", [c])).toBe(0);
  });

  it("deletes a customer who still owes money; stock and numbers go back as before", async () => {
    const before = await owner(() => db.query<Record<string, string>>("select * from public.day_summary($1)", [TODAY]));
    const c = await customer("বাকিতে কিনেছে");
    const p = await product("পণ্য", 5);
    const sale = await owner(() =>
      db.query<{ id: string }>("select public.record_sale($1,$2,$3,$4::jsonb,0,0) as id", [
        rid(), c, TODAY, JSON.stringify([{ product_id: p, qty: 2, unit_price: 150 }]),
      ]),
    );
    expect(sale.rows[0].id).toBeTruthy();
    expect(await count("select stock n from public.products where id=$1", [p])).toBe(3);

    await owner(() => db.query("select public.delete_customer($1)", [c]));

    expect(await count("select count(*) n from public.customers where id=$1", [c])).toBe(0);
    expect(await count("select count(*) n from public.sales where customer_id=$1", [c])).toBe(0);
    expect(await count("select count(*) n from public.sale_lines where product_id=$1", [p])).toBe(0);
    expect(await count("select stock n from public.products where id=$1", [p])).toBe(5);
    const after = await owner(() => db.query<Record<string, string>>("select * from public.day_summary($1)", [TODAY]));
    expect(after.rows[0]).toEqual(before.rows[0]);
    const mismatch = await owner(() => db.query<{ n: string }>("select count(*) n from public.stock_mismatches()"));
    expect(Number(mismatch.rows[0].n)).toBe(0);
    // a product whose sales were wiped can now be deleted too
    await owner(() => db.query("select public.delete_product($1)", [p]));
  });

  it("handles a customer with a return and a cancelled sale", async () => {
    const c = await customer("ফেরত ও বাতিল");
    const p = await product("পণ্য২", 10);
    const lines = JSON.stringify([{ product_id: p, qty: 4, unit_price: 100 }]);
    const s1 = (await owner(() => db.query<{ id: string }>("select public.record_sale($1,$2,$3,$4::jsonb,0,0) as id", [rid(), c, TODAY, lines]))).rows[0].id;
    const s2 = (await owner(() => db.query<{ id: string }>("select public.record_sale($1,$2,$3,$4::jsonb,0,0) as id", [rid(), c, TODAY, lines]))).rows[0].id;
    await owner(() => db.query("select public.cancel_sale($1,'ভুল',$2)", [s2, TODAY]));
    const line = (await db.query<{ id: string }>("select id from public.sale_lines where sale_id=$1", [s1])).rows[0].id;
    await owner(() =>
      db.query("select public.record_return($1,$2,$3,$4::jsonb,null)", [rid(), s1, TODAY, JSON.stringify([{ sale_line_id: line, qty: 1 }])]),
    );
    await owner(() => db.query("select public.delete_customer($1)", [c]));
    expect(await count("select stock n from public.products where id=$1", [p])).toBe(10);
    const mismatch = await owner(() => db.query<{ n: string }>("select count(*) n from public.stock_mismatches()"));
    expect(Number(mismatch.rows[0].n)).toBe(0);
  });

  it("another shop's user cannot delete it", async () => {
    const c = await customer("নিরাপদ");
    const msg = await asUser(STRANGER, () => errorOf(db.query("select public.delete_customer($1)", [c])));
    expect(msg).not.toBe("");
    expect(await count("select count(*) n from public.customers where id=$1", [c])).toBe(1);
  });
});
