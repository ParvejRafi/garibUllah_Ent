import { formatNum } from "./bn";
import { allocateDiscount, weightedAverageCost } from "./money";
import type { Product, Sale, SaleLine, ShopState } from "./types";

export interface SaleInput {
  id: string; // made once per sale screen; a repeated id is ignored (double-tap guard)
  dateKey: string;
  lines: { productId: string; qty: number; unitPrice: number }[];
  discount: number;
  paid: number; // amount received now
  customerId: string | null;
  isSample?: boolean;
}

export type SaleResult =
  | { ok: true; state: ShopState; sale: Sale; duplicate: boolean }
  | { ok: false; error: string };

/** Add bought stock and recompute the weighted average cost. */
export function receiveStock(product: Product, qty: number, rate: number): Product {
  return {
    ...product,
    avgCost: weightedAverageCost(product.stock, product.avgCost, qty, rate),
    stock: product.stock + qty,
  };
}

/**
 * Create a sale. Pure function: returns the new state or a Bengali error.
 * The average cost at this moment is saved on every line, so later
 * purchases never change old profit.
 */
export function createSale(state: ShopState, input: SaleInput): SaleResult {
  const existing = state.sales.find((s) => s.id === input.id);
  if (existing) return { ok: true, state, sale: existing, duplicate: true };

  if (input.lines.length === 0) {
    return { ok: false, error: "কোনো পণ্য নেওয়া হয়নি। আগে পণ্য বেছে নিন।" };
  }

  // Add up quantities per product (the same product may appear twice).
  const wanted = new Map<string, number>();
  for (const l of input.lines) {
    if (!(l.qty > 0) || !Number.isInteger(l.qty)) {
      return { ok: false, error: "পরিমাণ ১ বা তার বেশি পূর্ণ সংখ্যা হতে হবে।" };
    }
    if (l.unitPrice < 0) {
      return { ok: false, error: "বিক্রির দাম ঠিক নেই।" };
    }
    wanted.set(l.productId, (wanted.get(l.productId) ?? 0) + l.qty);
  }

  for (const [productId, qty] of wanted) {
    const p = state.products.find((x) => x.id === productId);
    if (!p) return { ok: false, error: "একটি পণ্য খুঁজে পাওয়া যায়নি।" };
    if (qty > p.stock) {
      return {
        ok: false,
        error:
          p.stock === 0
            ? `"${p.name}" এর স্টক শেষ। বিক্রি করা যাবে না।`
            : `"${p.name}" এর স্টকে মাত্র ${formatNum(p.stock)} ${p.unit} আছে। ${formatNum(qty)} ${p.unit} বিক্রি করা যাবে না।`,
      };
    }
  }

  const gross = input.lines.map((l) => l.qty * l.unitPrice);
  const grossTotal = gross.reduce((a, b) => a + b, 0);
  if (input.discount < 0 || input.discount > grossTotal) {
    return { ok: false, error: "ছাড়ের পরিমাণ ঠিক নেই। ছাড় মোট দামের বেশি হতে পারে না।" };
  }
  const total = grossTotal - input.discount;
  if (input.paid < 0 || input.paid > total) {
    return { ok: false, error: "পাওয়া টাকা মোট দামের বেশি হতে পারে না।" };
  }
  const due = total - input.paid;
  if (due > 0 && !input.customerId) {
    return { ok: false, error: "বাকি থাকলে গ্রাহক বেছে নিতে হবে। গ্রাহক যোগ করুন।" };
  }
  if (input.customerId && !state.customers.some((c) => c.id === input.customerId)) {
    return { ok: false, error: "গ্রাহক খুঁজে পাওয়া যায়নি।" };
  }

  const shares = allocateDiscount(gross, input.discount);
  const lines: SaleLine[] = input.lines.map((l, i) => {
    const p = state.products.find((x) => x.id === l.productId)!;
    return {
      productId: p.id,
      name: p.name,
      qty: l.qty,
      unitPrice: l.unitPrice,
      discount: shares[i],
      cost: p.avgCost * l.qty,
    };
  });

  const sale: Sale = {
    id: input.id,
    dateKey: input.dateKey,
    customerId: input.customerId,
    lines,
    discount: input.discount,
    total,
    paid: input.paid,
    due,
    isSample: input.isSample ?? false,
  };

  const products = state.products.map((p) => {
    const q = wanted.get(p.id);
    return q ? { ...p, stock: p.stock - q } : p;
  });

  return { ok: true, state: { ...state, products, sales: [sale, ...state.sales] }, sale, duplicate: false };
}

/** Gross profit of a sale (before rent and salaries). */
export function saleProfit(sale: Sale): number {
  return sale.lines.reduce((sum, l) => sum + (l.unitPrice * l.qty - l.discount - l.cost), 0);
}
