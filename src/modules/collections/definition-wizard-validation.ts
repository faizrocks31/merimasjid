/**
 * Step checks for the "new collection" wizard in Settings. Pure, so the browser
 * and the tests use the same rules. The server checks everything again.
 */

export type DefinitionWizardError = "required" | "amount";

export interface DefinitionWizardValues {
  name: string;
  baseCategoryId: string;
  subcategoryId: string;
  frequency: string;
  amountType: string;
  /** Rupees, as typed. */
  defaultAmount: string;
}

export type DefinitionWizardErrors = Partial<Record<string, DefinitionWizardError>>;

export const DEFINITION_WIZARD_STEPS = 4;

export function validateDefinitionStep(step: number, v: DefinitionWizardValues): DefinitionWizardErrors {
  const e: DefinitionWizardErrors = {};
  if (step === 1) {
    if (!v.name.trim()) e.name = "required";
    if (!v.baseCategoryId) e.baseCategoryId = "required";
    if (!v.subcategoryId) e.subcategoryId = "required";
  }
  if (step === 2) {
    if (!v.frequency) e.frequency = "required";
    if (!v.amountType) e.amountType = "required";
    const raw = v.defaultAmount.trim();
    const amount = Number(raw);
    if (raw !== "" && !(Number.isFinite(amount) && amount > 0)) e.defaultAmountPaise = "amount";
    else if (raw === "" && v.amountType === "FIXED") e.defaultAmountPaise = "required";
  }
  return e;
}

/** First step (1-4) that has an error, or null when all steps are fine. */
export function firstInvalidStep(v: DefinitionWizardValues): number | null {
  for (let s = 1; s <= DEFINITION_WIZARD_STEPS; s++) {
    if (Object.keys(validateDefinitionStep(s, v)).length > 0) return s;
  }
  return null;
}
