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
import { createSale, type SaleInput, type SaleResult } from "./sales";
import { bengaliError, isConfigured, supabase } from "./supabase";
import type { Customer, Product, ShopState, Supplier } from "./types";

const KEY = "shop-sample-v1";
const EMPTY: ShopState = { products: [], customers: [], sales: [] };

export type Phase = "loading" | "login" | "setup" | "ready";

export interface Store {
  mode: "demo" | "live";
  phase: Phase;
  ready: boolean;
  state: ShopState; // active (not archived) products
  archived: Product[];
  suppliers: Supplier[];
  photoUrls: Record<string, string>; // photo path -> temporary private link
  shopId: string | null;
  today: string;
  sell: (input: Omit<SaleInput, "dateKey">) => SaleResult;
  addCustomer: (name: string, phone: string) => Customer;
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
    (input: Omit<SaleInput, "dateKey">): SaleResult => {
      const result = createSale(state, { ...input, dateKey: dhakaDateKey() });
      if (result.ok && !result.duplicate) setState(result.state);
      return result;
    },
    [state],
  );

  const addCustomer = useCallback((name: string, phone: string): Customer => {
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

  const value = useMemo<Store>(
    () => ({
      mode: "demo",
      phase: ready ? "ready" : "loading",
      ready,
      state,
      archived: [],
      suppliers: [],
      photoUrls: {},
      shopId: null,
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
    [ready, state, today, sell, addCustomer, resetSample, clearSample],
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
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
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
    const [p, s] = await Promise.all([db.listProducts(), db.listSuppliers()]);
    setProducts(p);
    setSuppliers(s);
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
      // Sales, customers and baki come in later stages, so they are empty for now.
      state: { products: products.filter((p) => !p.archived), customers: [], sales: [] },
      archived: products.filter((p) => p.archived),
      suppliers,
      photoUrls,
      shopId,
      today,
      sell: () => ({ ok: false, error: "বিক্রি সেভ করা তৃতীয় ধাপে (Stage 3) চালু হবে।" }),
      addCustomer: () => {
        throw new Error("গ্রাহক যোগ করা তৃতীয় ধাপে চালু হবে।");
      },
      resetSample: () => {},
      clearSample: () => {},
      refresh,
      addSupplier,
      signIn,
      signOut,
      setupShop,
    }),
    [phase, products, suppliers, photoUrls, shopId, today, refresh, addSupplier, signIn, signOut, setupShop],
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
