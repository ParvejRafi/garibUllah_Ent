"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { ComingSoon } from "@/components/ComingSoon";
import { formatNum } from "@/lib/bn";
import * as db from "@/lib/db";
import { buildPreview, TEMPLATE_EXAMPLES, TEMPLATE_HEADERS, type Preview } from "@/lib/importProducts";
import { exportTable, readSpreadsheet } from "@/lib/sheet";
import { useShop } from "@/lib/store";
import { bengaliError } from "@/lib/supabase";

export default function ImportPage() {
  const { mode } = useShop();
  if (mode === "demo") return <ComingSoon title="পণ্য ইমপোর্ট" stage="আসল ডাটাবেস যুক্ত থাকলে" />;
  return <ImportLive />;
}

function ImportLive() {
  const { state, archived, suppliers, refresh } = useShop();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  const [table, setTable] = useState<string[][] | null>(null);
  // same id on retry, so a double tap or retry saves once
  const requestId = useRef<string>(crypto.randomUUID());

  const existing = useMemo(() => {
    const all = [...state.products, ...archived];
    return {
      names: all.map((p) => p.name),
      barcodes: all.map((p) => p.barcode ?? "").filter(Boolean),
      suppliers: suppliers.map((s) => s.name),
    };
  }, [state.products, archived, suppliers]);

  async function pick(file: File | undefined) {
    if (!file) return;
    setError("");
    setDone(null);
    setPreview(null);
    setFileName(file.name);
    requestId.current = crypto.randomUUID();
    try {
      const t = await readSpreadsheet(file);
      setTable(t);
      setPreview(buildPreview(t, existing));
    } catch {
      setError("ফাইলটি পড়া যায়নি। Excel (.xlsx) বা CSV ফাইল দিন।");
    }
  }

  const good = preview?.rows.filter((r) => r.errors.length === 0) ?? [];
  const bad = preview?.rows.filter((r) => r.errors.length > 0) ?? [];
  const newSuppliers = new Set(good.filter((r) => r.newSupplier).map((r) => r.data.supplier.trim().toLowerCase())).size;

  async function save() {
    if (busy || good.length === 0) return;
    setBusy(true);
    setError("");
    try {
      const n = await db.importProducts(requestId.current, good.map((r) => r.data));
      setDone(n);
      setPreview(null);
      setTable(null);
      requestId.current = crypto.randomUUID();
      await refresh();
    } catch (e) {
      setError(bengaliError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">পণ্য ইমপোর্ট</h1>
        <Link href="/products/" className="font-bold text-blue-700">
          ← পণ্য
        </Link>
      </div>

      <div className="space-y-2 rounded-2xl bg-white p-4 shadow-sm">
        <p className="font-bold">১. খালি ফাইল নামান</p>
        <p className="text-sm text-gray-500">নামান, Excel-এ পণ্যের তথ্য লিখুন, তারপর নিচে দিন। শুধু নাম ও বিক্রির দাম জরুরি।</p>
        <div className="flex gap-2">
          <button
            onClick={() => exportTable("পণ্য-টেমপ্লেট", TEMPLATE_HEADERS, TEMPLATE_EXAMPLES, "xlsx")}
            className="h-11 rounded-xl bg-blue-50 px-4 font-bold text-blue-700"
          >
            Excel ফাইল
          </button>
          <button
            onClick={() => exportTable("পণ্য-টেমপ্লেট", TEMPLATE_HEADERS, TEMPLATE_EXAMPLES, "csv")}
            className="h-11 rounded-xl bg-blue-50 px-4 font-bold text-blue-700"
          >
            CSV ফাইল
          </button>
        </div>
      </div>

      <div className="space-y-2 rounded-2xl bg-white p-4 shadow-sm">
        <p className="font-bold">২. ফাইল বেছে নিন</p>
        <input
          type="file"
          accept=".xlsx,.csv"
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          }}
          className="w-full text-lg"
        />
        {fileName && <p className="text-sm text-gray-500">{fileName}</p>}
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
          {error}
        </p>
      )}

      {done !== null && (
        <div className="space-y-2 rounded-2xl bg-green-100 p-4 text-green-900">
          <p className="text-lg font-bold">✅ {formatNum(done)} টি পণ্য যোগ হয়েছে।</p>
          <Link href="/products/" className="font-bold underline">
            পণ্যের তালিকা দেখুন
          </Link>
        </div>
      )}

      {preview && preview.missingColumns.length > 0 && (
        <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
          এই কলাম পাওয়া যায়নি: {preview.missingColumns.join(", ")}। খালি ফাইলের প্রথম সারির নাম বদলাবেন না।
        </p>
      )}

      {preview && preview.missingColumns.length === 0 && (
        <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
          <p className="font-bold">৩. দেখে নিন</p>
          {preview.rows.length === 0 && <p className="text-gray-500">ফাইলে কোনো পণ্য পাওয়া যায়নি।</p>}
          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="rounded-xl bg-green-50 p-2">
              <div className="text-2xl font-bold text-green-700">{formatNum(good.length)}</div>
              <div className="text-sm">ঠিক আছে</div>
            </div>
            <div className="rounded-xl bg-red-50 p-2">
              <div className="text-2xl font-bold text-red-700">{formatNum(bad.length)}</div>
              <div className="text-sm">ভুল আছে</div>
            </div>
          </div>
          {newSuppliers > 0 && <p className="text-sm text-gray-600">নতুন সাপ্লায়ার যোগ হবে: {formatNum(newSuppliers)} জন</p>}
          {bad.length > 0 && (
            <ul className="space-y-1">
              {bad.slice(0, 50).map((r) => (
                <li key={r.line} className="rounded-xl bg-red-50 p-2 text-sm text-red-900">
                  <b>সারি {formatNum(r.line)}:</b> {r.data.name || "(নাম নেই)"} — {r.errors.join("; ")}
                </li>
              ))}
              {bad.length > 50 && <li className="text-sm text-gray-500">আরও {formatNum(bad.length - 50)} টি ভুল আছে।</li>}
            </ul>
          )}
          {bad.length > 0 && good.length > 0 && (
            <p className="text-sm text-gray-600">ভুল সারিগুলো বাদ যাবে। ঠিক সারিগুলো যোগ হবে। চাইলে ফাইল ঠিক করে আবার দিন।</p>
          )}
          {good.length > 0 && table && (
            <button
              onClick={save}
              disabled={busy}
              className="h-14 w-full rounded-2xl bg-emerald-600 text-xl font-bold text-white disabled:opacity-50"
            >
              {busy ? "সেভ হচ্ছে..." : `${formatNum(good.length)} টি পণ্য যোগ করুন`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
