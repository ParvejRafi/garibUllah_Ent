"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ComingSoon } from "@/components/ComingSoon";
import { StockInLive } from "@/components/StockInLive";
import { useShop } from "@/lib/store";

export default function StockInPage() {
  const { mode } = useShop();
  if (mode === "live")
    return (
      <Suspense fallback={<p className="py-10 text-center text-gray-500">লোড হচ্ছে...</p>}>
        <WithDealer />
      </Suspense>
    );
  return <ComingSoon title="মাল কেনা" stage="লাইভ ডাটাবেস চালু করার পর (Supabase যুক্ত হলে)" />;
}

// "/stock-in/?supplier=<id>" (from a dealer's page) chooses that dealer.
function WithDealer() {
  const supplier = useSearchParams().get("supplier") ?? "";
  return <StockInLive presetSupplierId={supplier} />;
}
