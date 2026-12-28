// Restore the shop's data from a nightly backup file.
//
//   1. Make a new Supabase project and run migrations 0001 ... latest in the SQL editor.
//   2. Make the owner's login there (Authentication -> Users -> Add user).
//   3. In PowerShell:
//        $env:RESTORE_DB_URL = "<session pooler connection string of the NEW project>"
//        $env:BACKUP_PASSPHRASE = "<the backup password>"
//        npm run restore -- C:\path\to\backup.sql.gz.enc
//
// The secret values are typed only into your own terminal; they never go into chat or Git.

import { readFileSync } from "node:fs";
import { Client } from "pg";
import { DATA_TABLES, decryptBackup, prepareRestoreSql } from "../src/lib/restore";

async function main() {
  const file = process.argv[2];
  const url = process.env.RESTORE_DB_URL;
  const pass = process.env.BACKUP_PASSPHRASE;
  if (!file || !url || !pass) {
    console.error("দরকার: ব্যাকআপ ফাইলের নাম, এবং RESTORE_DB_URL ও BACKUP_PASSPHRASE (README দেখুন)।");
    process.exit(1);
  }
  const sql = prepareRestoreSql(decryptBackup(readFileSync(file), pass));
  const db = new Client({ connectionString: url });
  await db.connect();
  try {
    for (const t of DATA_TABLES) {
      const r = await db.query(`select count(*)::int as n from public.${t}`);
      if (r.rows[0].n > 0) {
        throw new Error(`নতুন ডাটাবেস ফাঁকা নয় (${t} টেবিলে তথ্য আছে)। শুধু একদম নতুন প্রজেক্টে রিস্টোর করুন।`);
      }
    }
    await db.query(sql);
    console.log("✅ রিস্টোর শেষ।");
    const r = await db.query("select count(*)::int as n from public.products");
    console.log(`পণ্য: ${r.rows[0].n} টি`);
    console.log("এবার সব ঠিক আছে কি না দেখতে Supabase SQL Editor-এ চালান:  select * from public.stock_mismatches();  (ফাঁকা এলে ঠিক আছে)");
    console.log("তারপর আপনার নতুন লগইনকে দোকানের সাথে যুক্ত করতে docs/RESTORE.md-এর ৪ নম্বর ধাপ দেখুন।");
  } finally {
    await db.end();
  }
}

main().catch((e) => {
  console.error("❌ রিস্টোর হয়নি:", e instanceof Error ? e.message : e);
  process.exit(1);
});
