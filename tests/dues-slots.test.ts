import { describe, expect, it } from "vitest";
import { slotPeriod, slotOfPeriod, slotsInRange, slotsPerYear } from "@/lib/dues-slots";

const ist = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", dateStyle: "short", timeStyle: "medium", hourCycle: "h23" }).format(d);

describe("dues slots", () => {
  it("monthly April 2026 covers 1–30 April IST, due on the 10th", () => {
    const p = slotPeriod("MONTHLY", { year: 2026, index: 3 });
    expect(ist(p.periodStart)).toBe("2026-04-01, 00:00:00");
    expect(ist(p.periodEnd)).toBe("2026-04-30, 23:59:59");
    expect(ist(p.dueDate)).toBe("2026-04-10, 00:00:00");
  });

  it("yearly covers the whole calendar year and defaults the due date to 31 December", () => {
    const p = slotPeriod("ANNUAL", { year: 2027, index: 0 });
    expect(ist(p.periodStart)).toBe("2027-01-01, 00:00:00");
    expect(ist(p.periodEnd)).toBe("2027-12-31, 23:59:59");
    expect(ist(p.dueDate)).toBe("2027-12-31, 00:00:00");
  });

  it("yearly uses the given last date", () => {
    const due = new Date("2027-08-15T00:00:00+05:30");
    expect(slotPeriod("ANNUAL", { year: 2027, index: 0 }, { annualDueDate: due }).dueDate).toEqual(due);
  });

  it("quarters and halves end on the right day", () => {
    expect(ist(slotPeriod("QUARTERLY", { year: 2026, index: 0 }).periodEnd)).toBe("2026-03-31, 23:59:59");
    expect(ist(slotPeriod("SEMI_ANNUAL", { year: 2026, index: 1 }).periodEnd)).toBe("2026-12-31, 23:59:59");
  });

  it("reads the slot of older rows saved a few hours off", () => {
    // Old yearly row for 2027: start 2026-12-31T00:00Z, end 2027-11-30.
    expect(slotOfPeriod("ANNUAL", new Date("2026-12-31T00:00:00Z"), new Date("2027-11-30T23:59:59Z"))).toEqual({ year: 2027, index: 0 });
    // Old monthly row for January 2026.
    expect(slotOfPeriod("MONTHLY", new Date("2025-12-31T18:30:00Z"), new Date("2026-01-30T23:59:59Z"))).toEqual({ year: 2026, index: 0 });
  });

  it("finds slots starting inside a range", () => {
    const from = new Date("2026-04-01T00:00:00+05:30");
    const to = new Date("2026-06-15T00:00:00+05:30");
    expect(slotsInRange("MONTHLY", from, to)).toEqual([
      { year: 2026, index: 3 },
      { year: 2026, index: 4 },
      { year: 2026, index: 5 },
    ]);
  });

  it("has no slots for weekly or event collections", () => {
    expect(slotsPerYear("WEEKLY")).toBe(0);
    expect(slotsPerYear("EVENT_BASED")).toBe(0);
  });
});
