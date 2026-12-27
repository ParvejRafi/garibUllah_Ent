"use client";

// Stage 1 store: keeps everything in this phone's browser (localStorage).
// Stage 2 replaces this with the real Supabase database.

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { dhakaDateKey } from "./dates";
import { buildSampleState } from "./sampleData";
import { createSale, type SaleInput, type SaleResult } from "./sales";
import type { Customer, ShopState } from "./types";

const KEY = "shop-sample-v1";
const EMPTY: ShopState = { products: [], customers: [], sales: [] };

interface Store {
  ready: boolean;
  state: ShopState;
  today: string;
  sell: (input: Omit<SaleInput, "dateKey">) => SaleResult;
  addCustomer: (name: string, phone: string) => Customer;
  resetSample: () => void;
  clearSample: () => void;
}

const Ctx = createContext<Store | null>(null);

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

export function ShopProvider({ children }: { children: React.ReactNode }) {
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

  const value = useMemo(
    () => ({ ready, state, today, sell, addCustomer, resetSample, clearSample }),
    [ready, state, today, sell, addCustomer, resetSample, clearSample],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useShop(): Store {
  const v = useContext(Ctx);
  if (!v) throw new Error("useShop must be used inside ShopProvider");
  return v;
}
