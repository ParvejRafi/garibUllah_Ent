// Pure helpers for the sales report: date ranges, totals and chart scale.

import { toBn } from "./bn";
import { addDays } from "./dates";
import type { DayNumbers } from "./types";

export type Preset = "today" | "7" | "30" | "month" | "lastMonth" | "custom";

/** First and last Dhaka date of a preset range. */
export function rangeFor(preset: Preset, today: string, from: string, to: string): [string, string] {
  if (preset === "today") return [today, today];
  if (preset === "7") return [addDays(today, -6), today];
  if (preset === "30") return [addDays(today, -29), today];
  if (preset === "month") return [today.slice(0, 8) + "01", today];
  if (preset === "lastMonth") {
    const firstThis = today.slice(0, 8) + "01";
    const lastPrev = addDays(firstThis, -1);
    return [lastPrev.slice(0, 8) + "01", lastPrev];
  }
  return [from, to];
}

export interface Totals {
  sales: number;
  profit: number;
  cashReceived: number;
  cashAtSale: number;
  bakiGiven: number;
  collected: number;
  refunded: number;
  returnsValue: number;
  bills: number;
  noCostSales: number;
  days: number;
  averagePerDay: number; // sales per day over the whole range, poisha
  best: DayNumbers | null; // the day with the highest sales (null if no sales)
}

export function sumDays(rows: DayNumbers[]): Totals {
  const t: Totals = {
    sales: 0,
    profit: 0,
    cashReceived: 0,
    cashAtSale: 0,
    bakiGiven: 0,
    collected: 0,
    refunded: 0,
    returnsValue: 0,
    bills: 0,
    noCostSales: 0,
    days: rows.length,
    averagePerDay: 0,
    best: null,
  };
  for (const r of rows) {
    t.sales += r.sales;
    t.profit += r.profit;
    t.cashReceived += r.cashReceived;
    t.cashAtSale += r.cashAtSale;
    t.bakiGiven += r.bakiGiven;
    t.collected += r.collected;
    t.refunded += r.refunded;
    t.returnsValue += r.returnsValue;
    t.bills += r.bills;
    t.noCostSales += r.noCostSales;
    if (r.sales > 0 && (!t.best || r.sales > t.best.sales)) t.best = r;
  }
  t.averagePerDay = rows.length ? Math.round(t.sales / rows.length) : 0;
  return t;
}

/**
 * Round axis lines for values from `min` to `max` (poisha): 0 is always one of them,
 * steps are 1, 2 or 5 × 10ⁿ taka, about 4 lines.
 */
export function niceTicks(min: number, max: number): number[] {
  const lo = Math.min(0, min);
  const hi = Math.max(0, max);
  if (hi === lo) return [0, 100_00];
  const rough = (hi - lo) / 4;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? 10 * pow;
  const start = Math.floor(lo / step) * step;
  const ticks: number[] = [];
  for (let v = start; v < hi + step; v += step) ticks.push(v);
  return ticks;
}

/** Short taka for chart axes: ৳৯০০, ৳১৫ হা (হাজার), ৳১.৫ লা (লাখ). */
export function shortTaka(poisha: number): string {
  const taka = poisha / 100;
  const abs = Math.abs(taka);
  const sign = taka < 0 ? "-" : "";
  const trim = (n: number) => String(Math.round(n * 10) / 10);
  if (abs >= 100_000) return `${sign}৳${toBn(trim(abs / 100_000))} লা`;
  if (abs >= 1_000) return `${sign}৳${toBn(trim(abs / 1_000))} হা`;
  return `${sign}৳${toBn(String(Math.round(abs)))}`;
}
