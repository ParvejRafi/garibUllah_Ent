"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ComingSoon } from "@/components/ComingSoon";
import { formatNum, formatTaka, toBn } from "@/lib/bn";
import { bnDayMonth } from "@/lib/dates";
import * as db from "@/lib/db";
import { useShop } from "@/lib/store";
import { bengaliError } from "@/lib/supabase";
import type { SupplierBalance } from "@/lib/types";

const inputCls =
  "w-full rounded-xl border-2 border-blue-200 bg-white px-3 py-3 text-lg focus:border-blue-600 focus:outline-none";

export default function DealersPage() {
  const { mode } = useShop();
  if (mode === "demo") return <ComingSoon title="ডিলারের খাতা" stage="আসল ডাটাবেস যুক্ত থাকলে" />;
  return <Dealers />;
}

function Dealers() {
  const { refresh } = useShop();
  const [rows, setRows] = useState<SupplierBalance[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const load = useCallback(async () => {
    try {
      setRows(await db.listSupplierBalances());
    } catch (e) {
      setError(bengaliError(e));
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function add() {
    if (busyRef.current) return;
    if (!name.trim()) {
      setError("ডিলারের নাম লিখুন।");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await db.createSupplier(name.trim(), phone.trim(), address.trim());
      setName("");
      setPhone("");
      setAddress("");
      setAdding(false);
      await Promise.all([load(), refresh()]);
    } catch (e) {
      setError(bengaliError(e));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (rows ?? []).filter((r) => !q || r.name.toLowerCase().includes(q) || (r.phone ?? "").includes(q));
    // Dealers I owe the most first, then the rest by name.
    return [...list].sort((a, b) => b.due - a.due || a.name.localeCompare(b.name));
  }, [rows, query]);

  const totalDue = (rows ?? []).reduce((a, r) => a + Math.max(0, r.due), 0);

  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">ডিলারের খাতা</h1>
      <p className="text-slate-600">কোন ডিলার কী মাল দিল, তাকে কত টাকা দিলেন, আর কত দেনা আছে।</p>

      <div className="rounded-2xl bg-orange-50 p-4 text-orange-900">
        <div className="text-sm">সব ডিলারকে মোট দিতে হবে</div>
        <div className="text-3xl font-bold">{formatTaka(totalDue)}</div>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
          {error}
        </p>
      )}

      {!adding ? (
        <button onClick={() => setAdding(true)} className="h-14 w-full rounded-2xl bg-blue-600 text-lg font-bold text-white">
          + নতুন ডিলার যোগ করুন
        </button>
      ) : (
        <section className="space-y-2 rounded-2xl bg-white p-4 shadow-sm">
          <p className="font-bold">নতুন ডিলার</p>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="নাম (যেমন: রহমান ট্রেডার্স)" className={inputCls} />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="মোবাইল নম্বর" inputMode="tel" className={inputCls} />
          <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="ঠিকানা (না দিলেও চলবে)" className={inputCls} />
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setAdding(false)} className="h-12 rounded-xl bg-slate-100 font-bold">
              বাদ দিন
            </button>
            <button onClick={add} disabled={busy} className="h-12 rounded-xl bg-emerald-600 font-bold text-white disabled:opacity-60">
              {busy ? "সেভ হচ্ছে..." : "সেভ করুন"}
            </button>
          </div>
        </section>
      )}

      {(rows?.length ?? 0) > 5 && (
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ডিলার খুঁজুন..." className={inputCls} />
      )}

      {rows === null && !error && <p className="py-6 text-center text-slate-500">লোড হচ্ছে...</p>}
      {rows && rows.length === 0 && (
        <p className="rounded-xl bg-white p-4 text-center text-slate-500 shadow-sm">
          এখনো কোনো ডিলার নেই। উপরের বোতাম দিয়ে প্রথম ডিলার যোগ করুন।
        </p>
      )}

      <ul className="space-y-2">
        {shown.map((r) => (
          <li key={r.supplierId}>
            <Link href={`/dealer/?id=${r.supplierId}`} className="flex items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm">
              <span className="min-w-0">
                <span className="block truncate text-lg font-bold">{r.name}</span>
                <span className="block text-sm text-slate-500">
                  {r.phone ? toBn(r.phone) : "নম্বর নেই"}
                  {r.purchasesCount > 0 && ` · ${formatNum(r.purchasesCount)} বার মাল`}
                  {r.lastPurchaseOn && ` · শেষ মাল ${bnDayMonth(r.lastPurchaseOn)}`}
                </span>
              </span>
              <span className="shrink-0 text-right">
                {r.due > 0 ? (
                  <>
                    <span className="block text-xs text-slate-500">দিতে হবে</span>
                    <span className="block text-lg font-bold text-orange-700">{formatTaka(r.due)}</span>
                  </>
                ) : r.due < 0 ? (
                  <>
                    <span className="block text-xs text-slate-500">অগ্রিম দেওয়া</span>
                    <span className="block text-lg font-bold text-blue-700">{formatTaka(-r.due)}</span>
                  </>
                ) : (
                  <span className="font-bold text-emerald-700">দেনা নেই ✓</span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
