"use client";

import { useRef, useState } from "react";
import { formatTaka, parseTakaToPoisha } from "@/lib/bn";
import * as db from "@/lib/db";
import { useShop } from "@/lib/store";
import { bengaliError } from "@/lib/supabase";
import { Calculator } from "./Calculator";
import { CustomerPicker } from "./CustomerPicker";
import { CalcIcon } from "./Icons";

type PayMode = "cash" | "part" | "baki";

const inputCls =
  "w-full rounded-xl border-2 border-blue-200 bg-white px-3 py-3 text-xl focus:border-blue-600 focus:outline-none";

/**
 * Quick sale for a busy moment: type only the total amount (no products).
 * Counts as a sale, cash and baki like any other sale, but does not change stock.
 */
export function QuickSale() {
  const { refresh } = useShop();
  const [amountText, setAmountText] = useState("");
  const [note, setNote] = useState("");
  const [mode, setMode] = useState<PayMode>("cash");
  const [paidText, setPaidText] = useState("");
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [showCost, setShowCost] = useState(false);
  const [costText, setCostText] = useState("");
  const [calcFor, setCalcFor] = useState<"amount" | "paid" | "cost" | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ total: number; due: number } | null>(null);
  const requestId = useRef(crypto.randomUUID()); // same id on retry = saved once
  const saving = useRef(false);

  const amount = parseTakaToPoisha(amountText);
  const total = amount ?? 0;
  const paid = mode === "cash" ? total : mode === "part" ? (parseTakaToPoisha(paidText) ?? 0) : 0;
  const due = Math.max(0, total - paid);

  async function submit() {
    if (saving.current) return; // ignore a second tap
    if (amount === null || amount <= 0) return setError("বিক্রির মোট টাকা লিখুন।");
    if (mode === "part") {
      const p = parseTakaToPoisha(paidText);
      if (p === null) return setError("এখন কত টাকা পেলেন তা লিখুন।");
      if (p >= amount) return setError("আংশিক হলে পাওয়া টাকা মোট টাকার কম হতে হবে।");
    }
    let cost: number | null = null;
    if (costText.trim()) {
      cost = parseTakaToPoisha(costText);
      if (cost === null) return setError("কেনা দাম ঠিক নেই।");
    }
    if (due > 0 && !customerId) return setError("বাকি থাকলে গ্রাহক বেছে নিন বা নতুন গ্রাহক যোগ করুন।");

    saving.current = true;
    setBusy(true);
    setError("");
    try {
      await db.recordQuickSale({
        requestId: requestId.current,
        customerId: due > 0 || customerId ? customerId : null,
        amount,
        paid,
        cost,
        note,
      });
      setDone({ total: amount, due });
      refresh().catch(() => {});
    } catch (e) {
      setError(bengaliError(e));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function reset() {
    requestId.current = crypto.randomUUID();
    setAmountText("");
    setNote("");
    setMode("cash");
    setPaidText("");
    setCustomerId(null);
    setCostText("");
    setShowCost(false);
    setError("");
    setDone(null);
  }

  if (done) {
    return (
      <div className="space-y-5 py-8 text-center">
        <div className="text-7xl">✅</div>
        <h2 className="text-3xl font-bold text-green-700">বিক্রি সেভ হয়েছে</h2>
        <p className="text-2xl">মোট {formatTaka(done.total)}</p>
        {done.due > 0 && <p className="text-xl text-red-600">বাকি {formatTaka(done.due)}</p>}
        <button onClick={reset} className="h-16 w-full rounded-2xl bg-blue-600 text-xl font-bold text-white">
          আরেকটা বিক্রি
        </button>
      </div>
    );
  }

  const calcStart = calcFor === "amount" ? amountText : calcFor === "paid" ? paidText : calcFor === "cost" ? costText : "";

  return (
    <div className="space-y-4">
      <label className="block">
        <span className="mb-1 block text-lg font-bold">মোট কত টাকার বিক্রি?</span>
        <div className="flex gap-2">
          <input
            inputMode="decimal"
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
            className={`${inputCls} text-3xl font-bold`}
            placeholder="৳ ০"
            autoFocus
          />
          <button
            type="button"
            onClick={() => setCalcFor("amount")}
            className="flex h-[3.75rem] w-16 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-800"
            aria-label="ক্যালকুলেটর দিয়ে হিসাব করুন"
          >
            <CalcIcon className="h-7 w-7" />
          </button>
        </div>
      </label>

      <label className="block">
        <span className="mb-1 block font-medium">কী বিক্রি করলেন? (না লিখলেও চলবে)</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="যেমন: ফ্যান ২টা, তার ৫ গজ" />
      </label>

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
            className={`h-14 rounded-xl text-xl font-bold ${mode === m ? "bg-emerald-600 text-white" : "bg-white text-gray-700 shadow-sm"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === "part" && (
        <label className="block">
          <span className="mb-1 block font-medium">এখন কত টাকা পেলেন?</span>
          <div className="flex gap-2">
            <input inputMode="decimal" value={paidText} onChange={(e) => setPaidText(e.target.value)} className={inputCls} placeholder="০" />
            <button
              type="button"
              onClick={() => setCalcFor("paid")}
              className="flex w-14 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-800"
              aria-label="ক্যালকুলেটর"
            >
              <CalcIcon className="h-6 w-6" />
            </button>
          </div>
        </label>
      )}

      {due > 0 && total > 0 && (
        <section className="space-y-3 rounded-2xl bg-orange-50 p-3">
          <div className="text-lg font-bold text-orange-800">বাকি থাকবে {formatTaka(due)}</div>
          <CustomerPicker customerId={customerId} onChange={setCustomerId} onError={setError} />
        </section>
      )}

      {!showCost ? (
        <button onClick={() => setShowCost(true)} className="text-blue-700 underline">
          + কেনা দাম লিখুন (লাভের হিসাবের জন্য, না লিখলেও চলবে)
        </button>
      ) : (
        <label className="block rounded-2xl bg-white p-3 shadow-sm">
          <span className="mb-1 block font-medium">এই মালগুলোর মোট কেনা দাম</span>
          <div className="flex gap-2">
            <input inputMode="decimal" value={costText} onChange={(e) => setCostText(e.target.value)} className={inputCls} placeholder="৳ ০" />
            <button
              type="button"
              onClick={() => setCalcFor("cost")}
              className="flex w-14 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-800"
              aria-label="ক্যালকুলেটর"
            >
              <CalcIcon className="h-6 w-6" />
            </button>
          </div>
          <span className="mt-1 block text-sm text-gray-500">না লিখলে এই বিক্রির লাভ হিসাবে ধরা হবে না, রিপোর্টে আলাদা দেখাবে।</span>
        </label>
      )}

      <p className="rounded-xl bg-yellow-50 p-3 text-sm text-yellow-900">
        ⚠️ এভাবে বিক্রি করলে স্টক থেকে মাল কমবে না। ভিড় কমলে স্টক ঠিক রাখতে চাইলে মাল কেনা পাতায় &quot;স্টক ঠিক করা&quot; দিয়ে কমিয়ে নিন।
      </p>

      {error && (
        <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
          {error}
        </p>
      )}

      <button
        onClick={submit}
        disabled={busy}
        className="h-16 w-full rounded-2xl bg-emerald-600 text-2xl font-bold text-white shadow disabled:opacity-60"
      >
        {busy ? "সেভ হচ্ছে..." : total > 0 ? `${formatTaka(total)} বিক্রি সেভ করুন` : "বিক্রি সেভ করুন"}
      </button>

      {calcFor && (
        <Calculator
          start={calcStart}
          onClose={() => setCalcFor(null)}
          onUse={(t) => {
            if (calcFor === "amount") setAmountText(t);
            else if (calcFor === "paid") setPaidText(t);
            else setCostText(t);
            setCalcFor(null);
          }}
        />
      )}
    </div>
  );
}
