"use client";

import { useMemo, useState } from "react";
import { ProductsLive } from "@/components/ProductsLive";
import { formatNum, formatTaka } from "@/lib/bn";
import { isLow, isOut, soldCounts } from "@/lib/stats";
import { useShop } from "@/lib/store";

export default function ProductsPage() {
  const { mode } = useShop();
  return mode === "live" ? <ProductsLive /> : <DemoProducts />;
}

function DemoProducts() {
  const { state } = useShop();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");

  const categories = useMemo(
    () => Array.from(new Set(state.products.map((p) => p.category))),
    [state.products],
  );
  const counts = useMemo(() => soldCounts(state.sales), [state.sales]);
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.products
      .filter((p) => !category || p.category === category)
      .filter((p) => !q || [p.name, p.code, p.brand, p.category].some((f) => f.toLowerCase().includes(q)))
      .sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0));
  }, [state.products, query, category, counts]);

  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">পণ্য</h1>
      <p className="rounded-xl bg-yellow-50 p-3 text-sm text-yellow-900">
        এখন শুধু দেখা যাবে। নতুন পণ্য যোগ করা, ছবি ও ইমপোর্ট দ্বিতীয় ধাপে আসবে।
      </p>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="🔍 নাম, কোড বা ব্র্যান্ড লিখুন"
        className="w-full rounded-xl border-2 border-blue-200 bg-white px-3 py-3 text-xl focus:border-blue-600 focus:outline-none"
      />
      <div className="flex gap-2 overflow-x-auto pb-1">
        {["", ...categories].map((c) => (
          <button
            key={c || "all"}
            onClick={() => setCategory(c)}
            className={`shrink-0 rounded-full px-4 py-2 font-medium ${
              category === c ? "bg-blue-600 text-white" : "bg-white text-gray-700 shadow-sm"
            }`}
          >
            {c || "সব"}
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <p className="py-10 text-center text-gray-500">কোনো পণ্য পাওয়া যায়নি।</p>
      ) : (
        <ul className="space-y-2">
          {list.map((p) => (
            <li key={p.id} className="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-sm">
              <span className="text-4xl">{p.emoji}</span>
              <div className="flex-1">
                <div className="font-bold leading-tight">{p.name}</div>
                <div className="text-sm text-gray-500">
                  {p.code} · {p.brand}
                </div>
                <div className="text-blue-700">{formatTaka(p.price)}</div>
              </div>
              <div className="text-right">
                <div
                  className={`font-bold ${isOut(p) ? "text-red-600" : isLow(p) ? "text-orange-600" : "text-green-700"}`}
                >
                  {isOut(p) ? "শেষ" : `${formatNum(p.stock)} ${p.unit}`}
                </div>
                {isLow(p) && <div className="text-xs text-orange-600">স্টক কম</div>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
