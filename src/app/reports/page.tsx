"use client";

import { ComingSoon } from "@/components/ComingSoon";
import { ReportsLive } from "@/components/ReportsLive";
import { useShop } from "@/lib/store";

export default function ReportsPage() {
  const { mode } = useShop();
  if (mode === "demo") return <ComingSoon title="রিপোর্ট" stage="আসল ডাটাবেস যুক্ত থাকলে" />;
  return <ReportsLive />;
}
