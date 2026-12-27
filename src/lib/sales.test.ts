import { describe, expect, it } from "vitest";
import { allocateDiscount, weightedAverageCost } from "./money";
import { createSale, receiveStock, saleProfit } from "./sales";
import type { Product, ShopState } from "./types";

const tk = (n: number) => n * 100;

function product(over: Partial<Product> = {}): Product {
  return {
    id: "p1", code: "P-0001", name: "ফ্যান", category: "ফ্যান", brand: "", unit: "টি",
    price: tk(2400), avgCost: 0, stock: 0, lowLimit: 1, emoji: "🌀", isSample: false,
    ...over,
  };
}

const stateWith = (products: Product[]): ShopState => ({
  products,
  customers: [{ id: "c1", name: "রহিম", phone: "01711000000", isSample: false }],
  sales: [],
});

describe("weighted average cost", () => {
  it("10 at 100 then 10 at 120 gives 110", () => {
    expect(weightedAverageCost(10, tk(100), 10, tk(120))).toBe(tk(110));
  });
  it("first purchase uses the new rate", () => {
    expect(weightedAverageCost(0, 0, 5, tk(80))).toBe(tk(80));
  });
});

describe("profit", () => {
  it("10 fans bought at 2000, all sold at 2400, profit is 4000", () => {
    let p = receiveStock(product(), 10, tk(2000));
    const r = createSale(stateWith([p]), {
      id: "s1", dateKey: "2026-12-27", customerId: null, discount: 0,
      lines: [{ productId: "p1", qty: 10, unitPrice: tk(2400) }], paid: tk(24000),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(saleProfit(r.sale)).toBe(tk(4000));
    expect(r.state.products[0].stock).toBe(0);
    p = r.state.products[0];
  });

  it("buy 10 at 100 and 10 at 120, sell 5 at 150, profit is 200", () => {
    let p = receiveStock(product({ price: tk(150) }), 10, tk(100));
    p = receiveStock(p, 10, tk(120));
    const r = createSale(stateWith([p]), {
      id: "s1", dateKey: "2026-12-27", customerId: null, discount: 0,
      lines: [{ productId: "p1", qty: 5, unitPrice: tk(150) }], paid: tk(750),
    });
    if (!r.ok) throw new Error(r.error);
    expect(saleProfit(r.sale)).toBe(tk(200));
  });

  it("later purchases do not change old sale profit", () => {
    const p = receiveStock(product(), 10, tk(100));
    const r = createSale(stateWith([p]), {
      id: "s1", dateKey: "2026-12-27", customerId: null, discount: 0,
      lines: [{ productId: "p1", qty: 2, unitPrice: tk(150) }], paid: tk(300),
    });
    if (!r.ok) throw new Error(r.error);
    const before = saleProfit(r.sale);
    const later = receiveStock(r.state.products[0], 10, tk(500));
    expect(later.avgCost).not.toBe(tk(100));
    expect(saleProfit(r.state.sales[0])).toBe(before);
  });
});

describe("discount", () => {
  it("is spread by value and adds up exactly", () => {
    const shares = allocateDiscount([tk(300), tk(100), tk(100)], 1000);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(1000);
    expect(shares[0]).toBe(600);
  });
  it("reduces profit by the discount", () => {
    const p = receiveStock(product(), 10, tk(100));
    const r = createSale(stateWith([p]), {
      id: "s1", dateKey: "2026-12-27", customerId: null, discount: tk(50),
      lines: [{ productId: "p1", qty: 2, unitPrice: tk(150) }], paid: tk(250),
    });
    if (!r.ok) throw new Error(r.error);
    // sales 300 - discount 50 - cost 200 = 50
    expect(saleProfit(r.sale)).toBe(tk(50));
    expect(r.sale.total).toBe(tk(250));
  });
});

describe("stock and payment rules", () => {
  it("refuses to sell more than the stock, in Bengali", () => {
    const p = receiveStock(product(), 3, tk(100));
    const r = createSale(stateWith([p]), {
      id: "s1", dateKey: "2026-12-27", customerId: null, discount: 0,
      lines: [{ productId: "p1", qty: 4, unitPrice: tk(150) }], paid: tk(600),
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("স্টকে মাত্র ৩");
  });

  it("counts the same product added twice against the stock", () => {
    const p = receiveStock(product(), 3, tk(100));
    const r = createSale(stateWith([p]), {
      id: "s1", dateKey: "2026-12-27", customerId: null, discount: 0,
      lines: [
        { productId: "p1", qty: 2, unitPrice: tk(150) },
        { productId: "p1", qty: 2, unitPrice: tk(150) },
      ],
      paid: tk(600),
    });
    expect(r.ok).toBe(false);
  });

  it("needs a customer when something is unpaid", () => {
    const p = receiveStock(product(), 3, tk(100));
    const r = createSale(stateWith([p]), {
      id: "s1", dateKey: "2026-12-27", customerId: null, discount: 0,
      lines: [{ productId: "p1", qty: 1, unitPrice: tk(150) }], paid: 0,
    });
    expect(r.ok).toBe(false);
  });

  it("part payment leaves the rest as baki", () => {
    const p = receiveStock(product(), 3, tk(100));
    const r = createSale(stateWith([p]), {
      id: "s1", dateKey: "2026-12-27", customerId: "c1", discount: 0,
      lines: [{ productId: "p1", qty: 2, unitPrice: tk(150) }], paid: tk(100),
    });
    if (!r.ok) throw new Error(r.error);
    expect(r.sale.due).toBe(tk(200));
    expect(r.state.products[0].stock).toBe(1);
  });

  it("a repeated sale id (double tap) is saved only once", () => {
    const p = receiveStock(product(), 5, tk(100));
    const input = {
      id: "same", dateKey: "2026-12-27", customerId: null, discount: 0,
      lines: [{ productId: "p1", qty: 1, unitPrice: tk(150) }], paid: tk(150),
    };
    const first = createSale(stateWith([p]), input);
    if (!first.ok) throw new Error(first.error);
    const second = createSale(first.state, input);
    if (!second.ok) throw new Error(second.error);
    expect(second.duplicate).toBe(true);
    expect(second.state.sales).toHaveLength(1);
    expect(second.state.products[0].stock).toBe(4);
  });
});
