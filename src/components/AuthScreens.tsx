"use client";

import Link from "next/link";
import { useState } from "react";
import { SHOP_NAME, SHOP_TAGLINE } from "@/lib/brand";
import { useShop } from "@/lib/store";
import { ShopIcon } from "./Icons";

const inputCls =
  "w-full rounded-xl border-2 border-blue-200 bg-white px-3 py-3 text-xl focus:border-blue-600 focus:outline-none";

export function LoginScreen() {
  const { signIn } = useShop();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!email.trim() || !password) return setError("ইমেইল ও পাসওয়ার্ড লিখুন।");
    setBusy(true);
    setError("");
    const err = await signIn(email.trim(), password);
    setBusy(false);
    if (err) setError(err);
  }

  return (
    <form onSubmit={submit} className="space-y-4 py-8">
      <Link href="/" className="text-lg text-blue-700">
        ← দোকানের ওয়েবসাইট
      </Link>
      <div className="rounded-3xl bg-gradient-to-br from-blue-900 to-blue-600 px-4 py-8 text-center text-white shadow-lg">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-white/15">
          <ShopIcon className="h-9 w-9" />
        </span>
        <h1 className="mt-3 text-3xl font-bold">{SHOP_NAME}</h1>
        <p className="mt-1 text-blue-100">{SHOP_TAGLINE}</p>
      </div>
      <p className="text-center text-lg font-bold text-slate-700">লগইন করুন</p>
      <input
        type="email"
        autoComplete="username"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className={inputCls}
        placeholder="ইমেইল"
      />
      <input
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        className={inputCls}
        placeholder="পাসওয়ার্ড"
      />
      {error && (
        <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="h-16 w-full rounded-2xl bg-blue-600 text-xl font-bold text-white disabled:opacity-60"
      >
        {busy ? "অপেক্ষা করুন..." : "লগইন"}
      </button>
    </form>
  );
}

export function SetupScreen() {
  const { setupShop, signOut } = useShop();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const err = await setupShop(name);
    setBusy(false);
    if (err) setError(err);
  }

  return (
    <form onSubmit={submit} className="space-y-4 py-10">
      <div className="text-center">
        <div className="text-6xl">🏪</div>
        <h1 className="mt-2 text-2xl font-bold">আপনার দোকানের নাম</h1>
        <p className="text-gray-600">এটা শুধু একবারই লাগবে।</p>
      </div>
      <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="দোকানের নাম" />
      {error && (
        <p role="alert" className="rounded-xl bg-red-100 p-3 font-medium text-red-800">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="h-16 w-full rounded-2xl bg-emerald-600 text-xl font-bold text-white disabled:opacity-60"
      >
        {busy ? "অপেক্ষা করুন..." : "দোকান তৈরি করুন"}
      </button>
      <button type="button" onClick={signOut} className="w-full text-lg text-gray-500 underline">
        লগআউট
      </button>
    </form>
  );
}
