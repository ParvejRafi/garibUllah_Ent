// All "today" and date maths use the Asia/Dhaka time zone.

const dhakaFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Dhaka",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Date key like "2026-12-27" for the given moment, in Dhaka time. */
export function dhakaDateKey(date: Date = new Date()): string {
  return dhakaFormatter.format(date);
}

/** Whole days from date key a to date key b (b - a). */
export function daysBetween(a: string, b: string): number {
  const [ya, ma, da] = a.split("-").map(Number);
  const [yb, mb, db] = b.split("-").map(Number);
  const ta = Date.UTC(ya, ma - 1, da);
  const tb = Date.UTC(yb, mb - 1, db);
  return Math.round((tb - ta) / 86_400_000);
}

/** Date key shifted by a number of days (negative = earlier). */
export function addDays(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

const BN_MONTHS = [
  "জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন",
  "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর",
];
const BN_WEEKDAYS = ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার", "শুক্রবার", "শনিবার"];

const bnDigits = (v: string | number) => String(v).replace(/[0-9]/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);

/** "2026-12-05" -> "৫ ডিসেম্বর". */
export function bnDayMonth(dateKey: string): string {
  const [, m, d] = dateKey.split("-").map(Number);
  return `${bnDigits(d)} ${BN_MONTHS[m - 1]}`;
}

/** "2026-12-05" -> "৫ ডিসেম্বর ২০২৬". */
export function bnDate(dateKey: string): string {
  return `${bnDayMonth(dateKey)} ${bnDigits(dateKey.slice(0, 4))}`;
}

/** "2026-12-31" -> "বৃহস্পতিবার". */
export function bnWeekday(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return BN_WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

const dhakaHM = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Dhaka",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Time of a saved moment in Dhaka, in everyday Bengali: "বিকাল ৩:০৫". */
export function bnTime(iso: string): string {
  const [h, m] = dhakaHM.format(new Date(iso)).split(":").map(Number);
  const part = h >= 4 && h < 12 ? "সকাল" : h >= 12 && h < 15 ? "দুপুর" : h >= 15 && h < 18 ? "বিকাল" : h >= 18 && h < 20 ? "সন্ধ্যা" : "রাত";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${part} ${bnDigits(h12)}:${bnDigits(String(m).padStart(2, "0"))}`;
}
