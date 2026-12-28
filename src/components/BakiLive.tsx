"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ageBucket, BUCKETS, slowScore, type BucketKey } from "@/lib/baki";
import { formatNum, formatTaka, parseTakaToPoisha, toBn } from "@/lib/bn";
import * as db from "@/lib/db";
import { useShop } from "@/lib/store";
import { bengaliError } from "@/lib/supabase";
import type { DueRow } from "@/lib/types";

type Sort = "due" | "days" | "slow";

const inputCls =
  "w-full rounded-xl border-2 border-blue-200 bg-white px-3 py-3 text-xl focus:border-blue-600 focus:outline-none";

export function BakiLive() {
  const { today, refresh } = useShop();
  const [rows, setRows] = useState<DueRow[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sort, setSort] = useState<Sort>("due");
  const [bucket, setBucket] = useState<BucketKey | "">("");
  const [adding, setAdding] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const { state } = useShop();

  async function afterDelete(name: string) {
    setNotice(`${name} মুছে ফেলা হয়েছে ✓`);
    setError("");
    await load();
    await refresh().catch(() => {});
  }

  const load = useCallback(async () => {
    try {
      setRows(await db.listCustomerDues(today));
      setError("");
    } catch (e) {
      setError(bengaliError(e));
    }
  }, [today]);

  useEffect(() => {
    void load();
  }, [load]);

  const owing = useMemo(() => (rows ?? []).filter((r) => r.totalDue > 0), [rows]);
  const totalDue = owing.reduce((a, r) => a + r.totalDue, 0);

  const counts = useMemo(() => {
    const m = new Map<BucketKey, { n: number; sum: number }>();
    for (const r of owing) {
      const k = ageBucket(r.daysUnpaid ?? 0);
      const cur = m.get(k) ?? { n: 0, sum: 0 };
      m.set(k, { n: cur.n + 1, sum: cur.sum + r.totalDue });
    }
    return m;
  }, [owing]);

  const list = useMemo(() => {
    let l = sort === "slow" ? [...(rows ?? [])].filter((r) => r.totalDue > 0 || r.avgDaysToPay !== null) : [...owing];
    if (bucket) l = l.filter((r) => r.totalDue > 0 && ageBucket(r.daysUnpaid ?? 0) === bucket);
    if (sort === "due") l.sort((a, b) => b.totalDue - a.totalDue);
    else if (sort === "days") l.sort((a, b) => (b.daysUnpaid ?? 0) - (a.daysUnpaid ?? 0));
    else l.sort((a, b) => slowScore(b.avgDaysToPay, b.daysUnpaid) - slowScore(a.avgDaysToPay, a.daysUnpaid));
    return l;
  }, [rows, owing, sort, bucket]);

  if (adding) {
    return (
      <OpeningDueForm
        onDone={async (msg) => {
          setAdding(false);
          if (msg) {
            setNotice(msg);
            await load();
            refresh().catch(() => {});
          }
        }}
      />
    );
  }

  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">বাকি খাতা</h1>
      <div className="rounded-2xl bg-red-50 p-4 text-red-900">
        <div className="text-sm">মোট বাকি ({formatNum(owing.length)} জন)</div>
        <div className="text-3xl font-bold">{formatTaka(totalDue)}</div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Link href="/collect" className="flex h-14 items-center justify-center rounded-xl bg-orange-500 text-lg font-bold text-white">
          💰 বাকি আদায়
        </Link>
        <button onClick={() => setAdding(true)} className="h-14 rounded-xl bg-white text-lg font-bold text-blue-700 shadow-sm">
          + পুরোনো খাতার বাকি
        </button>
      </div>

      {notice && (
        <p role="status" className="rounded-xl bg-green-100 p-3 font-medium text-green-800">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
          {error}
        </p>
      )}

      <div className="grid grid-cols-2 gap-2">
        {BUCKETS.map((b) => {
          const c = counts.get(b.key);
          const active = bucket === b.key;
          return (
            <button
              key={b.key}
              onClick={() => setBucket(active ? "" : b.key)}
              className={`rounded-xl p-2 text-left ${active ? "bg-blue-600 text-white" : "bg-white shadow-sm"}`}
            >
              <div className="text-sm opacity-80">{b.label}</div>
              <div className="font-bold">{formatTaka(c?.sum ?? 0)}</div>
              <div className="text-xs opacity-80">{formatNum(c?.n ?? 0)} জন</div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-3 gap-2">
        {(
          [
            ["due", "বেশি বাকি"],
            ["days", "বেশি দিনের"],
            ["slow", "ধীরে দেয়"],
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
      {sort === "slow" && (
        <p className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900">
          যারা গড়ে বেশি দিন নিয়ে টাকা দেন, বা এখন বেশি দিন ধরে বাকি রেখেছেন, তারা উপরে।
        </p>
      )}

      {rows === null && !error && <p className="py-10 text-center text-gray-500">লোড হচ্ছে...</p>}
      {rows !== null && list.length === 0 && (
        <p className="py-10 text-center text-gray-500">
          {bucket || sort === "slow" ? "এখানে কেউ নেই।" : "কারো কাছে কোনো বাকি নেই।"}
        </p>
      )}
      <ul className="space-y-2">
        {list.map((r) => (
          <li key={r.customerId} className="space-y-2">
            <Link
              href={`/customer/?id=${r.customerId}`}
              className="flex items-center justify-between rounded-2xl bg-white p-4 shadow-sm"
            >
              <div>
                <div className="text-lg font-bold">{r.name}</div>
                {r.phone && <div className="text-sm text-gray-500">{toBn(r.phone)}</div>}
                {r.totalDue > 0 && r.daysUnpaid !== null && (
                  <div className={`text-sm ${r.daysUnpaid > 30 ? "font-bold text-red-600" : "text-gray-600"}`}>
                    {formatNum(r.daysUnpaid)} দিন ধরে বাকি
                  </div>
                )}
                {r.avgDaysToPay !== null && (
                  <div className="text-sm text-gray-600">গড়ে {toBn(r.avgDaysToPay)} দিনে টাকা দেন</div>
                )}
              </div>
              <div className={`text-xl font-bold ${r.totalDue > 0 ? "text-red-700" : "text-green-700"}`}>
                {r.totalDue > 0 ? formatTaka(r.totalDue) : "বাকি নেই"}
              </div>
            </Link>
            <DeleteCustomer id={r.customerId} name={r.name} onDeleted={afterDelete} onError={setError} />
          </li>
        ))}
      </ul>

      <div className="pt-3">
        <button onClick={() => setShowAll(!showAll)} className="text-lg font-bold text-blue-700 underline">
          {showAll ? "সব গ্রাহকের তালিকা লুকান" : `সব গ্রাহকের তালিকা (${formatNum(state.customers.length)} জন)`}
        </button>
        {showAll && (
          <div className="mt-2 space-y-2">
            <p className="text-sm text-gray-500">যে কোনো গ্রাহককে এখান থেকে মুছতে পারবেন, বাকি থাকলেও। মুছলে তার সব হিসাব চলে যায়।</p>
            {state.customers.length === 0 && <p className="text-gray-500">কোনো গ্রাহক নেই।</p>}
            {state.customers.map((c) => (
              <div key={c.id} className="space-y-2 rounded-2xl bg-white p-3 shadow-sm">
                <Link href={`/customer/?id=${c.id}`} className="block font-bold">
                  {c.name}
                  {c.phone && <span className="ml-2 text-sm font-normal text-gray-500">{toBn(c.phone)}</span>}
                </Link>
                <DeleteCustomer id={c.id} name={c.name} onDeleted={afterDelete} onError={setError} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Small delete button with a confirm step. Customers with sales or payments are refused by the database. */
function DeleteCustomer({
  id,
  name,
  onDeleted,
  onError,
}: {
  id: string;
  name: string;
  onDeleted: (name: string) => void | Promise<void>;
  onError: (message: string) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (busy) return;
    setBusy(true);
    try {
      await db.deleteCustomer(id);
      await onDeleted(name);
    } catch (e) {
      onError(`${name}: ${bengaliError(e)}`);
      setConfirm(false);
      setBusy(false);
    }
  }

  if (!confirm) {
    return (
      <button onClick={() => setConfirm(true)} className="h-10 w-full rounded-xl bg-red-50 text-sm font-bold text-red-700">
        🗑 মুছুন
      </button>
    );
  }
  return (
    <div className="space-y-2 rounded-xl bg-red-50 p-3">
      <p className="font-bold text-red-900">
        &ldquo;{name}&rdquo; কে মুছে ফেলবেন? তার সব বিক্রি, বাকি ও জমার হিসাব মুছে যাবে, আর তাকে বিক্রি করা মাল স্টকে ফিরে আসবে।
        এটা আর ফেরানো যাবে না। নিশ্চিত?
      </p>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => setConfirm(false)} className="h-11 rounded-xl bg-white font-bold">
          না
        </button>
        <button onClick={remove} disabled={busy} className="h-11 rounded-xl bg-red-600 font-bold text-white disabled:opacity-60">
          {busy ? "অপেক্ষা..." : "হ্যাঁ, মুছুন"}
        </button>
      </div>
    </div>
  );
}

/** Old baki from the paper book. */
function OpeningDueForm({ onDone }: { onDone: (message?: string) => void | Promise<void> }) {
  const { state, today, addCustomer } = useShop();
  const [customerId, setCustomerId] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [amountText, setAmountText] = useState("");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const requestId = useRef(crypto.randomUUID());

  async function saveCustomer() {
    if (!newName.trim()) return setError("গ্রাহকের নাম লিখুন।");
    try {
      const c = await addCustomer(newName.trim(), newPhone.replace(/\s/g, ""));
      setCustomerId(c.id);
      setShowNew(false);
      setNewName("");
      setNewPhone("");
      setError("");
    } catch (e) {
      setError(bengaliError(e));
    }
  }

  async function save() {
    if (busyRef.current) return;
    if (!customerId) return setError("গ্রাহক বেছে নিন।");
    const amount = parseTakaToPoisha(amountText);
    if (!amount) return setError("বাকির টাকা লিখুন।");
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await db.recordOpeningDue({ requestId: requestId.current, customerId, amount, date, note });
      await onDone("পুরোনো বাকি যোগ হয়েছে ✓");
    } catch (e) {
      setError(bengaliError(e));
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <button onClick={() => onDone()} className="text-lg text-blue-700">
        ← ফিরে যান
      </button>
      <h1 className="text-2xl font-bold">পুরোনো খাতার বাকি</h1>
      <p className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900">
        কাগজের খাতায় যার কাছে যত বাকি ছিল, এখানে একবার লিখে রাখুন। এটা বিক্রি বা লাভ হিসেবে ধরা হবে না।
      </p>

      <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className={inputCls}>
        <option value="">গ্রাহক বেছে নিন</option>
        {state.customers.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name} {c.phone && `(${toBn(c.phone)})`}
          </option>
        ))}
      </select>
      {!showNew ? (
        <button onClick={() => setShowNew(true)} className="h-12 w-full rounded-xl bg-white font-bold text-blue-700 shadow-sm">
          + নতুন গ্রাহক
        </button>
      ) : (
        <div className="space-y-2 rounded-2xl bg-blue-50 p-3">
          <input value={newName} onChange={(e) => setNewName(e.target.value)} className={inputCls} placeholder="গ্রাহকের নাম" />
          <input inputMode="tel" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} className={inputCls} placeholder="ফোন নম্বর" />
          <button onClick={saveCustomer} className="h-12 w-full rounded-xl bg-blue-600 font-bold text-white">
            গ্রাহক সেভ করুন
          </button>
        </div>
      )}

      <label className="block">
        <span className="mb-1 block font-medium">বাকির টাকা (৳)</span>
        <input inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} className={inputCls} />
      </label>
      <label className="block">
        <span className="mb-1 block font-medium">বাকিটা কবেকার? (জানা না থাকলে আনুমানিক দিন)</span>
        <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className={inputCls} />
      </label>
      <input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="নোট (না লিখলেও চলবে)" />

      {error && (
        <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
          {error}
        </p>
      )}
      <button
        onClick={save}
        disabled={busy}
        className="h-16 w-full rounded-2xl bg-emerald-600 text-2xl font-bold text-white shadow disabled:opacity-60"
      >
        {busy ? "সেভ হচ্ছে..." : "সেভ করুন"}
      </button>
    </div>
  );
}
