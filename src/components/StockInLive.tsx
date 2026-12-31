"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatNum, formatTaka, parseNumber, parseTakaToPoisha, toBn } from "@/lib/bn";
import * as db from "@/lib/db";
import { weightedAverageCost } from "@/lib/money";
import { useShop } from "@/lib/store";
import { bengaliError } from "@/lib/supabase";
import type { Product, StockMovement } from "@/lib/types";

type Tab = "purchase" | "opening" | "correction";

const inputCls =
  "w-full rounded-xl border-2 border-blue-200 bg-white px-3 py-3 text-xl focus:border-blue-600 focus:outline-none";

const kindLabel: Record<string, string> = {
  purchase: "মাল কেনা",
  opening: "শুরুর স্টক",
  correction: "স্টক ঠিক করা",
  sale: "বিক্রি",
  sale_cancel: "বিক্রি বাতিল",
  return: "ফেরত",
};

const reasons = ["নষ্ট হয়েছে", "হারিয়ে গেছে", "গণনায় ভুল ছিল", "অন্য কারণ"];

export function StockInLive({ presetSupplierId = "" }: { presetSupplierId?: string }) {
  const { state, archived, suppliers, refresh, today } = useShop();
  const [tab, setTab] = useState<Tab>("purchase");
  const [query, setQuery] = useState("");
  const [product, setProduct] = useState<Product | null>(null);
  const [qtyText, setQtyText] = useState("");
  const [rateText, setRateText] = useState("");
  const [date, setDate] = useState(today);
  const [supplierId, setSupplierId] = useState(presetSupplierId);
  const [savedDealer, setSavedDealer] = useState("");
  const [decrease, setDecrease] = useState(true);
  const [reason, setReason] = useState(reasons[0]);
  const [otherReason, setOtherReason] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const requestId = useRef(crypto.randomUUID()); // same id on retry = saved only once
  const busyRef = useRef(false);

  const all = useMemo(() => [...state.products, ...archived], [state.products, archived]);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return state.products.slice(0, 6);
    return state.products
      .filter((p) => [p.name, p.code, p.brand, p.barcode ?? ""].some((f) => f.toLowerCase().includes(q)))
      .slice(0, 6);
  }, [state.products, query]);

  const loadMovements = useCallback(async () => {
    try {
      setMovements(await db.listMovements(10));
    } catch {
      /* the list is only a helper; ignore errors here */
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadMovements();
  }, [loadMovements]);

  function choose(p: Product) {
    setProduct(p);
    setSupplierId(presetSupplierId || p.supplierId || "");
    setSavedDealer("");
    setError("");
    setSuccess("");
  }

  const qty = parseNumber(qtyText);
  const rate = parseTakaToPoisha(rateText);
  const newAvg =
    product && qty && qty > 0 && rate !== null && tab !== "correction"
      ? weightedAverageCost(product.stock, product.avgCost, qty, rate)
      : null;

  async function save() {
    if (busyRef.current) return;
    setSuccess("");
    if (!product) return setError("আগে পণ্য বেছে নিন।");
    if (!qty || qty <= 0) return setError("পরিমাণ লিখুন (০ এর বেশি)।");
    if (tab !== "correction" && rate === null) return setError("কেনা দাম লিখুন (প্রতি একটির)।");
    const finalReason = reason === "অন্য কারণ" ? otherReason.trim() : reason;
    if (tab === "correction" && !finalReason) return setError("কারণ লিখুন।");
    if (tab === "correction" && decrease && qty > product.stock) {
      return setError(`স্টকে মাত্র ${formatNum(product.stock)} ${product.unit} আছে। এর বেশি কমানো যাবে না।`);
    }

    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      if (tab === "correction") {
        await db.recordCorrection({
          requestId: requestId.current,
          productId: product.id,
          qtyChange: decrease ? -qty : qty,
          reason: finalReason,
          date,
        });
      } else {
        await db.recordStockIn({
          requestId: requestId.current,
          productId: product.id,
          qty,
          unitCost: rate!,
          date,
          supplierId: tab === "purchase" && supplierId ? supplierId : null,
          kind: tab,
        });
      }
      await refresh();
      await loadMovements();
      setSuccess(`সেভ হয়েছে ✓ "${product.name}" এর স্টক ঠিক করা হয়েছে।`);
      setSavedDealer(tab === "purchase" ? supplierId : "");
      setProduct(null);
      setQuery("");
      setQtyText("");
      setRateText("");
      setOtherReason("");
      requestId.current = crypto.randomUUID();
    } catch (e) {
      setError(bengaliError(e));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const fresh = product ? all.find((p) => p.id === product.id) ?? product : null;

  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">মাল কেনা</h1>

      <div className="grid grid-cols-3 gap-2">
        {(
          [
            ["purchase", "মাল কেনা"],
            ["opening", "শুরুর স্টক"],
            ["correction", "স্টক ঠিক করা"],
          ] as [Tab, string][]
        ).map(([t, label]) => (
          <button
            key={t}
            onClick={() => {
              setTab(t);
              setError("");
              setSuccess("");
            }}
            className={`h-14 rounded-xl text-base font-bold ${
              tab === t ? "bg-emerald-600 text-white" : "bg-white text-gray-700 shadow-sm"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "opening" && (
        <p className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900">
          দোকানে আগে থেকে যে মাল আছে, তা প্রথমবার এখানে লিখুন। কেনা দাম হিসেবে আনুমানিক দাম দিলেও চলবে।
        </p>
      )}

      {success && (
        <p role="status" className="rounded-xl bg-green-100 p-3 font-medium text-green-800">
          {success}
          {savedDealer && (
            <Link href={`/dealer/?id=${savedDealer}`} className="mt-1 block font-bold text-blue-700 underline">
              ডিলারের খাতা দেখুন / টাকা দিলে লিখুন →
            </Link>
          )}
        </p>
      )}

      {!fresh ? (
        <section className="space-y-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className={inputCls}
            placeholder="🔍 পণ্য খুঁজুন (নাম, কোড, ব্র্যান্ড)"
          />
          {state.products.length === 0 ? (
            <p className="py-6 text-center text-gray-500">আগে &ldquo;পণ্য&rdquo; থেকে পণ্য যোগ করুন।</p>
          ) : matches.length === 0 ? (
            <p className="py-6 text-center text-gray-500">কোনো পণ্য পাওয়া যায়নি।</p>
          ) : (
            <ul className="space-y-2">
              {matches.map((p) => (
                <li key={p.id}>
                  <button
                    onClick={() => choose(p)}
                    className="flex w-full items-center justify-between rounded-2xl bg-white p-3 text-left shadow-sm"
                  >
                    <span>
                      <span className="block font-bold">{p.name}</span>
                      <span className="text-sm text-gray-500">{p.code}</span>
                    </span>
                    <span className="text-gray-600">
                      স্টক {formatNum(p.stock)} {p.unit}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <section className="space-y-3">
          <div className="flex items-center justify-between rounded-2xl bg-blue-50 p-3">
            <div>
              <div className="font-bold">{fresh.name}</div>
              <div className="text-sm text-gray-600">
                এখন স্টক {formatNum(fresh.stock)} {fresh.unit} · গড় কেনা দাম {formatTaka(fresh.avgCost)}
              </div>
            </div>
            <button onClick={() => setProduct(null)} className="text-blue-700 underline">
              বদলান
            </button>
          </div>

          {tab === "correction" && (
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setDecrease(true)}
                className={`h-12 rounded-xl font-bold ${decrease ? "bg-red-600 text-white" : "bg-white shadow-sm"}`}
              >
                স্টক কমবে
              </button>
              <button
                onClick={() => setDecrease(false)}
                className={`h-12 rounded-xl font-bold ${!decrease ? "bg-green-600 text-white" : "bg-white shadow-sm"}`}
              >
                স্টক বাড়বে
              </button>
            </div>
          )}

          <label className="block">
            <span className="mb-1 block font-medium">
              {tab === "correction" ? "কতটা" : "কত পরিমাণ"} ({fresh.unit})
            </span>
            <input inputMode="decimal" value={qtyText} onChange={(e) => setQtyText(e.target.value)} className={inputCls} />
          </label>

          {tab !== "correction" && (
            <>
              <label className="block">
                <span className="mb-1 block font-medium">কেনা দাম, প্রতি একটির (৳)</span>
                <input inputMode="decimal" value={rateText} onChange={(e) => setRateText(e.target.value)} className={inputCls} />
              </label>
              {newAvg !== null && (
                <p className="rounded-xl bg-green-50 p-3 text-green-900">
                  নতুন গড় কেনা দাম হবে <b>{formatTaka(newAvg)}</b>, স্টক হবে <b>{formatNum(fresh.stock + (qty ?? 0))}</b>
                </p>
              )}
            </>
          )}

          {tab === "correction" && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                {reasons.map((r) => (
                  <button
                    key={r}
                    onClick={() => setReason(r)}
                    className={`rounded-full px-4 py-2 font-medium ${
                      reason === r ? "bg-blue-600 text-white" : "bg-white shadow-sm"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              {reason === "অন্য কারণ" && (
                <input
                  value={otherReason}
                  onChange={(e) => setOtherReason(e.target.value)}
                  className={inputCls}
                  placeholder="কারণ লিখুন"
                />
              )}
            </div>
          )}

          <label className="block">
            <span className="mb-1 block font-medium">তারিখ</span>
            <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className={inputCls} />
          </label>

          {tab === "purchase" && (
            <label className="block">
              <span className="mb-1 block font-medium">কোন ডিলার দিল (থাকলে)</span>
              <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className={inputCls}>
                <option value="">কেউ না</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <Link href="/dealers" className="mt-1 inline-block text-sm text-blue-700 underline">
                নতুন ডিলার যোগ করুন / ডিলারের খাতা
              </Link>
            </label>
          )}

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
        </section>
      )}

      {!fresh && error && (
        <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
          {error}
        </p>
      )}

      {movements.length > 0 && (
        <section className="pt-4">
          <h2 className="mb-2 text-xl font-bold">সর্বশেষ স্টকের হিসাব</h2>
          <ul className="space-y-2">
            {movements.map((m) => {
              const p = all.find((x) => x.id === m.productId);
              return (
                <li key={m.id} className="flex items-center justify-between rounded-xl bg-white p-3 shadow-sm">
                  <span>
                    <span className="block font-medium">{p?.name ?? "পণ্য"}</span>
                    <span className="text-sm text-gray-500">
                      {kindLabel[m.kind] ?? m.kind} · {toBn(m.occurredOn)}
                      {m.reason && ` · ${m.reason}`}
                    </span>
                  </span>
                  <span className={`text-lg font-bold ${m.qtyChange < 0 ? "text-red-600" : "text-green-700"}`}>
                    {m.qtyChange > 0 ? "+" : "−"}
                    {formatNum(Math.abs(m.qtyChange))}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
