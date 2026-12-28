import { describe, expect, it } from "vitest";
import { addDays, daysBetween } from "./dates";
import { ageBucket, allocateToOldest, callUrl, normalizeBdPhone, reminderText, slowScore, whatsappUrl } from "./baki";

const tk = (n: number) => n * 100;

describe("age groups", () => {
  it("puts days unpaid into 0-7, 8-30, 31-60 and over 60", () => {
    expect(ageBucket(0)).toBe("0-7");
    expect(ageBucket(7)).toBe("0-7");
    expect(ageBucket(8)).toBe("8-30");
    expect(ageBucket(30)).toBe("8-30");
    expect(ageBucket(31)).toBe("31-60");
    expect(ageBucket(60)).toBe("31-60");
    expect(ageBucket(61)).toBe("60+");
  });
  it("counts days unpaid from the oldest unpaid date", () => {
    expect(daysBetween("2026-10-01", "2026-12-27")).toBe(87);
    expect(ageBucket(daysBetween(addDays("2026-12-27", -45), "2026-12-27"))).toBe("31-60");
  });
});

describe("payment preview goes to the oldest bill first", () => {
  const bills = [
    { id: "new", date: "2026-12-10", due: tk(300) },
    { id: "old", date: "2026-12-01", due: tk(100) },
    { id: "mid", date: "2026-12-05", due: tk(200) },
  ];
  it("part payment", () => {
    expect(allocateToOldest(bills, tk(150))).toEqual([
      { id: "old", amount: tk(100) },
      { id: "mid", amount: tk(50) },
    ]);
  });
  it("full payment clears every bill", () => {
    const a = allocateToOldest(bills, tk(600));
    expect(a.map((x) => x.id)).toEqual(["old", "mid", "new"]);
    expect(a.reduce((s, x) => s + x.amount, 0)).toBe(tk(600));
  });
  it("skips bills that are already paid", () => {
    expect(allocateToOldest([{ id: "x", date: "2026-01-01", due: 0 }, ...bills], tk(50))[0].id).toBe("old");
  });
});

describe("slow payers", () => {
  it("uses the larger of average days to pay and current overdue days", () => {
    expect(slowScore(14, 10)).toBe(14);
    expect(slowScore(null, 45)).toBe(45);
    expect(slowScore(5, null)).toBe(5);
  });
});

describe("phone, call and WhatsApp", () => {
  it("makes Bangladesh numbers international", () => {
    expect(normalizeBdPhone("01711000001")).toBe("8801711000001");
    expect(normalizeBdPhone("০১৭১১-০০০০০১")).toBe("8801711000001");
    expect(normalizeBdPhone("+8801711000001")).toBe("8801711000001");
    expect(normalizeBdPhone("123")).toBeNull();
    expect(normalizeBdPhone("")).toBeNull();
  });
  it("builds links", () => {
    expect(callUrl("01711000001")).toBe("tel:+8801711000001");
    expect(whatsappUrl("01711000001", "হ্যালো")).toBe(`https://wa.me/8801711000001?text=${encodeURIComponent("হ্যালো")}`);
    expect(whatsappUrl("abc", "x")).toBeNull();
  });
  it("reminder is polite Bengali with the amount and days", () => {
    const t = reminderText("গরীবউল্লাহ ইলেকট্রনিক্স", "রহিম", tk(2400), 12);
    expect(t).toContain("রহিম");
    expect(t).toContain("৳২,৪০০");
    expect(t).toContain("১২ দিন");
    expect(t).toContain("ধন্যবাদ");
  });
});
