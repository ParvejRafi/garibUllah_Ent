"use client";

import { ComingSoon } from "@/components/ComingSoon";
import { StockInLive } from "@/components/StockInLive";
import { useShop } from "@/lib/store";

export default function StockInPage() {
  const { mode } = useShop();
  if (mode === "live") return <StockInLive />;
  return <ComingSoon title="মাল কেনা" stage="লাইভ ডাটাবেস চালু করার পর (Supabase যুক্ত হলে)" />;
}
