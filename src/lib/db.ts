// Database calls for the live (Supabase) mode. Every function throws an
// Error with a Bengali message when something goes wrong.

import { bengaliError, PHOTO_BUCKET, supabase } from "./supabase";
import type { Product, StockMovement, Supplier } from "./types";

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

// ---- suppliers ----

export function listSuppliers(): Promise<Supplier[]> {
  return safe(async () => {
    return check(await client().from("suppliers").select("id,name,phone").order("name")) as Supplier[];
  });
}

export function createSupplier(name: string, phone: string): Promise<Supplier> {
  return safe(async () => {
    const row = check(
      await client()
        .from("suppliers")
        .insert({ name, phone: phone || null })
        .select("id,name,phone")
        .single(),
    );
    return row as unknown as Supplier;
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
