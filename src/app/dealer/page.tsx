"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ComingSoon } from "@/components/ComingSoon";
import { callUrl } from "@/lib/baki";
import { formatNum, formatTaka, parseTakaToPoisha, toBn } from "@/lib/bn";
import { bnDate } from "@/lib/dates";
import * as db from "@/lib/db";
import { useShop } from "@/lib/store";
import { bengaliError } from "@/lib/supabase";
import type { SupplierBalance, SupplierEntry, SupplierNote, SupplierPurchase } from "@/lib/types";

const inputCls =
  "w-full rounded-xl border-2 border-blue-200 bg-white px-3 py-3 text-lg focus:border-blue-600 focus:outline-none";

export default function DealerPage() {
  const { mode } = useShop();
  if (mode === "demo") return <ComingSoon title="ডিলারের পাতা" stage="আসল ডাটাবেস যুক্ত থাকলে" />;
  return (
    <Suspense fallback={<p className="py-10 text-center text-gray-500">লোড হচ্ছে...</p>}>
      <Dealer />
    </Suspense>
  );
}

type Item =
  | { type: "goods"; date: string; at: string; id: string; p: SupplierPurchase }
  | { type: "money"; date: string; at: string; id: string; e: SupplierEntry }
  | { type: "note"; date: string; at: string; id: string; n: SupplierNote };

type Tab = "all" | "goods" | "money" | "note";
const TABS: { key: Tab; label: string }[] = [
  { key: "all", label: "সব" },
  { key: "goods", label: "মাল" },
  { key: "money", label: "টাকা" },
  { key: "note", label: "নোট" },
];

function Dealer() {
  const id = useSearchParams().get("id") ?? "";
  const { suppliers, today, refresh } = useShop();
  const dealer = suppliers.find((s) => s.id === id);

  const [balance, setBalance] = useState<SupplierBalance | null>(null);
  const [goods, setGoods] = useState<SupplierPurchase[] | null>(null);
  const [entries, setEntries] = useState<SupplierEntry[]>([]);
  const [notes, setNotes] = useState<SupplierNote[]>([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [tab, setTab] = useState<Tab>("all");
  const [panel, setPanel] = useState<"" | "pay" | "note" | "edit">("");

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const [b, g, e, n] = await Promise.all([
        db.listSupplierBalances(),
        db.listSupplierPurchases(id),
        db.listSupplierEntries(id),
        db.listSupplierNotes(id),
      ]);
      setBalance(b.find((x) => x.supplierId === id) ?? null);
      setGoods(g);
      setEntries(e);
      setNotes(n);
    } catch (err) {
      setError(bengaliError(err));
    }
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  // One list, newest first. Money rows carry the balance after them.
  const { items, after } = useMemo(() => {
    const all: Item[] = [
      ...(goods ?? []).map((p) => ({ type: "goods" as const, date: p.occurredOn, at: p.createdAt, id: p.id, p })),
      ...entries.map((e) => ({ type: "money" as const, date: e.occurredOn, at: e.createdAt, id: e.id, e })),
      ...notes.map((n) => ({ type: "note" as const, date: n.occurredOn, at: n.createdAt, id: n.id, n })),
    ];
    all.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
    const bal = new Map<string, number>();
    let running = 0;
    for (const it of all) {
      if (it.type === "goods") running += it.p.total;
      else if (it.type === "money") running += it.e.kind === "opening" ? it.e.amount : -it.e.amount;
      else continue;
      bal.set(it.id, running);
    }
    return { items: all.reverse(), after: bal };
  }, [goods, entries, notes]);

  const shown = items.filter((it) => tab === "all" || it.type === tab);
  const due = balance?.due ?? 0;
  const call = callUrl(dealer?.phone ?? "");

  async function done(message: string) {
    setPanel("");
    setSuccess(message);
    await load();
  }

  if (!id || (!dealer && goods)) {
    return (
      <div className="space-y-3 py-10 text-center">
        <p>ডিলার খুঁজে পাওয়া যায়নি।</p>
        <Link href="/dealers" className="text-blue-700 underline">
          ডিলারের খাতায় ফিরুন
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <Link href="/dealers" className="text-lg text-blue-700">
        ← ডিলারের খাতা
      </Link>
      <div>
        <h1 className="text-2xl font-bold">{dealer?.name ?? "..."}</h1>
        {dealer?.phone && <div className="text-slate-600">{toBn(dealer.phone)}</div>}
        {dealer?.address && <div className="text-slate-600">{dealer.address}</div>}
        {dealer?.note && <div className="mt-1 rounded-xl bg-yellow-50 p-2 text-yellow-900">{dealer.note}</div>}
      </div>

      <section className={`rounded-2xl p-4 ${due > 0 ? "bg-orange-50 text-orange-900" : "bg-emerald-50 text-emerald-900"}`}>
        <div className="text-sm">{due < 0 ? "অগ্রিম দেওয়া আছে" : "এখন ডিলারকে দিতে হবে"}</div>
        <div className="text-3xl font-bold">{due === 0 ? "দেনা নেই ✓" : formatTaka(Math.abs(due))}</div>
        {balance && (
          <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
            <span>মোট মাল নিয়েছি</span>
            <span className="text-right font-bold">{formatTaka(balance.bought)}</span>
            <span>মোট টাকা দিয়েছি</span>
            <span className="text-right font-bold">{formatTaka(balance.paid)}</span>
            {balance.opening > 0 && (
              <>
                <span>পুরোনো খাতার দেনা</span>
                <span className="text-right font-bold">{formatTaka(balance.opening)}</span>
              </>
            )}
          </div>
        )}
      </section>

      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={() => setPanel(panel === "pay" ? "" : "pay")}
          className="h-14 rounded-xl bg-orange-500 text-lg font-bold text-white"
        >
          💰 টাকা দিলাম
        </button>
        <button onClick={() => setPanel(panel === "note" ? "" : "note")} className="h-14 rounded-xl bg-yellow-400 text-lg font-bold text-yellow-950">
          📝 নোট লিখুন
        </button>
        <Link href={`/stock-in/?supplier=${id}`} className="flex h-14 items-center justify-center rounded-xl bg-sky-600 text-lg font-bold text-white">
          🚚 মাল এলো
        </Link>
        {call ? (
          <a href={call} className="flex h-14 items-center justify-center rounded-xl bg-blue-600 text-lg font-bold text-white">
            📞 কল
          </a>
        ) : (
          <button onClick={() => setPanel("edit")} className="h-14 rounded-xl bg-slate-200 text-lg font-bold text-slate-600">
            📞 নম্বর দিন
          </button>
        )}
      </div>

      {success && (
        <p role="status" className="rounded-xl bg-green-100 p-3 font-medium text-green-800">
          {success}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
          {error}
        </p>
      )}

      {panel === "pay" && <PayForm supplierId={id} today={today} onDone={done} />}
      {panel === "note" && <NoteForm supplierId={id} today={today} onDone={done} />}
      {panel === "edit" && dealer && (
        <EditForm
          dealer={{ id, name: dealer.name, phone: dealer.phone ?? "", address: dealer.address ?? "", note: dealer.note ?? "" }}
          onDone={async (m) => {
            await refresh();
            await done(m);
          }}
          onCancel={() => setPanel("")}
        />
      )}

      <h2 className="pt-2 text-xl font-bold">হিসাবের খাতা</h2>
      <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`h-10 rounded-lg font-bold ${tab === t.key ? "bg-white text-blue-700 shadow-sm" : "text-slate-500"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {goods === null && !error && <p className="py-6 text-center text-slate-500">লোড হচ্ছে...</p>}
      {goods && shown.length === 0 && <p className="py-6 text-center text-slate-500">এখনো কিছু নেই।</p>}
      <ul className="space-y-2">
        {shown.map((it) => (
          <EntryRow key={`${it.type}-${it.id}`} item={it} balanceAfter={after.get(it.id)} onChanged={done} />
        ))}
      </ul>

      {panel !== "edit" && (
        <button onClick={() => setPanel("edit")} className="h-12 w-full rounded-xl bg-white font-bold text-slate-700 shadow-sm">
          ✏️ ডিলারের নাম, নম্বর, ঠিকানা বদলান
        </button>
      )}
      <p className="text-xs leading-relaxed text-slate-500">
        &quot;মাল কেনা&quot; পাতায় এই ডিলার বেছে মাল তুললে তা এখানে নিজে থেকেই যোগ হয়। আগে থেকে দোকানে থাকা মাল (শুরুর স্টক) ডিলারের দেনায় ধরা হয় না।
      </p>
    </div>
  );
}

function EntryRow({ item, balanceAfter, onChanged }: { item: Item; balanceAfter?: number; onChanged: (m: string) => Promise<void> }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    setBusy(true);
    setError("");
    try {
      if (item.type === "money") await db.deleteSupplierEntry(item.id);
      else if (item.type === "note") await db.deleteSupplierNote(item.id);
      await onChanged("মুছে ফেলা হয়েছে ✓");
    } catch (e) {
      setError(bengaliError(e));
      setBusy(false);
    }
  }

  const bal =
    balanceAfter === undefined ? null : (
      <span className="block text-xs text-slate-500">
        {balanceAfter < 0 ? `অগ্রিম ${formatTaka(-balanceAfter)}` : `এরপর দেনা ${formatTaka(balanceAfter)}`}
      </span>
    );

  let body: React.ReactNode;
  let tone = "bg-white shadow-sm";
  if (item.type === "goods") {
    const p = item.p;
    body = (
      <div className="flex justify-between gap-3">
        <span className="min-w-0">
          <span className="block font-medium">🚚 {p.productName}</span>
          <span className="block text-sm text-slate-600">
            {bnDate(p.occurredOn)} · {formatNum(p.qty)} {p.unit} × {formatTaka(p.unitCost)}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block font-bold">{formatTaka(p.total)}</span>
          {bal}
        </span>
      </div>
    );
  } else if (item.type === "money") {
    const e = item.e;
    tone = e.kind === "payment" ? "bg-green-50" : "bg-orange-50";
    body = (
      <div className="flex justify-between gap-3">
        <span className="min-w-0">
          <span className="block font-medium">{e.kind === "payment" ? "💰 টাকা দিয়েছি" : "📒 পুরোনো খাতার দেনা"}</span>
          <span className="block text-sm text-slate-600">
            {bnDate(e.occurredOn)}
            {e.note && ` · ${e.note}`}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className={`block font-bold ${e.kind === "payment" ? "text-green-700" : "text-orange-700"}`}>
            {e.kind === "payment" ? "−" : "+"}
            {formatTaka(e.amount)}
          </span>
          {bal}
        </span>
      </div>
    );
  } else {
    tone = "bg-yellow-50";
    body = (
      <div>
        <span className="block text-sm text-yellow-800">📝 {bnDate(item.n.occurredOn)}</span>
        <span className="block whitespace-pre-wrap text-yellow-950">{item.n.note}</span>
      </div>
    );
  }

  return (
    <li className={`rounded-xl p-3 ${tone}`}>
      {body}
      {item.type !== "goods" && (
        <div className="mt-1 text-right">
          {!confirm ? (
            <button onClick={() => setConfirm(true)} className="text-sm text-slate-500 underline">
              মুছুন
            </button>
          ) : (
            <span className="inline-flex items-center gap-2 text-sm">
              <span className="text-red-700">ভুল করে লেখা? মুছবেন?</span>
              <button onClick={() => setConfirm(false)} className="rounded-lg bg-white px-3 py-1 font-bold">
                না
              </button>
              <button onClick={remove} disabled={busy} className="rounded-lg bg-red-600 px-3 py-1 font-bold text-white disabled:opacity-60">
                হ্যাঁ
              </button>
            </span>
          )}
          {error && <p className="text-sm text-red-700">{error}</p>}
        </div>
      )}
    </li>
  );
}

function PayForm({ supplierId, today, onDone }: { supplierId: string; today: string; onDone: (m: string) => Promise<void> }) {
  const [kind, setKind] = useState<"payment" | "opening">("payment");
  const [amountText, setAmountText] = useState("");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const requestId = useRef(crypto.randomUUID()); // a retry of the same save is stored once

  async function save() {
    if (busyRef.current) return;
    const amount = parseTakaToPoisha(amountText);
    if (amount === null || amount <= 0) {
      setError("টাকার পরিমাণ লিখুন।");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await db.recordSupplierEntry({ requestId: requestId.current, supplierId, kind, amount, date, note: note.trim() });
      requestId.current = crypto.randomUUID();
      await onDone(kind === "payment" ? `${formatTaka(amount)} দেওয়া লেখা হয়েছে ✓` : `পুরোনো দেনা ${formatTaka(amount)} লেখা হয়েছে ✓`);
    } catch (e) {
      setError(bengaliError(e));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="space-y-2 rounded-2xl bg-white p-4 shadow-sm">
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
        <button
          onClick={() => setKind("payment")}
          className={`h-11 rounded-lg font-bold ${kind === "payment" ? "bg-white text-orange-700 shadow-sm" : "text-slate-500"}`}
        >
          টাকা দিলাম
        </button>
        <button
          onClick={() => setKind("opening")}
          className={`h-11 rounded-lg font-bold ${kind === "opening" ? "bg-white text-orange-700 shadow-sm" : "text-slate-500"}`}
        >
          পুরোনো খাতার দেনা
        </button>
      </div>
      {kind === "opening" && (
        <p className="text-sm text-slate-600">এই অ্যাপ শুরুর আগে কাগজের খাতায় এই ডিলারের কাছে যত দেনা ছিল, তা এখানে লিখুন।</p>
      )}
      <label className="block">
        <span className="mb-1 block font-medium">কত টাকা</span>
        <input value={amountText} onChange={(e) => setAmountText(e.target.value)} inputMode="decimal" placeholder="যেমন: ৫০০০" className={inputCls} />
      </label>
      <label className="block">
        <span className="mb-1 block font-medium">তারিখ</span>
        <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className={inputCls} />
      </label>
      <label className="block">
        <span className="mb-1 block font-medium">নোট (না দিলেও চলবে)</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="যেমন: বিকাশে দিলাম" className={inputCls} />
      </label>
      {error && (
        <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
          {error}
        </p>
      )}
      <button onClick={save} disabled={busy} className="h-14 w-full rounded-xl bg-emerald-600 text-lg font-bold text-white disabled:opacity-60">
        {busy ? "সেভ হচ্ছে..." : "সেভ করুন"}
      </button>
    </section>
  );
}

function NoteForm({ supplierId, today, onDone }: { supplierId: string; today: string; onDone: (m: string) => Promise<void> }) {
  const [text, setText] = useState("");
  const [date, setDate] = useState(today);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    if (busy) return;
    if (!text.trim()) {
      setError("নোট লিখুন।");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await db.addSupplierNote(supplierId, date, text.trim());
      await onDone("নোট সেভ হয়েছে ✓");
    } catch (e) {
      setError(bengaliError(e));
      setBusy(false);
    }
  }

  return (
    <section className="space-y-2 rounded-2xl bg-white p-4 shadow-sm">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={4}
        placeholder="যেমন: আগামী সপ্তাহে ২০টা ফ্যান দেবে, দাম ১৯৫০ টাকা করে"
        className={inputCls}
      />
      <label className="block">
        <span className="mb-1 block font-medium">তারিখ</span>
        <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className={inputCls} />
      </label>
      {error && (
        <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
          {error}
        </p>
      )}
      <button onClick={save} disabled={busy} className="h-14 w-full rounded-xl bg-emerald-600 text-lg font-bold text-white disabled:opacity-60">
        {busy ? "সেভ হচ্ছে..." : "নোট সেভ করুন"}
      </button>
    </section>
  );
}

function EditForm({
  dealer,
  onDone,
  onCancel,
}: {
  dealer: { id: string; name: string; phone: string; address: string; note: string };
  onDone: (m: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(dealer.name);
  const [phone, setPhone] = useState(dealer.phone);
  const [address, setAddress] = useState(dealer.address);
  const [note, setNote] = useState(dealer.note);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    if (busy) return;
    if (!name.trim()) {
      setError("ডিলারের নাম লিখুন।");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await db.updateSupplier(dealer.id, { name: name.trim(), phone: phone.trim(), address: address.trim(), note: note.trim() });
      await onDone("ডিলারের তথ্য সেভ হয়েছে ✓");
    } catch (e) {
      setError(bengaliError(e));
      setBusy(false);
    }
  }

  return (
    <section className="space-y-2 rounded-2xl bg-white p-4 shadow-sm">
      <label className="block">
        <span className="mb-1 block font-medium">নাম</span>
        <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
      </label>
      <label className="block">
        <span className="mb-1 block font-medium">মোবাইল নম্বর</span>
        <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" className={inputCls} />
      </label>
      <label className="block">
        <span className="mb-1 block font-medium">ঠিকানা</span>
        <input value={address} onChange={(e) => setAddress(e.target.value)} className={inputCls} />
      </label>
      <label className="block">
        <span className="mb-1 block font-medium">সবসময় মনে রাখার কথা (না দিলেও চলবে)</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="যেমন: ওয়ালটন ফ্যানের ডিলার, মাসের ১০ তারিখে আসে" className={inputCls} />
      </label>
      {error && (
        <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
          {error}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button onClick={onCancel} className="h-12 rounded-xl bg-slate-100 font-bold">
          বাদ দিন
        </button>
        <button onClick={save} disabled={busy} className="h-12 rounded-xl bg-emerald-600 font-bold text-white disabled:opacity-60">
          {busy ? "সেভ হচ্ছে..." : "সেভ করুন"}
        </button>
      </div>
    </section>
  );
}
