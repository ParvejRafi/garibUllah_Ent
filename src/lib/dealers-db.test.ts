// Dealer book rules, run on the real SQL in PGlite.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const OWNER = "11111111-1111-1111-1111-111111111111";
const STRANGER = "22222222-2222-2222-2222-222222222222";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

let db: PGlite;
let seq = 9500;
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

const addDays = (d: string, n: number) => {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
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
    "0006_safe_delete.sql",
    "0007_delete_customer_anyway.sql",
    "0008_quick_sale_reports.sql",
    "0009_cancel_today.sql",
    "0010_dealers.sql",
  ]) {
    await db.exec(readFileSync(join(__dirname, "../../supabase/migrations", f), "utf8"));
  }
  await owner(() => db.query("select public.bootstrap_shop('টেস্ট দোকান')"));
  TODAY = (await db.query<{ d: string }>("select (now() at time zone 'Asia/Dhaka')::date::text as d")).rows[0].d;
});



interface Bal { supplier_id: string; bought: number; paid: number; opening: number; due: number; purchases_count: number; last_purchase_on: string | null; last_payment_on: string | null }
const balances = (user = OWNER) =>
  asUser(user, async () => {
    const r = await db.query<Record<string, string | number | null>>(
      "select supplier_id, bought, paid, opening, due, purchases_count, last_purchase_on::text, last_payment_on::text from public.supplier_balances()",
    );
    return r.rows.map((x) => ({
      supplier_id: String(x.supplier_id), bought: Number(x.bought), paid: Number(x.paid), opening: Number(x.opening),
      due: Number(x.due), purchases_count: Number(x.purchases_count),
      last_purchase_on: x.last_purchase_on as string | null, last_payment_on: x.last_payment_on as string | null,
    })) as Bal[];
  });
const balOf = async (s: string) => (await balances()).find((b) => b.supplier_id === s)!;
const dealer = (name: string) =>
  owner(async () => (await db.query<{ id: string }>("insert into public.suppliers (name, phone, address) values ($1,'01711000000','বাজার') returning id", [name])).rows[0].id);
const buy = (p: string, s: string | null, qty: number, rate: number, kind = "purchase", date = TODAY) =>
  owner(() => db.query("select public.record_stock_in($1,$2,$3,$4,$5,$6,$7)", [rid(), p, qty, rate, date, s, kind]));
const entry = (s: string, kind: string, amount: number, id = rid(), date: string | null = null) =>
  owner(() => db.query<{ id: string }>("select public.record_supplier_entry($1,$2,$3,$4,$5,'নগদ') as id", [id, s, kind, amount, date])).then((r) => r.rows[0].id);

describe("dealer book", () => {
  it("goods from a dealer add to what I owe; payments reduce it; old-book due adds", async () => {
    const s = await dealer("রহমান ট্রেডার্স");
    const fan = await owner(async () => (await db.query<{ id: string }>("insert into public.products (name, price) values ('ফ্যান', 2400) returning id")).rows[0].id);
    await buy(fan, s, 10, 2000, "purchase", addDays(TODAY, -3));
    await buy(fan, s, 2, 2100.5);
    await buy(fan, s, 5, 1900, "opening"); // opening stock is never owed to a dealer
    await buy(fan, null, 1, 2000); // no dealer chosen
    await entry(s, "opening", 3000, rid(), addDays(TODAY, -60));
    await entry(s, "payment", 15000, rid(), addDays(TODAY, -2));
    const b = await balOf(s);
    expect(b.bought).toBe(24201);
    expect(b.opening).toBe(3000);
    expect(b.paid).toBe(15000);
    expect(b.due).toBe(12201);
    expect(b.purchases_count).toBe(2);
    expect(b.last_purchase_on).toBe(TODAY);
    expect(b.last_payment_on).toBe(addDays(TODAY, -2));
  });

  it("paying more than owed shows as advance (negative due)", async () => {
    const s = await dealer("অগ্রিম");
    await entry(s, "payment", 500);
    expect((await balOf(s)).due).toBe(-500);
  });

  it("a double tap saves once, and a wrong entry can be deleted", async () => {
    const s = await dealer("দুইবার");
    const id = rid();
    const a = await entry(s, "payment", 700, id);
    const b = await entry(s, "payment", 700, id);
    expect(a).toBe(b);
    expect((await balOf(s)).paid).toBe(700);
    await owner(() => db.query("select public.delete_supplier_entry($1)", [a]));
    expect((await balOf(s)).paid).toBe(0);
  });

  it("refuses wrong amounts, kinds and future dates", async () => {
    const s = await dealer("ভুল");
    expect(await errorOf(entry(s, "payment", 0))).toContain("০ এর বেশি");
    expect(await errorOf(entry(s, "gift", 10))).toContain("ধরন");
    expect(await errorOf(entry(s, "payment", 10, rid(), addDays(TODAY, 2)))).toContain("আগামী");
  });

  it("notes can be added and deleted; an empty note is refused", async () => {
    const s = await dealer("নোট");
    const n = await owner(() => db.query<{ id: string }>("select public.add_supplier_note($1,null,'আগামী সপ্তাহে ২০টা ফ্যান দেবে') as id", [s]));
    expect(await errorOf(owner(() => db.query("select public.add_supplier_note($1,null,'  ')", [s])))).toContain("খালি");
    const rows = await owner(() => db.query<{ note: string; d: string }>("select note, occurred_on::text d from public.supplier_notes where supplier_id=$1", [s]));
    expect(rows.rows).toEqual([{ note: "আগামী সপ্তাহে ২০টা ফ্যান দেবে", d: TODAY }]);
    await owner(() => db.query("select public.delete_supplier_note($1)", [n.rows[0].id]));
    const after = await owner(() => db.query("select 1 from public.supplier_notes where supplier_id=$1", [s]));
    expect(after.rows).toHaveLength(0);
  });

  it("the app cannot write entries or notes directly", async () => {
    const s = await dealer("সরাসরি");
    expect(await errorOf(owner(() => db.query("insert into public.supplier_entries (shop_id, supplier_id, kind, amount, occurred_on) select shop_id, id, 'payment', 1, now()::date from public.suppliers where id=$1", [s])))).not.toBe("");
    expect(await errorOf(owner(() => db.query("update public.supplier_entries set amount = 1")))).not.toBe("");
  });

  it("another shop cannot see or use my dealers", async () => {
    const s = await dealer("গোপন");
    await entry(s, "payment", 100);
    expect(await balances(STRANGER)).toHaveLength(0);
    await asUser(STRANGER, async () => {
      expect((await db.query("select * from public.supplier_entries")).rows).toHaveLength(0);
      expect((await db.query("select * from public.supplier_notes")).rows).toHaveLength(0);
    });
    expect(await errorOf(asUser(STRANGER, () => db.query("select public.record_supplier_entry($1,$2,'payment',1,null,null)", [rid(), s])))).not.toBe("");
  });
});
