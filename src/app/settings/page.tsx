"use client";

import Link from "next/link";
import { useState } from "react";
import { useShop } from "@/lib/store";

export default function SettingsPage() {
  const { mode, resetSample, clearSample, signOut } = useShop();
  const [message, setMessage] = useState("");
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="space-y-4">
      <Link href="/" className="text-lg text-blue-700">
        ← হোম
      </Link>
      <h1 className="text-2xl font-bold">সেটিংস</h1>

      {mode === "live" ? (
        <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
          <h2 className="text-xl font-bold">অ্যাকাউন্ট</h2>
          <button onClick={signOut} className="h-14 w-full rounded-xl bg-gray-100 text-lg font-bold text-gray-800">
            লগআউট
          </button>
        </section>
      ) : (
        <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
          <h2 className="text-xl font-bold">নমুনা তথ্য (ডেমো)</h2>
          <p className="text-gray-600">
            এখন অ্যাপে যে পণ্য, গ্রাহক ও বিক্রি দেখছেন সব নমুনা (নকল) তথ্য। শুধু চেষ্টা করার জন্য। আসল ডাটাবেস যুক্ত
            করলে এই নমুনা আর দেখা যাবে না।
          </p>
          <button
            onClick={() => {
              resetSample();
              setMessage("নমুনা তথ্য আবার দেওয়া হয়েছে।");
            }}
            className="h-14 w-full rounded-xl bg-blue-600 text-lg font-bold text-white"
          >
            নমুনা তথ্য আবার দিন
          </button>
          {!confirming ? (
            <button
              onClick={() => setConfirming(true)}
              className="h-14 w-full rounded-xl bg-red-100 text-lg font-bold text-red-700"
            >
              সব নমুনা তথ্য মুছুন
            </button>
          ) : (
            <div className="space-y-2 rounded-xl bg-red-50 p-3">
              <p className="font-bold text-red-800">সব নমুনা পণ্য, গ্রাহক ও বিক্রি মুছে যাবে। নিশ্চিত?</p>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => setConfirming(false)} className="h-12 rounded-xl bg-white font-bold">
                  না, থাক
                </button>
                <button
                  onClick={() => {
                    clearSample();
                    setConfirming(false);
                    setMessage("নমুনা তথ্য মুছে ফেলা হয়েছে।");
                  }}
                  className="h-12 rounded-xl bg-red-600 font-bold text-white"
                >
                  হ্যাঁ, মুছুন
                </button>
              </div>
            </div>
          )}
          {message && (
            <p role="status" className="rounded-xl bg-green-100 p-3 font-medium text-green-800">
              {message}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
