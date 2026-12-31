// Shop calculator: + − × ÷ and %, Bengali or English digits. No eval().
//
// Percent works like a shop calculator:
//   1000 − 10%  = 900   (10% of 1000 taken off)
//   1000 + 5%   = 1050
//   200 × 15%   = 30    (15% of 200)

import { toBn } from "./bn";

export type CalcResult = { ok: true; value: number } | { ok: false; error: string };

type Tok = { t: "num"; v: number; pct: boolean } | { t: "op"; v: "+" | "-" | "*" | "/" };

const OPS: Record<string, "+" | "-" | "*" | "/"> = {
  "+": "+",
  "-": "-",
  "−": "-",
  "*": "*",
  "×": "*",
  x: "*",
  "/": "/",
  "÷": "/",
};

function tokenize(expr: string): Tok[] | null {
  const s = expr
    .replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)))
    .replace(/[,\s৳]/g, "");
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < s.length && /[0-9.]/.test(s[j])) j++;
      const text = s.slice(i, j);
      if (!/^(\d+\.?\d*|\.\d+)$/.test(text)) return null;
      let pct = false;
      if (s[j] === "%") {
        pct = true;
        j++;
      }
      out.push({ t: "num", v: Number(text), pct });
      i = j;
    } else if (OPS[c]) {
      out.push({ t: "op", v: OPS[c] });
      i++;
    } else return null;
  }
  return out;
}

/** Remove floating point noise like 0.1 + 0.2 = 0.30000000000000004. */
const clean = (n: number) => Math.round(n * 1e8) / 1e8;

export function evaluate(expr: string): CalcResult {
  const toks = tokenize(expr);
  if (!toks || toks.length === 0) return { ok: false, error: "হিসাবটি ঠিক নেই।" };

  // Leading minus: "-50 + 10"
  let pos = 0;
  let sign = 1;
  if (toks[0].t === "op" && toks[0].v === "-") {
    sign = -1;
    pos = 1;
  }

  // Read "number (×|÷ number)*" and return its value. `base` is the running
  // total of the + − chain, used for "a + b%".
  const term = (base: number | null): number | null => {
    const first = toks[pos];
    if (!first || first.t !== "num") return null;
    pos++;
    let v = first.pct ? (base === null ? first.v / 100 : (base * first.v) / 100) : first.v;
    while (pos < toks.length) {
      const op = toks[pos];
      if (op.t !== "op" || (op.v !== "*" && op.v !== "/")) break;
      const n = toks[pos + 1];
      if (!n || n.t !== "num") return null;
      pos += 2;
      const right = n.pct ? n.v / 100 : n.v;
      if (op.v === "*") v = v * right;
      else {
        if (right === 0) return Number.NaN;
        v = v / right;
      }
    }
    return v;
  };

  const firstTerm = term(null);
  if (firstTerm === null) return { ok: false, error: "হিসাবটি শেষ করুন।" };
  let total = sign * firstTerm;
  while (pos < toks.length) {
    const op = toks[pos];
    if (op.t !== "op" || (op.v !== "+" && op.v !== "-")) return { ok: false, error: "হিসাবটি ঠিক নেই।" };
    pos++;
    const t = term(total);
    if (t === null) return { ok: false, error: "হিসাবটি শেষ করুন।" };
    total = op.v === "+" ? total + t : total - t;
  }
  if (!Number.isFinite(total)) return { ok: false, error: "০ দিয়ে ভাগ করা যায় না।" };
  return { ok: true, value: clean(total) };
}

/** Show a calculator number in Bengali digits with lakh grouping, up to 2 decimals. */
export function formatCalc(n: number): string {
  const neg = n < 0;
  const fixed = Math.abs(Math.round(n * 100) / 100).toFixed(2).replace(/\.?0+$/, "");
  const [int, dec] = fixed.split(".");
  const grouped = int.length <= 3 ? int : `${int.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${int.slice(-3)}`;
  return (neg ? "−" : "") + toBn(dec ? `${grouped}.${dec}` : grouped);
}

/** The result as a taka amount to put in a money box ("1250.5"), or null if it cannot be one. */
export function asTakaInput(n: number): string | null {
  if (!Number.isFinite(n) || n < 0) return null;
  const r = Math.round(n * 100) / 100;
  return r.toFixed(2).replace(/\.?0+$/, "");
}
