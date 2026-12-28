import { daysBetween } from "./dates";
import { saleProfit } from "./sales";
import type { Customer, Product, Sale, ShopState } from "./types";

export interface DaySummary {
  sales: number;
  profit: number; // gross profit, before rent and salaries
  cashReceived: number;
}

export function daySummary(state: ShopState, dateKey: string): DaySummary {
  let sales = 0;
  let profit = 0;
  let cashReceived = 0;
  for (const s of state.sales) {
    if (s.dateKey !== dateKey) continue;
    sales += s.total;
    profit += saleProfit(s);
    cashReceived += s.paid;
  }
  return { sales, profit, cashReceived };
}

export const totalDue = (sales: Sale[]) => sales.reduce((a, s) => a + s.due, 0);

export const stockValue = (products: Product[]) =>
  products.reduce((a, p) => a + p.stock * p.avgCost, 0);

export const isOut = (p: Product) => p.stock <= 0;
export const isLow = (p: Product) => p.stock > 0 && p.stock <= p.lowLimit;

export interface CustomerDue {
  customer: Customer;
  due: number;
  oldestDate: string;
  daysUnpaid: number;
}

/** Customers who owe money, with oldest unpaid date and days unpaid. */
export function customerDues(state: ShopState, today: string): CustomerDue[] {
  const result: CustomerDue[] = [];
  for (const c of state.customers) {
    const unpaid = state.sales.filter((s) => s.customerId === c.id && s.due > 0);
    if (unpaid.length === 0) continue;
    const oldestDate = unpaid.map((s) => s.dateKey).sort()[0];
    result.push({
      customer: c,
      due: totalDue(unpaid),
      oldestDate,
      daysUnpaid: daysBetween(oldestDate, today),
    });
  }
  return result;
}

/** Sort order for the sale grid: best sellers first, then most recently sold. */
export function byPopularity(pop: Record<string, { qty: number; last: string }>) {
  return (a: Product, b: Product) => {
    const pa = pop[a.id];
    const pb = pop[b.id];
    const d = (pb?.qty ?? 0) - (pa?.qty ?? 0);
    if (d !== 0) return d;
    return (pb?.last ?? "") < (pa?.last ?? "") ? -1 : (pb?.last ?? "") > (pa?.last ?? "") ? 1 : 0;
  };
}

/** Number of units sold per product (used to show best sellers first). */
export function soldCounts(sales: Sale[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const s of sales)
    for (const l of s.lines) m.set(l.productId, (m.get(l.productId) ?? 0) + l.qty);
  return m;
}
