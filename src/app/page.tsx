"use client";

import Link from "next/link";
import { formatNum, formatTaka } from "@/lib/bn";
import { useShop } from "@/lib/store";
import { daySummary, isLow, isOut, stockValue, totalDue } from "@/lib/stats";

function Stat({ label, value, tone = "blue" }: { label: string; value: string; tone?: "blue" | "green" | "red" }) {
  const colors = {
    blue: "bg-blue-50 text-blue-900",
    green: "bg-green-50 text-green-900",
    red: "bg-red-50 text-red-900",
  };
  return (
    <div className={`rounded-2xl p-4 ${colors[tone]}`}>
      <div className="text-sm opacity-80">{label}</div>
      <div className="mt-1 text-2xl font-bold">{value}</div>
    </div>
  );
}

export default function HomePage() {
  const { state, today, mode } = useShop();
  const live = mode === "live"; // sales numbers arrive in Stage 3
  const day = daySummary(state, today);
  const low = state.products.filter(isLow);
  const out = state.products.filter(isOut);

  const big = [
    { href: "/sale", label: "বিক্রি", icon: "🛒", cls: "bg-blue-600" },
    { href: "/stock-in", label: "মাল কেনা", icon: "📥", cls: "bg-emerald-600" },
    { href: "/collect", label: "বাকি আদায়", icon: "💰", cls: "bg-orange-500" },
    { href: "/products", label: "পণ্য", icon: "📦", cls: "bg-violet-600" },
  ];

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">আজকের হিসাব</h1>
        <Link href="/settings" className="rounded-full bg-white px-3 py-2 text-xl shadow" aria-label="সেটিংস">
          ⚙️
        </Link>
      </header>

      <div className="grid grid-cols-2 gap-3">
        {big.map((b) => (
          <Link
            key={b.label}
            href={b.href}
            className={`${b.cls} flex h-24 flex-col items-center justify-center rounded-2xl text-xl font-bold text-white shadow`}
          >
            <span className="text-3xl">{b.icon}</span>
            {b.label}
          </Link>
        ))}
      </div>

      {live ? (
        <p className="rounded-xl bg-yellow-50 p-3 text-sm text-yellow-900">
          আজকের বিক্রি, লাভ ও বাকির হিসাব তৃতীয় ধাপে (Stage 3) আসবে।
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Stat label="আজকের বিক্রি" value={formatTaka(day.sales)} />
            <Stat label="আজকের লাভ (খরচ বাদে নয়)" value={formatTaka(day.profit)} tone="green" />
            <Stat label="আজ নগদ পেয়েছি" value={formatTaka(day.cashReceived)} tone="green" />
            <Stat label="মোট বাকি" value={formatTaka(totalDue(state.sales))} tone="red" />
          </div>
          <p className="text-sm text-gray-500">
            লাভ মানে বিক্রির দাম থেকে মালের কেনা দাম বাদ দিলে যা থাকে। দোকান ভাড়া ও বেতন এখানে ধরা নেই।
          </p>
        </>
      )}

      <Stat label="স্টকে মালের দাম (কেনা দামে)" value={formatTaka(stockValue(state.products))} />

      <section>
        <h2 className="mb-2 text-xl font-bold text-red-700">স্টক শেষ ({formatNum(out.length)})</h2>
        {out.length === 0 ? (
          <p className="text-gray-500">কোনো পণ্যের স্টক শেষ নয়।</p>
        ) : (
          <ul className="space-y-2">
            {out.map((p) => (
              <li key={p.id} className="rounded-xl bg-white p-3 shadow-sm">
                {p.emoji} {p.name}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-xl font-bold text-orange-600">স্টক কম ({formatNum(low.length)})</h2>
        {low.length === 0 ? (
          <p className="text-gray-500">কোনো পণ্যের স্টক কম নয়।</p>
        ) : (
          <ul className="space-y-2">
            {low.map((p) => (
              <li key={p.id} className="flex justify-between rounded-xl bg-white p-3 shadow-sm">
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
