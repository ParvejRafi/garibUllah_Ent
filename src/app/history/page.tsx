"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ComingSoon } from "@/components/ComingSoon";
import { formatNum, formatTaka, parseNumber, toBn } from "@/lib/bn";
import * as db from "@/lib/db";
import { useShop } from "@/lib/store";
import { bengaliError } from "@/lib/supabase";
import type { SaleRecord } from "@/lib/types";

export default function HistoryPage() {
  const { mode } = useShop();
  if (mode === "demo") return <ComingSoon title="বিক্রির খাতা" stage="আসল ডাটাবেস যুক্ত থাকলে" />;
  return <History />;
}

function History() {
  const { refresh } = useShop();
  const [sales, setSales] = useState<SaleRecord[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setSales(await db.listSales(40));
      setError("");
    } catch (e) {
      setError(bengaliError(e));
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function changed(message: string) {
    setNotice(message);
    setOpenId(null);
    await load();
    refresh().catch(() => {});
  }

  return (
    <div className="space-y-3">
      <Link href="/" className="text-lg text-blue-700">
        ← হোম
      </Link>
      <h1 className="text-2xl font-bold">বিক্রির খাতা</h1>
      {notice && (
        <p role="status" className="rounded-xl bg-green-100 p-3 font-medium text-green-800">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
          {error}
        </p>
      )}
      {sales === null && !error && <p className="py-10 text-center text-gray-500">লোড হচ্ছে...</p>}
      {sales && sales.length === 0 && <p className="py-10 text-center text-gray-500">এখনো কোনো বিক্রি নেই।</p>}
      <ul className="space-y-2">
        {sales?.map((s) => (
          <li key={s.id} className="rounded-2xl bg-white p-3 shadow-sm">
            <button onClick={() => setOpenId(openId === s.id ? null : s.id)} className="flex w-full justify-between text-left">
              <span>
                <span className="block font-bold">
                  {toBn(s.occurredOn)} · {s.customerName ?? "নগদ গ্রাহক"}
                </span>
                <span className="text-sm text-gray-500">
                  {s.kind === "opening"
                    ? "পুরোনো খাতার বাকি"
                    : s.kind === "quick"
                      ? `⚡ দ্রুত বিক্রি${s.note ? ` · ${s.note}` : ""}`
                      : s.lines.map((l) => `${l.name} ×${formatNum(l.qty)}`).join(", ")}
                </span>
              </span>
              <span className="text-right">
                <span className={`block font-bold ${s.status === "cancelled" ? "text-gray-400 line-through" : ""}`}>
                  {formatTaka(s.total)}
                </span>
                {s.status === "cancelled" && <span className="text-sm font-bold text-red-600">বাতিল</span>}
                {s.status === "active" && s.due > 0 && (
                  <span className="text-sm font-bold text-red-600">বাকি {formatTaka(s.due)}</span>
                )}
                {s.status === "active" && s.returnedTotal > 0 && (
                  <span className="block text-sm text-orange-600">ফেরত আছে</span>
                )}
              </span>
            </button>
            {openId === s.id && <SaleDetail sale={s} onChanged={changed} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

function SaleDetail({ sale, onChanged }: { sale: SaleRecord; onChanged: (message: string) => Promise<void> }) {
  const [mode, setMode] = useState<"none" | "return" | "cancel">("none");
  const [qtys, setQtys] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const returnRequest = useRef(crypto.randomUUID()); // retry of the same return saves once

  const canChange = sale.status === "active";
  const canCancel = canChange && sale.returnedTotal === 0;

  async function doCancel() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await db.cancelSale(sale.id, reason);
      await onChanged("বিক্রি বাতিল হয়েছে ✓ স্টক ও হিসাব ঠিক করা হয়েছে।");
    } catch (e) {
      setError(bengaliError(e));
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function doReturn() {
    if (busyRef.current) return;
    const chosen: { saleLineId: string; qty: number }[] = [];
    for (const l of sale.lines) {
      const text = qtys[l.id];
      if (!text) continue;
      const q = parseNumber(text);
      if (q === null || q <= 0) return setError("ফেরতের পরিমাণ ঠিক নেই।");
      if (q > l.qty - l.returnedQty) {
        return setError(`"${l.name}" এর আর মাত্র ${formatNum(l.qty - l.returnedQty)} টি ফেরত নেওয়া যায়।`);
      }
      chosen.push({ saleLineId: l.id, qty: q });
    }
    if (chosen.length === 0) return setError("কোন পণ্য কতটা ফেরত এসেছে তা লিখুন।");
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await db.recordReturn({ requestId: returnRequest.current, saleId: sale.id, lines: chosen, note });
      await onChanged("ফেরত নেওয়া হয়েছে ✓ স্টক, লাভ ও বাকি ঠিক করা হয়েছে।");
    } catch (e) {
      setError(bengaliError(e));
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-3 border-t pt-3">
      {sale.kind === "quick" && (
        <p className="text-sm text-gray-600">
          ⚡ শুধু মোট টাকা দিয়ে বিক্রি (স্টক কমেনি)।
          {sale.quickCost !== null ? ` কেনা দাম ${formatTaka(sale.quickCost)}।` : " কেনা দাম লেখা হয়নি।"}
        </p>
      )}
      <ul className="space-y-1">
        {sale.lines.map((l) => (
          <li key={l.id} className="flex justify-between">
            <span>
              {l.name} × {formatNum(l.qty)}
              {l.returnedQty > 0 && <span className="text-orange-600"> (ফেরত {formatNum(l.returnedQty)})</span>}
            </span>
            <span>{formatTaka(l.unitPrice * l.qty)}</span>
          </li>
        ))}
      </ul>
      {sale.discount > 0 && <div className="flex justify-between text-green-700"><span>ছাড়</span><span>−{formatTaka(sale.discount)}</span></div>}
      <div className="flex justify-between font-bold">
        <span>মোট</span>
        <span>{formatTaka(sale.total)}</span>
      </div>
      <div className="text-sm text-gray-600">
        পাওয়া গেছে {formatTaka(sale.paid)}
        {sale.status === "active" && sale.due > 0 && ` · বাকি ${formatTaka(sale.due)}`}
        {sale.refunded > 0 && ` · ফেরত দেওয়া হয়েছে ${formatTaka(sale.refunded)}`}
      </div>
      {sale.status === "cancelled" && (
        <div className="text-sm text-red-600">বাতিল{sale.cancelReason ? ` — ${sale.cancelReason}` : ""}</div>
      )}

      {canChange && mode === "none" && (
        <div className="grid grid-cols-2 gap-2">
          {sale.kind === "sale" ? (
            <button onClick={() => setMode("return")} className="h-12 rounded-xl bg-orange-100 font-bold text-orange-800">
              ফেরত নিন
            </button>
          ) : (
            <span />
          )}
          <button
            onClick={() => setMode("cancel")}
            disabled={!canCancel}
            className="h-12 rounded-xl bg-red-100 font-bold text-red-700 disabled:opacity-40"
          >
            বিক্রি বাতিল
          </button>
          {!canCancel && (
            <p className="col-span-2 text-sm text-gray-500">এই বিক্রিতে ফেরত নেওয়া হয়েছে, তাই পুরো বাতিল করা যাবে না।</p>
          )}
          <p className="col-span-2 text-sm text-gray-500">
            যে বিক্রির বাকি কিছুটা আদায় হয়ে গেছে, সেটা বাতিল করা যাবে না।
          </p>
        </div>
      )}

      {mode === "return" && (
        <div className="space-y-2 rounded-xl bg-orange-50 p-3">
          <p className="font-bold">কোন পণ্য কতটা ফেরত এসেছে?</p>
          {sale.lines
            .filter((l) => l.qty - l.returnedQty > 0)
            .map((l) => (
              <label key={l.id} className="flex items-center justify-between gap-2">
                <span>
                  {l.name} <span className="text-sm text-gray-500">(সর্বোচ্চ {formatNum(l.qty - l.returnedQty)})</span>
                </span>
                <input
                  inputMode="decimal"
                  value={qtys[l.id] ?? ""}
                  onChange={(e) => setQtys({ ...qtys, [l.id]: e.target.value })}
                  placeholder="০"
                  className="w-20 rounded-xl border-2 border-orange-200 bg-white px-2 py-2 text-center text-xl"
                />
              </label>
            ))}
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="কারণ (না লিখলেও চলবে)"
            className="w-full rounded-xl border-2 border-orange-200 bg-white px-3 py-2 text-lg"
          />
          <p className="text-sm text-orange-900">
            ফেরতের টাকা আগে বাকি থেকে বাদ যাবে। বাকি না থাকলে বাকিটা গ্রাহককে ফেরত দিতে হবে।
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setMode("none")} className="h-12 rounded-xl bg-white font-bold">
              না
            </button>
            <button onClick={doReturn} disabled={busy} className="h-12 rounded-xl bg-orange-600 font-bold text-white disabled:opacity-60">
              {busy ? "অপেক্ষা করুন..." : "ফেরত নিশ্চিত করুন"}
            </button>
          </div>
        </div>
      )}

      {mode === "cancel" && (
        <div className="space-y-2 rounded-xl bg-red-50 p-3">
          <p className="font-bold text-red-800">
            পুরো বিক্রিটি বাতিল হবে। মাল স্টকে ফিরবে, লাভ ও বাকি থেকে এটি বাদ যাবে। এটা পরে ফেরানো যাবে না। নিশ্চিত?
          </p>
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="কারণ (না লিখলেও চলবে)"
            className="w-full rounded-xl border-2 border-red-200 bg-white px-3 py-2 text-lg"
          />
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setMode("none")} className="h-12 rounded-xl bg-white font-bold">
              না, থাক
            </button>
            <button onClick={doCancel} disabled={busy} className="h-12 rounded-xl bg-red-600 font-bold text-white disabled:opacity-60">
              {busy ? "অপেক্ষা করুন..." : "হ্যাঁ, বাতিল করুন"}
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
          {error}
        </p>
      )}
    </div>
  );
}
