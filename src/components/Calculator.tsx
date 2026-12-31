"use client";

import { useEffect, useState } from "react";
import { toBn } from "@/lib/bn";
import { asTakaInput, evaluate, formatCalc } from "@/lib/calc";

const OPS = ["+", "−", "×", "÷"];

const KEYS: string[][] = [
  ["C", "⌫", "%", "÷"],
  ["7", "8", "9", "×"],
  ["4", "5", "6", "−"],
  ["1", "2", "3", "+"],
  ["00", "0", ".", "="],
];

/**
 * Bottom-sheet calculator. With `onUse` it shows a button that puts the
 * result into the money box that opened it.
 */
export function Calculator({
  onClose,
  onUse,
  start = "",
}: {
  onClose: () => void;
  onUse?: (takaText: string) => void;
  start?: string;
}) {
  const [expr, setExpr] = useState(start);
  const [note, setNote] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const result = expr ? evaluate(expr) : null;
  const last = expr.slice(-1);

  function press(k: string) {
    setNote("");
    if (k === "C") return setExpr("");
    if (k === "⌫") return setExpr(expr.slice(0, -1));
    if (k === "=") {
      if (!result) return;
      if (!result.ok) return setNote(result.error);
      return setExpr(String(result.value).replace("-", "−"));
    }
    if (OPS.includes(k)) {
      if (!expr) return setExpr(k === "−" ? "−" : "");
      // a second operator replaces the first: "5+×" -> "5×"
      return setExpr(OPS.includes(last) ? expr.slice(0, -1) + k : expr + k);
    }
    if (k === "%") {
      if (!/[0-9]/.test(last)) return;
      return setExpr(expr + "%");
    }
    if (k === ".") {
      const tail = expr.split(/[+−×÷]/).pop() ?? "";
      if (tail.includes(".")) return;
      return setExpr(expr + (tail === "" ? "0." : "."));
    }
    if (last === "%") return setExpr(expr + "×" + k);
    setExpr(expr + k);
  }

  const takaText = result && result.ok ? asTakaInput(result.value) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 print:hidden" onClick={onClose}>
      <div
        role="dialog"
        aria-label="ক্যালকুলেটর"
        className="w-full max-w-md rounded-t-3xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-2 flex items-center justify-between">
          <span className="font-bold text-slate-600">🧮 ক্যালকুলেটর</span>
          <button onClick={onClose} className="h-10 rounded-full bg-slate-100 px-4 font-bold text-slate-700">
            বন্ধ করুন
          </button>
        </div>
        <div className="rounded-2xl bg-slate-900 p-4 text-right text-white">
          <div className="min-h-[1.75rem] break-all text-xl text-slate-300">{toBn(expr) || "০"}</div>
          <div className="min-h-[2.75rem] text-4xl font-bold">
            {result && result.ok ? `= ${formatCalc(result.value)}` : ""}
          </div>
          {note && <div className="text-sm text-red-300">{note}</div>}
        </div>
        <div className="mt-3 grid grid-cols-4 gap-2">
          {KEYS.flat().map((k) => {
            const op = OPS.includes(k) || k === "%";
            const cls =
              k === "="
                ? "bg-emerald-600 text-white"
                : k === "C"
                  ? "bg-red-100 text-red-700"
                  : k === "⌫"
                    ? "bg-slate-200 text-slate-700"
                    : op
                      ? "bg-blue-100 text-blue-800"
                      : "bg-slate-100 text-slate-900";
            return (
              <button
                key={k}
                onClick={() => press(k)}
                aria-label={k === "⌫" ? "একটা মুছুন" : k === "C" ? "সব মুছুন" : k}
                className={`h-14 rounded-2xl text-2xl font-bold active:scale-95 ${cls}`}
              >
                {toBn(k)}
              </button>
            );
          })}
        </div>
        {onUse && (
          <button
            onClick={() => takaText !== null && onUse(takaText)}
            disabled={takaText === null || Number(takaText) <= 0}
            className="mt-3 h-14 w-full rounded-2xl bg-blue-600 text-xl font-bold text-white disabled:opacity-40"
          >
            ✓ এই টাকা বসান{takaText !== null && Number(takaText) > 0 ? ` (৳${formatCalc(Number(takaText))})` : ""}
          </button>
        )}
      </div>
    </div>
  );
}
