"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { formatNum, formatTaka } from "@/lib/bn";
import { addDays, bnDate, bnDayMonth, bnWeekday } from "@/lib/dates";
import * as db from "@/lib/db";
import { rangeFor, sumDays, type Preset } from "@/lib/report";
import { useShop } from "@/lib/store";
import { bengaliError } from "@/lib/supabase";
import type { DayNumbers } from "@/lib/types";
import { PrintIcon } from "./Icons";
import { LineChart } from "./LineChart";
import { PrintHeader } from "./PrintHeader";

type Metric = "sales" | "profit" | "cashReceived";

const METRICS: [Metric, string, string][] = [
  ["sales", "বিক্রি", "#2563eb"],
  ["profit", "লাভ", "#059669"],
  ["cashReceived", "নগদ", "#7c3aed"],
];

const PRESETS: [Preset, string][] = [
  ["today", "আজ"],
  ["7", "৭ দিন"],
  ["30", "৩০ দিন"],
  ["month", "এই মাস"],
  ["lastMonth", "গত মাস"],
  ["custom", "তারিখ বেছে নিন"],
];

const inputCls = "w-full rounded-xl border-2 border-blue-200 bg-white px-3 py-2 text-lg focus:border-blue-600 focus:outline-none";

function Card({ label, value, tone, hint }: { label: string; value: string; tone: string; hint?: string }) {
  return (
    <div className={`rounded-2xl border-l-4 bg-white p-3 shadow-sm print:shadow-none print:border ${tone}`}>
      <div className="text-sm text-slate-500">{label}</div>
      <div className="text-xl font-bold text-slate-900">{value}</div>
      {hint && <div className="text-xs text-slate-400">{hint}</div>}
    </div>
  );
}

/** Totals, line graph and a day-by-day list for a chosen period. */
export function SalesOverview() {
  const { today } = useShop();
  const [preset, setPreset] = useState<Preset>("7");
  const [from, setFrom] = useState(addDays(today, -6));
  const [to, setTo] = useState(today);
  const [metric, setMetric] = useState<Metric>("sales");
  const [rows, setRows] = useState<DayNumbers[] | null>(null);
  const [error, setError] = useState("");

  const [a, b] = rangeFor(preset, today, from, to);
  const tooLong = (Date.parse(b) - Date.parse(a)) / 86_400_000 > 400;
  const valid = a <= b && b <= today && !tooLong;

  useEffect(() => {
    if (!valid) return;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRows(null);
    setError("");
    db.periodSummary(a, b)
      .then((r) => !cancelled && setRows(r))
      .catch((e) => !cancelled && setError(bengaliError(e)));
    return () => {
      cancelled = true;
    };
  }, [a, b, valid]);

  const t = useMemo(() => sumDays(rows ?? []), [rows]);
  const [, metricLabel, metricColor] = METRICS.find((m) => m[0] === metric)!;
  const periodName = PRESETS.find((p) => p[0] === preset)?.[1] ?? "";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 print:hidden">
        {PRESETS.map(([p, label]) => (
          <button
            key={p}
            onClick={() => setPreset(p)}
            className={`rounded-full px-4 py-2 font-medium ${preset === p ? "bg-emerald-600 text-white" : "bg-white shadow-sm"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {preset === "custom" && (
        <div className="grid grid-cols-2 gap-2 print:hidden">
          <label>
            <span className="text-sm">থেকে</span>
            <input type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
          </label>
          <label>
            <span className="text-sm">পর্যন্ত</span>
            <input type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} className={inputCls} />
          </label>
        </div>
      )}
      {b > today && <p className="rounded-xl bg-red-100 p-3 text-red-800">আজকের পরের তারিখ দেওয়া যাবে না।</p>}
      {a > b && <p className="rounded-xl bg-red-100 p-3 text-red-800">শুরুর তারিখ শেষ তারিখের আগে হতে হবে।</p>}
      {tooLong && <p className="rounded-xl bg-red-100 p-3 text-red-800">একবারে সর্বোচ্চ ৪০০ দিনের হিসাব দেখা যায়।</p>}

      <PrintHeader title={`বিক্রির হিসাব: ${periodName}`} />
      <p className="text-sm text-slate-500">
        {a === b ? `${bnDate(a)}, ${bnWeekday(a)}` : `${bnDate(a)} থেকে ${bnDate(b)} (${formatNum(t.days || 0)} দিন)`}
      </p>

      {error && (
        <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
          {error}
        </p>
      )}
      {rows === null && valid && !error && <p className="py-8 text-center text-slate-500">লোড হচ্ছে...</p>}

      {rows && (
        <>
          <section className="rounded-3xl bg-gradient-to-br from-blue-900 to-blue-600 p-5 text-white shadow-lg print:bg-none print:text-black print:shadow-none print:border">
            <div className="text-sm text-blue-100 print:text-slate-600">মোট বিক্রি</div>
            <div className="text-4xl font-bold">{formatTaka(t.sales)}</div>
            <div className="mt-1 text-sm text-blue-100 print:text-slate-600">
              {formatNum(t.bills)} টি বিল
              {t.days > 1 && ` · দিনে গড়ে ${formatTaka(t.averagePerDay)}`}
            </div>
          </section>

          <div className="grid grid-cols-2 gap-2">
            <Card label="নগদ পেয়েছি" value={formatTaka(t.cashReceived)} tone="border-emerald-500" hint="বিক্রি + বাকি আদায়" />
            <Card label="বাকিতে দিয়েছি" value={formatTaka(t.bakiGiven)} tone="border-red-500" />
            <Card label="বাকি আদায়" value={formatTaka(t.collected)} tone="border-orange-400" />
            <Card label="মোট লাভ*" value={formatTaka(t.profit)} tone="border-blue-500" />
            {t.returnsValue > 0 && <Card label="ফেরত এসেছে" value={formatTaka(t.returnsValue)} tone="border-slate-400" />}
            {t.best && t.days > 1 && (
              <Card label="সবচেয়ে বেশি বিক্রি" value={formatTaka(t.best.sales)} tone="border-slate-400" hint={`${bnDayMonth(t.best.day)}, ${bnWeekday(t.best.day)}`} />
            )}
          </div>
          {t.noCostSales > 0 && (
            <p className="rounded-xl bg-yellow-50 p-3 text-sm text-yellow-900">
              ⚡ দ্রুত বিক্রির {formatTaka(t.noCostSales)} এর কেনা দাম লেখা হয়নি, তাই এর লাভ উপরের লাভে ধরা নেই।
            </p>
          )}

          {rows.length >= 2 && (
            <section className="rounded-2xl bg-white p-3 shadow-sm print:shadow-none print:border">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="font-bold">প্রতিদিনের {metricLabel}</h2>
                <div className="flex gap-1 print:hidden">
                  {METRICS.map(([m, label]) => (
                    <button
                      key={m}
                      onClick={() => setMetric(m)}
                      aria-pressed={metric === m}
                      className={`rounded-full px-3 py-1 text-sm font-bold ${metric === m ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700"}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <LineChart points={rows.map((r) => ({ day: r.day, value: r[metric] }))} label={metricLabel} color={metricColor} />
              <p className="mt-1 text-xs text-slate-400 print:hidden">লাইনের উপর আঙুল রাখলে সেই দিনের টাকা দেখাবে।</p>
            </section>
          )}

          <section className="space-y-2">
            <h2 className="text-lg font-bold">দিন অনুযায়ী</h2>
            <p className="text-sm text-slate-500 print:hidden">কোনো দিনে চাপ দিলে সেই দিনের পুরো হিসাব (বিল) দেখাবে।</p>
            <div className="overflow-hidden rounded-2xl bg-white shadow-sm print:shadow-none print:border">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="p-2 text-left">তারিখ</th>
                    <th className="p-2 text-right">বিক্রি</th>
                    <th className="p-2 text-right">বাকি দিলাম</th>
                    <th className="p-2 text-right">নগদ</th>
                  </tr>
                </thead>
                <tbody>
                  {[...rows].reverse().map((r) => (
                    <tr key={r.day} className="border-t border-slate-100">
                      <td className="p-2">
                        <Link href={`/day/?date=${r.day}`} className="font-bold text-blue-700 print:text-black">
                          {bnDayMonth(r.day)}
                        </Link>
                        <span className="block text-xs text-slate-400">{bnWeekday(r.day)}</span>
                      </td>
                      <td className="p-2 text-right font-bold">{r.sales === 0 && r.bills === 0 ? "—" : formatTaka(r.sales)}</td>
                      <td className="p-2 text-right text-red-700">{r.bakiGiven ? formatTaka(r.bakiGiven) : "—"}</td>
                      <td className="p-2 text-right">{r.cashReceived ? formatTaka(r.cashReceived) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-bold">
                  <tr>
                    <td className="p-2">মোট</td>
                    <td className="p-2 text-right">{formatTaka(t.sales)}</td>
                    <td className="p-2 text-right text-red-700">{formatTaka(t.bakiGiven)}</td>
                    <td className="p-2 text-right">{formatTaka(t.cashReceived)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          <p className="text-xs leading-relaxed text-slate-500">
            * লাভ মানে বিক্রির দাম থেকে মালের কেনা দাম বাদ দিলে যা থাকে। দোকান ভাড়া, কর্মচারীর বেতন, বিদ্যুৎ বিল এখানে ধরা নেই।
            বাকিতে বিক্রি করলেও বিক্রি আর লাভ বিক্রির দিনেই ধরা হয়। বাতিল করা বিক্রি হিসাবে নেই।
          </p>

          <button
            onClick={() => window.print()}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-slate-800 text-lg font-bold text-white print:hidden"
          >
            <PrintIcon className="h-6 w-6" /> প্রিন্ট / PDF সেভ করুন
          </button>
        </>
      )}
    </div>
  );
}
