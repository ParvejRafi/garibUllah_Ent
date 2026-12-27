// Runs the real SQL migration in an in-memory Postgres (PGlite) and checks
// the database rules: product codes, average cost, stock movements, security.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const OWNER = "11111111-1111-1111-1111-111111111111";
const STRANGER = "22222222-2222-2222-2222-222222222222";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

let db: PGlite;

async function asUser(userId: string | null, fn: () => Promise<void>) {
  await db.exec(`set role ${userId ? "authenticated" : "anon"}`);
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId ?? ""]);
  try {
    await fn();
  } finally {
    await db.exec("reset role");
  }
}

async function rejects(p: Promise<unknown>) {
  let message = "";
  try {
    await p;
  } catch (e) {
    message = (e as Error).message;
  }
  expect(message).not.toBe("");
  return message;
}

beforeAll(async () => {
  db = new PGlite();
  // Minimal stand-in for what Supabase provides.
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
  const sql = readFileSync(join(__dirname, "../../supabase/migrations/0001_stage2_core.sql"), "utf8");
  await db.exec(sql);
  await asUser(OWNER, async () => {
    await db.query("select public.bootstrap_shop('টেস্ট দোকান')");
  });
});

async function addProduct(name: string): Promise<string> {
  let id = "";
  await asUser(OWNER, async () => {
    const r = await db.query<{ id: string }>(
      "insert into public.products (name, price) values ($1, 150) returning id",
      [name],
    );
    id = r.rows[0].id;
  });
  return id;
}

const stockOf = async (id: string) =>
  Number((await db.query<{ stock: string }>("select stock from public.products where id=$1", [id])).rows[0].stock);
const avgOf = async (id: string) =>
  Number((await db.query<{ a: string }>("select avg_cost a from public.products where id=$1", [id])).rows[0].a);

describe("shop and product codes", () => {
  it("only the first user can create the shop", async () => {
    await asUser(STRANGER, async () => {
      await rejects(db.query("select public.bootstrap_shop('অন্য দোকান')"));
    });
  });

  it("gives products automatic codes P-0001, P-0002", async () => {
    await addProduct("ফ্যান");
    await addProduct("বাল্ব");
    const r = await db.query<{ code: string }>("select code from public.products order by code");
    expect(r.rows.map((x) => x.code).slice(0, 2)).toEqual(["P-0001", "P-0002"]);
  });
});

describe("average cost and stock", () => {
  it("buy 10 at 100 then 10 at 120 gives average 110 and stock 20", async () => {
    const id = await addProduct("তার");
    await asUser(OWNER, async () => {
      await db.query("select public.record_stock_in($1,$2,10,100,null,null,'purchase')", [uuid(1), id]);
      await db.query("select public.record_stock_in($1,$2,10,120,null,null,'purchase')", [uuid(2), id]);
    });
    expect(await avgOf(id)).toBe(110);
    expect(await stockOf(id)).toBe(20);
  });

  it("opening stock works and counts in the average", async () => {
    const id = await addProduct("চার্জার");
    await asUser(OWNER, async () => {
      await db.query("select public.record_stock_in($1,$2,4,200,null,null,'opening')", [uuid(3), id]);
    });
    expect(await stockOf(id)).toBe(4);
    expect(await avgOf(id)).toBe(200);
  });

  it("a repeated request id (double tap) is saved once", async () => {
    const id = await addProduct("ইস্ত্রি");
    await asUser(OWNER, async () => {
      await db.query("select public.record_stock_in($1,$2,5,100,null,null,'purchase')", [uuid(4), id]);
      await db.query("select public.record_stock_in($1,$2,5,100,null,null,'purchase')", [uuid(4), id]);
    });
    expect(await stockOf(id)).toBe(5);
  });

  it("corrections need a reason and cannot make stock negative", async () => {
    const id = await addProduct("স্পিকার");
    await asUser(OWNER, async () => {
      await db.query("select public.record_stock_in($1,$2,3,100,null,null,'purchase')", [uuid(5), id]);
      await rejects(db.query("select public.record_stock_correction($1,$2,-1,'',null)", [uuid(6), id]));
      const m = await rejects(
        db.query("select public.record_stock_correction($1,$2,-4,'নষ্ট',null)", [uuid(7), id]),
      );
      expect(m).toContain("০ এর নিচে");
      await db.query("select public.record_stock_correction($1,$2,-2,'নষ্ট',null)", [uuid(8), id]);
    });
    expect(await stockOf(id)).toBe(1);
  });

  it("current stock always matches the movement records", async () => {
    await asUser(OWNER, async () => {
      const r = await db.query("select * from public.stock_mismatches()");
      expect(r.rows).toHaveLength(0);
    });
  });

  it("movement history cannot be edited or deleted", async () => {
    await rejects(db.query("update public.stock_movements set qty_change = 99"));
    await rejects(db.query("delete from public.stock_movements"));
  });
});

describe("security", () => {
  it("owner cannot change stock, average cost or code directly", async () => {
    const id = await addProduct("মাল্টিপ্লাগ");
    await asUser(OWNER, async () => {
      await rejects(db.query("update public.products set stock = 999 where id=$1", [id]));
      await rejects(db.query("update public.products set avg_cost = 1 where id=$1", [id]));
      await rejects(db.query("update public.products set code = 'X' where id=$1", [id]));
      await rejects(db.query("insert into public.products (name, price, stock) values ('x', 1, 50)"));
      await rejects(db.query("delete from public.products where id=$1", [id]));
      await db.query("update public.products set archived = true where id=$1", [id]);
    });
  });

  it("a different user sees nothing and cannot write", async () => {
    await asUser(STRANGER, async () => {
      expect((await db.query("select * from public.products")).rows).toHaveLength(0);
      expect((await db.query("select * from public.stock_movements")).rows).toHaveLength(0);
      await rejects(db.query("insert into public.products (name, price) values ('x', 1)"));
    });
  });

  it("not-logged-in visitors get nothing", async () => {
    await asUser(null, async () => {
      await rejects(db.query("select * from public.products"));
      await rejects(db.query("select public.record_stock_in($1,$2,1,1,null,null,'purchase')", [uuid(9), uuid(9)]));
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
