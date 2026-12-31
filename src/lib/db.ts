// Database calls for the live (Supabase) mode. Every function throws an
// Error with a Bengali message when something goes wrong.

import { bengaliError, PHOTO_BUCKET, supabase } from "./supabase";
import type {
  Customer,
  DayNumbers,
  DayPayment,
  DueRow,
  PaymentRecord,
  Product,
  SaleKind,
  SaleRecord,
  StockMovement,
  Summary,
  Supplier,
  SupplierBalance,
  SupplierEntry,
  SupplierNote,
  SupplierPurchase,
} from "./types";

function client() {
  if (!supabase) throw new Error("ডাটাবেস চালু নেই।");
  return supabase;
}

function check<T>(res: { data: T | null; error: unknown }): T {
  if (res.error) throw new Error(bengaliError(res.error));
  return res.data as T;
}

/** Wrap any call so network failures also become Bengali messages. */
async function safe<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    throw new Error(bengaliError(e));
  }
}

const toPoisha = (taka: number | string) => Math.round(Number(taka) * 100);
const toTaka = (poisha: number) => (poisha / 100).toFixed(2);

interface ProductRow {
  id: string;
  code: string;
  name: string;
  category: string;
  brand: string;
  photo_path: string | null;
  unit: string;
  price: string | number;
  avg_cost: string | number;
  stock: string | number;
  low_stock_limit: string | number;
  barcode: string | null;
  supplier_id: string | null;
  archived: boolean;
}

function mapProduct(r: ProductRow): Product {
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    category: r.category,
    brand: r.brand,
    unit: r.unit,
    price: toPoisha(r.price),
    avgCost: toPoisha(r.avg_cost),
    stock: Number(r.stock),
    lowLimit: Number(r.low_stock_limit),
    emoji: "📦",
    isSample: false,
    photoPath: r.photo_path,
    barcode: r.barcode,
    supplierId: r.supplier_id,
    archived: r.archived,
  };
}

/** Returns the shop id of the logged-in user, or null if no shop exists yet. */
export function getMyShopId(): Promise<string | null> {
  return safe(async () => {
    const rows = check(await client().from("shop_members").select("shop_id").limit(1));
    return rows[0]?.shop_id ?? null;
  });
}

export function createShop(name: string): Promise<void> {
  return safe(async () => {
    check(await client().rpc("bootstrap_shop", { p_name: name }));
  });
}

export function listProducts(): Promise<Product[]> {
  return safe(async () => {
    const rows = check(
      await client().from("products").select("*").order("created_at", { ascending: false }),
    ) as ProductRow[];
    return rows.map(mapProduct);
  });
}

export interface ProductInput {
  name: string;
  category: string;
  brand: string;
  unit: string;
  price: number; // poisha
  lowLimit: number;
  barcode: string | null;
  supplierId: string | null;
  photoPath?: string | null; // undefined = leave unchanged
}

function productColumns(i: ProductInput) {
  return {
    name: i.name,
    category: i.category,
    brand: i.brand,
    unit: i.unit,
    price: toTaka(i.price),
    low_stock_limit: i.lowLimit,
    barcode: i.barcode,
    supplier_id: i.supplierId,
    ...(i.photoPath !== undefined ? { photo_path: i.photoPath } : {}),
  };
}

export function createProduct(i: ProductInput): Promise<Product> {
  return safe(async () => {
    const row = check(await client().from("products").insert(productColumns(i)).select("*").single());
    return mapProduct(row as unknown as ProductRow);
  });
}

export function updateProduct(id: string, i: ProductInput): Promise<void> {
  return safe(async () => {
    check(await client().from("products").update(productColumns(i)).eq("id", id).select("id").single());
  });
}

export function setArchived(id: string, archived: boolean): Promise<void> {
  return safe(async () => {
    check(await client().from("products").update({ archived }).eq("id", id).select("id").single());
  });
}

const BACKUP_TABLES = [
  "shops",
  "suppliers",
  "products",
  "stock_movements",
  "purchases",
  "customers",
  "sales",
  "sale_lines",
  "sale_returns",
  "sale_return_lines",
  "payments",
  "payment_allocations",
  "supplier_entries",
  "supplier_notes",
] as const;

/** Reads every table of the shop (in pages) and returns one JSON file as text. */
export function buildBackupJson(): Promise<{ json: string; rows: number }> {
  return safe(async () => {
    const data: Record<string, unknown[]> = {};
    let rows = 0;
    for (const t of BACKUP_TABLES) {
      const all: unknown[] = [];
      for (let from = 0; ; from += 1000) {
        const page = check(await client().from(t).select("*").order("id").range(from, from + 999)) as unknown[];
        all.push(...page);
        if (page.length < 1000) break;
      }
      data[t] = all;
      rows += all.length;
    }
    const file = { app: "garib-ullah-enterprise", version: 1, createdAt: new Date().toISOString(), tables: data };
    return { json: JSON.stringify(file), rows };
  });
}

/** Delete a product that was never sold. Returns the photo path to remove, if any. */
export function deleteProduct(id: string): Promise<string | null> {
  return safe(async () => {
    const path = check(await client().rpc("delete_product", { p_id: id }));
    return (path as string | null) ?? null;
  });
}

/** Delete a customer with no sales and no payments. */
export function deleteCustomer(id: string): Promise<void> {
  return safe(async () => {
    check(await client().rpc("delete_customer", { p_id: id }));
  });
}

// ---- suppliers ----

export function listSuppliers(): Promise<Supplier[]> {
  return safe(async () => {
    return check(await client().from("suppliers").select("id,name,phone,address,note").order("name")) as Supplier[];
  });
}

export function createSupplier(name: string, phone: string, address = ""): Promise<Supplier> {
  return safe(async () => {
    const row = check(
      await client()
        .from("suppliers")
        .insert(address ? { name, phone: phone || null, address } : { name, phone: phone || null })
        .select("id,name,phone")
        .single(),
    );
    return row as unknown as Supplier;
  });
}

export function updateSupplier(id: string, a: { name: string; phone: string; address: string; note: string }): Promise<void> {
  return safe(async () => {
    check(
      await client()
        .from("suppliers")
        .update({ name: a.name, phone: a.phone || null, address: a.address || null, note: a.note || null })
        .eq("id", id)
        .select("id")
        .single(),
    );
  });
}

export function listSupplierBalances(): Promise<SupplierBalance[]> {
  return safe(async () => {
    const rows = check(await client().rpc("supplier_balances")) as {
      supplier_id: string;
      name: string;
      phone: string | null;
      bought: string | number;
      paid: string | number;
      opening: string | number;
      due: string | number;
      purchases_count: number;
      last_purchase_on: string | null;
      last_payment_on: string | null;
    }[];
    return rows.map((r) => ({
      supplierId: r.supplier_id,
      name: r.name,
      phone: r.phone,
      bought: toPoisha(r.bought),
      paid: toPoisha(r.paid),
      opening: toPoisha(r.opening),
      due: toPoisha(r.due),
      purchasesCount: Number(r.purchases_count),
      lastPurchaseOn: r.last_purchase_on,
      lastPaymentOn: r.last_payment_on,
    }));
  });
}

/** Goods taken from one dealer (purchases only, not opening stock), newest first. */
export function listSupplierPurchases(supplierId: string): Promise<SupplierPurchase[]> {
  return safe(async () => {
    const rows = check(
      await client()
        .from("purchases")
        .select("id,occurred_on,qty,unit_cost,created_at,products(name,unit)")
        .eq("supplier_id", supplierId)
        .eq("kind", "purchase")
        .order("occurred_on", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(1000),
    ) as unknown as {
      id: string;
      occurred_on: string;
      qty: string | number;
      unit_cost: string | number;
      created_at: string;
      products: { name: string; unit: string } | null;
    }[];
    return rows.map((r) => ({
      id: r.id,
      occurredOn: r.occurred_on,
      productName: r.products?.name ?? "",
      unit: r.products?.unit ?? "",
      qty: Number(r.qty),
      unitCost: toPoisha(r.unit_cost),
      total: toPoisha(Math.round(Number(r.qty) * Number(r.unit_cost) * 100) / 100),
      createdAt: r.created_at,
    }));
  });
}

export function listSupplierEntries(supplierId: string): Promise<SupplierEntry[]> {
  return safe(async () => {
    const rows = check(
      await client()
        .from("supplier_entries")
        .select("id,kind,amount,occurred_on,note,created_at")
        .eq("supplier_id", supplierId)
        .order("occurred_on", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(1000),
    ) as { id: string; kind: "payment" | "opening"; amount: string | number; occurred_on: string; note: string | null; created_at: string }[];
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      amount: toPoisha(r.amount),
      occurredOn: r.occurred_on,
      note: r.note,
      createdAt: r.created_at,
    }));
  });
}

export function listSupplierNotes(supplierId: string): Promise<SupplierNote[]> {
  return safe(async () => {
    const rows = check(
      await client()
        .from("supplier_notes")
        .select("id,note,occurred_on,created_at")
        .eq("supplier_id", supplierId)
        .order("occurred_on", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(1000),
    ) as { id: string; note: string; occurred_on: string; created_at: string }[];
    return rows.map((r) => ({ id: r.id, note: r.note, occurredOn: r.occurred_on, createdAt: r.created_at }));
  });
}

export function recordSupplierEntry(a: {
  requestId: string;
  supplierId: string;
  kind: "payment" | "opening";
  amount: number; // poisha
  date: string;
  note: string;
}): Promise<void> {
  return safe(async () => {
    check(
      await client().rpc("record_supplier_entry", {
        p_request_id: a.requestId,
        p_supplier_id: a.supplierId,
        p_kind: a.kind,
        p_amount: toTaka(a.amount),
        p_date: a.date,
        p_note: a.note,
      }),
    );
  });
}

export function deleteSupplierEntry(id: string): Promise<void> {
  return safe(async () => {
    check(await client().rpc("delete_supplier_entry", { p_id: id }));
  });
}

export function addSupplierNote(supplierId: string, date: string, note: string): Promise<void> {
  return safe(async () => {
    check(await client().rpc("add_supplier_note", { p_supplier_id: supplierId, p_date: date, p_note: note }));
  });
}

export function deleteSupplierNote(id: string): Promise<void> {
  return safe(async () => {
    check(await client().rpc("delete_supplier_note", { p_id: id }));
  });
}

// ---- photos ----

/** Shrink a phone photo to about 800px wide JPEG so it uploads fast and stays small. */
export async function resizeImage(file: File, maxSize = 800): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("ছবি ছোট করা যায়নি।"))), "image/jpeg", 0.8),
  );
}

export function uploadPhoto(shopId: string, blob: Blob): Promise<string> {
  return safe(async () => {
    const path = `${shopId}/${crypto.randomUUID()}.jpg`;
    const { error } = await client().storage.from(PHOTO_BUCKET).upload(path, blob, {
      contentType: "image/jpeg",
    });
    if (error) throw new Error(bengaliError(error));
    return path;
  });
}

export async function removePhoto(path: string): Promise<void> {
  try {
    await client().storage.from(PHOTO_BUCKET).remove([path]);
  } catch {
    /* an old photo left behind is harmless */
  }
}

/** Short-lived private links so logged-in users can see photos. */
export function signedPhotoUrls(paths: string[]): Promise<Record<string, string>> {
  return safe(async () => {
    if (paths.length === 0) return {};
    const { data, error } = await client().storage.from(PHOTO_BUCKET).createSignedUrls(paths, 3600);
    if (error) throw new Error(bengaliError(error));
    const out: Record<string, string> = {};
    for (const d of data ?? []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
    return out;
  });
}

// ---- stock in and corrections ----

export function recordStockIn(a: {
  requestId: string;
  productId: string;
  qty: number;
  unitCost: number; // poisha
  date: string;
  supplierId: string | null;
  kind: "purchase" | "opening";
}): Promise<void> {
  return safe(async () => {
    check(
      await client().rpc("record_stock_in", {
        p_request_id: a.requestId,
        p_product_id: a.productId,
        p_qty: a.qty,
        p_unit_cost: toTaka(a.unitCost),
        p_date: a.date,
        p_supplier_id: a.supplierId,
        p_kind: a.kind,
      }),
    );
  });
}

export function recordCorrection(a: {
  requestId: string;
  productId: string;
  qtyChange: number;
  reason: string;
  date: string;
}): Promise<void> {
  return safe(async () => {
    check(
      await client().rpc("record_stock_correction", {
        p_request_id: a.requestId,
        p_product_id: a.productId,
        p_qty_change: a.qtyChange,
        p_reason: a.reason,
        p_date: a.date,
      }),
    );
  });
}

// ---- customers ----

export function listCustomers(): Promise<Customer[]> {
  return safe(async () => {
    const rows = check(
      await client().from("customers").select("id,name,phone").order("name"),
    ) as { id: string; name: string; phone: string | null }[];
    return rows.map((r) => ({ id: r.id, name: r.name, phone: r.phone ?? "", isSample: false }));
  });
}

export function createCustomer(name: string, phone: string): Promise<Customer> {
  return safe(async () => {
    const r = check(
      await client()
        .from("customers")
        .insert({ name, phone: phone || null })
        .select("id,name,phone")
        .single(),
    ) as unknown as { id: string; name: string; phone: string | null };
    return { id: r.id, name: r.name, phone: r.phone ?? "", isSample: false };
  });
}

// ---- sales ----

export function recordSale(a: {
  requestId: string;
  customerId: string | null;
  lines: { productId: string; qty: number; unitPrice: number }[]; // unitPrice in poisha
  discount: number; // poisha
  paid: number; // poisha
}): Promise<void> {
  return safe(async () => {
    check(
      await client().rpc("record_sale", {
        p_request_id: a.requestId,
        p_customer_id: a.customerId,
        p_date: null, // the database uses today's date in Asia/Dhaka
        p_lines: a.lines.map((l) => ({
          product_id: l.productId,
          qty: l.qty,
          unit_price: toTaka(l.unitPrice),
        })),
        p_discount: toTaka(a.discount),
        p_paid: toTaka(a.paid),
      }),
    );
  });
}

export function recordReturn(a: {
  requestId: string;
  saleId: string;
  lines: { saleLineId: string; qty: number }[];
  note: string;
}): Promise<void> {
  return safe(async () => {
    check(
      await client().rpc("record_return", {
        p_request_id: a.requestId,
        p_sale_id: a.saleId,
        p_date: null,
        p_lines: a.lines.map((l) => ({ sale_line_id: l.saleLineId, qty: l.qty })),
        p_note: a.note,
      }),
    );
  });
}

export function cancelSale(saleId: string, reason: string): Promise<void> {
  return safe(async () => {
    check(await client().rpc("cancel_sale", { p_sale_id: saleId, p_reason: reason, p_date: null }));
  });
}

/** Cancel every sale made today. Bills with a return or a later collection are skipped. */
export function cancelTodaySales(reason: string): Promise<{ cancelled: number; skipped: number }> {
  return safe(async () => {
    const rows = check(await client().rpc("cancel_today_sales", { p_reason: reason })) as
      | { cancelled: number; skipped: number }[]
      | null;
    const r = rows?.[0];
    return { cancelled: Number(r?.cancelled ?? 0), skipped: Number(r?.skipped ?? 0) };
  });
}

interface SaleRow {
  id: string;
  occurred_on: string;
  total: string | number;
  discount: string | number;
  paid: string | number;
  paid_at_sale: string | number;
  due: string | number;
  returned_total: string | number;
  refunded: string | number;
  status: "active" | "cancelled";
  cancel_reason: string | null;
  kind: SaleKind;
  note: string | null;
  quick_cost: string | number | null;
  created_at: string;
  customers: { name: string; phone: string | null } | null;
  sale_lines: {
    id: string;
    line_no: number;
    product_id: string;
    product_name: string;
    qty: string | number;
    unit_price: string | number;
    discount: string | number;
    returned_qty: string | number;
  }[];
}

export function listSales(limit = 40, customerId?: string, offset = 0, onDate?: string): Promise<SaleRecord[]> {
  return safe(async () => {
    let q = client()
      .from("sales")
      .select(
        "id,occurred_on,total,discount,paid,paid_at_sale,due,returned_total,refunded,status,cancel_reason,kind,note,quick_cost,created_at," +
          "customers(name,phone),sale_lines(id,line_no,product_id,product_name,qty,unit_price,discount,returned_qty)",
      );
    if (customerId) q = q.eq("customer_id", customerId);
    if (onDate) q = q.eq("occurred_on", onDate);
    const rows = check(
      await q
        .order("occurred_on", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(offset, offset + limit - 1),
    ) as unknown as SaleRow[];
    return rows.map((r) => ({
      id: r.id,
      occurredOn: r.occurred_on,
      customerName: r.customers?.name ?? null,
      customerPhone: r.customers?.phone ?? null,
      total: toPoisha(r.total),
      discount: toPoisha(r.discount),
      paid: toPoisha(r.paid),
      paidAtSale: toPoisha(r.paid_at_sale),
      due: toPoisha(r.due),
      returnedTotal: toPoisha(r.returned_total),
      refunded: toPoisha(r.refunded),
      status: r.status,
      cancelReason: r.cancel_reason,
      kind: r.kind,
      note: r.note,
      quickCost: r.quick_cost === null ? null : toPoisha(r.quick_cost),
      createdAt: r.created_at,
      lines: [...r.sale_lines]
        .sort((a, b) => a.line_no - b.line_no)
        .map((l) => ({
          id: l.id,
          productId: l.product_id,
          name: l.product_name,
          qty: Number(l.qty),
          unitPrice: toPoisha(l.unit_price),
          discount: toPoisha(l.discount),
          returnedQty: Number(l.returned_qty),
        })),
    }));
  });
}

/** Every bill of one Dhaka date (sales, quick sales, old-book dues), newest first. */
export async function listSalesOn(dateKey: string): Promise<SaleRecord[]> {
  const all: SaleRecord[] = [];
  const page = 500;
  for (let offset = 0; offset < 20_000; offset += page) {
    const part = await listSales(page, undefined, offset, dateKey);
    all.push(...part);
    if (part.length < page) break;
  }
  return all;
}

/** Quick sale: only the total amount, no products (stock does not change). Date = today in Dhaka. */
export function recordQuickSale(a: {
  requestId: string;
  customerId: string | null;
  amount: number; // poisha
  paid: number; // poisha
  cost: number | null; // poisha, or null if not known
  note: string;
}): Promise<void> {
  return safe(async () => {
    check(
      await client().rpc("record_quick_sale", {
        p_request_id: a.requestId,
        p_customer_id: a.customerId,
        p_amount: toTaka(a.amount),
        p_paid: toTaka(a.paid),
        p_cost: a.cost === null ? null : toTaka(a.cost),
        p_note: a.note,
      }),
    );
  });
}

/** Sales numbers for every day from `from` to `to` (Dhaka dates, at most 400 days). */
export function periodSummary(from: string, to: string): Promise<DayNumbers[]> {
  return safe(async () => {
    const rows = check(await client().rpc("period_summary", { p_from: from, p_to: to })) as {
      day: string;
      sales: string | number;
      profit: string | number;
      cash_received: string | number;
      cash_at_sale: string | number;
      baki_given: string | number;
      collected: string | number;
      refunded: string | number;
      returns_value: string | number;
      bills: number;
      no_cost_sales: string | number;
    }[];
    return rows.map((r) => ({
      day: r.day,
      sales: toPoisha(r.sales),
      profit: toPoisha(r.profit),
      cashReceived: toPoisha(r.cash_received),
      cashAtSale: toPoisha(r.cash_at_sale),
      bakiGiven: toPoisha(r.baki_given),
      collected: toPoisha(r.collected),
      refunded: toPoisha(r.refunded),
      returnsValue: toPoisha(r.returns_value),
      bills: Number(r.bills),
      noCostSales: toPoisha(r.no_cost_sales),
    }));
  });
}

/** Baki collected on one Dhaka date, with customer names. */
export function listPaymentsOn(dateKey: string): Promise<DayPayment[]> {
  return safe(async () => {
    const rows = check(
      await client()
        .from("payments")
        .select("id,amount,note,created_at,customers(name)")
        .eq("occurred_on", dateKey)
        .order("created_at", { ascending: true })
        .limit(2000),
    ) as unknown as { id: string; amount: string | number; note: string | null; created_at: string; customers: { name: string } | null }[];
    return rows.map((r) => ({
      id: r.id,
      amount: toPoisha(r.amount),
      customerName: r.customers?.name ?? "",
      note: r.note,
      createdAt: r.created_at,
    }));
  });
}

/** Every sale, newest first, fetched in pages (for the Excel/CSV export). */
export async function listAllSales(): Promise<SaleRecord[]> {
  const all: SaleRecord[] = [];
  const page = 500;
  for (let offset = 0; offset < 100_000; offset += page) {
    const part = await listSales(page, undefined, offset);
    all.push(...part);
    if (part.length < page) break;
  }
  return all;
}

// ---- reports ----

export interface ProductReportRow {
  productId: string;
  code: string;
  name: string;
  unit: string;
  qtyBought: number;
  qtySold: number;
  salesAmount: number; // poisha
  costOfSold: number;
  profit: number;
  stock: number;
}

export interface SlowRow {
  productId: string;
  code: string;
  name: string;
  unit: string;
  stock: number;
  stuckValue: number; // poisha: stock x average buying cost
  lastSoldOn: string | null;
  daysIdle: number;
}

export interface RunningOutRow {
  productId: string;
  code: string;
  name: string;
  unit: string;
  stock: number;
  perDay: number;
  daysLeft: number;
}

export function productReport(from: string, to: string): Promise<ProductReportRow[]> {
  return safe(async () => {
    const rows = check(await client().rpc("product_report", { p_from: from, p_to: to })) as {
      product_id: string;
      code: string;
      name: string;
      unit: string;
      qty_bought: string | number;
      qty_sold: string | number;
      sales_amount: string | number;
      cost_of_sold: string | number;
      profit: string | number;
      stock: string | number;
    }[];
    return rows.map((r) => ({
      productId: r.product_id,
      code: r.code,
      name: r.name,
      unit: r.unit,
      qtyBought: Number(r.qty_bought),
      qtySold: Number(r.qty_sold),
      salesAmount: toPoisha(r.sales_amount),
      costOfSold: toPoisha(r.cost_of_sold),
      profit: toPoisha(r.profit),
      stock: Number(r.stock),
    }));
  });
}

export function slowProducts(todayKey: string, days: number): Promise<SlowRow[]> {
  return safe(async () => {
    const rows = check(await client().rpc("slow_products", { p_today: todayKey, p_days: days })) as {
      product_id: string;
      code: string;
      name: string;
      unit: string;
      stock: string | number;
      stuck_value: string | number;
      last_sold_on: string | null;
      days_idle: number;
    }[];
    return rows.map((r) => ({
      productId: r.product_id,
      code: r.code,
      name: r.name,
      unit: r.unit,
      stock: Number(r.stock),
      stuckValue: toPoisha(r.stuck_value),
      lastSoldOn: r.last_sold_on,
      daysIdle: r.days_idle,
    }));
  });
}

export function runningOut(todayKey: string, withinDays: number): Promise<RunningOutRow[]> {
  return safe(async () => {
    const rows = check(await client().rpc("running_out", { p_today: todayKey, p_within: withinDays })) as {
      product_id: string;
      code: string;
      name: string;
      unit: string;
      stock: string | number;
      per_day: string | number;
      days_left: string | number;
    }[];
    return rows.map((r) => ({
      productId: r.product_id,
      code: r.code,
      name: r.name,
      unit: r.unit,
      stock: Number(r.stock),
      perDay: Number(r.per_day),
      daysLeft: Number(r.days_left),
    }));
  });
}

/** Units sold in the last 90 days and the last sale date, per product. */
export function getPopularity(todayKey: string): Promise<Record<string, { qty: number; last: string }>> {
  return safe(async () => {
    const rows = check(await client().rpc("product_popularity", { p_today: todayKey })) as {
      product_id: string;
      qty: string | number;
      last_sold_on: string;
    }[];
    const out: Record<string, { qty: number; last: string }> = {};
    for (const r of rows) out[r.product_id] = { qty: Number(r.qty), last: r.last_sold_on };
    return out;
  });
}

export interface ImportRowPayload {
  name: string;
  price: string; // taka
  category: string;
  brand: string;
  unit: string;
  low_stock_limit: string;
  barcode: string;
  supplier: string;
  opening_qty: string;
  opening_cost: string; // taka
}

export function importProducts(requestId: string, rows: ImportRowPayload[]): Promise<number> {
  return safe(async () => {
    return Number(check(await client().rpc("import_products", { p_request_id: requestId, p_rows: rows })));
  });
}

// ---- baki khata ----

export function getShopName(): Promise<string> {
  return safe(async () => {
    const rows = check(await client().from("shops").select("name").limit(1)) as { name: string }[];
    return rows[0]?.name ?? "";
  });
}

export function listCustomerDues(todayKey: string): Promise<DueRow[]> {
  return safe(async () => {
    const rows = check(await client().rpc("customer_dues", { p_today: todayKey })) as {
      customer_id: string;
      name: string;
      phone: string | null;
      total_due: string | number;
      oldest_unpaid_on: string | null;
      days_unpaid: number | null;
      avg_days_to_pay: string | number | null;
      payments_count: number;
    }[];
    return rows.map((r) => ({
      customerId: r.customer_id,
      name: r.name,
      phone: r.phone ?? "",
      totalDue: toPoisha(r.total_due),
      oldestUnpaidOn: r.oldest_unpaid_on,
      daysUnpaid: r.days_unpaid,
      avgDaysToPay: r.avg_days_to_pay === null ? null : Number(r.avg_days_to_pay),
      paymentsCount: r.payments_count,
    }));
  });
}

export function listPayments(customerId: string): Promise<PaymentRecord[]> {
  return safe(async () => {
    const rows = check(
      await client()
        .from("payments")
        .select("id,amount,occurred_on,note")
        .eq("customer_id", customerId)
        .order("occurred_on", { ascending: false })
        .order("created_at", { ascending: false }),
    ) as { id: string; amount: string | number; occurred_on: string; note: string | null }[];
    return rows.map((r) => ({ id: r.id, amount: toPoisha(r.amount), occurredOn: r.occurred_on, note: r.note }));
  });
}

export function recordPayment(a: {
  requestId: string;
  customerId: string;
  amount: number; // poisha
  note: string;
}): Promise<void> {
  return safe(async () => {
    check(
      await client().rpc("record_payment", {
        p_request_id: a.requestId,
        p_customer_id: a.customerId,
        p_amount: toTaka(a.amount),
        p_date: null, // today in Asia/Dhaka
        p_note: a.note,
      }),
    );
  });
}

export function recordOpeningDue(a: {
  requestId: string;
  customerId: string;
  amount: number; // poisha
  date: string;
  note: string;
}): Promise<void> {
  return safe(async () => {
    check(
      await client().rpc("record_opening_due", {
        p_request_id: a.requestId,
        p_customer_id: a.customerId,
        p_amount: toTaka(a.amount),
        p_date: a.date,
        p_note: a.note,
      }),
    );
  });
}

export function getSummary(dateKey: string): Promise<Summary> {
  return safe(async () => {
    const [day, baki] = await Promise.all([
      client().rpc("day_summary", { p_date: dateKey }),
      client().rpc("total_baki"),
    ]);
    const d = (check(day) as { sales: string; profit: string; cash_received: string }[])[0];
    return {
      sales: toPoisha(d.sales),
      profit: toPoisha(d.profit),
      cashReceived: toPoisha(d.cash_received),
      totalDue: toPoisha(check(baki) as unknown as string),
    };
  });
}

export function listMovements(limit = 20): Promise<StockMovement[]> {
  return safe(async () => {
    const rows = check(
      await client()
        .from("stock_movements")
        .select("id,product_id,kind,qty_change,unit_cost,reason,occurred_on,created_at")
        .order("created_at", { ascending: false })
        .limit(limit),
    ) as {
      id: string;
      product_id: string;
      kind: string;
      qty_change: string | number;
      unit_cost: string | number | null;
      reason: string | null;
      occurred_on: string;
      created_at: string;
    }[];
    return rows.map((r) => ({
      id: r.id,
      productId: r.product_id,
      kind: r.kind,
      qtyChange: Number(r.qty_change),
      unitCost: r.unit_cost === null ? null : toPoisha(r.unit_cost),
      reason: r.reason,
      occurredOn: r.occurred_on,
      createdAt: r.created_at,
    }));
  });
}
