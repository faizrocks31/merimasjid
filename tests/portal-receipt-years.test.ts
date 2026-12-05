import { describe, expect, it } from "vitest";
import { parseYearParam, receiptYears } from "@/modules/portal/receipt-years";

// IST midnight of 1 Jan 2026 is 31 Dec 2025 18:30 UTC.
const jan2026 = { periodStart: new Date("2025-12-31T18:30:00Z") };
const dec2025 = { periodStart: new Date("2025-11-30T18:30:00Z") };

describe("portal receipt year filter", () => {
  it("uses the year of the due a receipt pays for, in India time", () => {
    expect(receiptYears({ paymentDate: new Date("2026-03-01T00:00:00Z"), allocations: [{ duesPeriod: jan2026 }] })).toEqual([2026]);
    expect(receiptYears({ paymentDate: new Date("2026-03-01T00:00:00Z"), allocations: [{ duesPeriod: dec2025 }] })).toEqual([2025]);
  });

  it("lists a receipt under every year it settles", () => {
    expect(receiptYears({ paymentDate: new Date("2026-03-01T00:00:00Z"), allocations: [{ duesPeriod: jan2026 }, { duesPeriod: dec2025 }] })).toEqual([2025, 2026]);
  });

  it("uses the event year, then falls back to the payment date", () => {
    expect(receiptYears({ paymentDate: new Date("2026-03-01T00:00:00Z"), allocations: [{ collectionEvent: { startDate: null, applicableYear: 2024 } }] })).toEqual([2024]);
    expect(receiptYears({ paymentDate: new Date("2026-03-01T00:00:00Z"), allocations: [] })).toEqual([2026]);
    expect(receiptYears({ paymentDate: new Date("2025-12-31T20:00:00Z"), allocations: [] })).toEqual([2026]);
  });

  it("accepts only offered years from the URL, otherwise ALL", () => {
    expect(parseYearParam("2026", [2025, 2026])).toBe(2026);
    expect(parseYearParam("2030", [2025, 2026])).toBeNull();
    expect(parseYearParam("abc", [2025, 2026])).toBeNull();
    expect(parseYearParam(undefined, [2025, 2026])).toBeNull();
    expect(parseYearParam(["2025", "2026"], [2025, 2026])).toBe(2025);
  });
});
