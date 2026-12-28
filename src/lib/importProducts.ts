// Product import: read the table, check every row, build the preview.
// Nothing is saved here. The owner confirms the preview first.

import { parseNumber, parseTakaToPoisha } from "./bn";
import type { ImportRowPayload } from "./db";

type Field =
  | "name"
  | "price"
  | "category"
  | "brand"
  | "unit"
  | "low"
  | "barcode"
  | "supplier"
  | "openingQty"
  | "openingCost";

/** Column headings of the template, in order. A star means required. */
export const TEMPLATE_HEADERS = [
  "পণ্যের নাম *",
  "বিক্রির দাম *",
  "ক্যাটাগরি",
  "ব্র্যান্ড/মডেল",
  "একক",
  "স্টক কমের সীমা",
  "বারকোড",
  "সাপ্লায়ার",
  "শুরুর স্টক",
  "কেনা দাম (প্রতি একটির)",
];

export const TEMPLATE_EXAMPLES: string[][] = [
  ["সিলিং ফ্যান ৫৬ ইঞ্চি", "2400", "ফ্যান", "Walton", "টি", "3", "", "রহমান ট্রেডার্স", "10", "2000"],
  ["এলইডি বাল্ব ১২ ওয়াট", "150", "লাইট", "Philips", "টি", "15", "", "", "", ""],
];

const ALIASES: Record<Field, string[]> = {
  name: ["পণ্যেরনাম", "নাম", "name", "product", "productname"],
  price: ["বিক্রিরদাম", "দাম", "price", "sellingprice", "saleprice"],
  category: ["ক্যাটাগরি", "category"],
  brand: ["ব্র্যান্ডমডেল", "ব্র্যান্ড", "মডেল", "brand", "model", "brandmodel"],
  unit: ["একক", "unit"],
  low: ["স্টককমেরসীমা", "স্টকসীমা", "lowstock", "lowstocklimit"],
  barcode: ["বারকোড", "barcode"],
  supplier: ["সাপ্লায়ার", "supplier"],
  openingQty: ["শুরুরস্টক", "openingstock", "openingqty", "stock", "qty"],
  openingCost: ["কেনাদামপ্রতিএকটির", "কেনাদাম", "cost", "buyingprice", "openingcost", "buyingrate"],
};

const norm = (h: string) => h.toLowerCase().replace(/[\s*/()_\-.]/g, "");

export interface PreviewRow {
  line: number; // row number in the sheet (1 = heading)
  data: ImportRowPayload;
  errors: string[];
  newSupplier: boolean;
}

export interface Preview {
  rows: PreviewRow[];
  missingColumns: string[]; // required columns that were not found
}

export interface ExistingData {
  names: string[];
  barcodes: string[];
  suppliers: string[];
}

const toTaka = (poisha: number) => (poisha / 100).toFixed(2);

export function buildPreview(table: string[][], existing: ExistingData): Preview {
  if (table.length === 0) return { rows: [], missingColumns: ["পণ্যের নাম", "বিক্রির দাম"] };

  const index = new Map<Field, number>();
  table[0].forEach((h, i) => {
    const key = norm(h);
    for (const f of Object.keys(ALIASES) as Field[]) {
      if (!index.has(f) && ALIASES[f].includes(key)) index.set(f, i);
    }
  });
  const missingColumns: string[] = [];
  if (!index.has("name")) missingColumns.push("পণ্যের নাম");
  if (!index.has("price")) missingColumns.push("বিক্রির দাম");
  if (missingColumns.length) return { rows: [], missingColumns };

  const get = (row: string[], f: Field) => {
    const i = index.get(f);
    return i === undefined ? "" : (row[i] ?? "").trim();
  };

  const names = new Set(existing.names.map((n) => n.trim().toLowerCase()));
  const barcodes = new Set(existing.barcodes);
  const suppliers = new Set(existing.suppliers.map((s) => s.trim().toLowerCase()));
  const seenNames = new Set<string>();
  const seenBarcodes = new Set<string>();
  const rows: PreviewRow[] = [];

  for (let r = 1; r < table.length; r++) {
    const row = table[r];
    if (row.every((c) => !c || !c.trim())) continue; // empty line
    const errors: string[] = [];

    const name = get(row, "name");
    if (!name) errors.push("পণ্যের নাম নেই।");
    else {
      const key = name.toLowerCase();
      if (names.has(key)) errors.push("এই নামে পণ্য আগেই আছে।");
      else if (seenNames.has(key)) errors.push("ফাইলে একই নাম আগে একবার এসেছে।");
      seenNames.add(key);
    }

    const priceP = parseTakaToPoisha(get(row, "price"));
    if (get(row, "price") === "") errors.push("বিক্রির দাম নেই।");
    else if (priceP === null) errors.push("বিক্রির দাম ঠিক নেই (শুধু সংখ্যা লিখুন)।");

    const lowText = get(row, "low");
    const low = lowText ? parseNumber(lowText) : 0;
    if (low === null) errors.push("স্টক কমের সীমা ঠিক নেই।");

    const barcode = get(row, "barcode");
    if (barcode) {
      if (barcodes.has(barcode)) errors.push("এই বারকোড দিয়ে আরেকটি পণ্য আছে।");
      else if (seenBarcodes.has(barcode)) errors.push("ফাইলে একই বারকোড আগে একবার এসেছে।");
      seenBarcodes.add(barcode);
    }

    const qtyText = get(row, "openingQty");
    const costText = get(row, "openingCost");
    const qty = qtyText ? parseNumber(qtyText) : 0;
    const costP = costText ? parseTakaToPoisha(costText) : null;
    if (qty === null) errors.push("শুরুর স্টক ঠিক নেই।");
    if (costText && costP === null) errors.push("কেনা দাম ঠিক নেই।");
    if ((qty ?? 0) > 0 && costP === null) errors.push("শুরুর স্টক দিলে কেনা দামও দিতে হবে।");

    const supplier = get(row, "supplier");
    rows.push({
      line: r + 1,
      errors,
      newSupplier: Boolean(supplier) && !suppliers.has(supplier.toLowerCase()),
      data: {
        name,
        price: priceP === null ? "" : toTaka(priceP),
        category: get(row, "category"),
        brand: get(row, "brand"),
        unit: get(row, "unit"),
        low_stock_limit: low === null ? "" : String(low),
        barcode,
        supplier,
        opening_qty: qty && qty > 0 ? String(qty) : "",
        opening_cost: costP === null ? "" : toTaka(costP),
      },
    });
  }
  return { rows, missingColumns: [] };
}
