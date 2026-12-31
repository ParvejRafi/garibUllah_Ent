import { OWNER_NAME, SHOP_NAME, SHOP_TAGLINE } from "@/lib/brand";
import { bnDate, bnTime, dhakaDateKey } from "@/lib/dates";

/** Shop letterhead shown only on paper / PDF. */
export function PrintHeader({ title }: { title: string }) {
  const now = new Date();
  return (
    <header className="mb-4 hidden border-b-2 border-slate-800 pb-3 print:block">
      <div className="flex items-end justify-between gap-4">
        <div>
          <div className="text-2xl font-bold">{SHOP_NAME}</div>
          <div className="text-sm text-slate-600">{SHOP_TAGLINE}</div>
          <div className="text-sm text-slate-600">মালিক: {OWNER_NAME}</div>
        </div>
        <div className="text-right">
          <div className="text-lg font-bold">{title}</div>
          <div className="text-xs text-slate-500">
            প্রিন্ট: {bnDate(dhakaDateKey(now))}, {bnTime(now.toISOString())}
          </div>
        </div>
      </div>
    </header>
  );
}
