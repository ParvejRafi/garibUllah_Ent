"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { BarcodeScanner } from "@/components/BarcodeScanner";
import { Calculator } from "@/components/Calculator";
import { CustomerPicker } from "@/components/CustomerPicker";
import { CalcIcon } from "@/components/Icons";
import { QuickSale } from "@/components/QuickSale";
import { formatNum, formatTaka, parseTakaToPoisha, toBn } from "@/lib/bn";
import { byPopularity } from "@/lib/stats";
import { useShop } from "@/lib/store";

type PayMode = "cash" | "baki" | "part";
interface CartLine {
  qty: number;
  priceText: string; // typed selling price, in taka
}

const inputCls =
  "w-full rounded-xl border-2 border-blue-200 bg-white px-3 py-3 text-xl focus:border-blue-600 focus:outline-none";

type SaleWay = "products" | "quick";
const WAY_KEY = "sale-way";

export default function SalePage() {
  const { mode: shopMode } = useShop();
  const [way, setWay] = useState<SaleWay>("products");

  useEffect(() => {
    // Remember the last way of selling on this phone (a convenience only).
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (localStorage.getItem(WAY_KEY) === "quick") setWay("quick");
    } catch {
      /* storage blocked: start with products */
    }
  }, []);

  function choose(w: SaleWay) {
    setWay(w);
    try {
      localStorage.setItem(WAY_KEY, w);
    } catch {
      /* ignore */
    }
  }

  if (shopMode === "demo") return <ProductSale />;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-200 p-1">
        {(
          [
            ["products", "📦 পণ্য বেছে বিক্রি"],
            ["quick", "⚡ শুধু মোট টাকা"],
          ] as [SaleWay, string][]
        ).map(([w, label]) => (
          <button
            key={w}
            onClick={() => choose(w)}
            aria-pressed={way === w}
            className={`h-12 rounded-xl text-base font-bold ${way === w ? "bg-white text-blue-800 shadow" : "text-slate-600"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {/* Both stay mounted so a half-made cart is not lost when switching. */}
      <div hidden={way !== "products"}>
        <ProductSale />
      </div>
      <div hidden={way !== "quick"}>
        <QuickSale />
      </div>
    </div>
  );
}

function ProductSale() {
  const { state, sell, photoUrls, popularity, mode: shopMode } = useShop();
  const [calcOpen, setCalcOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanNote, setScanNote] = useState("");
  const [unknownCode, setUnknownCode] = useState("");
  const [step, setStep] = useState<"pick" | "pay" | "done">("pick");
  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<Record<string, CartLine>>({});
  const [discountText, setDiscountText] = useState("");
  const [mode, setMode] = useState<PayMode>("cash");
  const [paidText, setPaidText] = useState("");
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [doneTotal, setDoneTotal] = useState(0);
  const [doneDue, setDoneDue] = useState(0);
  const saleId = useRef(crypto.randomUUID()); // same id for retries = no double sale
  const saving = useRef(false);
  const [isSaving, setSaving] = useState(false);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.products
      .filter(
        (p) =>
          !q ||
          [p.name, p.code, p.brand, p.category, p.barcode ?? ""].some((f) => f.toLowerCase().includes(q)),
      )
      .sort(byPopularity(popularity));
  }, [state.products, query, popularity]);

  const lines = Object.entries(cart).map(([productId, l]) => {
    const product = state.products.find((p) => p.id === productId)!;
    const unitPrice = parseTakaToPoisha(l.priceText) ?? 0;
    return { productId, product, qty: l.qty, unitPrice, gross: unitPrice * l.qty };
  });
  const grossTotal = lines.reduce((a, l) => a + l.gross, 0);
  const itemCount = lines.reduce((a, l) => a + l.qty, 0);
  const discount = discountText ? (parseTakaToPoisha(discountText) ?? 0) : 0;
  const total = Math.max(0, grossTotal - discount);

  let paid = 0;
  if (mode === "cash") paid = total;
  else if (mode === "part") paid = parseTakaToPoisha(paidText) ?? 0;
  const due = total - paid;

  function add(productId: string) {
    const p = state.products.find((x) => x.id === productId)!;
    const current = cart[productId]?.qty ?? 0;
    if (current + 1 > p.stock) {
      setError(
        p.stock === 0
          ? `"${p.name}" এর স্টক শেষ।`
          : `"${p.name}" এর স্টকে মাত্র ${formatNum(p.stock)} ${p.unit} আছে।`,
      );
      return;
    }
    setError("");
    setCart({
      ...cart,
      [productId]: { qty: current + 1, priceText: cart[productId]?.priceText ?? toBn(p.price / 100) },
    });
  }

  function onScan(code: string) {
    setScanning(false);
    setUnknownCode("");
    setScanNote("");
    const p = state.products.find((x) => x.barcode && x.barcode === code);
    if (!p) {
      setError("");
      setUnknownCode(code);
      return;
    }
    const before = cart[p.id]?.qty ?? 0;
    add(p.id);
    // add() shows its own message when the stock is not enough
    if (before + 1 <= p.stock) setScanNote(`✓ ${p.name} যোগ হয়েছে`);
  }

  function changeQty(productId: string, delta: number) {
    const p = state.products.find((x) => x.id === productId)!;
    const line = cart[productId];
    const next = line.qty + delta;
    if (next > p.stock) {
      setError(`"${p.name}" এর স্টকে মাত্র ${formatNum(p.stock)} ${p.unit} আছে।`);
      return;
    }
    setError("");
    if (next <= 0) {
      const rest = { ...cart };
      delete rest[productId];
      setCart(rest);
      if (Object.keys(rest).length === 0) setStep("pick");
    } else setCart({ ...cart, [productId]: { ...line, qty: next } });
  }

  async function submit() {
    if (saving.current) return; // ignore a second tap
    if (lines.some((l) => l.unitPrice <= 0)) return setError("প্রতিটি পণ্যের দাম লিখুন।");
    if (discountText && parseTakaToPoisha(discountText) === null) return setError("ছাড়ের টাকা ঠিক নেই।");
    if (mode === "part" && parseTakaToPoisha(paidText) === null) return setError("কত টাকা পেয়েছেন তা লিখুন।");
    if (mode === "part" && paid >= total) return setError("আংশিক হলে পাওয়া টাকা মোট দামের কম হতে হবে।");
    if (due > 0 && !customerId) return setError("বাকি থাকলে গ্রাহক বেছে নিন বা নতুন গ্রাহক যোগ করুন।");

    saving.current = true;
    setSaving(true);
    setError("");
    // The same sale id is used on every retry, so a retry can never save twice.
    const r = await sell({
      id: saleId.current,
      lines: lines.map((l) => ({ productId: l.productId, qty: l.qty, unitPrice: l.unitPrice })),
      discount,
      paid,
      customerId: due > 0 || customerId ? customerId : null,
    });
    saving.current = false;
    setSaving(false);
    if (!r.ok) return setError(r.error);
    setDoneTotal(r.total);
    setDoneDue(r.due);
    setStep("done");
  }

  function reset() {
    saleId.current = crypto.randomUUID();
    setCart({});
    setDiscountText("");
    setMode("cash");
    setPaidText("");
    setCustomerId(null);
    setQuery("");
    setError("");
    setStep("pick");
  }

  if (step === "done") {
    return (
      <div className="space-y-5 py-10 text-center">
        <div className="text-7xl">✅</div>
        <h1 className="text-3xl font-bold text-green-700">বিক্রি সেভ হয়েছে</h1>
        <p className="text-2xl">মোট {formatTaka(doneTotal)}</p>
        {doneDue > 0 && <p className="text-xl text-red-600">বাকি {formatTaka(doneDue)}</p>}
        <button onClick={reset} className="h-16 w-full rounded-2xl bg-blue-600 text-xl font-bold text-white">
          নতুন বিক্রি
        </button>
        <Link href="/" className="block text-lg text-blue-700 underline">
          হোমে যান
        </Link>
      </div>
    );
  }

  if (step === "pay") {
    return (
      <div className="space-y-4">
        <button onClick={() => setStep("pick")} className="text-lg text-blue-700">
          ← পণ্য বদলান
        </button>
        <h1 className="text-2xl font-bold">বিক্রির হিসাব</h1>

        <ul className="space-y-3">
          {lines.map((l) => (
            <li key={l.productId} className="rounded-2xl bg-white p-3 shadow-sm">
              <div className="mb-2 font-bold">
                {l.product.emoji} {l.product.name}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => changeQty(l.productId, -1)}
                  className="h-12 w-12 rounded-xl bg-gray-100 text-2xl font-bold"
                  aria-label="কমান"
                >
                  −
                </button>
                <span className="w-10 text-center text-xl font-bold">{formatNum(l.qty)}</span>
                <button
                  onClick={() => changeQty(l.productId, 1)}
                  className="h-12 w-12 rounded-xl bg-gray-100 text-2xl font-bold"
                  aria-label="বাড়ান"
                >
                  +
                </button>
                <span className="px-1">×</span>
                <input
                  inputMode="decimal"
                  value={cart[l.productId].priceText}
                  onChange={(e) =>
                    setCart({ ...cart, [l.productId]: { ...cart[l.productId], priceText: e.target.value } })
                  }
                  className={`${inputCls} flex-1`}
                  aria-label="একটির দাম"
                />
              </div>
              <div className="mt-1 text-right text-lg">{formatTaka(l.gross)}</div>
            </li>
          ))}
        </ul>

        <label className="block">
          <span className="mb-1 block font-medium">ছাড় (টাকা, না থাকলে ফাঁকা রাখুন)</span>
          <input
            inputMode="decimal"
            value={discountText}
            onChange={(e) => setDiscountText(e.target.value)}
            className={inputCls}
            placeholder="০"
          />
        </label>

        <div className="flex items-center justify-between rounded-2xl bg-blue-600 p-4 text-white">
          <div>
            <div>মোট দাম</div>
            <div className="text-4xl font-bold">{formatTaka(total)}</div>
          </div>
          <button
            onClick={() => setCalcOpen(true)}
            className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/20"
            aria-label="ক্যালকুলেটর"
          >
            <CalcIcon className="h-7 w-7" />
          </button>
        </div>
        {calcOpen && <Calculator onClose={() => setCalcOpen(false)} />}

        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ["cash", "নগদ"],
              ["part", "আংশিক"],
              ["baki", "বাকি"],
            ] as [PayMode, string][]
          ).map(([m, label]) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`h-14 rounded-xl text-xl font-bold ${
                mode === m ? "bg-emerald-600 text-white" : "bg-white text-gray-700 shadow-sm"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === "part" && (
          <label className="block">
            <span className="mb-1 block font-medium">এখন কত টাকা পেলেন?</span>
            <input
              inputMode="decimal"
              value={paidText}
              onChange={(e) => setPaidText(e.target.value)}
              className={inputCls}
              placeholder="০"
            />
          </label>
        )}

        {due > 0 && (
          <section className="space-y-3 rounded-2xl bg-orange-50 p-3">
            <div className="text-lg font-bold text-orange-800">বাকি থাকবে {formatTaka(due)}</div>
            <CustomerPicker customerId={customerId} onChange={setCustomerId} onError={setError} />
          </section>
        )}

        {error && (
          <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
            {error}
          </p>
        )}

        <button
          onClick={submit}
          disabled={isSaving}
          className="h-16 w-full rounded-2xl bg-emerald-600 text-2xl font-bold text-white shadow disabled:opacity-60"
        >
          {isSaving ? "সেভ হচ্ছে..." : "বিক্রি সম্পন্ন করুন"}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {shopMode === "demo" && <h1 className="text-2xl font-bold">বিক্রি</h1>}
      <div className="flex gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className={inputCls}
          placeholder="🔍 নাম, কোড বা ব্র্যান্ড লিখুন"
        />
        <button
          onClick={() => setScanning(true)}
          className="h-14 shrink-0 rounded-xl bg-blue-600 px-4 text-2xl text-white"
          aria-label="বারকোড স্ক্যান করুন"
        >
          📷
        </button>
      </div>
      {scanning && <BarcodeScanner onClose={() => setScanning(false)} onDetected={onScan} />}
      {scanNote && (
        <p role="status" className="rounded-xl bg-green-100 p-3 font-medium text-green-800">
          {scanNote}
        </p>
      )}
      {unknownCode && (
        <div role="alert" className="space-y-2 rounded-xl bg-orange-50 p-3 text-orange-900">
          <p className="font-bold">বারকোড {toBn(unknownCode)} এর কোনো পণ্য নেই।</p>
          {shopMode === "live" ? (
            <Link
              href={`/products/?barcode=${encodeURIComponent(unknownCode)}`}
              className="flex h-12 items-center justify-center rounded-xl bg-orange-500 font-bold text-white"
            >
              + এই বারকোড দিয়ে নতুন পণ্য যোগ করুন
            </Link>
          ) : (
            <p className="text-sm">নমুনা মোডে নতুন পণ্য যোগ করা যায় না।</p>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
          {error}
        </p>
      )}
      {list.length === 0 ? (
        <p className="py-10 text-center text-gray-500">কোনো পণ্য পাওয়া যায়নি।</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3">
          {list.map((p) => {
            const inCart = cart[p.id]?.qty ?? 0;
            const out = p.stock <= 0;
            return (
              <li key={p.id}>
                <button
                  onClick={() => add(p.id)}
                  disabled={out}
                  className={`relative flex h-full w-full flex-col items-center rounded-2xl bg-white p-3 text-center shadow-sm ${
                    out ? "opacity-50" : ""
                  }`}
                >
                  {inCart > 0 && (
                    <span className="absolute right-2 top-2 rounded-full bg-blue-600 px-2.5 py-0.5 font-bold text-white">
                      {formatNum(inCart)}
                    </span>
                  )}
                  {p.photoPath && photoUrls[p.photoPath] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={photoUrls[p.photoPath]} alt={p.name} className="h-20 w-20 rounded-xl object-cover" />
                  ) : (
                    <span className="text-5xl">{p.emoji}</span>
                  )}
                  <span className="mt-1 font-bold leading-tight">{p.name}</span>
                  <span className="text-blue-700">{formatTaka(p.price)}</span>
                  <span className={`text-sm ${out ? "font-bold text-red-600" : "text-gray-500"}`}>
                    {out ? "স্টক শেষ" : `স্টক ${formatNum(p.stock)} ${p.unit}`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {itemCount > 0 && (
        <div className="fixed inset-x-0 bottom-[4.5rem] z-10 mx-auto max-w-2xl px-4">
          <button
            onClick={() => setStep("pay")}
            className="flex h-16 w-full items-center justify-between rounded-2xl bg-blue-600 px-5 text-xl font-bold text-white shadow-lg"
          >
            <span>{formatNum(itemCount)} টি পণ্য</span>
            <span>{formatTaka(grossTotal)} →</span>
          </button>
        </div>
      )}
    </div>
  );
}
