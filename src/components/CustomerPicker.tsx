"use client";

import { useState } from "react";
import { toBn } from "@/lib/bn";
import { useShop } from "@/lib/store";

const inputCls =
  "w-full rounded-xl border-2 border-blue-200 bg-white px-3 py-3 text-xl focus:border-blue-600 focus:outline-none";

/** Choose a customer, or add a new one (name + phone). Used when a sale leaves baki. */
export function CustomerPicker({
  customerId,
  onChange,
  onError,
}: {
  customerId: string | null;
  onChange: (id: string | null) => void;
  onError: (message: string) => void;
}) {
  const { state, addCustomer } = useShop();
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");

  async function saveNewCustomer() {
    if (!newName.trim()) return onError("গ্রাহকের নাম লিখুন।");
    const phone = newPhone.replace(/\s/g, "");
    if (phone && !/^[0-9০-৯+]{6,15}$/.test(phone)) return onError("ফোন নম্বর ঠিক নেই।");
    try {
      const c = await addCustomer(newName.trim(), phone);
      onChange(c.id);
      setShowNew(false);
      setNewName("");
      setNewPhone("");
      onError("");
    } catch (e) {
      onError(e instanceof Error ? e.message : "গ্রাহক সেভ হয়নি।");
    }
  }

  return (
    <>
      <select value={customerId ?? ""} onChange={(e) => onChange(e.target.value || null)} className={inputCls}>
        <option value="">গ্রাহক বেছে নিন</option>
        {state.customers.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name} {c.phone && `(${toBn(c.phone)})`}
          </option>
        ))}
      </select>
      {!showNew ? (
        <button onClick={() => setShowNew(true)} className="h-12 w-full rounded-xl bg-white font-bold text-blue-700">
          + নতুন গ্রাহক
        </button>
      ) : (
        <div className="space-y-2">
          <input value={newName} onChange={(e) => setNewName(e.target.value)} className={inputCls} placeholder="গ্রাহকের নাম" />
          <input
            inputMode="tel"
            value={newPhone}
            onChange={(e) => setNewPhone(e.target.value)}
            className={inputCls}
            placeholder="ফোন নম্বর"
          />
          <button onClick={saveNewCustomer} className="h-12 w-full rounded-xl bg-blue-600 font-bold text-white">
            গ্রাহক সেভ করুন
          </button>
        </div>
      )}
    </>
  );
}
