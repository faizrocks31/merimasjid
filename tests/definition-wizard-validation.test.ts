import { describe, expect, it } from "vitest";
import { firstInvalidStep, validateDefinitionStep } from "@/modules/collections/definition-wizard-validation";

const ok = { name: "Monthly Chanda", baseCategoryId: "b1", subcategoryId: "s1", frequency: "MONTHLY", amountType: "FIXED", defaultAmount: "500" };

describe("new collection wizard validation", () => {
  it("accepts a complete collection", () => {
    expect(firstInvalidStep(ok)).toBeNull();
  });

  it("step 1 needs a name and both categories", () => {
    expect(validateDefinitionStep(1, { ...ok, name: "  " }).name).toBe("required");
    expect(validateDefinitionStep(1, { ...ok, baseCategoryId: "" }).baseCategoryId).toBe("required");
    expect(validateDefinitionStep(1, { ...ok, subcategoryId: "" }).subcategoryId).toBe("required");
  });

  it("step 2: a fixed amount needs a positive rupee amount", () => {
    expect(validateDefinitionStep(2, { ...ok, defaultAmount: "" }).defaultAmountPaise).toBe("required");
    expect(validateDefinitionStep(2, { ...ok, defaultAmount: "0" }).defaultAmountPaise).toBe("amount");
    expect(validateDefinitionStep(2, { ...ok, defaultAmount: "abc" }).defaultAmountPaise).toBe("amount");
    expect(validateDefinitionStep(2, { ...ok, amountType: "VARIABLE", defaultAmount: "" })).toEqual({});
  });

  it("reports the first step that is wrong", () => {
    expect(firstInvalidStep({ ...ok, defaultAmount: "", name: "" })).toBe(1);
    expect(firstInvalidStep({ ...ok, defaultAmount: "" })).toBe(2);
  });
});
