"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ComingSoon } from "@/components/ComingSoon";
import { allocateToOldest } from "@/lib/baki";
import { formatNum, formatTaka, parseTakaToPoisha, toBn } from "@/lib/bn";
import * as db from "@/lib/db";
import { useShop } from "@/lib/store";
import { bengaliError } from "@/lib/supabase";
import type { DueRow, SaleRecord } from "@/lib/types";

const inputCls =
  "w-full rounded-xl border-2 border-blue-200 bg-white px-3 py-3 text-xl focus:border-blue-600 focus:outline-none";

export default function CollectPage() {
  const { mode } = useShop();
  if (mode === "demo") return <ComingSoon title="বাকি আদায়" stage="আসল ডাটাবেস যুক্ত থাকলে" />;
  return (
    <Suspense fallback={<p className="py-10 text-center text-gray-500">লোড হচ্ছে...</p>}>
      <Collect />
    </Suspense>
  );
}

function Collect() {
  const presetId = useSearchParams().get("customer") ?? "";
  const { today, refresh } = useShop();
  const [rows, setRows] = useState<DueRow[] | null>(null);
  const [chosenId, setChosenId] = useState(presetId);
  const [query, setQuery] = useState("");
  const [bills, setBills] = useState<SaleRecord[]>([]);
  const [amountText, setAmountText] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const requestId = useRef(crypto.randomUUID()); // same id on retry = taken only once

  const loadRows = useCallback(async () => {
    try {
      setRows((await db.listCustomerDues(today)).filter((r) => r.totalDue > 0));
    } catch (e) {
      setError(bengaliError(e));
    }
  }, [today]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadRows();
  }, [loadRows]);

  useEffect(() => {
    if (!chosenId) return;
    let cancelled = false;
    db.listSales(200, chosenId)
      .then((s) => !cancelled && setBills(s))
      .catch((e) => !cancelled && setError(bengaliError(e)));
    return () => {
      cancelled = true;
    };
  }, [chosenId]);

  const chosen = rows?.find((r) => r.customerId === chosenId) ?? null;
  const amount = parseTakaToPoisha(amountText);

  const preview = useMemo(() => {
    if (!amount || amount <= 0) return [];
    const open = bills
      .filter((b) => b.status === "active" && b.due > 0)
      .map((b) => ({ id: b.id, date: b.occurredOn, due: b.due }));
    return allocateToOldest(open, amount).map((a) => ({ ...a, bill: bills.find((b) => b.id === a.id)! }));
  }, [bills, amount]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (rows ?? []).filter((r) => !q || r.name.toLowerCase().includes(q) || r.phone.includes(q));
  }, [rows, query]);

  async function save() {
    if (busyRef.current || !chosen) return;
    setSuccess("");
    if (!amount) return setError("কত টাকা পেলেন তা লিখুন।");
    if (amount > chosen.totalDue) {
      return setError(`এই গ্রাহকের মোট বাকি ${formatTaka(chosen.totalDue)}। এর বেশি নেওয়া যাবে না।`);
    }
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await db.recordPayment({ requestId: requestId.current, customerId: chosen.customerId, amount, note });
      const left = chosen.totalDue - amount;
      setSuccess(
        `${chosen.name} এর ${formatTaka(amount)} জমা হয়েছে ✓ ${left > 0 ? `আর বাকি ${formatTaka(left)}` : "এখন আর কোনো বাকি নেই।"}`,
      );
      setChosenId("");
      setAmountText("");
      setNote("");
      setBills([]);
      requestId.current = crypto.randomUUID();
      await loadRows();
      refresh().catch(() => {});
    } catch (e) {
      setError(bengaliError(e));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <Link href="/baki" className="text-lg text-blue-700">
        ← বাকি খাতা
      </Link>
      <h1 className="text-2xl font-bold">বাকি আদায়</h1>

      {success && (
        <p role="status" className="rounded-xl bg-green-100 p-3 font-medium text-green-800">
          {success}
        </p>
      )}

      {!chosen ? (
        <section className="space-y-2">
          <input value={query} onChange={(e) => setQuery(e.target.value)} className={inputCls} placeholder="🔍 গ্রাহকের নাম বা ফোন" />
          {rows === null && !error && <p className="py-6 text-center text-gray-500">লোড হচ্ছে...</p>}
          {rows !== null && matches.length === 0 && (
            <p className="py-6 text-center text-gray-500">
              {rows.length === 0 ? "কারো কাছে কোনো বাকি নেই।" : "কোনো গ্রাহক পাওয়া যায়নি।"}
            </p>
          )}
          <ul className="space-y-2">
            {matches.map((r) => (
              <li key={r.customerId}>
                <button
                  onClick={() => {
                    setChosenId(r.customerId);
                    setError("");
                    setSuccess("");
                  }}
                  className="flex w-full items-center justify-between rounded-2xl bg-white p-4 text-left shadow-sm"
                >
                  <span>
                    <span className="block text-lg font-bold">{r.name}</span>
                    {r.phone && <span className="text-sm text-gray-500">{toBn(r.phone)}</span>}
                  </span>
                  <span className="text-xl font-bold text-red-700">{formatTaka(r.totalDue)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section className="space-y-3">
          <div className="flex items-center justify-between rounded-2xl bg-blue-50 p-3">
            <div>
              <div className="font-bold">{chosen.name}</div>
              <div className="text-sm text-gray-600">
                মোট বাকি {formatTaka(chosen.totalDue)}
                {chosen.daysUnpaid !== null && ` · ${formatNum(chosen.daysUnpaid)} দিনের পুরোনো`}
              </div>
            </div>
            <button onClick={() => setChosenId("")} className="text-blue-700 underline">
              বদলান
            </button>
          </div>

          <label className="block">
            <span className="mb-1 block font-medium">কত টাকা পেলেন? (৳)</span>
            <input inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} className={inputCls} />
          </label>
          <button
            onClick={() => setAmountText(toBn(chosen.totalDue / 100))}
            className="h-12 w-full rounded-xl bg-white font-bold text-blue-700 shadow-sm"
          >
            সব বাকি ({formatTaka(chosen.totalDue)})
          </button>

          {preview.length > 0 && (
            <div className="space-y-1 rounded-2xl bg-green-50 p-3">
              <div className="font-bold text-green-900">টাকাটা এভাবে বাদ যাবে (পুরোনো আগে):</div>
              {preview.map((p) => (
                <div key={p.id} className="flex justify-between text-green-900">
                  <span>
                    {toBn(p.bill.occurredOn)} · {p.bill.kind === "opening" ? "পুরোনো খাতা" : "বিক্রি"}
                  </span>
                  <span className="font-bold">{formatTaka(p.amount)}</span>
                </div>
              ))}
            </div>
          )}

          <input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="নোট (না লিখলেও চলবে)" />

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
            {busy ? "সেভ হচ্ছে..." : "টাকা জমা করুন"}
          </button>
        </section>
      )}

      {!chosen && error && (
        <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
          {error}
        </p>
      )}
    </div>
  );
}
