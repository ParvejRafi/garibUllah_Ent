"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { ShopProvider, useShop } from "@/lib/store";
import { LoginScreen, SetupScreen } from "./AuthScreens";

const tabs = [
  { href: "/", label: "হোম", icon: "🏠" },
  { href: "/sale", label: "বিক্রি", icon: "🛒" },
  { href: "/baki", label: "বাকি", icon: "📒" },
  { href: "/products", label: "পণ্য", icon: "📦" },
  { href: "/reports", label: "রিপোর্ট", icon: "📊" },
];

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

function Inner({ children }: { children: React.ReactNode }) {
  const path = usePathname() ?? "/";
  const { phase } = useShop();
  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );

  const isActive = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col">
      {!online && (
        <div role="alert" className="bg-red-600 px-4 py-3 text-center font-bold text-white">
          ইন্টারনেট নেই। এখন কিছু সেভ হবে না। ইন্টারনেট এলে আবার চেষ্টা করুন।
        </div>
      )}
      <main className="flex-1 px-4 pb-28 pt-4">
        {phase === "loading" && <p className="py-20 text-center text-gray-500">লোড হচ্ছে...</p>}
        {phase === "login" && <LoginScreen />}
        {phase === "setup" && <SetupScreen />}
        {phase === "ready" && children}
      </main>
      {phase === "ready" && (
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-blue-100 bg-white">
        <ul className="mx-auto flex max-w-2xl">
          {tabs.map((t) => (
            <li key={t.href} className="flex-1">
              <Link
                href={t.href}
                className={`flex flex-col items-center gap-0.5 py-2 text-sm font-medium ${
                  isActive(t.href) ? "text-blue-700" : "text-gray-500"
                }`}
              >
                <span className="text-2xl leading-none">{t.icon}</span>
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <ShopProvider>
      <Inner>{children}</Inner>
    </ShopProvider>
  );
}
