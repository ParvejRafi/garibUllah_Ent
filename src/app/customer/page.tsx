"use client";

import Link from "next/link";
import { OWNER_NAME, SHOP_NAME } from "@/lib/brand";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { ComingSoon } from "@/components/ComingSoon";
import { callUrl, reminderText, whatsappUrl } from "@/lib/baki";
import { formatNum, formatTaka, toBn } from "@/lib/bn";
import * as db from "@/lib/db";
import { useShop } from "@/lib/store";
import { bengaliError } from "@/lib/supabase";
import type { DueRow, PaymentRecord, SaleRecord } from "@/lib/types";

export default function CustomerPage() {
  const { mode } = useShop();
  if (mode === "demo") return <ComingSoon title="গ্রাহকের পাতা" stage="আসল ডাটাবেস যুক্ত থাকলে" />;
  return (
    <Suspense fallback={<p className="py-10 text-center text-gray-500">লোড হচ্ছে...</p>}>
      <Customer />
    </Suspense>
  );
}

type Entry =
  | { kind: "sale"; date: string; sale: SaleRecord }
  | { kind: "payment"; date: string; payment: PaymentRecord };

function Customer() {
  const id = useSearchParams().get("id") ?? "";
  const { state, today, refresh } = useShop();
  const router = useRouter();
  const shopName = SHOP_NAME;
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function removeCustomer() {
    if (deleting) return;
    setDeleting(true);
    setError("");
    try {
      await db.deleteCustomer(id);
      await refresh();
      router.push("/baki/");
    } catch (e) {
      setError(bengaliError(e));
      setConfirmDelete(false);
      setDeleting(false);
    }
  }
  const customer = state.customers.find((c) => c.id === id);
  const [due, setDue] = useState<DueRow | null>(null);
  const [sales, setSales] = useState<SaleRecord[] | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [error, setError] = useState("");
  const [messageText, setMessageText] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      try {
        const [rows, s, p] = await Promise.all([
          db.listCustomerDues(today),
          db.listSales(200, id),
          db.listPayments(id),
        ]);
        if (cancelled) return;
        setDue(rows.find((r) => r.customerId === id) ?? null);
        setSales(s);
        setPayments(p);
      } catch (e) {
        if (!cancelled) setError(bengaliError(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, today]);

  const entries = useMemo<Entry[]>(() => {
    const e: Entry[] = [
      ...(sales ?? []).map((sale) => ({ kind: "sale" as const, date: sale.occurredOn, sale })),
      ...payments.map((payment) => ({ kind: "payment" as const, date: payment.occurredOn, payment })),
    ];
    return e.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, [sales, payments]);

  if (!id || (!customer && sales)) {
    return (
      <div className="space-y-3 py-10 text-center">
        <p>গ্রাহক খুঁজে পাওয়া যায়নি।</p>
        <Link href="/baki" className="text-blue-700 underline">
          বাকি খাতায় ফিরুন
        </Link>
      </div>
    );
  }

  const phone = customer?.phone ?? "";
  const totalDue = due?.totalDue ?? 0;
  const lastBuyOn =
    (sales ?? [])
      .filter((s) => s.kind !== "opening" && s.status === "active")
      .reduce<string | null>((max, s) => (max === null || s.occurredOn > max ? s.occurredOn : max), null);
  const defaultText = customer
    ? reminderText({ shopName, ownerName: OWNER_NAME, customerName: customer.name, due: totalDue, lastBuyOn })
    : "";
  const text = messageText ?? defaultText;
  const wa = whatsappUrl(phone, text);
  const call = callUrl(phone);

  return (
    <div className="space-y-3">
      <Link href="/baki" className="text-lg text-blue-700">
        ← বাকি খাতা
      </Link>
      <h1 className="text-2xl font-bold">{customer?.name ?? "..."}</h1>
      {phone && <div className="text-gray-600">{toBn(phone)}</div>}

      <div className={`rounded-2xl p-4 ${totalDue > 0 ? "bg-red-50 text-red-900" : "bg-green-50 text-green-900"}`}>
        <div className="text-sm">মোট বাকি</div>
        <div className="text-3xl font-bold">{totalDue > 0 ? formatTaka(totalDue) : "বাকি নেই ✓"}</div>
        {totalDue > 0 && due?.daysUnpaid != null && (
          <div className="text-sm">সবচেয়ে পুরোনো বাকি {formatNum(due.daysUnpaid)} দিনের</div>
        )}
        {due?.avgDaysToPay != null && (
          <div className="text-sm">গড়ে {toBn(due.avgDaysToPay)} দিনে টাকা দেন</div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2">
        {call ? (
          <a href={call} className="flex h-14 items-center justify-center rounded-xl bg-blue-600 font-bold text-white">
            📞 কল
          </a>
        ) : (
          <span className="flex h-14 items-center justify-center rounded-xl bg-gray-200 font-bold text-gray-500">📞 কল</span>
        )}
        <button
          onClick={() => setMessageText(messageText === null ? defaultText : null)}
          disabled={!wa}
          className="h-14 rounded-xl bg-green-600 font-bold text-white disabled:bg-gray-200 disabled:text-gray-500"
        >
          💬 WhatsApp
        </button>
        <Link
          href={`/collect/?customer=${id}`}
          className={`flex h-14 items-center justify-center rounded-xl font-bold ${
            totalDue > 0 ? "bg-orange-500 text-white" : "pointer-events-none bg-gray-200 text-gray-500"
          }`}
        >
          💰 টাকা নিন
        </Link>
      </div>
      {!wa && <p className="text-sm text-gray-500">ঠিক ফোন নম্বর না থাকলে WhatsApp খোলা যায় না।</p>}

      {messageText !== null && wa && (
        <div className="space-y-2 rounded-2xl bg-green-50 p-3">
          <p className="font-bold text-green-900">বার্তাটি পড়ে দেখুন, দরকার হলে বদলান। তারপর WhatsApp খুলুন।</p>
          <textarea
            value={messageText}
            onChange={(e) => setMessageText(e.target.value)}
            rows={12}
            className="w-full rounded-xl border-2 border-green-200 bg-white p-3 text-lg"
          />
          <a
            href={whatsappUrl(phone, messageText) ?? "#"}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-14 items-center justify-center rounded-xl bg-green-600 text-lg font-bold text-white"
          >
            WhatsApp-এ খুলুন
          </a>
          <p className="text-sm text-gray-600">WhatsApp খুললে বার্তা পাঠানোর আগে আপনি আবার দেখে নিতে পারবেন।</p>
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
          {error}
        </p>
      )}

      <h2 className="pt-2 text-xl font-bold">হিসাবের খাতা</h2>
      {sales === null && !error && <p className="py-6 text-center text-gray-500">লোড হচ্ছে...</p>}
      {sales && entries.length === 0 && <p className="py-6 text-center text-gray-500">এখনো কিছু নেই।</p>}
      <ul className="space-y-2">
        {entries.map((e) =>
          e.kind === "payment" ? (
            <li key={e.payment.id} className="flex justify-between rounded-xl bg-green-50 p-3">
              <span>
                <span className="block font-medium">💰 টাকা আদায়</span>
                <span className="text-sm text-gray-600">
                  {toBn(e.date)}
                  {e.payment.note && ` · ${e.payment.note}`}
                </span>
              </span>
              <span className="text-lg font-bold text-green-700">+{formatTaka(e.payment.amount)}</span>
            </li>
          ) : (
            <li key={e.sale.id} className="rounded-xl bg-white p-3 shadow-sm">
              <div className="flex justify-between">
                <span>
                  <span className="block font-medium">
                    {e.sale.kind === "opening" ? "📒 পুরোনো খাতার বাকি" : e.sale.kind === "quick" ? "⚡ বিক্রি" : "🛒 বিক্রি"}
                    {e.sale.status === "cancelled" && <span className="text-red-600"> (বাতিল)</span>}
                  </span>
                  <span className="text-sm text-gray-600">
                    {toBn(e.date)}
                    {e.sale.kind !== "sale"
                      ? e.sale.note && ` · ${e.sale.note}`
                      : ` · ${e.sale.lines.map((l) => `${l.name} ×${formatNum(l.qty)}`).join(", ")}`}
                  </span>
                </span>
                <span className="text-right">
                  <span className={`block font-bold ${e.sale.status === "cancelled" ? "text-gray-400 line-through" : ""}`}>
                    {formatTaka(e.sale.total)}
                  </span>
                  {e.sale.status === "active" && e.sale.due > 0 && (
                    <span className="text-sm font-bold text-red-600">বাকি {formatTaka(e.sale.due)}</span>
                  )}
                </span>
              </div>
            </li>
          ),
        )}
      </ul>

      <div className="pt-4">
        {!confirmDelete ? (
          <button
            onClick={() => setConfirmDelete(true)}
            className="h-12 w-full rounded-xl bg-red-50 font-bold text-red-700"
          >
            🗑 এই গ্রাহক মুছুন
          </button>
        ) : (
          <div className="space-y-2 rounded-2xl bg-red-50 p-3">
            <p className="font-bold text-red-900">
              &ldquo;{customer?.name}&rdquo; গ্রাহকের সব বিক্রি, বাকি ও জমার হিসাব মুছে যাবে, আর তাকে বিক্রি করা মাল স্টকে ফিরে আসবে। এটা আর ফেরানো যাবে না। নিশ্চিত?
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => setConfirmDelete(false)} className="h-12 rounded-xl bg-white font-bold">
                না
              </button>
              <button
                onClick={removeCustomer}
                disabled={deleting}
                className="h-12 rounded-xl bg-red-600 font-bold text-white disabled:opacity-60"
              >
                {deleting ? "অপেক্ষা..." : "হ্যাঁ, মুছুন"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
