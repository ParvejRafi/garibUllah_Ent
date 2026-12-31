import { describe, expect, it } from "vitest";
import { bnDate, bnDayMonth, bnTime, bnWeekday } from "./dates";
import { niceTicks, rangeFor, shortTaka, sumDays } from "./report";
import type { DayNumbers } from "./types";

const day = (d: string, sales: number, extra: Partial<DayNumbers> = {}): DayNumbers => ({
  day: d,
  sales,
  profit: 0,
  cashReceived: 0,
  cashAtSale: 0,
  bakiGiven: 0,
  collected: 0,
  refunded: 0,
  returnsValue: 0,
  bills: 0,
  noCostSales: 0,
  ...extra,
});

describe("date ranges", () => {
  it("today, 7 days, 30 days, this month, last month", () => {
    const t = "2026-12-31";
    expect(rangeFor("today", t, "", "")).toEqual([t, t]);
    expect(rangeFor("7", t, "", "")).toEqual(["2026-12-25", t]);
    expect(rangeFor("30", t, "", "")).toEqual(["2026-12-02", t]);
    expect(rangeFor("month", t, "", "")).toEqual(["2026-12-01", t]);
    expect(rangeFor("lastMonth", t, "", "")).toEqual(["2026-11-01", "2026-11-30"]);
    expect(rangeFor("lastMonth", "2027-01-15", "", "")).toEqual(["2026-12-01", "2026-12-31"]);
    expect(rangeFor("lastMonth", "2028-03-10", "", "")).toEqual(["2028-02-01", "2028-02-29"]);
    expect(rangeFor("custom", t, "2026-10-01", "2026-10-31")).toEqual(["2026-10-01", "2026-10-31"]);
  });
});

describe("totals of a period", () => {
  it("adds every number, finds the best day and the daily average", () => {
    const t = sumDays([
      day("2026-12-29", 240000, { profit: 40000, cashReceived: 200000, bakiGiven: 40000, bills: 3 }),
      day("2026-12-30", 0),
      day("2026-12-31", 60000, { profit: 9000, cashReceived: 70000, collected: 10000, bills: 1, noCostSales: 5000 }),
    ]);
    expect(t).toMatchObject({
      sales: 300000,
      profit: 49000,
      cashReceived: 270000,
      bakiGiven: 40000,
      collected: 10000,
      bills: 4,
      noCostSales: 5000,
      days: 3,
      averagePerDay: 100000,
    });
    expect(t.best?.day).toBe("2026-12-29");
  });

  it("no sales: no best day, average zero", () => {
    const t = sumDays([day("2026-12-31", 0)]);
    expect(t.best).toBeNull();
    expect(t.averagePerDay).toBe(0);
    expect(sumDays([]).averagePerDay).toBe(0);
  });
});

describe("chart scale", () => {
  it("round steps that cover the data and start at 0", () => {
    expect(niceTicks(0, 2_400_00)).toEqual([0, 100_000, 200_000, 300_000]);
    const t = niceTicks(0, 137_00);
    expect(t[0]).toBe(0);
    expect(t[t.length - 1]).toBeGreaterThanOrEqual(137_00);
    expect(t.length).toBeLessThanOrEqual(6);
  });

  it("goes below 0 when a day is negative (more returns than sales)", () => {
    const t = niceTicks(-2_400_00, 24_000_00);
    expect(t[0]).toBeLessThan(0);
    expect(t).toContain(0);
  });

  it("a flat zero line still gets a scale", () => {
    expect(niceTicks(0, 0)).toEqual([0, 100_00]);
  });

  it("short taka labels", () => {
    expect(shortTaka(900_00)).toBe("৳৯০০");
    expect(shortTaka(15_000_00)).toBe("৳১৫ হা");
    expect(shortTaka(150_000_00)).toBe("৳১.৫ লা");
    expect(shortTaka(-2_400_00)).toBe("-৳২.৪ হা");
  });
});

describe("Bengali dates and times", () => {
  it("dates", () => {
    expect(bnDayMonth("2026-12-05")).toBe("৫ ডিসেম্বর");
    expect(bnDate("2026-12-31")).toBe("৩১ ডিসেম্বর ২০২৬");
    expect(bnWeekday("2026-12-31")).toBe("বৃহস্পতিবার");
    expect(bnWeekday("2027-01-01")).toBe("শুক্রবার");
  });

  it("times are shown in Dhaka time with the part of the day", () => {
    expect(bnTime("2026-12-31T03:30:00Z")).toBe("সকাল ৯:৩০"); // 09:30 Dhaka
    expect(bnTime("2026-12-31T06:05:00Z")).toBe("দুপুর ১২:০৫");
    expect(bnTime("2026-12-31T09:15:00Z")).toBe("বিকাল ৩:১৫");
    expect(bnTime("2026-12-31T12:40:00Z")).toBe("সন্ধ্যা ৬:৪০");
    expect(bnTime("2026-12-31T16:00:00Z")).toBe("রাত ১০:০০");
  });
});
