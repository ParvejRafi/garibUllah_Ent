"use client";

import { useEffect, useRef, useState } from "react";
import { formatTaka, toBn } from "@/lib/bn";
import { bnDayMonth, bnWeekday } from "@/lib/dates";
import { niceTicks, shortTaka } from "@/lib/report";

export interface Point {
  day: string; // Dhaka date key
  value: number; // poisha
}

const H = 230;
const PAD = { top: 16, right: 14, bottom: 30, left: 56 };

/**
 * One line over time (sales, profit or cash), drawn in plain SVG.
 * Tap or hover shows the day's exact amount.
 */
export function LineChart({ points, label, color = "#2563eb" }: { points: Point[]; label: string; color?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(340);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (points.length < 2) return null;

  const values = points.map((p) => p.value);
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const plotW = width - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (points.length === 1 ? plotW / 2 : (i * plotW) / (points.length - 1));
  const y = (v: number) => PAD.top + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join("");
  const zeroY = y(0);
  const area = `${line}L${x(points.length - 1).toFixed(1)},${zeroY.toFixed(1)}L${x(0).toFixed(1)},${zeroY.toFixed(1)}Z`;

  // About 5 date labels along the bottom, always the first and the last.
  const last = points.length - 1;
  const every = Math.max(1, Math.ceil(last / 4));
  const xLabels = points
    .map((p, i) => ({ p, i }))
    .filter(({ i }) => i === last || (i % every === 0 && last - i >= every / 2));

  const best = values.indexOf(Math.max(...values));
  const showDots = points.length <= 31;

  function pick(clientX: number) {
    const el = box.current;
    if (!el) return;
    const rel = clientX - el.getBoundingClientRect().left - PAD.left;
    const i = Math.round((rel / plotW) * (points.length - 1));
    setActive(Math.min(points.length - 1, Math.max(0, i)));
  }

  const a = active === null ? null : points[active];
  const tipLeft = active === null ? 0 : Math.min(Math.max(x(active), 80), width - 80);

  return (
    <div ref={box} className="relative select-none">
      <svg
        width={width}
        height={H}
        role="img"
        aria-label={`${label}: ${bnDayMonth(points[0].day)} থেকে ${bnDayMonth(points[points.length - 1].day)}`}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}
        className="touch-pan-y"
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? "#94a3b8" : "#e2e8f0"} strokeWidth={1} />
            <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill="#64748b">
              {shortTaka(t)}
            </text>
          </g>
        ))}
        {xLabels.map(({ p, i }) => (
          <text key={p.day} x={x(i)} y={H - 8} textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"} fontSize={11} fill="#64748b">
            {toBn(Number(p.day.slice(8)))}/{toBn(Number(p.day.slice(5, 7)))}
          </text>
        ))}
        <path d={area} fill={color} opacity={0.1} />
        <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {showDots &&
          points.map((p, i) => <circle key={p.day} cx={x(i)} cy={y(p.value)} r={i === active ? 5 : 3} fill={color} stroke="white" strokeWidth={2} />)}
        {active !== null && (
          <>
            <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + plotH} stroke="#334155" strokeWidth={1} strokeDasharray="3 3" />
            <circle cx={x(active)} cy={y(points[active].value)} r={6} fill={color} stroke="white" strokeWidth={2} />
          </>
        )}
        {active === null && values[best] > 0 && (
          <text x={x(best)} y={Math.max(12, y(values[best]) - 10)} textAnchor="middle" fontSize={11} fontWeight={700} fill="#0f172a">
            {shortTaka(values[best])}
          </text>
        )}
      </svg>
      {a && (
        <div
          className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-xl bg-slate-900 px-3 py-1.5 text-center text-sm text-white shadow-lg"
          style={{ left: tipLeft }}
        >
          <div className="text-xs text-slate-300">
            {bnDayMonth(a.day)}, {bnWeekday(a.day)}
          </div>
          <div className="font-bold">
            {label}: {formatTaka(a.value)}
          </div>
        </div>
      )}
    </div>
  );
}
