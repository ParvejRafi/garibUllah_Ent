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
  it("reminder is polite Bengali with the amount, last purchase date and owner signature", () => {
    const t = reminderText({
      shopName: "গরিব উল্লাহ এন্টারপ্রাইজ",
      ownerName: "ফয়েজ আহমেদ",
      customerName: "করিম",
      due: tk(5000),
      lastBuyOn: "2026-12-05",
    });
    expect(t).toContain("আসসালামু আলাইকুম, করিম সাহেব।");
    expect(t).toContain("৳৫,০০০ বাকি আছে (শেষ কেনা: ৫ ডিসেম্বর)।");
    expect(t).toContain("— ফয়েজ আহমেদ\nগরিব উল্লাহ এন্টারপ্রাইজ");
    expect(t).toContain("ধন্যবাদ");
  });
  it("leaves out the last-purchase date for old-book baki only", () => {
    const t = reminderText({ shopName: "দোকান", ownerName: "মালিক", customerName: "রহিম", due: tk(2400), lastBuyOn: null });
    expect(t).toContain("৳২,৪০০ বাকি আছে।");
    expect(t).not.toContain("শেষ কেনা");
  });
});
