"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { ShopProvider, useShop } from "@/lib/store";
import { LoginScreen, SetupScreen } from "./AuthScreens";
import { Calculator } from "./Calculator";
import { ShopFront } from "./ShopFront";

import { SHOP_NAME, SHOP_TAGLINE } from "@/lib/brand";
import { BookIcon, BoxIcon, CalcIcon, CartIcon, ChartIcon, GearIcon, HomeIcon, ShopIcon } from "./Icons";

const tabs = [
  { href: "/", label: "হোম", icon: HomeIcon },
  { href: "/sale", label: "বিক্রি", icon: CartIcon },
  { href: "/baki", label: "বাকি", icon: BookIcon },
  { href: "/products", label: "পণ্য", icon: BoxIcon },
  { href: "/reports", label: "রিপোর্ট", icon: ChartIcon },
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
  const [calcOpen, setCalcOpen] = useState(false);
  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );

  // The public shop website has no app menu. Visitors at "/" who are not
  // logged in see the shop website; its "লগইন" button opens the login form.
  if (path.startsWith("/shop")) return <>{children}</>;
  if (path === "/" && phase === "login") return <ShopFront />;

  const isActive = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col bg-[var(--background)] sm:shadow-xl print:max-w-none print:bg-white print:shadow-none">
      {phase === "ready" && (
        <header className="sticky top-0 z-30 bg-gradient-to-r from-blue-900 to-blue-700 text-white shadow-md print:hidden">
          <div className="flex items-center gap-3 px-4 py-3">
            <Link href="/" className="flex min-w-0 flex-1 items-center gap-3" aria-label="হোম">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
                <ShopIcon className="h-6 w-6" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-lg font-bold leading-tight">{SHOP_NAME}</span>
                <span className="block truncate text-xs text-blue-100">{SHOP_TAGLINE}</span>
              </span>
            </Link>
            <button
              onClick={() => setCalcOpen(true)}
              aria-label="ক্যালকুলেটর"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 hover:bg-white/25"
            >
              <CalcIcon className="h-5 w-5" />
            </button>
            <Link
              href="/settings"
              aria-label="সেটিংস"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 hover:bg-white/25"
            >
              <GearIcon className="h-5 w-5" />
            </Link>
          </div>
          {!online && (
            <div role="alert" className="bg-red-600 px-4 py-2 text-center text-sm font-bold">
              ইন্টারনেট নেই। এখন কিছু সেভ হবে না। ইন্টারনেট এলে আবার চেষ্টা করুন।
            </div>
          )}
        </header>
      )}
      {phase !== "ready" && !online && (
        <div role="alert" className="bg-red-600 px-4 py-3 text-center font-bold text-white">
          ইন্টারনেট নেই। এখন কিছু সেভ হবে না। ইন্টারনেট এলে আবার চেষ্টা করুন।
        </div>
      )}
      <main className="flex-1 px-4 pb-28 pt-4 print:p-0">
        {phase === "loading" && <p className="py-20 text-center text-gray-500">লোড হচ্ছে...</p>}
        {phase === "login" && <LoginScreen />}
        {phase === "setup" && <SetupScreen />}
        {phase === "ready" && (
          <div key={path} className="page-in">
            {children}
          </div>
        )}
      </main>
      {phase === "ready" && (
        <nav className="fixed inset-x-0 bottom-0 z-20 print:hidden border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
          <ul className="mx-auto flex max-w-2xl px-1">
            {tabs.map((t) => {
              const on = isActive(t.href);
              const Icon = t.icon;
              return (
                <li key={t.href} className="flex-1">
                  <Link
                    href={t.href}
                    aria-current={on ? "page" : undefined}
                    className={`flex flex-col items-center gap-0.5 py-2 text-xs font-bold ${on ? "text-blue-800" : "text-slate-500"}`}
                  >
                    <span className={`flex h-8 w-14 items-center justify-center rounded-full transition-colors ${on ? "bg-blue-100" : ""}`}>
                      <Icon className="h-6 w-6" />
                    </span>
                    {t.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
      {calcOpen && <Calculator onClose={() => setCalcOpen(false)} />}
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
