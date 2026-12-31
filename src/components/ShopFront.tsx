// The public shop website: what visitors see before login.
// Design idea: a lit shop signboard at night — deep navy board, warm bulb light.

import { Galada } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import { toBn } from "@/lib/bn";
import { OWNER_NAME, SHOP_NAME } from "@/lib/brand";
import { CATEGORIES, PHOTO_CREDITS, PROMISES, SHOP_CONTACT } from "@/lib/shopfront";
import { ShopIcon } from "./Icons";

const sign = Galada({ subsets: ["bengali", "latin"], weight: "400", display: "swap" });

const tel = (n: string) => `tel:${n.replace(/[^\d+]/g, "")}`;
const wa = (n: string) => {
  const d = n.replace(/\D/g, "");
  return `https://wa.me/${d.startsWith("880") ? d : d.startsWith("0") ? "88" + d : d}`;
};

// The signboard name: first words big, the last word ("এন্টারপ্রাইজ") under it.
const words = SHOP_NAME.split(" ");
const signTop = words.length > 1 ? words.slice(0, -1).join(" ") : SHOP_NAME;
const signBottom = words.length > 1 ? words[words.length - 1] : "";

function Bulbs({ count }: { count: number }) {
  return (
    <div className="sf-bulbs flex justify-between px-3" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="sf-bulb" style={{ animationDelay: `${i * 70}ms` }} />
      ))}
    </div>
  );
}

function PhoneIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M5 3.5h3l1.6 4.2-2 1.3a11 11 0 0 0 5.4 5.4l1.3-2 4.2 1.6v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 3 5.7a2 2 0 0 1 2-2.2z" />
    </svg>
  );
}

export function ShopFront() {
  const c = SHOP_CONTACT;
  const year = toBn(new Date().getFullYear());
  const hasVisit = Boolean(c.address || c.hours || c.phone || c.whatsapp || c.mapUrl);

  return (
    <div className="sf min-h-dvh bg-[#F6F7FB] text-[#1B2335]">
      {/* Top bar */}
      <header className="sticky top-0 z-30 bg-[#13235B]/95 text-white backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 text-[#FFB627]">
            <ShopIcon className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1 truncate font-bold">{SHOP_NAME}</span>
          <Link
            href="/login/"
            className="shrink-0 rounded-full bg-[#FFB627] px-5 py-2 font-bold text-[#13235B] hover:bg-[#ffc54d]"
          >
            লগইন
          </Link>
        </div>
      </header>

      {/* Hero: the signboard over warm light */}
      <section className="relative isolate overflow-hidden bg-[#0C1740] text-white">
        <Image src="/shop/hero.webp" alt="" fill priority sizes="100vw" className="-z-10 object-cover opacity-75" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-[#0C1740]/30 via-[#0C1740]/65 to-[#0C1740]" />
        <div className="mx-auto max-w-5xl px-4 pb-14 pt-10 sm:pb-20 sm:pt-16">
          <div className="sf-board mx-auto max-w-xl rounded-2xl border-2 border-[#FFB627]/70 bg-[#13235B]/85 pb-6 pt-3 text-center shadow-[0_0_60px_rgba(255,182,39,0.25)]">
            <Bulbs count={11} />
            <h1 className={`${sign.className} sf-glow mt-3 px-4 text-[clamp(2.6rem,11vw,4.6rem)] leading-[1.15] text-[#FFD27A]`}>
              {signTop}
            </h1>
            {signBottom && (
              <div className={`${sign.className} text-[clamp(1.6rem,6vw,2.4rem)] leading-tight text-white`}>{signBottom}</div>
            )}
            <div className="mx-auto mt-4 h-px w-24 bg-[#FFB627]/60" />
            <p className="mt-3 px-4 text-lg text-blue-100">ইলেকট্রিক ও ইলেকট্রনিক্সের দোকান</p>
          </div>

          <p className="mx-auto mt-8 max-w-xl text-center text-xl leading-relaxed text-white/90">
            ফ্যান, লাইট, সুইচ-সকেট, চার্জার, হেডফোন, স্পিকার আর ঘরের দরকারি যন্ত্র — সব এক জায়গায়।
          </p>
          <div className="mx-auto mt-6 flex max-w-xl flex-col gap-3 sm:flex-row sm:justify-center">
            {c.phone && (
              <a href={tel(c.phone)} className="flex h-14 items-center justify-center gap-2 rounded-xl bg-[#FFB627] px-6 text-lg font-bold text-[#13235B]">
                <PhoneIcon className="h-5 w-5" /> ফোন করুন
              </a>
            )}
            <a href="#products" className="flex h-14 items-center justify-center rounded-xl border-2 border-white/40 px-6 text-lg font-bold text-white hover:bg-white/10">
              দোকানে কী কী পাবেন
            </a>
          </div>
        </div>
      </section>

      {/* Products */}
      <section id="products" className="mx-auto max-w-5xl scroll-mt-16 px-4 py-12">
        <h2 className="text-3xl font-bold text-[#13235B]">দোকানে যা পাবেন</h2>
        <p className="mt-2 max-w-prose text-lg text-slate-600">
          ঘর, দোকান আর অফিসের ইলেকট্রিক জিনিস। আপনার দরকারের জিনিসটি না দেখলে জিজ্ঞেস করুন।
        </p>
        <ul className="mt-6 grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-x-5 md:grid-cols-3 lg:grid-cols-4">
          {CATEGORIES.map((cat) => (
            <li key={cat.image}>
              <figure>
                <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-slate-200">
                  <Image
                    src={`/shop/${cat.image}.webp`}
                    alt={cat.name}
                    fill
                    sizes="(min-width: 1024px) 240px, (min-width: 768px) 30vw, 46vw"
                    className="object-cover"
                  />
                </div>
                <figcaption className="mt-2">
                  <span className="block text-lg font-bold leading-snug">{cat.name}</span>
                  <span className="block text-sm leading-snug text-slate-500">{cat.items}</span>
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
      </section>

      {/* Promises */}
      <section className="border-y border-slate-200 bg-white">
        <div className="mx-auto grid max-w-5xl gap-8 px-4 py-12 md:grid-cols-3">
          {PROMISES.map((p) => (
            <div key={p.title} className="border-l-4 border-[#FFB627] pl-4">
              <h3 className="text-xl font-bold text-[#13235B]">{p.title}</h3>
              <p className="mt-1 leading-relaxed text-slate-600">{p.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Visit */}
      <section className="bg-[#13235B] text-white">
        <div className="mx-auto max-w-5xl px-4 py-12">
          <h2 className="text-3xl font-bold">দোকানে আসুন</h2>
          {hasVisit ? (
            <div className="mt-5 grid gap-6 md:grid-cols-2">
              <dl className="space-y-4 text-lg">
                {c.address && (
                  <div>
                    <dt className="text-sm text-blue-200">ঠিকানা</dt>
                    <dd>{c.address}</dd>
                  </div>
                )}
                {c.hours && (
                  <div>
                    <dt className="text-sm text-blue-200">খোলা থাকে</dt>
                    <dd>{c.hours}</dd>
                  </div>
                )}
                {c.phone && (
                  <div>
                    <dt className="text-sm text-blue-200">ফোন</dt>
                    <dd>
                      <a href={tel(c.phone)} className="underline decoration-[#FFB627] underline-offset-4">
                        {toBn(c.phone)}
                      </a>
                    </dd>
                  </div>
                )}
              </dl>
              <div className="flex flex-col gap-3">
                {c.phone && (
                  <a href={tel(c.phone)} className="flex h-14 items-center justify-center gap-2 rounded-xl bg-[#FFB627] text-lg font-bold text-[#13235B]">
                    <PhoneIcon className="h-5 w-5" /> ফোন করুন
                  </a>
                )}
                {c.whatsapp && (
                  <a href={wa(c.whatsapp)} target="_blank" rel="noopener noreferrer" className="flex h-14 items-center justify-center rounded-xl bg-[#0E9F6E] text-lg font-bold text-white">
                    WhatsApp-এ মেসেজ দিন
                  </a>
                )}
                {c.mapUrl && (
                  <a href={c.mapUrl} target="_blank" rel="noopener noreferrer" className="flex h-14 items-center justify-center rounded-xl border-2 border-white/40 text-lg font-bold">
                    ম্যাপে দোকান দেখুন
                  </a>
                )}
              </div>
            </div>
          ) : (
            <p className="mt-3 max-w-prose text-lg text-blue-100">দাম জানতে বা কোন মাল আছে দেখতে সরাসরি দোকানে চলে আসুন।</p>
          )}
        </div>
      </section>

      <footer className="bg-[#0C1740] text-blue-200">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-6 text-sm sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="font-bold text-white">{SHOP_NAME}</div>
            <div>
              স্বত্বাধিকারী: {OWNER_NAME} · © {year}
            </div>
          </div>
          <Link href="/login/" className="text-blue-200 underline underline-offset-4 hover:text-white">
            দোকানের হিসাবের অ্যাপে লগইন
          </Link>
        </div>
        <details className="mx-auto max-w-5xl px-4 pb-6 text-xs text-blue-300">
          <summary className="cursor-pointer">ছবির সূত্র</summary>
          <ul className="mt-2 space-y-1">
            {PHOTO_CREDITS.map((p) => (
              <li key={p.source}>
                <a href={p.source} target="_blank" rel="noopener noreferrer" className="underline">
                  {p.creator}
                </a>{" "}
                ({p.license})
              </li>
            ))}
          </ul>
          <p className="mt-2">ছবিগুলো ওয়েবসাইটের জন্য কেটে ছোট করা হয়েছে।</p>
        </details>
      </footer>
    </div>
  );
}
