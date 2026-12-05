import { describe, expect, it } from "vitest";
import { buildCategoryText, duePeriodLabel } from "@/modules/receipts/period-label";
import { receiptNoFromText } from "@/modules/receipts/whatsapp-text";

// IST midnight of 1 Jan 2026 is 31 Dec 2025 18:30 UTC.
const jan = { periodStart: new Date("2025-12-31T18:30:00Z"), periodEnd: new Date("2026-01-31T18:29:59Z") };
const feb = { periodStart: new Date("2026-01-31T18:30:00Z"), periodEnd: new Date("2026-02-28T18:29:59Z") };
const monthly = { name: "Monthly Chanda", frequency: "MONTHLY" };

describe("portal payment purpose text", () => {
  it("names the collection and the months in each language", () => {
    const allocs = [
      { collectionDefinition: monthly, duesPeriod: jan },
      { collectionDefinition: monthly, duesPeriod: feb },
    ];
    expect(buildCategoryText(allocs)).toBe("Monthly Chanda: जनवरी 2026, फ़रवरी 2026");
    expect(buildCategoryText(allocs, "en")).toBe("Monthly Chanda: January 2026, February 2026");
    expect(buildCategoryText(allocs, "ur")).toBe("Monthly Chanda: جنوری 2026, فروری 2026");
  });

  it("labels a single due by its month or year", () => {
    expect(duePeriodLabel({ ...jan, frequency: "MONTHLY" }, "hi")).toBe("जनवरी 2026");
    expect(duePeriodLabel({ ...feb, frequency: "MONTHLY" }, "en")).toBe("February 2026");
    expect(
      duePeriodLabel({ periodStart: new Date("2026-12-31T00:00:00Z"), periodEnd: new Date("2027-12-30T18:29:59Z"), frequency: "ANNUAL" }, "en"),
    ).toBe("2027");
  });

  it("finds the receipt number in old and new notification texts", () => {
    expect(receiptNoFromText("अस्सलामु अलैकुम\nरसीद नंबर: MC-2026-0007\nरक़म: ₹500")).toBe("MC-2026-0007");
    expect(receiptNoFromText("Thank you.\nReceipt: <code>MC-2026-0003</code>\nDate: 1/1/2026")).toBe("MC-2026-0003");
    expect(receiptNoFromText("Announcement")).toBeNull();
  });
});
