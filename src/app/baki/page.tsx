"use client";

import { useMemo, useState } from "react";
import { ComingSoon } from "@/components/ComingSoon";
import { formatNum, formatTaka, toBn } from "@/lib/bn";
import { customerDues, totalDue } from "@/lib/stats";
import { useShop } from "@/lib/store";

type Sort = "due" | "days";

export default function BakiPage() {
  const { mode } = useShop();
  if (mode === "live") return <ComingSoon title="বাকি খাতা" stage="চতুর্থ ধাপে (Stage 4)" />;
  return <BakiScreen />;
}

function BakiScreen() {
  const { state, today } = useShop();
  const [sort, setSort] = useState<Sort>("due");

  const rows = useMemo(() => {
    const all = customerDues(state, today);
    return all.sort((a, b) => (sort === "due" ? b.due - a.due : b.daysUnpaid - a.daysUnpaid));
  }, [state, today, sort]);

  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">বাকি খাতা</h1>
      <div className="rounded-2xl bg-red-50 p-4 text-red-900">
        <div className="text-sm">মোট বাকি</div>
        <div className="text-3xl font-bold">{formatTaka(totalDue(state.sales))}</div>
      </div>
      <p className="rounded-xl bg-yellow-50 p-3 text-sm text-yellow-900">
        এখন শুধু দেখা যাবে। টাকা আদায়, কল ও WhatsApp চতুর্থ ধাপে আসবে।
      </p>
      <div className="grid grid-cols-2 gap-2">
        {(
          [
            ["due", "বেশি বাকি আগে"],
            ["days", "বেশি দিনের আগে"],
          ] as [Sort, string][]
        ).map(([s, label]) => (
          <button
            key={s}
            onClick={() => setSort(s)}
            className={`h-12 rounded-xl font-bold ${sort === s ? "bg-blue-600 text-white" : "bg-white text-gray-700 shadow-sm"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <p className="py-10 text-center text-gray-500">কারো কাছে কোনো বাকি নেই।</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.customer.id} className="flex items-center justify-between rounded-2xl bg-white p-4 shadow-sm">
              <div>
                <div className="text-lg font-bold">{r.customer.name}</div>
                <div className="text-sm text-gray-500">{toBn(r.customer.phone)}</div>
                <div className={`text-sm ${r.daysUnpaid > 30 ? "font-bold text-red-600" : "text-gray-600"}`}>
                  {formatNum(r.daysUnpaid)} দিন ধরে বাকি
                </div>
              </div>
              <div className="text-xl font-bold text-red-700">{formatTaka(r.due)}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
