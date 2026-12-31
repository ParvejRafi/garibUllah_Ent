"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ComingSoon } from "@/components/ComingSoon";
import { PrintIcon } from "@/components/Icons";
import { PrintHeader } from "@/components/PrintHeader";
import { formatNum, formatTaka } from "@/lib/bn";
import { addDays, bnDate, bnTime, bnWeekday } from "@/lib/dates";
import * as db from "@/lib/db";
import { useShop } from "@/lib/store";
import { bengaliError } from "@/lib/supabase";
import type { DayNumbers, DayPayment, SaleRecord } from "@/lib/types";

export default function DayPage() {
  const { mode } = useShop();
  if (mode === "demo") return <ComingSoon title="দিনের হিসাব" stage="আসল ডাটাবেস যুক্ত থাকলে" />;
  return (
    <Suspense fallback={<p className="py-10 text-center text-gray-500">লোড হচ্ছে...</p>}>
      <DayReport />
    </Suspense>
  );
}

interface Data {
  numbers: DayNumbers;
  sales: SaleRecord[];
  payments: DayPayment[];
}

function Row({ label, value, strong, tone = "" }: { label: string; value: string; strong?: boolean; tone?: string }) {
  return (
    <div className={`flex justify-between gap-3 py-2 ${strong ? "text-lg font-bold" : ""} ${tone}`}>
      <span>{label}</span>
      <span className="text-right tabular-nums">{value}</span>
    </div>
  );
}

function DayReport() {
  const { today } = useShop();
  const router = useRouter();
  const asked = useSearchParams().get("date") ?? "";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(asked) && asked <= today ? asked : today;
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setData(null);
    setError("");
    Promise.all([db.periodSummary(date, date), db.listSalesOn(date), db.listPaymentsOn(date)])
      .then(([n, sales, payments]) => {
        if (!cancelled) setData({ numbers: n[0], sales: [...sales].reverse(), payments });
      })
      .catch((e) => !cancelled && setError(bengaliError(e)));
    return () => {
      cancelled = true;
    };
  }, [date, reload]);

  const go = (d: string) => router.push(`/day/?date=${d}`);
  const n = data?.numbers;
  const bills = (data?.sales ?? []).filter((s) => s.kind !== "opening");
  const active = bills.filter((s) => s.status === "active");
  const cancelled = bills.filter((s) => s.status === "cancelled");
  const sumOf = (list: SaleRecord[], f: (s: SaleRecord) => number) => list.reduce((a, s) => a + f(s), 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between print:hidden">
        <Link href="/reports" className="text-lg text-blue-700">
          ← রিপোর্ট
        </Link>
      </div>

      <PrintHeader title="দৈনিক বিক্রির হিসাব" />

      <div className="space-y-2 print:hidden">
        <h1 className="text-2xl font-bold">দিনের হিসাব</h1>
        <div className="grid grid-cols-[3rem_1fr_3rem] gap-2">
          <button onClick={() => go(addDays(date, -1))} className="h-12 rounded-xl bg-white text-2xl font-bold shadow-sm" aria-label="আগের দিন">
            ‹
          </button>
          <input
            type="date"
            value={date}
            max={today}
            onChange={(e) => e.target.value && go(e.target.value)}
            className="h-12 w-full rounded-xl border-2 border-blue-200 bg-white px-3 text-lg"
            aria-label="তারিখ বেছে নিন"
          />
          <button
            onClick={() => go(addDays(date, 1))}
            disabled={date >= today}
            className="h-12 rounded-xl bg-white text-2xl font-bold shadow-sm disabled:opacity-30"
            aria-label="পরের দিন"
          >
            ›
          </button>
        </div>
      </div>

      <div className="text-center">
        <div className="text-xl font-bold">{bnDate(date)}</div>
        <div className="text-slate-500">
          {bnWeekday(date)}
          {date === today && " · আজ"}
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
          {error}
        </p>
      )}
      {!data && !error && <p className="py-10 text-center text-slate-500">লোড হচ্ছে...</p>}

      {n && data && (
        <>
          <section className="rounded-2xl bg-white p-4 shadow-sm print:border print:shadow-none">
            <h2 className="mb-1 font-bold text-slate-500">সারসংক্ষেপ</h2>
            <div className="divide-y divide-slate-100">
              <Row label="মোট বিক্রি" value={formatTaka(n.sales)} strong />
              <Row label="বিক্রির সময় নগদ পেয়েছি" value={formatTaka(n.cashAtSale)} />
              <Row label="বাকিতে দিয়েছি" value={formatTaka(n.bakiGiven)} tone="text-red-700" />
              <Row label="আগের বাকি আদায়" value={formatTaka(n.collected)} tone="text-emerald-700" />
              {n.returnsValue > 0 && <Row label="ফেরত এসেছে (মাল)" value={formatTaka(n.returnsValue)} />}
              {n.refunded > 0 && <Row label="ফেরতের টাকা গ্রাহককে দিয়েছি" value={`−${formatTaka(n.refunded)}`} />}
              <Row label="আজ মোট নগদ এসেছে" value={formatTaka(n.cashReceived)} strong tone="text-emerald-800" />
              <Row label="মোট লাভ*" value={formatTaka(n.profit)} strong tone="text-blue-800" />
              <Row label="বিল সংখ্যা" value={`${formatNum(n.bills)} টি`} />
            </div>
            {n.noCostSales > 0 && (
              <p className="mt-2 rounded-xl bg-yellow-50 p-2 text-sm text-yellow-900">
                ⚡ দ্রুত বিক্রির {formatTaka(n.noCostSales)} এর কেনা দাম লেখা হয়নি, তাই এর লাভ উপরে ধরা নেই।
              </p>
            )}
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-bold">বিক্রির বিল ({formatNum(active.length)})</h2>
            {active.length === 0 ? (
              <p className="rounded-xl bg-white p-4 text-center text-slate-500 shadow-sm">এই দিনে কোনো বিক্রি নেই।</p>
            ) : (
              <div className="overflow-hidden rounded-2xl bg-white shadow-sm print:border print:shadow-none">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="p-2 text-left">#</th>
                      <th className="p-2 text-left">বিবরণ</th>
                      <th className="p-2 text-right">মোট</th>
                      <th className="p-2 text-right">নগদ</th>
                      <th className="p-2 text-right">বাকি</th>
                    </tr>
                  </thead>
                  <tbody>
                    {active.map((s, i) => (
                      <tr key={s.id} className="border-t border-slate-100 align-top">
                        <td className="p-2 text-slate-400">{formatNum(i + 1)}</td>
                        <td className="p-2">
                          <div className="font-medium">
                            {s.kind === "quick" ? "⚡ " : ""}
                            {s.kind === "quick"
                              ? s.note || "দ্রুত বিক্রি"
                              : s.lines.map((l) => `${l.name} ×${formatNum(l.qty)}`).join(", ")}
                          </div>
                          <div className="text-xs text-slate-500">
                            {bnTime(s.createdAt)} · {s.customerName ?? "নগদ গ্রাহক"}
                            {s.discount > 0 && ` · ছাড় ${formatTaka(s.discount)}`}
                            {s.returnedTotal > 0 && ` · পরে ফেরত ${formatTaka(s.returnedTotal)}`}
                          </div>
                        </td>
                        <td className="p-2 text-right font-bold tabular-nums">{formatTaka(s.total)}</td>
                        <td className="p-2 text-right tabular-nums">{formatTaka(s.paidAtSale)}</td>
                        <td className="p-2 text-right tabular-nums text-red-700">
                          {s.total - s.paidAtSale > 0 ? formatTaka(s.total - s.paidAtSale) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-bold">
                    <tr>
                      <td className="p-2" colSpan={2}>
                        মোট
                      </td>
                      <td className="p-2 text-right tabular-nums">{formatTaka(sumOf(active, (s) => s.total))}</td>
                      <td className="p-2 text-right tabular-nums">{formatTaka(sumOf(active, (s) => s.paidAtSale))}</td>
                      <td className="p-2 text-right tabular-nums text-red-700">
                        {formatTaka(sumOf(active, (s) => s.total - s.paidAtSale))}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
            {n.returnsValue > 0 && (
              <p className="text-sm text-slate-500">
                বিলগুলোর মোট থেকে আজকের ফেরত ({formatTaka(n.returnsValue)}) বাদ দিলে উপরের মোট বিক্রি হয়।
              </p>
            )}
          </section>

          {data.payments.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-lg font-bold">বাকি আদায় ({formatNum(data.payments.length)})</h2>
              <div className="overflow-hidden rounded-2xl bg-white shadow-sm print:border print:shadow-none">
                <table className="w-full text-sm">
                  <tbody>
                    {data.payments.map((p) => (
                      <tr key={p.id} className="border-t border-slate-100 first:border-0">
                        <td className="p-2">
                          <div className="font-medium">{p.customerName}</div>
                          <div className="text-xs text-slate-500">
                            {bnTime(p.createdAt)}
                            {p.note && ` · ${p.note}`}
                          </div>
                        </td>
                        <td className="p-2 text-right font-bold tabular-nums text-emerald-700">{formatTaka(p.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-bold">
                    <tr>
                      <td className="p-2">মোট আদায়</td>
                      <td className="p-2 text-right tabular-nums text-emerald-700">{formatTaka(n.collected)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}

          {cancelled.length > 0 && (
            <section className="space-y-1 text-sm text-slate-500">
              <h2 className="font-bold">বাতিল করা বিল ({formatNum(cancelled.length)}) — হিসাবে ধরা হয়নি</h2>
              {cancelled.map((s) => (
                <div key={s.id} className="flex justify-between">
                  <span>
                    {bnTime(s.createdAt)} · {s.customerName ?? "নগদ গ্রাহক"}
                    {s.cancelReason && ` · ${s.cancelReason}`}
                  </span>
                  <span className="line-through">{formatTaka(s.total)}</span>
                </div>
              ))}
            </section>
          )}

          {date === today && active.length > 0 && (
            <ClearToday count={active.length} total={sumOf(active, (s) => s.total)} onDone={() => setReload((r) => r + 1)} />
          )}

          <p className="text-xs leading-relaxed text-slate-500">
            * লাভ মানে বিক্রির দাম থেকে মালের কেনা দাম বাদ দিলে যা থাকে। দোকান ভাড়া, কর্মচারীর বেতন, বিদ্যুৎ বিল এখানে ধরা নেই।
            বাকিতে বিক্রি করলেও বিক্রি আর লাভ এই দিনেই ধরা হয়।
          </p>

          <div className="hidden pt-10 print:flex print:justify-end">
            <div className="w-48 border-t border-slate-800 pt-1 text-center text-sm">স্বাক্ষর</div>
          </div>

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

// "Start today again": cancels every sale made today after a clear warning.
function ClearToday({ count, total, onDone }: { count: number; total: number; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");

  async function run() {
    setBusy(true);
    setError("");
    try {
      const r = await db.cancelTodaySales("আজকের সব বিক্রি মুছে নতুন করে শুরু");
      setResult(
        `${formatNum(r.cancelled)}টি বিল বাতিল হয়েছে।` +
          (r.skipped > 0
            ? ` ${formatNum(r.skipped)}টি বিল বাতিল করা যায়নি, কারণ সেগুলোতে মাল ফেরত বা বাকি আদায় হয়েছে। সেগুলো "বিক্রির খাতা" থেকে দেখুন।`
            : ""),
      );
      setOpen(false);
      onDone();
    } catch (e) {
      setError(bengaliError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-2 print:hidden">
      {result && <p className="rounded-xl bg-emerald-50 p-3 font-medium text-emerald-900">{result}</p>}
      {!open ? (
        <button
          onClick={() => {
            setOpen(true);
            setResult("");
          }}
          className="h-12 w-full rounded-2xl border-2 border-red-200 bg-white font-bold text-red-700"
        >
          🗑️ আজকের সব বিক্রি মুছে নতুন করে শুরু
        </button>
      ) : (
        <div className="space-y-3 rounded-2xl border-2 border-red-300 bg-red-50 p-4">
          <p className="text-lg font-bold text-red-800">সাবধান! আজকের সব বিক্রি বাতিল হবে</p>
          <ul className="list-disc space-y-1 pl-5 text-red-900">
            <li>
              আজকের {formatNum(count)}টি বিল ({formatTaka(total)}) বাতিল হবে। আজকের বিক্রি, লাভ, নগদ আর বাকি ০ হয়ে যাবে।
            </li>
            <li>বিক্রি করা মাল আবার স্টকে ফিরে আসবে। গ্রাহকের বাকি থেকেও এই বিলগুলো মুছে যাবে।</li>
            <li>বিলগুলো খাতায় &quot;বাতিল&quot; হিসেবে দেখা যাবে, কিন্তু আর ফিরিয়ে আনা যাবে না।</li>
            <li>আজকের বাকি আদায়, মাল কেনা আর পুরনো দিনের হিসাব যেমন আছে তেমনই থাকবে।</li>
          </ul>
          {error && (
            <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
              {error}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setOpen(false)} disabled={busy} className="h-12 rounded-xl bg-white font-bold text-slate-700 shadow-sm">
              না, থাক
            </button>
            <button onClick={run} disabled={busy} className="h-12 rounded-xl bg-red-600 font-bold text-white disabled:opacity-60">
              {busy ? "মুছছে..." : "হ্যাঁ, সব মুছুন"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
