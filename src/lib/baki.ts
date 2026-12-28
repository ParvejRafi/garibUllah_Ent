// Baki khata helpers: age groups, payment preview, phone numbers, WhatsApp reminder.
// (The real payment allocation happens in the database; allocateToOldest is
// used only to show the owner a preview before saving.)

import { formatTaka, normalizeDigits, toBn } from "./bn";

export type BucketKey = "0-7" | "8-30" | "31-60" | "60+";

export const BUCKETS: { key: BucketKey; label: string }[] = [
  { key: "0-7", label: "০-৭ দিন" },
  { key: "8-30", label: "৮-৩০ দিন" },
  { key: "31-60", label: "৩১-৬০ দিন" },
  { key: "60+", label: "৬০ দিনের বেশি" },
];

/** Age group of a baki by days unpaid: 0-7, 8-30, 31-60, over 60. */
export function ageBucket(days: number): BucketKey {
  if (days <= 7) return "0-7";
  if (days <= 30) return "8-30";
  if (days <= 60) return "31-60";
  return "60+";
}

export interface Bill {
  id: string;
  date: string; // Dhaka date key
  due: number; // poisha
}

/** Apply a payment to the oldest unpaid bill first. Amounts are poisha. */
export function allocateToOldest(bills: Bill[], amount: number): { id: string; amount: number }[] {
  const sorted = [...bills].filter((b) => b.due > 0).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const result: { id: string; amount: number }[] = [];
  let left = amount;
  for (const b of sorted) {
    if (left <= 0) break;
    const take = Math.min(left, b.due);
    result.push({ id: b.id, amount: take });
    left -= take;
  }
  return result;
}

/** Bigger = slower payer. Uses the average days they took to pay and how long the current baki is open. */
export function slowScore(avgDaysToPay: number | null, daysUnpaid: number | null): number {
  return Math.max(avgDaysToPay ?? 0, daysUnpaid ?? 0);
}

/**
 * Bangladesh mobile number in international form without "+", for WhatsApp.
 * 01711000001 -> 8801711000001. Returns null if it does not look like one.
 */
export function normalizeBdPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let s = normalizeDigits(raw).replace(/[\s\-()]/g, "");
  if (s.startsWith("+")) s = s.slice(1);
  if (/^8801\d{9}$/.test(s)) return s;
  if (/^01\d{9}$/.test(s)) return "88" + s;
  if (/^1\d{9}$/.test(s)) return "880" + s;
  return null;
}

/** A polite Bengali reminder. The owner reads and edits it before sending. */
export function reminderText(shopName: string, customerName: string, due: number, days: number | null): string {
  const shop = shopName ? `${shopName}-এ` : "দোকানে";
  const age = days !== null && days > 0 ? ` (${toBn(days)} দিন ধরে)` : "";
  return (
    `আসসালামু আলাইকুম ${customerName}, আশা করি ভালো আছেন। ` +
    `${shop} আপনার ${formatTaka(due)} বাকি আছে${age}। ` +
    `সুবিধামতো সময়ে পরিশোধ করলে খুব উপকৃত হব। ধন্যবাদ।`
  );
}

export function whatsappUrl(phone: string | null | undefined, text: string): string | null {
  const n = normalizeBdPhone(phone);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null;
}

export function callUrl(phone: string | null | undefined): string | null {
  const n = normalizeBdPhone(phone);
  if (n) return `tel:+${n}`;
  if (!phone) return null;
  const digits = normalizeDigits(phone).replace(/[^\d+]/g, "");
  return digits ? `tel:${digits}` : null;
}
