// Sample electronics shop data. Kept apart from real data: everything here
// has isSample = true and can be removed from the settings screen.

import { addDays } from "./dates";
import { createSale } from "./sales";
import type { Customer, Product, ShopState } from "./types";

const tk = (n: number) => n * 100;

function p(
  n: number,
  name: string,
  category: string,
  brand: string,
  unit: string,
  price: number,
  cost: number,
  stock: number,
  lowLimit: number,
  emoji: string,
): Product {
  return {
    id: `sample-p-${n}`,
    code: `P-${String(n).padStart(4, "0")}`,
    name,
    category,
    brand,
    unit,
    price: tk(price),
    avgCost: tk(cost),
    stock,
    lowLimit,
    emoji,
    isSample: true,
  };
}

const sampleProducts: Product[] = [
  p(1, "সিলিং ফ্যান ৫৬ ইঞ্চি", "ফ্যান", "Walton", "টি", 2400, 2000, 10, 3, "🌀"),
  p(2, "টেবিল ফ্যান", "ফ্যান", "RFL", "টি", 1800, 1500, 6, 2, "🌬️"),
  p(3, "এলইডি বাল্ব ১২ ওয়াট", "লাইট", "Philips", "টি", 150, 100, 40, 15, "💡"),
  p(4, "টিউব লাইট ৪ ফুট", "লাইট", "Click", "টি", 350, 270, 12, 5, "🔆"),
  p(5, "মোবাইল চার্জার টাইপ-সি", "চার্জার", "Realme", "টি", 450, 300, 20, 6, "🔌"),
  p(6, "ইউএসবি ক্যাবল", "চার্জার", "Remax", "টি", 120, 70, 3, 8, "🔗"),
  p(7, "হেডফোন", "অডিও", "Havit", "টি", 650, 450, 8, 3, "🎧"),
  p(8, "ব্লুটুথ স্পিকার", "অডিও", "JBL", "টি", 1500, 1100, 0, 2, "🔊"),
  p(9, "মাল্টিপ্লাগ ৪ সকেট", "ইলেকট্রিক", "Walton", "টি", 550, 400, 15, 5, "🔋"),
  p(10, "ইলেকট্রিক তার ১ কয়েল", "ইলেকট্রিক", "BRB", "কয়েল", 3200, 2800, 5, 2, "🧵"),
  p(11, "রাইস কুকার ১.৮ লিটার", "রান্নার জিনিস", "Miyako", "টি", 2800, 2300, 4, 2, "🍚"),
  p(12, "ইস্ত্রি", "রান্নার জিনিস", "Philips", "টি", 1400, 1050, 2, 3, "♨️"),
  p(13, "পাওয়ার ব্যাংক ১০০০০mAh", "চার্জার", "Xiaomi", "টি", 1600, 1200, 9, 3, "🪫"),
  p(14, "ব্যাটারি AA (২ পিস)", "ব্যাটারি", "Panasonic", "প্যাক", 60, 40, 50, 20, "🔋"),
];

const sampleCustomers: Customer[] = [
  { id: "sample-c-1", name: "রহিম মিয়া", phone: "01711000001", isSample: true },
  { id: "sample-c-2", name: "করিম সাহেব", phone: "01811000002", isSample: true },
  { id: "sample-c-3", name: "ফাতেমা বেগম", phone: "01911000003", isSample: true },
];

/** Build the sample state with a few older sales so the screens are not empty. */
export function buildSampleState(today: string): ShopState {
  let state: ShopState = {
    products: sampleProducts.map((x) => ({ ...x })),
    customers: sampleCustomers.map((x) => ({ ...x })),
    sales: [],
  };

  const demo: {
    id: string;
    ago: number;
    customer: string | null;
    lines: [number, number, number][]; // product no, qty, unit price (taka)
    paidAll: boolean;
    paidTk?: number;
  }[] = [
    { id: "sample-s-1", ago: 70, customer: "sample-c-1", lines: [[1, 1, 2400]], paidAll: false, paidTk: 0 },
    { id: "sample-s-2", ago: 20, customer: "sample-c-2", lines: [[11, 1, 2800], [3, 2, 150]], paidAll: false, paidTk: 1000 },
    { id: "sample-s-3", ago: 5, customer: "sample-c-3", lines: [[7, 1, 650]], paidAll: false, paidTk: 0 },
    { id: "sample-s-4", ago: 1, customer: null, lines: [[5, 2, 450], [14, 4, 60]], paidAll: true },
    { id: "sample-s-5", ago: 0, customer: null, lines: [[3, 3, 150], [9, 1, 550]], paidAll: true },
  ];

  for (const d of demo) {
    const lines = d.lines.map(([n, qty, price]) => ({
      productId: `sample-p-${n}`,
      qty,
      unitPrice: tk(price),
    }));
    const total = lines.reduce((s, l) => s + l.qty * l.unitPrice, 0);
    const r = createSale(state, {
      id: d.id,
      dateKey: addDays(today, -d.ago),
      lines,
      discount: 0,
      paid: d.paidAll ? total : tk(d.paidTk ?? 0),
      customerId: d.customer,
      isSample: true,
    });
    if (r.ok) state = r.state;
  }
  return state;
}
