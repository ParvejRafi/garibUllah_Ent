import { describe, expect, it } from "vitest";
import { asTakaInput, evaluate, formatCalc } from "./calc";

const val = (e: string) => {
  const r = evaluate(e);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

describe("calculator", () => {
  it("does + − × ÷ with × and ÷ first", () => {
    expect(val("2400+150")).toBe(2550);
    expect(val("2400×2+150×3")).toBe(5250);
    expect(val("1000−250÷5")).toBe(950);
    expect(val("-50+10")).toBe(-40);
  });

  it("reads Bengali digits, commas and the taka sign", () => {
    expect(val("২,৪০০ × ৩")).toBe(7200);
    expect(val("৳১৫০.৫০ + ৳৯.৫০")).toBe(160);
  });

  it("percent works like a shop calculator", () => {
    expect(val("1000-10%")).toBe(900);
    expect(val("1000+5%")).toBe(1050);
    expect(val("200×15%")).toBe(30);
    expect(val("10%")).toBe(0.1);
  });

  it("has no floating point noise", () => {
    expect(val("0.1+0.2")).toBe(0.3);
    expect(val("19.99×3")).toBe(59.97);
  });

  it("explains wrong or unfinished sums", () => {
    expect(evaluate("100+").ok).toBe(false);
    expect(evaluate("").ok).toBe(false);
    expect(evaluate("1..2").ok).toBe(false);
    expect(evaluate("abc").ok).toBe(false);
    const r = evaluate("5÷0");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("০ দিয়ে ভাগ");
  });

  it("shows results in Bengali with lakh grouping", () => {
    expect(formatCalc(1234567)).toBe("১২,৩৪,৫৬৭");
    expect(formatCalc(2550.5)).toBe("২,৫৫০.৫");
    expect(formatCalc(-40)).toBe("−৪০");
    expect(formatCalc(1 / 3)).toBe("০.৩৩");
  });

  it("turns a result into a taka amount for a money box", () => {
    expect(asTakaInput(2550)).toBe("2550");
    expect(asTakaInput(160.456)).toBe("160.46");
    expect(asTakaInput(-5)).toBeNull();
  });
});
