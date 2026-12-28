"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { toBn } from "@/lib/bn";
import * as db from "@/lib/db";
import { useShop } from "@/lib/store";
import { bengaliError } from "@/lib/supabase";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function InstallSection() {
  const [evt, setEvt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvt(e as InstallPromptEvent);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  return (
    <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
      <h2 className="text-xl font-bold">ফোনে অ্যাপ হিসেবে রাখুন</h2>
      {installed ? (
        <p className="rounded-xl bg-green-100 p-3 font-medium text-green-800">অ্যাপ ইনস্টল হয়েছে ✓</p>
      ) : evt ? (
        <button
          onClick={async () => {
            await evt.prompt();
            await evt.userChoice;
            setEvt(null);
          }}
          className="h-14 w-full rounded-xl bg-emerald-600 text-lg font-bold text-white"
        >
          📲 হোম স্ক্রিনে যোগ করুন
        </button>
      ) : (
        <p className="text-gray-600">
          Chrome-এর উপরের ডানদিকের ⋮ মেনু চাপুন, তারপর &ldquo;Add to Home screen&rdquo; বা &ldquo;অ্যাপ ইনস্টল করুন&rdquo;
          চাপুন। iPhone-এ Safari-র শেয়ার বোতাম চেপে &ldquo;Add to Home Screen&rdquo; দিন। (ইন্টারনেটে (https) খোলা সাইটে এটা
          কাজ করে।)
        </p>
      )}
    </section>
  );
}

const LAST_BACKUP_KEY = "last-backup-v1";

function BackupSection() {
  const { today } = useShop();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [last, setLast] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LAST_BACKUP_KEY);
    } catch {
      return null;
    }
  });

  async function download() {
    if (busy) return;
    setBusy(true);
    setError("");
    setNote("");
    try {
      const { json, rows } = await db.buildBackupJson();
      const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `garib-ullah-backup-${today}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      try {
        localStorage.setItem(LAST_BACKUP_KEY, today);
      } catch {
        /* storage may be blocked; the download still worked */
      }
      setLast(today);
      setNote(`ব্যাকআপ ফাইল নামানো হয়েছে (${rows} টি লাইন)। ফাইলটা নিরাপদ জায়গায় রাখুন।`);
    } catch (e) {
      setError(bengaliError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
      <h2 className="text-xl font-bold">ব্যাকআপ</h2>
      <p className="text-gray-600">
        আপনার সব হিসাবের একটা কপি ফোনে বা কম্পিউটারে নামিয়ে রাখুন। প্রতি সপ্তাহে একবার নামানো ভালো। রাতের নিজে-নিজে ব্যাকআপ
        চালু করার নিয়ম docs/BACKUP.md ফাইলে আছে।
      </p>
      <p className="text-sm text-gray-500">{last ? `সর্বশেষ নামানো: ${toBn(last)}` : "এখনো কখনো নামানো হয়নি।"}</p>
      <button
        onClick={download}
        disabled={busy}
        className="h-14 w-full rounded-xl bg-blue-600 text-lg font-bold text-white disabled:opacity-60"
      >
        {busy ? "অপেক্ষা করুন..." : "ব্যাকআপ ডাউনলোড করুন"}
      </button>
      {note && (
        <p role="status" className="rounded-xl bg-green-100 p-3 font-medium text-green-800">
          {note}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
          {error}
        </p>
      )}
      <p className="text-xs text-gray-500">এই ফাইলে ছবি থাকে না। ফাইলটা অন্য কাউকে দেবেন না, এতে দোকানের সব তথ্য আছে।</p>
    </section>
  );
}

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
        <>
          <BackupSection />
          <InstallSection />
          <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
            <h2 className="text-xl font-bold">অ্যাকাউন্ট</h2>
            <button onClick={signOut} className="h-14 w-full rounded-xl bg-gray-100 text-lg font-bold text-gray-800">
              লগআউট
            </button>
          </section>
        </>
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
