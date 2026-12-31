"use client";

import Link from "next/link";
import { BarcodeScanner } from "./BarcodeScanner";
import { useMemo, useRef, useState } from "react";
import { formatNum, formatTaka, parseNumber, parseTakaToPoisha, toBn } from "@/lib/bn";
import * as db from "@/lib/db";
import { isLow, isOut } from "@/lib/stats";
import { useShop } from "@/lib/store";
import { bengaliError } from "@/lib/supabase";
import type { Product } from "@/lib/types";

const inputCls =
  "w-full rounded-xl border-2 border-blue-200 bg-white px-3 py-3 text-xl focus:border-blue-600 focus:outline-none";

function Thumb({ p, url, size = "h-14 w-14" }: { p: Product; url?: string; size?: string }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={p.name} className={`${size} shrink-0 rounded-xl object-cover`} />
  ) : (
    <span className={`${size} flex shrink-0 items-center justify-center rounded-xl bg-blue-50 text-3xl`}>{p.emoji}</span>
  );
}

export function ProductsLive() {
  const { state, archived, photoUrls } = useShop();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  // Opened from the sale screen after scanning an unknown barcode: /products/?barcode=123
  const [prefill] = useState(() => (typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("barcode") ?? "")));
  const [editing, setEditing] = useState<Product | "new" | null>(prefill ? "new" : null);
  const [showArchived, setShowArchived] = useState(false);
  const [notice, setNotice] = useState("");

  const categories = useMemo(
    () => Array.from(new Set(state.products.map((p) => p.category).filter(Boolean))),
    [state.products],
  );
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.products
      .filter((p) => !category || p.category === category)
      .filter(
        (p) =>
          !q ||
          [p.name, p.code, p.brand, p.category, p.barcode ?? ""].some((f) => f.toLowerCase().includes(q)),
      );
  }, [state.products, query, category]);

  if (editing) {
    return (
      <ProductForm
        product={editing === "new" ? null : editing}
        initialBarcode={editing === "new" ? prefill : ""}
        onDone={(msg) => {
          setEditing(null);
          if (msg) setNotice(msg);
        }}
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">পণ্য</h1>
        <button
          onClick={() => {
            setNotice("");
            setEditing("new");
          }}
          className="h-12 rounded-xl bg-blue-600 px-4 text-lg font-bold text-white"
        >
          + নতুন পণ্য
        </button>
      </div>
      <Link href="/import/" className="block text-right font-bold text-blue-700">
        Excel/CSV থেকে অনেক পণ্য একসাথে যোগ করুন →
      </Link>
      {notice && (
        <p role="status" className="rounded-xl bg-green-100 p-3 font-medium text-green-800">
          {notice}
        </p>
      )}
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="🔍 নাম, কোড, ব্র্যান্ড বা বারকোড"
        className={inputCls}
      />
      <div className="flex gap-2 overflow-x-auto pb-1">
        {["", ...categories].map((c) => (
          <button
            key={c || "all"}
            onClick={() => setCategory(c)}
            className={`shrink-0 rounded-full px-4 py-2 font-medium ${
              category === c ? "bg-blue-600 text-white" : "bg-white text-gray-700 shadow-sm"
            }`}
          >
            {c || "সব"}
          </button>
        ))}
      </div>

      {state.products.length === 0 ? (
        <div className="space-y-2 py-10 text-center">
          <div className="text-5xl">📦</div>
          <p className="text-lg text-gray-600">এখনো কোনো পণ্য নেই। উপরের &ldquo;+ নতুন পণ্য&rdquo; চাপুন।</p>
        </div>
      ) : list.length === 0 ? (
        <p className="py-10 text-center text-gray-500">কোনো পণ্য পাওয়া যায়নি।</p>
      ) : (
        <ul className="space-y-2">
          {list.map((p) => (
            <li key={p.id}>
              <button
                onClick={() => {
                  setNotice("");
                  setEditing(p);
                }}
                className="flex w-full items-center gap-3 rounded-2xl bg-white p-3 text-left shadow-sm"
              >
                <Thumb p={p} url={p.photoPath ? photoUrls[p.photoPath] : undefined} />
                <div className="flex-1">
                  <div className="font-bold leading-tight">{p.name}</div>
                  <div className="text-sm text-gray-500">
                    {p.code}
                    {p.brand && ` · ${p.brand}`}
                  </div>
                  <div className="text-blue-700">{formatTaka(p.price)}</div>
                </div>
                <div className="text-right">
                  <div
                    className={`font-bold ${isOut(p) ? "text-red-600" : isLow(p) ? "text-orange-600" : "text-green-700"}`}
                  >
                    {isOut(p) ? "শেষ" : `${formatNum(p.stock)} ${p.unit}`}
                  </div>
                  {isLow(p) && <div className="text-xs text-orange-600">স্টক কম</div>}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      {archived.length > 0 && (
        <div className="pt-4">
          <button onClick={() => setShowArchived(!showArchived)} className="text-lg text-blue-700 underline">
            {showArchived ? "আর্কাইভ করা পণ্য লুকান" : `আর্কাইভ করা পণ্য দেখান (${formatNum(archived.length)})`}
          </button>
          {showArchived && (
            <ul className="mt-2 space-y-2">
              {archived.map((p) => (
                <li key={p.id}>
                  <button
                    onClick={() => setEditing(p)}
                    className="flex w-full items-center gap-3 rounded-2xl bg-gray-100 p-3 text-left opacity-80"
                  >
                    <Thumb p={p} url={p.photoPath ? photoUrls[p.photoPath] : undefined} />
                    <div className="flex-1 font-bold">{p.name}</div>
                    <span className="text-sm text-gray-500">আর্কাইভ</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function ProductForm({
  product,
  initialBarcode = "",
  onDone,
}: {
  product: Product | null;
  initialBarcode?: string;
  onDone: (message?: string) => void;
}) {
  const { state, shopId, suppliers, photoUrls, refresh, addSupplier, today } = useShop();
  const isNew = !product;
  const [name, setName] = useState(product?.name ?? "");
  const [category, setCategory] = useState(product?.category ?? "");
  const [brand, setBrand] = useState(product?.brand ?? "");
  const [unit, setUnit] = useState(product?.unit ?? "টি");
  const [priceText, setPriceText] = useState(product ? toBn(product.price / 100) : "");
  const [lowText, setLowText] = useState(product ? toBn(product.lowLimit) : "");
  const [barcode, setBarcode] = useState(product?.barcode ?? initialBarcode);
  const [scanning, setScanning] = useState(false);
  const [supplierId, setSupplierId] = useState(product?.supplierId ?? "");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [showNewSupplier, setShowNewSupplier] = useState(false);
  const [supName, setSupName] = useState("");
  const [supPhone, setSupPhone] = useState("");
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [stockText, setStockText] = useState("");
  const [costText, setCostText] = useState("");
  const stockRequestId = useRef(crypto.randomUUID());
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Extra fields stay hidden when adding; they open by themselves if the product already has them.
  const [showMore, setShowMore] = useState(
    Boolean(product && (product.category || product.brand || product.barcode || product.supplierId || product.lowLimit)),
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const existingUrl = product?.photoPath ? photoUrls[product.photoPath] : undefined;
  const categories = Array.from(new Set(state.products.map((p) => p.category).filter(Boolean)));

  async function pickPhoto(file: File | undefined) {
    if (!file) return;
    try {
      const blob = await db.resizeImage(file);
      setPhoto(blob);
      setPhotoPreview(URL.createObjectURL(blob));
      setError("");
    } catch {
      setError("এই ছবিটি নেওয়া যায়নি। অন্য ছবি দিন।");
    }
  }

  async function saveSupplier() {
    if (!supName.trim()) return setError("সাপ্লায়ারের নাম লিখুন।");
    try {
      const s = await addSupplier(supName.trim(), supPhone.trim());
      setSupplierId(s.id);
      setShowNewSupplier(false);
      setSupName("");
      setSupPhone("");
      setError("");
    } catch (e) {
      setError(bengaliError(e));
    }
  }

  async function save() {
    if (busyRef.current) return;
    if (!name.trim()) return setError("পণ্যের নাম লিখুন।");
    const price = parseTakaToPoisha(priceText);
    if (price === null) return setError("বিক্রির দাম লিখুন (যেমন ২৪০০)।");
    const low = lowText.trim() ? parseNumber(lowText) : 0;
    if (low === null) return setError("স্টক কমের সীমা ঠিক নেই।");
    if (!shopId) return setError("দোকান পাওয়া যায়নি। আবার লগইন করুন।");
    const stockQty = isNew && stockText.trim() ? parseNumber(stockText) : 0;
    if (stockQty === null || stockQty < 0) return setError("স্টকের সংখ্যা ঠিক নেই।");
    let cost = 0;
    if (stockQty > 0) {
      const c = parseTakaToPoisha(costText);
      if (c === null) return setError("স্টক দিলে কেনা দামও লিখুন (যেমন ২০০০)।");
      cost = c;
    }

    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      let photoPath: string | null | undefined = undefined;
      if (photo) photoPath = await db.uploadPhoto(shopId, photo);
      const input = {
        name: name.trim(),
        category: category.trim(),
        brand: brand.trim(),
        unit: unit.trim() || "টি",
        price,
        lowLimit: low,
        barcode: barcode.trim() || null,
        supplierId: supplierId || null,
        photoPath,
      };
      if (isNew) {
        const created = await db.createProduct(input);
        if (stockQty > 0) {
          try {
            await db.recordStockIn({
              requestId: stockRequestId.current,
              productId: created.id,
              qty: stockQty,
              unitCost: cost,
              date: today,
              supplierId: null,
              kind: "opening",
            });
          } catch (e) {
            // The product exists now; leave the form so it is not created twice.
            await refresh().catch(() => {});
            onDone(`পণ্য সেভ হয়েছে, কিন্তু স্টক ঢোকেনি (${bengaliError(e)})। "মাল কেনা" থেকে স্টক যোগ করুন।`);
            return;
          }
        }
      } else {
        await db.updateProduct(product.id, input);
        if (photo && product.photoPath) await db.removePhoto(product.photoPath);
      }
      await refresh();
      onDone(isNew ? "নতুন পণ্য সেভ হয়েছে ✓" : "পণ্য সেভ হয়েছে ✓");
    } catch (e) {
      setError(bengaliError(e));
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function removeProduct() {
    if (!product || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      const photoPath = await db.deleteProduct(product.id);
      if (photoPath) await db.removePhoto(photoPath).catch(() => {});
      await refresh();
      onDone("পণ্য মুছে ফেলা হয়েছে ✓");
    } catch (e) {
      setError(bengaliError(e));
      setConfirmDelete(false);
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function toggleArchive() {
    if (!product || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await db.setArchived(product.id, !product.archived);
      await refresh();
      onDone(product.archived ? "পণ্য আবার চালু হয়েছে ✓" : "পণ্য আর্কাইভ করা হয়েছে ✓");
    } catch (e) {
      setError(bengaliError(e));
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <button onClick={() => onDone()} className="text-lg text-blue-700">
        ← ফিরে যান
      </button>
      <h1 className="text-2xl font-bold">{isNew ? "নতুন পণ্য" : `${product.code} · পণ্য বদলান`}</h1>

      {isNew && barcode && (
        <p className="rounded-xl bg-blue-50 p-3 text-blue-900">
          📷 বারকোড <b>{toBn(barcode)}</b> এই পণ্যের সাথে সেভ হবে।
        </p>
      )}
      <label className="block">
        <span className="mb-1 block font-medium">পণ্যের নাম *</span>
        <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
      </label>
      <label className="block">
        <span className="mb-1 block font-medium">বিক্রির দাম (৳) *</span>
        <input inputMode="decimal" value={priceText} onChange={(e) => setPriceText(e.target.value)} className={inputCls} />
      </label>
      {isNew && (
        <>
          <label className="block">
            <span className="mb-1 block font-medium">কতগুলো আছে (স্টক)</span>
            <input inputMode="decimal" value={stockText} onChange={(e) => setStockText(e.target.value)} className={inputCls} placeholder="০" />
          </label>
          {stockText.trim() !== "" && (parseNumber(stockText) ?? 0) > 0 && (
            <label className="block">
              <span className="mb-1 block font-medium">কেনা দাম, প্রতি একটির (৳) *</span>
              <input inputMode="decimal" value={costText} onChange={(e) => setCostText(e.target.value)} className={inputCls} />
              <span className="mt-1 block text-sm text-gray-500">লাভ ঠিকমতো হিসাব করতে এটা লাগে।</span>
            </label>
          )}
        </>
      )}

      <div className="rounded-2xl bg-white p-3 shadow-sm">
        <div className="mb-2 font-medium">ছবি (না দিলেও চলবে)</div>
        <div className="flex items-center gap-3">
          {photoPreview || existingUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photoPreview ?? existingUrl} alt="পণ্যের ছবি" className="h-20 w-20 rounded-xl object-cover" />
          ) : (
            <span className="flex h-20 w-20 items-center justify-center rounded-xl bg-blue-50 text-4xl">📷</span>
          )}
          <div className="grid flex-1 gap-2">
            {/* capture="environment" opens the phone's back camera directly. */}
            <label className="flex h-12 cursor-pointer items-center justify-center rounded-xl bg-blue-600 font-bold text-white">
              📷 ক্যামেরায় ছবি তুলুন
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  pickPhoto(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            <label className="flex h-12 cursor-pointer items-center justify-center rounded-xl bg-blue-50 font-bold text-blue-700">
              🖼️ গ্যালারি থেকে বাছুন
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  pickPhoto(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
        </div>
      </div>

      {!isNew && (
      <button
        type="button"
        onClick={() => setShowMore(!showMore)}
        aria-expanded={showMore}
        className="flex h-12 w-full items-center justify-between rounded-xl bg-white px-4 font-bold text-blue-700 shadow-sm"
      >
        <span>আরও তথ্য (না দিলেও চলবে)</span>
        <span>{showMore ? "▲" : "▼"}</span>
      </button>
      )}

      <div className={!isNew && showMore ? "space-y-3" : "hidden"}>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block font-medium">ক্যাটাগরি</span>
          <input list="cat-list" value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls} />
          <datalist id="cat-list">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <label className="block">
          <span className="mb-1 block font-medium">ব্র্যান্ড / মডেল</span>
          <input value={brand} onChange={(e) => setBrand(e.target.value)} className={inputCls} />
        </label>
        <label className="block">
          <span className="mb-1 block font-medium">একক</span>
          <input list="unit-list" value={unit} onChange={(e) => setUnit(e.target.value)} className={inputCls} />
          <datalist id="unit-list">
            {["টি", "পিস", "কয়েল", "প্যাক", "মিটার", "সেট"].map((u) => (
              <option key={u} value={u} />
            ))}
          </datalist>
        </label>
        <label className="block">
          <span className="mb-1 block font-medium">স্টক কমের সীমা</span>
          <input inputMode="decimal" value={lowText} onChange={(e) => setLowText(e.target.value)} className={inputCls} placeholder="০" />
        </label>
      </div>

      <div className="block">
        <span className="mb-1 block font-medium">বারকোড (থাকলে)</span>
        <div className="flex gap-2">
          <input inputMode="numeric" value={barcode} onChange={(e) => setBarcode(e.target.value)} className={inputCls} />
          <button
            type="button"
            onClick={() => setScanning(true)}
            className="h-14 shrink-0 rounded-xl bg-blue-50 px-4 text-2xl"
            aria-label="বারকোড স্ক্যান করুন"
          >
            📷
          </button>
        </div>
      </div>
      {scanning && (
        <BarcodeScanner
          onClose={() => setScanning(false)}
          onDetected={(code) => {
            setBarcode(code);
            setScanning(false);
          }}
        />
      )}

      <div>
        <span className="mb-1 block font-medium">সাপ্লায়ার (থাকলে)</span>
        <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className={inputCls}>
          <option value="">কেউ না</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        {!showNewSupplier ? (
          <button onClick={() => setShowNewSupplier(true)} className="mt-2 text-lg text-blue-700 underline">
            + নতুন সাপ্লায়ার
          </button>
        ) : (
          <div className="mt-2 space-y-2 rounded-2xl bg-blue-50 p-3">
            <input value={supName} onChange={(e) => setSupName(e.target.value)} className={inputCls} placeholder="সাপ্লায়ারের নাম" />
            <input inputMode="tel" value={supPhone} onChange={(e) => setSupPhone(e.target.value)} className={inputCls} placeholder="ফোন (না দিলেও চলবে)" />
            <button onClick={saveSupplier} className="h-12 w-full rounded-xl bg-blue-600 font-bold text-white">
              সাপ্লায়ার সেভ করুন
            </button>
          </div>
        )}
      </div>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
          {error}
        </p>
      )}

      <button
        onClick={save}
        disabled={busy}
        className="h-16 w-full rounded-2xl bg-emerald-600 text-2xl font-bold text-white shadow disabled:opacity-60"
      >
        {busy ? "সেভ হচ্ছে..." : "সেভ করুন"}
      </button>

      {!isNew && (
        <div className="pt-2">
          {!confirmArchive ? (
            <button
              onClick={() => setConfirmArchive(true)}
              className="h-12 w-full rounded-xl bg-gray-100 font-bold text-gray-700"
            >
              {product.archived ? "আবার চালু করুন" : "আর্কাইভ করুন (বিক্রির তালিকা থেকে সরান)"}
            </button>
          ) : (
            <div className="space-y-2 rounded-2xl bg-orange-50 p-3">
              <p className="font-bold text-orange-900">
                {product.archived
                  ? "পণ্যটি আবার বিক্রির তালিকায় আসবে। নিশ্চিত?"
                  : "পণ্যটি তালিকা থেকে সরে যাবে, কিন্তু পুরোনো হিসাব ঠিক থাকবে। নিশ্চিত?"}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => setConfirmArchive(false)} className="h-12 rounded-xl bg-white font-bold">
                  না
                </button>
                <button onClick={toggleArchive} disabled={busy} className="h-12 rounded-xl bg-orange-600 font-bold text-white">
                  হ্যাঁ
                </button>
              </div>
            </div>
          )}

          <div className="pt-3">
            {!confirmDelete ? (
              <button
                onClick={() => setConfirmDelete(true)}
                className="h-12 w-full rounded-xl bg-red-50 font-bold text-red-700"
              >
                🗑 পণ্য মুছুন (ভুল করে লিখলে)
              </button>
            ) : (
              <div className="space-y-2 rounded-2xl bg-red-50 p-3">
                <p className="font-bold text-red-900">
                  &ldquo;{product.name}&rdquo; পুরোপুরি মুছে যাবে, সাথে এর স্টকের হিসাবও। যে পণ্য আগে বিক্রি হয়েছে তাকে মোছা যাবে না,
                  তখন আর্কাইভ করুন। নিশ্চিত?
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={() => setConfirmDelete(false)} className="h-12 rounded-xl bg-white font-bold">
                    না
                  </button>
                  <button
                    onClick={removeProduct}
                    disabled={busy}
                    className="h-12 rounded-xl bg-red-600 font-bold text-white disabled:opacity-60"
                  >
                    হ্যাঁ, মুছুন
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
