import { describe, expect, it } from "vitest";
import { formatTaka, parseNumber, parseTakaToPoisha, toBn } from "./bn";
import { addDays, daysBetween, dhakaDateKey } from "./dates";

describe("bengali digits and money", () => {
  it("accepts Bengali and English digits", () => {
    expect(parseNumber("১২৩")).toBe(123);
    expect(parseNumber("123")).toBe(123);
    expect(parseNumber("abc")).toBeNull();
    expect(parseTakaToPoisha("২,৪০০")).toBe(240000);
    expect(parseTakaToPoisha("12.5")).toBe(1250);
    expect(parseTakaToPoisha("1.234")).toBeNull();
  });
  it("formats taka in Bengali with lakh grouping", () => {
    expect(formatTaka(240000)).toBe("৳২,৪০০");
    expect(formatTaka(123456700)).toBe("৳১২,৩৪,৫৬৭");
    expect(formatTaka(1250)).toBe("৳১২.৫০");
    expect(toBn(2026)).toBe("২০২৬");
  });
});

describe("Dhaka dates", () => {
  it("uses Dhaka time, not UTC, for today", () => {
    // 20:00 UTC on 26 Dec is already 27 Dec 02:00 in Dhaka (UTC+6)
    expect(dhakaDateKey(new Date("2026-12-26T20:00:00Z"))).toBe("2026-12-27");
  });
  it("counts days between dates", () => {
    expect(daysBetween("2026-12-01", "2026-12-27")).toBe(26);
    expect(addDays("2026-12-27", -30)).toBe("2026-11-27");
  });
});
