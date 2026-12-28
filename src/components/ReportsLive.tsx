"use client";

import { useEffect, useMemo, useState } from "react";
import { formatNum, formatTaka, toBn } from "@/lib/bn";
import { addDays } from "@/lib/dates";
import * as db from "@/lib/db";
import type { ProductReportRow, RunningOutRow, SlowRow } from "@/lib/db";
import { exportTable, type Cell } from "@/lib/sheet";
import { useShop } from "@/lib/store";
import { bengaliError } from "@/lib/supabase";

type Tab = "best" | "profit" | "slow" | "soon" | "export";
type Preset = "today" | "7" | "30" | "month" | "custom";
type Metric = "qty" | "amount" | "profit";

const tabs: [Tab, string][] = [
  ["best", "বেস্ট সেলার"],
  ["profit", "পণ্যের লাভ"],
  ["slow", "ধীরে বিক্রি"],
  ["soon", "শেষ হয়ে আসছে"],
  ["export", "এক্সপোর্ট"],
];

const inputCls = "w-full rounded-xl border-2 border-blue-200 bg-white px-3 py-2 text-lg focus:border-blue-600 focus:outline-none";

function Err({ text }: { text: string }) {
  return text ? (
    <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
      {text}
    </p>
  ) : null;
}

export function ReportsLive() {
  const { today } = useShop();
  const [tab, setTab] = useState<Tab>("best");

  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">রিপোর্ট</h1>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {tabs.map(([t, label]) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`shrink-0 rounded-full px-4 py-2 font-bold ${tab === t ? "bg-blue-600 text-white" : "bg-white text-gray-700 shadow-sm"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {(tab === "best" || tab === "profit") && <SalesReport today={today} mode={tab} />}
      {tab === "slow" && <SlowReport today={today} />}
      {tab === "soon" && <SoonReport today={today} />}
      {tab === "export" && <ExportTab />}
    </div>
  );
}

// ------------------------------------------------------------ best sellers / profit

function rangeFor(preset: Preset, today: string, from: string, to: string): [string, string] {
  if (preset === "today") return [today, today];
  if (preset === "7") return [addDays(today, -6), today];
  if (preset === "30") return [addDays(today, -29), today];
  if (preset === "month") return [today.slice(0, 8) + "01", today];
  return [from, to];
}

function SalesReport({ today, mode }: { today: string; mode: "best" | "profit" }) {
  const [preset, setPreset] = useState<Preset>("30");
  const [from, setFrom] = useState(addDays(today, -29));
  const [to, setTo] = useState(today);
  const [metric, setMetric] = useState<Metric>("qty");
  const [rows, setRows] = useState<ProductReportRow[] | null>(null);
  const [error, setError] = useState("");

  const [a, b] = rangeFor(preset, today, from, to);
  const valid = a <= b;

  useEffect(() => {
    if (!valid) return;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRows(null);
    db.productReport(a, b)
      .then((r) => {
        if (!cancelled) {
          setRows(r);
          setError("");
        }
      })
      .catch((e) => !cancelled && setError(bengaliError(e)));
    return () => {
      cancelled = true;
    };
  }, [a, b, valid]);

  const best = useMemo(() => {
    const key = metric === "qty" ? "qtySold" : metric === "amount" ? "salesAmount" : "profit";
    return [...(rows ?? [])].filter((r) => r.qtySold > 0).sort((x, y) => y[key] - x[key]).slice(0, 30);
  }, [rows, metric]);

  const profitRows = useMemo(() => [...(rows ?? [])].sort((x, y) => y.profit - x.profit), [rows]);
  const totals = useMemo(
    () =>
      (rows ?? []).reduce(
        (t, r) => ({ amount: t.amount + r.salesAmount, cost: t.cost + r.costOfSold, profit: t.profit + r.profit }),
        { amount: 0, cost: 0, profit: 0 },
      ),
    [rows],
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["today", "আজ"],
            ["7", "৭ দিন"],
            ["30", "৩০ দিন"],
            ["month", "এই মাস"],
            ["custom", "তারিখ বেছে নিন"],
          ] as [Preset, string][]
        ).map(([p, label]) => (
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
        <div className="grid grid-cols-2 gap-2">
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
      {!valid && <Err text="শুরুর তারিখ শেষ তারিখের আগে হতে হবে।" />}
      <p className="text-sm text-gray-500">
        {toBn(a)} থেকে {toBn(b)}
      </p>
      <Err text={error} />
      {rows === null && valid && !error && <p className="py-8 text-center text-gray-500">লোড হচ্ছে...</p>}

      {rows && mode === "best" && (
        <>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ["qty", "পরিমাণ"],
                ["amount", "বিক্রির টাকা"],
                ["profit", "লাভ"],
              ] as [Metric, string][]
            ).map(([m, label]) => (
              <button
                key={m}
                onClick={() => setMetric(m)}
                className={`h-12 rounded-xl font-bold ${metric === m ? "bg-blue-600 text-white" : "bg-white shadow-sm"}`}
              >
                {label}
              </button>
            ))}
          </div>
          {best.length === 0 ? (
            <p className="py-8 text-center text-gray-500">এই সময়ে কোনো বিক্রি নেই।</p>
          ) : (
            <ol className="space-y-2">
              {best.map((r, i) => (
                <li key={r.productId} className="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-sm">
                  <span className="w-8 text-center text-xl font-bold text-blue-700">{formatNum(i + 1)}</span>
                  <div className="flex-1">
                    <div className="font-bold leading-tight">{r.name}</div>
                    <div className="text-sm text-gray-500">
                      {formatNum(r.qtySold)} {r.unit} · {formatTaka(r.salesAmount)} · লাভ {formatTaka(r.profit)}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </>
      )}

      {rows && mode === "profit" && (
        <>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-blue-50 p-2">
              <div className="text-xs">বিক্রি</div>
              <div className="font-bold">{formatTaka(totals.amount)}</div>
            </div>
            <div className="rounded-xl bg-orange-50 p-2">
              <div className="text-xs">কেনা দাম</div>
              <div className="font-bold">{formatTaka(totals.cost)}</div>
            </div>
            <div className="rounded-xl bg-green-50 p-2">
              <div className="text-xs">মোট লাভ</div>
              <div className="font-bold">{formatTaka(totals.profit)}</div>
            </div>
          </div>
          <p className="text-sm text-gray-500">
            এটা মোট লাভ, দোকান ভাড়া ও বেতন বাদ দেওয়ার আগে। ফেরত দিলে সেই দিনের হিসাব থেকে কমে যায়।
          </p>
          {profitRows.length === 0 ? (
            <p className="py-8 text-center text-gray-500">কোনো পণ্য নেই।</p>
          ) : (
            <ul className="space-y-2">
              {profitRows.map((r) => (
                <li key={r.productId} className="rounded-2xl bg-white p-3 shadow-sm">
                  <div className="flex justify-between">
                    <span className="font-bold">{r.name}</span>
                    <span className={`font-bold ${r.profit < 0 ? "text-red-600" : "text-green-700"}`}>{formatTaka(r.profit)}</span>
                  </div>
                  <div className="mt-1 grid grid-cols-2 gap-x-3 text-sm text-gray-600">
                    <span>
                      কেনা {formatNum(r.qtyBought)} · বিক্রি {formatNum(r.qtySold)} {r.unit}
                    </span>
                    <span className="text-right">স্টক বাকি {formatNum(r.stock)}</span>
                    <span>বিক্রির টাকা {formatTaka(r.salesAmount)}</span>
                    <span className="text-right">বিক্রিত মালের কেনা দাম {formatTaka(r.costOfSold)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------ slow products

function SlowReport({ today }: { today: string }) {
  const [days, setDays] = useState(30);
  const [rows, setRows] = useState<SlowRow[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRows(null);
    db.slowProducts(today, days)
      .then((r) => !cancelled && setRows(r))
      .catch((e) => !cancelled && setError(bengaliError(e)));
    return () => {
      cancelled = true;
    };
  }, [today, days]);

  const stuck = (rows ?? []).reduce((a, r) => a + r.stuckValue, 0);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        {[30, 60, 90].map((d) => (
          <button
            key={d}
            onClick={() => setDays(d)}
            className={`h-12 rounded-xl font-bold ${days === d ? "bg-blue-600 text-white" : "bg-white shadow-sm"}`}
          >
            {formatNum(d)} দিন
          </button>
        ))}
      </div>
      <p className="text-sm text-gray-500">
        স্টকে আছে কিন্তু {formatNum(days)} দিন বা তার বেশি বিক্রি হয়নি। নতুন যোগ করা পণ্য এখানে আসে না।
      </p>
      <Err text={error} />
      {rows === null && !error && <p className="py-8 text-center text-gray-500">লোড হচ্ছে...</p>}
      {rows && (
        <>
          <div className="rounded-2xl bg-orange-50 p-4 text-orange-900">
            <div className="text-sm">আটকে থাকা টাকা (কেনা দামে)</div>
            <div className="text-3xl font-bold">{formatTaka(stuck)}</div>
            <div className="text-sm">{formatNum(rows.length)} টি পণ্য</div>
          </div>
          {rows.length === 0 && <p className="py-6 text-center text-gray-500">কোনো ধীর পণ্য নেই। 👍</p>}
          <ul className="space-y-2">
            {rows.map((r) => (
              <li key={r.productId} className="flex items-center justify-between rounded-2xl bg-white p-3 shadow-sm">
                <div>
                  <div className="font-bold">{r.name}</div>
                  <div className="text-sm text-gray-500">
                    স্টক {formatNum(r.stock)} {r.unit} ·{" "}
                    {r.lastSoldOn ? `শেষ বিক্রি ${formatNum(r.daysIdle)} দিন আগে` : `যোগ করার পর ${formatNum(r.daysIdle)} দিন, বিক্রি নেই`}
                  </div>
                </div>
                <div className="text-right font-bold text-orange-700">{formatTaka(r.stuckValue)}</div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------ running out soon

function SoonReport({ today }: { today: string }) {
  const [rows, setRows] = useState<RunningOutRow[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    db.runningOut(today, 14)
      .then((r) => !cancelled && setRows(r))
      .catch((e) => !cancelled && setError(bengaliError(e)));
    return () => {
      cancelled = true;
    };
  }, [today]);

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-500">
        গত ৩০ দিনের বিক্রির গতি ধরে, যেসব পণ্য ১৪ দিনের মধ্যে শেষ হয়ে যেতে পারে। আগে যেটা শেষ হবে সেটা উপরে।
      </p>
      <Err text={error} />
      {rows === null && !error && <p className="py-8 text-center text-gray-500">লোড হচ্ছে...</p>}
      {rows && rows.length === 0 && <p className="py-8 text-center text-gray-500">এখন কোনো পণ্য শেষ হওয়ার মুখে নেই। 👍</p>}
      <ul className="space-y-2">
        {rows?.map((r) => (
          <li key={r.productId} className="flex items-center justify-between rounded-2xl bg-white p-3 shadow-sm">
            <div>
              <div className="font-bold">{r.name}</div>
              <div className="text-sm text-gray-500">
                স্টক {formatNum(r.stock)} {r.unit} · দিনে গড়ে {toBn(r.perDay)} {r.unit} বিক্রি
              </div>
            </div>
            <div className={`text-right font-bold ${r.daysLeft <= 5 ? "text-red-600" : "text-orange-600"}`}>
              ~{toBn(r.daysLeft)} দিন
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ------------------------------------------------------------ export

function ExportTab() {
  const { state, archived, suppliers, today } = useShop();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function run(key: string, name: string, format: "xlsx" | "csv", build: () => Promise<{ headers: string[]; rows: Cell[][] }>) {
    if (busy) return;
    setBusy(key + format);
    setError("");
    try {
      const { headers, rows } = await build();
      await exportTable(`${name}-${today}`, headers, rows, format);
    } catch (e) {
      setError(bengaliError(e));
    } finally {
      setBusy("");
    }
  }

  const tk = (p: number) => p / 100;

  const sets: { key: string; label: string; file: string; build: () => Promise<{ headers: string[]; rows: Cell[][] }> }[] = [
    {
      key: "products",
      label: "পণ্য",
      file: "পণ্য",
      build: async () => ({
        headers: ["কোড", "নাম", "ক্যাটাগরি", "ব্র্যান্ড/মডেল", "একক", "বিক্রির দাম", "গড় কেনা দাম", "স্টক", "স্টক কমের সীমা", "বারকোড", "সাপ্লায়ার", "আর্কাইভ"],
        rows: [...state.products, ...archived].map((p) => [
          p.code,
          p.name,
          p.category,
          p.brand,
          p.unit,
          tk(p.price),
          tk(p.avgCost),
          p.stock,
          p.lowLimit,
          p.barcode ?? "",
          suppliers.find((s) => s.id === p.supplierId)?.name ?? "",
          p.archived ? "হ্যাঁ" : "",
        ]),
      }),
    },
    {
      key: "sales",
      label: "বিক্রি",
      file: "বিক্রি",
      build: async () => {
        const all = await db.listAllSales();
        return {
          headers: ["তারিখ", "ধরন", "গ্রাহক", "পণ্য", "মোট", "ছাড়", "পাওয়া গেছে", "বাকি", "ফেরত", "অবস্থা"],
          rows: all.map((s) => [
            s.occurredOn,
            s.kind === "opening" ? "পুরোনো খাতার বাকি" : "বিক্রি",
            s.customerName ?? "",
            s.kind === "opening" ? s.note ?? "" : s.lines.map((l) => `${l.name} x${l.qty}`).join("; "),
            tk(s.total),
            tk(s.discount),
            tk(s.paid),
            s.status === "cancelled" ? 0 : tk(s.due),
            tk(s.returnedTotal),
            s.status === "cancelled" ? "বাতিল" : "চালু",
          ]),
        };
      },
    },
    {
      key: "customers",
      label: "গ্রাহক",
      file: "গ্রাহক",
      build: async () => {
        const dues = await db.listCustomerDues(today);
        return {
          headers: ["নাম", "ফোন", "মোট বাকি"],
          rows: state.customers.map((c) => [c.name, c.phone, tk(dues.find((d) => d.customerId === c.id)?.totalDue ?? 0)]),
        };
      },
    },
    {
      key: "dues",
      label: "বাকি",
      file: "বাকি",
      build: async () => {
        const dues = (await db.listCustomerDues(today)).filter((d) => d.totalDue > 0);
        return {
          headers: ["নাম", "ফোন", "মোট বাকি", "সবচেয়ে পুরোনো বাকির তারিখ", "কত দিন ধরে বাকি", "গড়ে কত দিনে টাকা দেন"],
          rows: dues.map((d) => [d.name, d.phone, tk(d.totalDue), d.oldestUnpaidOn ?? "", d.daysUnpaid ?? "", d.avgDaysToPay ?? ""]),
        };
      },
    },
  ];

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-500">ফাইল ডাউনলোড হবে। Excel (.xlsx) বা CSV বেছে নিন। দুটোই Excel-এ খোলা যায়।</p>
      <Err text={error} />
      <ul className="space-y-2">
        {sets.map((s) => (
          <li key={s.key} className="flex items-center justify-between rounded-2xl bg-white p-3 shadow-sm">
            <span className="text-lg font-bold">{s.label}</span>
            <span className="flex gap-2">
              {(["xlsx", "csv"] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => run(s.key, s.file, f, s.build)}
                  disabled={Boolean(busy)}
                  className="h-11 rounded-xl bg-blue-50 px-4 font-bold text-blue-700 disabled:opacity-50"
                >
                  {busy === s.key + f ? "অপেক্ষা..." : f === "xlsx" ? "Excel" : "CSV"}
                </button>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
