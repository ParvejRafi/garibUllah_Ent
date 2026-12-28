"use client";

// One store, two modes:
//  - demo: no Supabase settings -> sample data kept in this browser (Stage 1)
//  - live: Supabase settings present -> login + real database
// Screens use useShop() and do not care which mode is running.

import type { Session } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { dhakaDateKey } from "./dates";
import * as db from "./db";
import { buildSampleState } from "./sampleData";
import { createSale } from "./sales";
import { bengaliError, isConfigured, supabase } from "./supabase";
import { daySummary, totalDue } from "./stats";
import type { Customer, Product, ShopState, Summary, Supplier } from "./types";

const KEY = "shop-sample-v1";
const EMPTY: ShopState = { products: [], customers: [], sales: [] };
const EMPTY_SUMMARY: Summary = { sales: 0, profit: 0, cashReceived: 0, totalDue: 0 };

export type Phase = "loading" | "login" | "setup" | "ready";

export interface SellInput {
  id: string; // made once per sale screen; a repeat of the same id is saved only once
  lines: { productId: string; qty: number; unitPrice: number }[]; // poisha
  discount: number; // poisha
  paid: number; // poisha
  customerId: string | null;
}

export type SellResult = { ok: true; total: number; due: number } | { ok: false; error: string };

export interface Store {
  mode: "demo" | "live";
  phase: Phase;
  ready: boolean;
  state: ShopState; // active (not archived) products
  archived: Product[];
  suppliers: Supplier[];
  photoUrls: Record<string, string>; // photo path -> temporary private link
  summary: Summary; // today's numbers
  popularity: Record<string, { qty: number; last: string }>; // units sold in the last 90 days
  shopId: string | null;
  shopName: string;
  today: string;
  sell: (input: SellInput) => Promise<SellResult>;
  addCustomer: (name: string, phone: string) => Promise<Customer>;
  resetSample: () => void;
  clearSample: () => void;
  refresh: () => Promise<void>;
  addSupplier: (name: string, phone: string) => Promise<Supplier>;
  signIn: (email: string, password: string) => Promise<string | null>; // error text or null
  signOut: () => Promise<void>;
  setupShop: (name: string) => Promise<string | null>;
}

const Ctx = createContext<Store | null>(null);

// ---------------------------------------------------------------- demo mode

function load(): ShopState | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as ShopState) : null;
  } catch {
    return null;
  }
}

function save(state: ShopState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage may be blocked; the app still works until reload */
  }
}

const noop = async () => {};

function DemoProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ShopState>(EMPTY);
  const [ready, setReady] = useState(false);
  const today = dhakaDateKey();

  useEffect(() => {
    // Load saved data once on the phone; first visit gets the sample shop.
    const saved = load();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState(saved ?? buildSampleState(dhakaDateKey()));
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready) save(state);
  }, [state, ready]);

  const sell = useCallback(
    async (input: SellInput): Promise<SellResult> => {
      const result = createSale(state, { ...input, dateKey: dhakaDateKey() });
      if (!result.ok) return result;
      if (!result.duplicate) setState(result.state);
      return { ok: true, total: result.sale.total, due: result.sale.due };
    },
    [state],
  );

  const addCustomer = useCallback(async (name: string, phone: string): Promise<Customer> => {
    const c: Customer = { id: crypto.randomUUID(), name, phone, isSample: false };
    setState((s) => ({ ...s, customers: [...s.customers, c] }));
    return c;
  }, []);

  const resetSample = useCallback(() => setState(buildSampleState(dhakaDateKey())), []);

  const clearSample = useCallback(
    () =>
      setState((s) => ({
        products: s.products.filter((p) => !p.isSample),
        customers: s.customers.filter((c) => !c.isSample),
        sales: s.sales.filter((x) => !x.isSample),
      })),
    [],
  );

  const summary = useMemo<Summary>(() => {
    const d = daySummary(state, today);
    return { sales: d.sales, profit: d.profit, cashReceived: d.cashReceived, totalDue: totalDue(state.sales) };
  }, [state, today]);

  const popularity = useMemo(() => {
    const m: Record<string, { qty: number; last: string }> = {};
    for (const s of state.sales)
      for (const l of s.lines) {
        const cur = m[l.productId] ?? { qty: 0, last: "" };
        m[l.productId] = { qty: cur.qty + l.qty, last: s.dateKey > cur.last ? s.dateKey : cur.last };
      }
    return m;
  }, [state.sales]);

  const value = useMemo<Store>(
    () => ({
      mode: "demo",
      phase: ready ? "ready" : "loading",
      ready,
      state,
      archived: [],
      suppliers: [],
      photoUrls: {},
      summary,
      popularity,
      shopId: null,
      shopName: "নমুনা দোকান",
      today,
      sell,
      addCustomer,
      resetSample,
      clearSample,
      refresh: noop,
      addSupplier: async () => {
        throw new Error("ডেমো মোডে এটা নেই।");
      },
      signIn: async () => null,
      signOut: noop,
      setupShop: async () => null,
    }),
    [ready, state, summary, popularity, today, sell, addCustomer, resetSample, clearSample],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// ---------------------------------------------------------------- live mode

function LiveProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [shopId, setShopId] = useState<string | null>(null);
  const [shopChecked, setShopChecked] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [summary, setSummary] = useState<Summary>(EMPTY_SUMMARY);
  const [shopName, setShopName] = useState("");
  const [popularity, setPopularity] = useState<Record<string, { qty: number; last: string }>>({});
  const today = dhakaDateKey();
  const userId = session?.user.id ?? null;

  useEffect(() => {
    supabase!.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthChecked(true);
    });
    const { data } = supabase!.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const refresh = useCallback(async () => {
    const [p, s, c, sum, name, pop] = await Promise.all([
      db.listProducts(),
      db.listSuppliers(),
      db.listCustomers(),
      db.getSummary(dhakaDateKey()),
      db.getShopName(),
      db.getPopularity(dhakaDateKey()),
    ]);
    setShopName(name);
    setPopularity(pop);
    setProducts(p);
    setSuppliers(s);
    setCustomers(c);
    setSummary(sum);
    const paths = p.map((x) => x.photoPath).filter((x): x is string => Boolean(x));
    setPhotoUrls(await db.signedPhotoUrls(paths));
  }, []);

  // After login: find the shop, then load its data.
  useEffect(() => {
    if (!userId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setShopId(null);
      setShopChecked(false);
      setProducts([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const id = await db.getMyShopId();
        if (cancelled) return;
        setShopId(id);
        if (id) await refresh();
      } catch {
        /* the screens show an error when they reload; keep the login */
      } finally {
        if (!cancelled) setShopChecked(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, refresh]);

  const signIn = useCallback(async (email: string, password: string) => {
    try {
      const { error } = await supabase!.auth.signInWithPassword({ email, password });
      return error ? bengaliError(error) : null;
    } catch (e) {
      return bengaliError(e);
    }
  }, []);

  const signOut = useCallback(async () => {
    await supabase!.auth.signOut();
  }, []);

  const setupShop = useCallback(
    async (name: string) => {
      try {
        await db.createShop(name);
        setShopId(await db.getMyShopId());
        await refresh();
        return null;
      } catch (e) {
        return bengaliError(e);
      }
    },
    [refresh],
  );

  const addSupplier = useCallback(async (name: string, phone: string) => {
    const s = await db.createSupplier(name, phone);
    setSuppliers((list) => [...list, s].sort((a, b) => a.name.localeCompare(b.name)));
    return s;
  }, []);

  const addCustomer = useCallback(async (name: string, phone: string) => {
    const c = await db.createCustomer(name, phone);
    setCustomers((list) => [...list, c].sort((a, b) => a.name.localeCompare(b.name)));
    return c;
  }, []);

  // One database transaction. A failure (for example no internet) saves nothing.
  const sell = useCallback(
    async (input: SellInput): Promise<SellResult> => {
      try {
        await db.recordSale({
          requestId: input.id,
          customerId: input.customerId,
          lines: input.lines,
          discount: input.discount,
          paid: input.paid,
        });
      } catch (e) {
        return { ok: false, error: bengaliError(e) };
      }
      const gross = input.lines.reduce((a, l) => a + l.qty * l.unitPrice, 0);
      const total = gross - input.discount;
      // The sale is saved. Reloading the numbers is best effort.
      refresh().catch(() => {});
      return { ok: true, total, due: total - input.paid };
    },
    [refresh],
  );

  let phase: Phase = "ready";
  if (!authChecked) phase = "loading";
  else if (!session) phase = "login";
  else if (!shopChecked) phase = "loading";
  else if (!shopId) phase = "setup";

  const value = useMemo<Store>(
    () => ({
      mode: "live",
      phase,
      ready: phase === "ready",
      // Baki, payments and reports come in later stages.
      state: { products: products.filter((p) => !p.archived), customers, sales: [] },
      archived: products.filter((p) => p.archived),
      suppliers,
      photoUrls,
      summary,
      popularity,
      shopId,
      shopName,
      today,
      sell,
      addCustomer,
      resetSample: () => {},
      clearSample: () => {},
      refresh,
      addSupplier,
      signIn,
      signOut,
      setupShop,
    }),
    [phase, products, customers, suppliers, photoUrls, summary, popularity, shopId, shopName, today, sell, addCustomer, refresh, addSupplier, signIn, signOut, setupShop],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function ShopProvider({ children }: { children: React.ReactNode }) {
  return isConfigured ? <LiveProvider>{children}</LiveProvider> : <DemoProvider>{children}</DemoProvider>;
}

export function useShop(): Store {
  const v = useContext(Ctx);
  if (!v) throw new Error("useShop must be used inside ShopProvider");
  return v;
}
