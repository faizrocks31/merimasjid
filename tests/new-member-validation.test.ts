import { describe, expect, it } from "vitest";
import { isRealDate, validateStep1, validateStep2 } from "@/modules/members/new-member-validation";

const ok1 = { fullName: "Abdul Karim", fatherName: "", phone: "98765 43210", address: "" };
const ok2 = { alternatePhone: "", email: "", joinDate: "2026-12-05", status: "ACTIVE" };
const today = "2026-12-05";

describe("new member form validation", () => {
  it("accepts step 1 alone (name and mobile are enough)", () => {
    expect(validateStep1(ok1)).toEqual({});
    expect(validateStep2(ok2, ok1.phone, today)).toEqual({});
  });

  it("requires a name and a valid mobile", () => {
    expect(validateStep1({ ...ok1, fullName: "  " }).fullName).toBe("required");
    expect(validateStep1({ ...ok1, fullName: "R2D2" }).fullName).toBe("nameChars");
    expect(validateStep1({ ...ok1, phone: "" }).phone).toBe("required");
    expect(validateStep1({ ...ok1, phone: "12345" }).phone).toBe("mobile");
    expect(validateStep1({ ...ok1, phone: "+91 98765-43210" }).phone).toBeUndefined();
  });

  it("alternate mobile must be valid and different from the main one", () => {
    expect(validateStep2({ ...ok2, alternatePhone: "123" }, ok1.phone, today).alternatePhone).toBe("mobile");
    expect(validateStep2({ ...ok2, alternatePhone: "+919876543210" }, ok1.phone, today).alternatePhone).toBe("altSame");
    expect(validateStep2({ ...ok2, alternatePhone: "9123456789" }, ok1.phone, today).alternatePhone).toBeUndefined();
  });

  it("checks email format and the join date", () => {
    expect(validateStep2({ ...ok2, email: "abc" }, ok1.phone, today).email).toBe("email");
    expect(validateStep2({ ...ok2, email: "a@b.co" }, ok1.phone, today).email).toBeUndefined();
    expect(validateStep2({ ...ok2, joinDate: "2026-02-31" }, ok1.phone, today).joinDate).toBe("dateInvalid");
    expect(validateStep2({ ...ok2, joinDate: "2027-01-01" }, ok1.phone, today).joinDate).toBe("dateFuture");
    expect(validateStep2({ ...ok2, joinDate: "" }, ok1.phone, today).joinDate).toBe("required");
    expect(isRealDate("2024-02-29")).toBe(true);
    expect(isRealDate("2025-02-29")).toBe(false);
  });
});
