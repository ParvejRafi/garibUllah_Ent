// Backup file helpers (Node only; used by scripts/restore.ts and tests).
// The nightly backup is: pg_dump (plain SQL, data only) -> gzip -> openssl AES-256 encryption.
// The encrypted file looks like "Salted__" + 8 byte salt + AES-256-CBC data
// (key and iv from PBKDF2-SHA256, 10000 rounds), the same as:
//   openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:BACKUP_PASSPHRASE

import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

const MAGIC = Buffer.from("Salted__");
const ROUNDS = 10000;

function keyAndIv(passphrase: string, salt: Buffer) {
  const k = pbkdf2Sync(passphrase, salt, ROUNDS, 48, "sha256");
  return { key: k.subarray(0, 32), iv: k.subarray(32, 48) };
}

/** Same result as the openssl command used by the nightly backup. */
export function encryptBackup(sql: string, passphrase: string): Buffer {
  const salt = randomBytes(8);
  const { key, iv } = keyAndIv(passphrase, salt);
  const c = createCipheriv("aes-256-cbc", key, iv);
  return Buffer.concat([MAGIC, salt, c.update(gzipSync(Buffer.from(sql, "utf8"))), c.final()]);
}

/** Reads a backup file (.sql.gz.enc) and returns the SQL text. Throws a clear message on a wrong password. */
export function decryptBackup(file: Buffer, passphrase: string): string {
  if (file.length < 17 || !file.subarray(0, 8).equals(MAGIC)) {
    throw new Error("এটা ঠিক ব্যাকআপ ফাইল নয়।");
  }
  const salt = file.subarray(8, 16);
  const { key, iv } = keyAndIv(passphrase, salt);
  try {
    const d = createDecipheriv("aes-256-cbc", key, iv);
    const gz = Buffer.concat([d.update(file.subarray(16)), d.final()]);
    return gunzipSync(gz).toString("utf8");
  } catch {
    throw new Error("পাসওয়ার্ড ভুল, অথবা ফাইলটি নষ্ট।");
  }
}

/**
 * Wraps the dump so it is restored in ONE transaction, with triggers and foreign-key checks
 * switched off for the load only (the dump already contains the finished stock numbers,
 * so the stock trigger must not run again).
 */
export function prepareRestoreSql(dump: string): string {
  if (!/INSERT INTO public\./i.test(dump) && !/COPY public\./i.test(dump)) {
    throw new Error("ব্যাকআপে কোনো তথ্য পাওয়া যায়নি।");
  }
  return `begin;\nset local session_replication_role = replica;\n${dump}\ncommit;\n`;
}

/** Tables that hold the shop's data (must all be empty before a restore). */
export const DATA_TABLES = ["products", "customers", "sales", "payments", "stock_movements", "suppliers"] as const;
