"use client";

import Link from "next/link";
import {
  CartIcon,
  ChevronIcon,
  LedgerIcon,
  ListIcon,
  ParcelIcon,
  PrintIcon,
  SellIcon,
  TruckIcon,
} from "@/components/Icons";
import { formatNum, formatTaka, toBn } from "@/lib/bn";
import { isLow, isOut, stockValue } from "@/lib/stats";
import { useShop } from "@/lib/store";

type IconC = (p: { className?: string }) => React.ReactElement;

function Stat({
  label,
  value,
  tone = "blue",
  hint,
}: {
  label: string;
  value: string;
  tone?: "blue" | "green" | "red" | "slate";
  hint?: string;
}) {
  const colors = {
    blue: "border-blue-500 text-blue-900",
    green: "border-emerald-500 text-emerald-900",
    red: "border-red-500 text-red-900",
    slate: "border-slate-400 text-slate-800",
  };
  return (
    <div className={`rounded-2xl border-l-4 bg-white p-4 shadow-sm ${colors[tone]}`}>
      <div className="text-sm text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-bold">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-slate-400">{hint}</div>}
    </div>
  );
}

function Action({ href, label, Icon, cls }: { href: string; label: string; Icon: IconC; cls: string }) {
  return (
    <Link
      href={href}
      className="flex flex-col items-center gap-2 rounded-2xl bg-white p-3 text-center text-sm font-bold text-slate-700 shadow-sm active:scale-95"
    >
      <span className={`flex h-12 w-12 items-center justify-center rounded-2xl text-white ${cls}`}>
        <Icon className="h-6 w-6" />
      </span>
      {label}
    </Link>
  );
}

export default function HomePage() {
  const { state, summary, today } = useShop();
  const low = state.products.filter(isLow);
  const out = state.products.filter(isOut);

  return (
    <div className="space-y-5">
      {/* Today at a glance */}
      <section className="rounded-3xl bg-gradient-to-br from-blue-900 to-blue-600 p-5 text-white shadow-lg">
        <div className="text-sm text-blue-100">আজকের হিসাব · {toBn(today)}</div>
        <div className="mt-3 text-sm text-blue-100">আজকের বিক্রি</div>
        <div className="text-4xl font-bold">{formatTaka(summary.sales)}</div>
        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/20 pt-3">
          <div>
            <div className="text-xs text-blue-100">মোট লাভ*</div>
            <div className="text-xl font-bold">{formatTaka(summary.profit)}</div>
          </div>
          <div>
            <div className="text-xs text-blue-100">নগদ পেয়েছি</div>
            <div className="text-xl font-bold">{formatTaka(summary.cashReceived)}</div>
          </div>
        </div>
      </section>

      <Link
        href="/sale"
        className="flex h-16 items-center justify-center gap-3 rounded-2xl bg-emerald-600 text-xl font-bold text-white shadow-md active:scale-[0.98]"
      >
        <CartIcon className="h-7 w-7" />
        নতুন বিক্রি করুন
      </Link>

      <section>
        <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-500">দ্রুত কাজ</h2>
        <div className="grid grid-cols-4 gap-2">
          <Action href="/sale" label="বিক্রি" Icon={SellIcon} cls="bg-emerald-600" />
          <Action href="/stock-in" label="মাল কেনা" Icon={TruckIcon} cls="bg-sky-600" />
          <Action href="/products" label="পণ্য" Icon={ParcelIcon} cls="bg-violet-600" />
          <Action href="/baki" label="বাকির খাতা" Icon={LedgerIcon} cls="bg-rose-500" />
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3">
        <Stat label="মোট বাকি" value={formatTaka(summary.totalDue)} tone="red" hint="গ্রাহকদের কাছে পাওনা" />
        <Stat label="স্টকে মালের দাম" value={formatTaka(stockValue(state.products))} tone="slate" hint="কেনা দামে" />
      </div>
      <p className="text-xs leading-relaxed text-slate-500">
        * লাভ মানে বিক্রির দাম থেকে মালের কেনা দাম বাদ দিলে যা থাকে। দোকান ভাড়া ও কর্মচারীর বেতন এখানে ধরা নেই। বাকিতে
        বিক্রি করলেও লাভ বিক্রির দিনেই ধরা হয়, আর নগদ আলাদা দেখানো হয়।
      </p>

      <Link href="/day" className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
          <PrintIcon className="h-5 w-5" />
        </span>
        <span className="flex-1">
          <span className="block font-bold">আজকের পুরো হিসাব</span>
          <span className="block text-sm text-slate-500">বিক্রি, বাকি, আদায় · প্রিন্ট / PDF</span>
        </span>
        <ChevronIcon className="h-5 w-5 text-slate-400" />
      </Link>

      <Link href="/dealers" className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
          <TruckIcon className="h-5 w-5" />
        </span>
        <span className="flex-1">
          <span className="block font-bold">ডিলারের খাতা</span>
          <span className="block text-sm text-slate-500">কে কী মাল দিল, কত টাকা দিলাম, কত দেনা</span>
        </span>
        <ChevronIcon className="h-5 w-5 text-slate-400" />
      </Link>

      <Link href="/history" className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
          <ListIcon className="h-5 w-5" />
        </span>
        <span className="flex-1">
          <span className="block font-bold">বিক্রির খাতা</span>
          <span className="block text-sm text-slate-500">আগের বিক্রি, বাতিল, ফেরত</span>
        </span>
        <ChevronIcon className="h-5 w-5 text-slate-400" />
      </Link>

      <section>
        <h2 className="mb-2 flex items-center gap-2 text-lg font-bold text-red-700">
          স্টক শেষ
          <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-sm">{formatNum(out.length)}</span>
        </h2>
        {out.length === 0 ? (
          <p className="rounded-xl bg-white p-3 text-slate-500 shadow-sm">কোনো পণ্যের স্টক শেষ নয়। 👍</p>
        ) : (
          <ul className="space-y-2">
            {out.map((p) => (
              <li key={p.id} className="rounded-xl border-l-4 border-red-500 bg-white p-3 shadow-sm">
                {p.emoji} {p.name}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 flex items-center gap-2 text-lg font-bold text-orange-600">
          স্টক কম
          <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-sm">{formatNum(low.length)}</span>
        </h2>
        {low.length === 0 ? (
          <p className="rounded-xl bg-white p-3 text-slate-500 shadow-sm">কোনো পণ্যের স্টক কম নয়। 👍</p>
        ) : (
          <ul className="space-y-2">
            {low.map((p) => (
              <li key={p.id} className="flex justify-between rounded-xl border-l-4 border-orange-400 bg-white p-3 shadow-sm">
                <span>
                  {p.emoji} {p.name}
                </span>
                <span className="font-bold">
                  {formatNum(p.stock)} {p.unit}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
