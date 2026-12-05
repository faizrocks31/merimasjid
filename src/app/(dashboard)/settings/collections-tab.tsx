"use client";

import { useState, useMemo, useEffect, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { DEFINITION_WIZARD_STEPS, firstInvalidStep, validateDefinitionStep, type DefinitionWizardValues } from "@/modules/collections/definition-wizard-validation";
import { Plus, Save, Edit, Trash2, X, Users, Wand2, Calendar, Target, Zap, Layers, ChevronDown, ArrowLeft, ArrowRight } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  generateDuesForCategoryAction,
  generateAllDuesAction,
  assignMembersToCategoryAction,
  previewDuesGenerationAction,
  type CollectionState,
} from "@/modules/collections/actions";
import {
  createCollectionDefinitionAction,
  updateCollectionDefinitionAction,
  deleteCollectionDefinitionAction,
} from "@/modules/settings/actions";
import { getFormFields } from "@/lib/validation";
import { Badge, Button, Card, CardHeader, CardTitle } from "@/components/ui";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/Tabs";
import { SimpleForm } from "@/components/forms/auto-form";
import { CategoryEventsPanel, type CollectionEventItem, type MemberOption } from "./collection-event-forms";
import { COLLECTION_FREQUENCY, DUE_GENERATION, MEMBER_ASSIGNMENT, SETTLEMENT_POLICY } from "@/lib/constants";

type Labels = Record<string, string>;

interface CollectionDefinitionItem {
  id: string;
  name: string;
  code?: string;
  description?: string | null;
  active: boolean;
  showInPaymentReceived: boolean;
  frequency: string | null;
  amountType: string | null;
  defaultAmountPaise: number | null;
  donorEligibility: string | null;
  memberAssignment: string | null;
  dueGeneration: string | null;
  settlementPolicy: string | null;
  accountType?: string | null;
  baseCategoryName: string;
  subcategoryName: string;
  meta: string;
}

interface CollectionDefinitionsTabProps {
  labels: Labels;
  items: CollectionDefinitionItem[];
  baseCategories: { id: string; name: string; code: string }[];
  subcategories: { id: string; name: string; code: string }[];
  baseCategorySubcategories: {
    baseCategoryId: string;
    subcategoryId: string;
    baseCategory: { code: string };
    subcategory: { code: string };
  }[];
  onDelete: (item: any) => void;
}

interface EventsTabProps {
  labels: Labels;
  collectionEventItems: CollectionEventItem[];
  memberOptions: MemberOption[];
  assignmentItems: Array<{
    id: string;
    eventId: string;
    memberId: string;
    memberName: string;
    memberNo: string;
    expectedAmountPaise: number;
    status: string;
  }>;
  collectionDefinitionItems: Array<{
    id: string;
    name: string;
    frequency?: string | null;
    collectionMode?: string | null | undefined;
    defaultAmountPaise?: number | null;
  }>;
}

interface AssignmentsTabProps {
  labels: Labels;
  collectionDefinitionItems: Array<{
    id: string;
    name: string;
    memberAssignment: string | null;
    frequency: string | null;
    defaultAmountPaise: number | null;
    dueGeneration: string | null;
  }>;
  memberOptions: MemberOption[];
  collectionEventItems: CollectionEventItem[];
  assignmentItems: Array<{
    id: string;
    eventId: string;
    memberId: string;
    memberName: string;
    memberNo: string;
    expectedAmountPaise: number;
    status: string;
  }>;
}

function Notice({ state, saved }: { state: CollectionState; saved: string }) {
  if (state?.error) {
    return (
      <p role="alert" className="rounded-lg border border-[#f0cfcf] bg-[var(--danger-soft)] px-3 py-2 text-[11px] font-medium text-[var(--danger)]">
        {state.error}
      </p>
    );
  }
  if (state?.ok) {
    return (
      <p className="rounded-lg border border-[#cfe6da] bg-[var(--success-soft)] px-3 py-2 text-[11px] font-medium text-[var(--success)]">
        {state.message ? state.message : saved} ✓
      </p>
    );
  }
  return null;
}

function useReloadOnSuccess(state: CollectionState) {
  const router = useRouter();
  useEffect(() => {
    if (state?.ok) window.location.reload();
  }, [state, router]);
}

// ----- Collection Definitions Tab -----
export function CollectionDefinitionsTab({
  labels,
  items,
  baseCategories,
  subcategories,
  baseCategorySubcategories,
  onDelete,
}: CollectionDefinitionsTabProps) {
  const router = useRouter();
  // The Generate dues page links here with ?edit=<id>&from=generate to open one definition for editing.
  const searchParams = useSearchParams();
  const editParam = searchParams.get("edit");
  const fromGenerate = searchParams.get("from") === "generate";
  const [editingDefinition, setEditingDefinition] = useState<CollectionDefinitionItem | null>(
    () => items.find((i) => i.id === editParam) ?? null,
  );
  const [showAddForm, setShowAddForm] = useState(() => items.some((i) => i.id === editParam));
  const [formState, setFormState] = useState<CollectionState>(undefined);
  const [isPending, setIsPending] = useState(false);
  // New collections are made in 4 steps; editing shows all four parts on one page.
  const [wizardStep, setWizardStep] = useState(1);
  const [showStepErrors, setShowStepErrors] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Two list sections: shown in Payment Received first, then hidden
  const visibleItems = useMemo(() => items.filter((i) => i.showInPaymentReceived), [items]);
  const hiddenItems = useMemo(() => items.filter((i) => !i.showInPaymentReceived), [items]);

  const frequencyLabels: Record<string, string> = {
    WEEKLY: labels.weekly ?? "Weekly",
    MONTHLY: labels.monthly ?? "Monthly",
    QUARTERLY: labels.quarterly ?? "Quarterly",
    SEMI_ANNUAL: labels.semiAnnual ?? "Semi-Annual",
    ANNUAL: labels.annual ?? "Annual",
    EVENT_BASED: labels.eventBased ?? "Event-Based",
    ONE_TIME: labels.oneTime ?? "One-Time",
  };

  const amountTypeLabels: Record<string, string> = {
    FIXED: labels.fixedAmount ?? "Fixed Amount",
    VARIABLE: labels.variableAmount ?? "Variable Amount",
  };

  const donorEligibilityLabels: Record<string, string> = {
    MEMBERS_ONLY: labels.membersOnly ?? "Members Only",
    WALKIN_ONLY: labels.walkinOnly ?? "Walk-in Only",
    BOTH: labels.both ?? "Both Members & Walk-ins",
  };

  const memberAssignmentLabels: Record<string, string> = {
    ALL_ELIGIBLE: labels.allEligible ?? "All Eligible Members",
    SELECTED: labels.selectedMembers ?? "Selected Members",
  };

  const dueGenerationLabels: Record<string, string> = {
    ADMIN: labels.adminGenerated ?? "Admin Generated",
    AUTOMATIC: labels.automaticGenerated ?? "Automatic",
  };

  const settlementPolicyLabels: Record<string, string> = {
    OLDEST_FIRST: labels.oldestFirst ?? "Oldest First (FIFO)",
    ANY_PENDING_PERIOD: labels.anyPendingPeriod ?? "Any Pending Period",
  };

  const baseCategoryLabels: Record<string, string> = {
    CONSTRUCTION: labels.construction ?? "Construction",
    GENERAL: labels.general ?? "General",
    SADAQAH: labels.sadaqah ?? "Sadaqah",
    ZAKAT: labels.zakat ?? "Zakat",
    JUMMA: labels.jumma ?? "Jumma",
    MONTHLY: labels.monthly ?? "Monthly",
    ANNUAL: labels.annual ?? "Annual",
  };

  const subcategoryLabels: Record<string, string> = {
    GENERAL: labels.general ?? "General",
    RESTRICTED: labels.restricted ?? "Restricted",
    RECURRING_DONATION: labels.recurringDonation ?? "Recurring Donation",
  };

  const handleEdit = (item: CollectionDefinitionItem) => {
    setEditingDefinition(item);
    setShowAddForm(true);
  };

  const handleCancelAdd = () => {
    if (fromGenerate) {
      router.push("/collections/generate");
      return;
    }
    setShowAddForm(false);
    setWizardStep(1);
    setShowStepErrors(false);
    setEditingDefinition(null);
    setSelectedBaseCategoryId("");
    setSelectedSubcategoryId("");
    setNameValue("");
    setDescriptionValue("");
  };

  const isEditing = !!editingDefinition;

  // Map base category code to database ID for proper form value matching
  const baseCategoryCodeToId = useMemo(() => {
    const map: Record<string, string> = {};
    baseCategories.forEach(bc => { map[bc.code] = bc.id; });
    return map;
  }, [baseCategories]);

  // Map subcategory code to database ID
  const subcategoryCodeToId = useMemo(() => {
    const map: Record<string, string> = {};
    subcategories.forEach(sc => { map[sc.code] = sc.id; });
    return map;
  }, [subcategories]);

  // Map base category ID to code (for onChange handler)
  const baseCategoryIdToCode = useMemo(() => {
    const map: Record<string, string> = {};
    baseCategories.forEach(bc => { map[bc.id] = bc.code; });
    return map;
  }, [baseCategories]);

  // Get the base category code from the item's meta (which stores the code)
  // We need to convert the code to the database ID for the form select
  const editingBaseCategoryCode = isEditing && editingDefinition
    ? editingDefinition.meta.split(" · ")[0]
    : "";
  const editingBaseCategoryId = editingBaseCategoryCode ? baseCategoryCodeToId[editingBaseCategoryCode] : "";

  // Get subcategory code and convert to database ID
  const editingSubcategoryCode = isEditing && editingDefinition
    ? editingDefinition.meta.split(" · ")[1]
    : "";
  const editingSubcategoryId = editingSubcategoryCode ? subcategoryCodeToId[editingSubcategoryCode] : "";

  // State to track selected base category ID
  // In create mode, default to the first base category (Annual) to ensure proper subcategory filtering
  const defaultBaseCategoryId = !isEditing && baseCategories.length > 0 ? baseCategories[0].id : "";
  const [selectedBaseCategoryId, setSelectedBaseCategoryId] = useState(
    isEditing ? editingBaseCategoryId : defaultBaseCategoryId
  );
  const selectedBaseCategoryCode = selectedBaseCategoryId ? baseCategoryIdToCode[selectedBaseCategoryId] : "";

  // State to track selected subcategory ID so the controlled select keeps the user's choice
  const [selectedSubcategoryId, setSelectedSubcategoryId] = useState(
    isEditing ? editingSubcategoryId : ""
  );

  // State for checkbox values in create mode (controlled mode)
  const [activeValue, setActiveValue] = useState(isEditing ? editingDefinition?.active : true);
  const [showInPaymentReceivedValue, setShowInPaymentReceivedValue] = useState(isEditing ? editingDefinition?.showInPaymentReceived : true);
  const [nameValue, setNameValue] = useState(isEditing ? editingDefinition?.name : "");
  const [descriptionValue, setDescriptionValue] = useState("");

  // State for remaining fields in create mode (controlled mode)
  const [frequencyValue, setFrequencyValue] = useState(isEditing ? editingDefinition?.frequency : "MONTHLY");
  const [amountTypeValue, setAmountTypeValue] = useState(isEditing ? editingDefinition?.amountType : "VARIABLE");
  const [defaultAmountPaiseValue, setDefaultAmountPaiseValue] = useState(isEditing && editingDefinition?.defaultAmountPaise ? String(editingDefinition.defaultAmountPaise / 100) : "");
  const [donorEligibilityValue, setDonorEligibilityValue] = useState(isEditing ? editingDefinition?.donorEligibility : "BOTH");
  const [memberAssignmentValue, setMemberAssignmentValue] = useState(isEditing ? editingDefinition?.memberAssignment : "ALL_ELIGIBLE");
  const [dueGenerationValue, setDueGenerationValue] = useState(isEditing ? editingDefinition?.dueGeneration : "ADMIN");
  const [settlementPolicyValue, setSettlementPolicyValue] = useState(isEditing ? editingDefinition?.settlementPolicy : "OLDEST_FIRST");
  // "यह पैसा किस काम का है?" — a sensible default from the base category,
  // which most people never need to change.
  const [accountTypeValue, setAccountTypeValue] = useState<string | null>(isEditing ? editingDefinition?.accountType ?? "GENERAL" : null);
  const suggestedAccountType = (() => {
    const code = (selectedBaseCategoryCode || "").toUpperCase();
    const name = (nameValue || "").toLowerCase();
    if (/death|mayyat|intiqal|janaz|maut|इंतक़ाल|मय्यत/.test(name)) return "AMANAT";
    if (code.includes("CONSTRUCTION") || code.includes("ZAKAT") || /construction|tameer|ac\b|ro\b|fund/.test(name)) return "FUND";
    return "GENERAL";
  })();
  const accountType = accountTypeValue ?? suggestedAccountType;

  // Sync checkbox state when editing definition changes
  useEffect(() => {
    if (isEditing && editingDefinition) {
      setActiveValue(editingDefinition.active);
      setShowInPaymentReceivedValue(editingDefinition.showInPaymentReceived);
      setNameValue(editingDefinition.name || "");
      setAccountTypeValue(editingDefinition.accountType ?? "GENERAL");
    }
  }, [isEditing, editingDefinition]);

  // Sync state when editing definition changes (e.g., when user clicks Edit on a different item)
  useEffect(() => {
    if (isEditing && editingDefinition) {
      // Use editingDefinition.meta directly since editingDefinition IS the item from the list
      const metaParts = editingDefinition.meta.split(" · ");
      const baseCode = metaParts[0] || "";
      const subCode = metaParts[1] || "";
      console.log('Syncing edit state:', { baseCode, subCode, editingDefinitionId: editingDefinition.id });
      setSelectedBaseCategoryId(baseCode ? baseCategoryCodeToId[baseCode] : "");
      setSelectedSubcategoryId(subCode ? subcategoryCodeToId[subCode] : "");
      setFrequencyValue(editingDefinition.frequency || "MONTHLY");
      setAmountTypeValue(editingDefinition.amountType || "VARIABLE");
      setDefaultAmountPaiseValue(editingDefinition.defaultAmountPaise ? String(editingDefinition.defaultAmountPaise / 100) : "");
      setDonorEligibilityValue(editingDefinition.donorEligibility || "BOTH");
      setMemberAssignmentValue(editingDefinition.memberAssignment || "ALL_ELIGIBLE");
      setDueGenerationValue(editingDefinition.dueGeneration || "ADMIN");
      setSettlementPolicyValue(editingDefinition.settlementPolicy || "OLDEST_FIRST");
    }
    // In create mode, don't reset - keep the default base category selected
  }, [isEditing, editingDefinition, baseCategoryCodeToId, subcategoryCodeToId]);

  const validSubcategories = useMemo(
    () => subcategories.filter((sc) => {
      // Use baseCategorySubcategories from database as single source of truth
      // Get valid subcategory IDs for the selected/editing base category
      const baseCode = selectedBaseCategoryCode || editingBaseCategoryCode;
      if (!baseCode) return true; // Show all if no base category selected

      const validSubcategoryIds = baseCategorySubcategories
        .filter(bcs => bcs.baseCategory.code === baseCode)
        .map(bcs => bcs.subcategoryId);

      return validSubcategoryIds.includes(sc.id);
    }),
    [subcategories, baseCategorySubcategories, selectedBaseCategoryCode, editingBaseCategoryCode]
  );

  // Reset subcategory when the base category changes (valid options shift)
  useEffect(() => {
    if (!selectedBaseCategoryId) return;
    const validIds = validSubcategories.map((sc) => sc.id);
    if (selectedSubcategoryId && !validIds.includes(selectedSubcategoryId)) {
      setSelectedSubcategoryId("");
    }
  }, [selectedBaseCategoryId, validSubcategories, selectedSubcategoryId]);

  const fields = useMemo(
    () => [
      { name: "name", label: labels.name, type: "text" as const, required: true, placeholder: "e.g. Monthly Chanda", defaultValue: isEditing ? editingDefinition?.name : "", className: "max-w-full" },
      { name: "description", label: labels.description, type: "textarea" as const, required: false, placeholder: labels.descriptionHint ?? "", defaultValue: "", className: "max-w-full" },
      {
        name: "baseCategoryId",
        label: labels.baseCategory ?? "Base Category",
        type: "select" as const,
        required: true,
        options: baseCategories.map((bc) => ({
          value: bc.id,
          label: baseCategoryLabels[bc.code] || bc.name,
        })),
        defaultValue: isEditing ? editingBaseCategoryId : "",
        className: "max-w-full",
      },
      {
        name: "subcategoryId",
        label: labels.subcategory ?? "Subcategory",
        type: "select" as const,
        required: true,
        options: validSubcategories.map((sc) => ({
          value: sc.id,
          label: subcategoryLabels[sc.code] || sc.name,
        })),
        defaultValue: isEditing ? editingSubcategoryId : "",
        className: "max-w-full",
      },
      { name: "active", label: labels.active, type: "checkbox" as const, required: false, defaultValue: "" },
      { name: "showInPaymentReceived", label: labels.showInPaymentReceived ?? "Show in Payment Received", type: "checkbox" as const, required: false, defaultValue: "" },
      {
        name: "frequency",
        label: labels.frequency,
        type: "select" as const,
        required: true,
        options: Object.entries(frequencyLabels).map(([value, label]) => ({ value, label })),
        defaultValue: isEditing ? editingDefinition?.frequency : "MONTHLY",
        className: "max-w-full",
      },
      {
        name: "amountType",
        label: labels.amountType ?? "Amount Type",
        type: "select" as const,
        required: true,
        options: Object.entries(amountTypeLabels).map(([value, label]) => ({ value, label })),
        defaultValue: isEditing ? editingDefinition?.amountType : "VARIABLE",
        className: "max-w-full",
      },
      {
        name: "defaultAmountPaise",
        label: labels.defaultAmount ?? "Default Amount (₹)",
        type: "number" as const,
        required: false,
        min: 1,
        step: 1,
        placeholder: "e.g. 500 for ₹500",
        defaultValue: isEditing && editingDefinition?.defaultAmountPaise ? String(editingDefinition.defaultAmountPaise / 100) : "",
        className: "max-w-full",
      },
      {
        name: "donorEligibility",
        label: labels.donorEligibility ?? "Donor Eligibility",
        type: "select" as const,
        required: true,
        options: Object.entries(donorEligibilityLabels).map(([value, label]) => ({ value, label })),
        defaultValue: isEditing ? editingDefinition?.donorEligibility : undefined,
        className: "max-w-full",
      },
      {
        name: "memberAssignment",
        label: labels.memberAssignment ?? "Member Assignment",
        type: "select" as const,
        required: true,
        options: Object.entries(memberAssignmentLabels).map(([value, label]) => ({ value, label })),
        defaultValue: isEditing ? editingDefinition?.memberAssignment : undefined,
        className: "max-w-full",
      },
      {
        name: "dueGeneration",
        label: labels.dueGeneration ?? "Due Generation",
        type: "select" as const,
        required: true,
        options: Object.entries(dueGenerationLabels).map(([value, label]) => ({ value, label })),
        defaultValue: isEditing ? editingDefinition?.dueGeneration : undefined,
        className: "max-w-full",
      },
      {
        name: "settlementPolicy",
        label: labels.settlementPolicy ?? "Settlement Policy",
        type: "select" as const,
        required: true,
        options: Object.entries(settlementPolicyLabels).map(([value, label]) => ({ value, label })),
        defaultValue: isEditing ? editingDefinition?.settlementPolicy : undefined,
        className: "max-w-full",
      },
    ],
    [
      labels,
      isEditing,
      editingDefinition,
      baseCategories,
      validSubcategories,
      frequencyLabels,
      amountTypeLabels,
      donorEligibilityLabels,
      memberAssignmentLabels,
      dueGenerationLabels,
      settlementPolicyLabels,
      baseCategoryLabels,
      subcategoryLabels,
    ]
  );

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // Enter on an early step goes to the next step; it never saves half a form.
    if (!isEditing && wizardStep < DEFINITION_WIZARD_STEPS) {
      goNext();
      return;
    }
    if (!isEditing) {
      const bad = firstInvalidStep(wizardValues);
      if (bad) {
        setShowStepErrors(true);
        setWizardStep(bad);
        return;
      }
    }
    setIsPending(true);
    const formData = new FormData(e.currentTarget);
    // Convert defaultAmount from rupees to paise
    const defaultAmountRupees = formData.get("defaultAmountPaise");
    if (defaultAmountRupees) {
      const paise = Math.round(Number(defaultAmountRupees) * 100);
      formData.set("defaultAmountPaise", String(paise));
    }
    if (isEditing) {
      formData.set("definitionId", editingDefinition!.id);
    }
    const action = isEditing ? updateCollectionDefinitionAction : createCollectionDefinitionAction;
    const result = await action(undefined, formData);
    setFormState(result);
    setIsPending(false);
    if (result?.ok) {
      // Came from the Generate dues page: go back there; otherwise reload this tab.
      if (fromGenerate) window.location.assign("/collections/generate");
      else window.location.reload();
    }
  };

  const wizard = !isEditing;
  const wizardValues: DefinitionWizardValues = {
    name: nameValue ?? "",
    baseCategoryId: selectedBaseCategoryId ?? "",
    subcategoryId: selectedSubcategoryId ?? "",
    frequency: frequencyValue ?? "",
    amountType: amountTypeValue ?? "",
    defaultAmount: defaultAmountPaiseValue ?? "",
  };
  const stepErrorText: Record<string, string> = {};
  if (wizard && showStepErrors) {
    for (let st = 1; st <= DEFINITION_WIZARD_STEPS; st++) {
      for (const [field, code] of Object.entries(validateDefinitionStep(st, wizardValues))) {
        stepErrorText[field] = code === "amount" ? labels.cfErrAmount : labels.cfErrRequired;
      }
    }
  }
  const goNext = () => {
    if (Object.keys(validateDefinitionStep(wizardStep, wizardValues)).length > 0) {
      setShowStepErrors(true);
      return;
    }
    setShowStepErrors(false);
    setWizardStep((n) => Math.min(DEFINITION_WIZARD_STEPS, n + 1));
  };
  const goBack = () => {
    setShowStepErrors(false);
    setWizardStep((n) => Math.max(1, n - 1));
  };

  // Shared by every field in the four sections below.
  const formValues = {
    name: nameValue,
    description: descriptionValue,
    baseCategoryId: selectedBaseCategoryId,
    subcategoryId: selectedSubcategoryId,
    active: activeValue,
    showInPaymentReceived: showInPaymentReceivedValue,
    frequency: frequencyValue,
    amountType: amountTypeValue,
    defaultAmountPaise: defaultAmountPaiseValue,
    donorEligibility: donorEligibilityValue,
    memberAssignment: memberAssignmentValue,
    dueGeneration: dueGenerationValue,
    settlementPolicy: settlementPolicyValue,
  };
  const onFieldChange = (name: string, value: string | boolean | number | null | undefined) => {
    if (name === "baseCategoryId") setSelectedBaseCategoryId(value as string);
    else if (name === "subcategoryId") setSelectedSubcategoryId(value as string);
    else if (name === "active") setActiveValue(value as boolean);
    else if (name === "showInPaymentReceived") setShowInPaymentReceivedValue(value as boolean);
    else if (name === "name") setNameValue(value as string);
    else if (name === "description") setDescriptionValue(value as string);
    else if (name === "frequency") setFrequencyValue(value as string);
    else if (name === "amountType") setAmountTypeValue(value as string);
    else if (name === "defaultAmountPaise") setDefaultAmountPaiseValue(value as string);
    else if (name === "donorEligibility") setDonorEligibilityValue(value as string);
    else if (name === "memberAssignment") setMemberAssignmentValue(value as string);
    else if (name === "dueGeneration") setDueGenerationValue(value as string);
    else if (name === "settlementPolicy") setSettlementPolicyValue(value as string);
  };
  const fieldByName = (name: string) => fields.find((f) => f.name === name)!;
  // One field with its one-line hint under it.
  const renderField = (name: string, hint?: string) => (
    <div key={name} className="min-w-0">
      <SimpleForm
        key={isEditing ? `${editingDefinition!.id}-${name}` : name}
        fields={[fieldByName(name)] as never}
        values={formValues}
        disabled={formState?.ok === true}
        fieldsOnly={true}
        uncontrolled={false}
        onFieldChange={onFieldChange}
        errors={stepErrorText}
      />
      {hint ? <p className="mt-1 text-xs text-[var(--ink-muted)]">{hint}</p> : null}
    </div>
  );
  const section = (n: number, title: string, children: React.ReactNode) => (
    // In the wizard every part stays in the page (so all values are sent); only the current one shows.
    <fieldset hidden={wizard && wizardStep !== n} className="space-y-4 rounded-xl border border-[var(--border-subtle)] p-4">
      <legend className="flex items-center gap-2 px-1 text-sm font-semibold text-[var(--ink)]">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--brand)] text-xs font-bold text-white">{n}</span>
        {title}
      </legend>
      {children}
    </fieldset>
  );

  return (
    <div className="space-y-4">
      {/* Add/Edit Form */}
      {(showAddForm || isEditing) && (
        <Card className="overflow-hidden">
          <form onSubmit={handleSubmit} method="POST" className="space-y-3 p-5 min-w-0">
            {isEditing && <input type="hidden" name="definitionId" value={editingDefinition!.id} />}
            {wizard ? (
              <div>
                <p className="mb-2 text-sm font-semibold text-[var(--ink)]">{labels.cfStepOf.replace("{n}", String(wizardStep))}</p>
                <ol className="grid grid-cols-4 gap-1.5">
                  {[labels.cfSection1, labels.cfSection2, labels.cfSection3, labels.cfSection4].map((title, i) => {
                    const n = i + 1;
                    return (
                      <li key={n} aria-current={n === wizardStep ? "step" : undefined} className={`h-1.5 rounded-full ${n < wizardStep ? "bg-[var(--success)]" : n === wizardStep ? "bg-[var(--brand)]" : "bg-[var(--border-subtle)]"}`} title={title} />
                    );
                  })}
                </ol>
              </div>
            ) : null}
            {section(1, labels.cfSection1, (
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">{renderField("name", labels.cfHintName)}</div>
                <div className="sm:col-span-2">{renderField("description", labels.cfHintDescription)}</div>
                {renderField("baseCategoryId", labels.cfHintBase)}
                {renderField("subcategoryId", labels.cfHintSub)}
                {renderField("active", labels.cfHintActive)}
              </div>
            ))}
            {section(2, labels.cfSection2, (
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                {renderField("frequency", labels.cfHintFrequency)}
                {renderField("amountType", labels.cfHintAmountType)}
                {renderField("defaultAmountPaise", labels.cfHintAmount)}
                {renderField("dueGeneration", labels.cfHintDueGeneration)}
              </div>
            ))}
            {section(3, labels.cfSection3, (
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                {renderField("donorEligibility", labels.cfHintDonor)}
                {renderField("memberAssignment", labels.cfHintAssignment)}
              </div>
            ))}
            {section(4, labels.cfSection4, (
              <div className="space-y-4">
                <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                  {renderField("settlementPolicy", labels.cfHintSettlement)}
                  {renderField("showInPaymentReceived", labels.cfHintShowInPayment)}
                </div>
            <fieldset className="space-y-2 rounded-xl border border-[var(--border-subtle)] p-3">
              <legend className="px-1 text-sm font-semibold text-[var(--ink)]">{labels.accountQuestion}</legend>
              <input type="hidden" name="accountType" value={accountType} />
              <div className="grid gap-2 sm:grid-cols-3">
                {([
                  ["GENERAL", labels.accountGeneral, labels.accountGeneralHint],
                  ["FUND", labels.accountFund, labels.accountFundHint],
                  ["AMANAT", labels.accountAmanat, labels.accountAmanatHint],
                ] as const).map(([value, title, hint]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setAccountTypeValue(value)}
                    aria-pressed={accountType === value}
                    className={`rounded-lg border-2 p-2.5 text-start transition-colors ${
                      accountType === value
                        ? "border-[var(--brand)] bg-[var(--brand-soft)]"
                        : "border-[var(--border-subtle)] bg-white hover:border-[var(--brand)]"
                    }`}
                  >
                    <span className="block text-sm font-semibold text-[var(--ink)]">{title}</span>
                    <span className="block text-[11px] text-[var(--ink-muted)]">{hint}</span>
                  </button>
                ))}
              </div>
            </fieldset>
              </div>
            ))}
            {wizard && wizardStep === DEFINITION_WIZARD_STEPS ? (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
                <p className="mb-2 text-sm font-semibold text-[var(--ink)]">{labels.cfSummary}</p>
                <dl className="space-y-1.5 text-sm">
                  {[
                    [labels.name, nameValue],
                    [labels.frequency, frequencyLabels[frequencyValue ?? ""] ?? frequencyValue],
                    [labels.amountType ?? "Amount Type", amountTypeLabels[amountTypeValue ?? ""] ?? amountTypeValue],
                    [labels.defaultAmount ?? "Default Amount", defaultAmountPaiseValue ? `₹${Number(defaultAmountPaiseValue).toLocaleString("en-IN")}` : "—"],
                    [labels.dueGeneration ?? "Due Generation", dueGenerationLabels[dueGenerationValue ?? ""] ?? dueGenerationValue],
                    [labels.donorEligibility ?? "Donor Eligibility", donorEligibilityLabels[donorEligibilityValue ?? ""] ?? donorEligibilityValue],
                    [labels.memberAssignment ?? "Member Assignment", memberAssignmentLabels[memberAssignmentValue ?? ""] ?? memberAssignmentValue],
                    [labels.cfAccount, accountType === "FUND" ? labels.accountFund : accountType === "AMANAT" ? labels.accountAmanat : labels.accountGeneral],
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-3">
                      <dt className="text-[var(--ink-muted)]">{k}</dt>
                      <dd className="min-w-0 text-end font-medium [overflow-wrap:anywhere]">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : null}
            <Notice state={formState} saved={labels.saved} />
            {wizard ? (
              <div className="flex gap-2">
                {wizardStep === 1 ? (
                  <Button type="button" variant="ghost" onClick={handleCancelAdd} className="min-h-[44px] flex-1">
                    <X className="h-4 w-4" /> {labels.cancel}
                  </Button>
                ) : (
                  <Button type="button" variant="ghost" onClick={goBack} className="min-h-[44px] flex-1">
                    <ArrowLeft className="h-4 w-4 rtl:rotate-180" /> {labels.cfBack}
                  </Button>
                )}
                {wizardStep < DEFINITION_WIZARD_STEPS ? (
                  <Button type="button" variant="primary" onClick={goNext} className="min-h-[44px] flex-1">
                    {labels.cfNext} <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                  </Button>
                ) : (
                  <Button type="submit" variant="primary" disabled={formState?.ok === true || isPending} className="min-h-[44px] flex-1">
                    <Save className="h-4 w-4" /> {isPending || formState?.ok === true ? labels.loading : labels.save}
                  </Button>
                )}
              </div>
            ) : (
            <div className="flex gap-2">
              <Button type="submit" size="sm" variant="primary" disabled={formState?.ok === true || isPending} className="flex-1">
                <Save className="h-4 w-4" />
                {isPending ? labels.loading : formState?.ok === true ? labels.loading : labels.update}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={handleCancelAdd} className="flex-1">
                <X className="h-4 w-4" /> {labels.cancel}
              </Button>
            </div>
            )}
          </form>
        </Card>
      )}

      {/* List */}
      <Card className="overflow-hidden">
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle className="flex min-w-0 items-center gap-2">
            <span className="min-w-0">{labels.collectionDefinitions ?? "Collection Definitions"}</span>
            <Badge tone="neutral">{items.length}</Badge>
          </CardTitle>
          <Button
            type="button"
            size="sm"
            variant={showAddForm ? "secondary" : "primary"}
            onClick={() => {
              setEditingDefinition(null);
              setWizardStep(1);
              setShowStepErrors(false);
              setShowAddForm(!showAddForm);
            }}
            className="shrink-0 gap-1.5"
          >
            {showAddForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {showAddForm ? (
              <span>{labels.cancel}</span>
            ) : (
              <>
                <span className="sm:hidden">{labels.addCategory ?? "Add"}</span>
                <span className="hidden sm:inline">{labels.addCollectionDefinition ?? "Add Collection Definition"}</span>
              </>
            )}
          </Button>
        </CardHeader>

        {items.length === 0 && <p className="px-5 py-6 text-xs text-[var(--ink-muted)]">—</p>}

        {[
          { key: "visible", title: labels.showInPaymentReceived ?? "Show in Payment Received", list: visibleItems },
          { key: "hidden", title: labels.hiddenInPaymentReceived ?? "Hidden in Payment Received", list: hiddenItems },
        ]
          .filter((section) => section.list.length > 0)
          .map((section) => (
            <section key={section.key}>
              <h3 className="border-y border-[var(--border-subtle)] bg-[var(--surface)] px-4 py-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--ink-muted)] sm:px-5">
                {section.title} · {section.list.length}
              </h3>
              <ul className="divide-y divide-[var(--border-subtle)]">
                {section.list.map((item) => {
                  const isExpanded = expandedId === item.id;
                  const amountText = item.defaultAmountPaise
                    ? `₹${(item.defaultAmountPaise / 100).toLocaleString("en-IN")}`
                    : null;
                  const amountTypeText = item.amountType ? amountTypeLabels[item.amountType] ?? item.amountType : null;
                  const categoryText =
                    [item.baseCategoryName, item.subcategoryName].filter(Boolean).join(" › ") || item.meta;
                  const details: { label: string; value: string | null | undefined }[] = [
                    { label: labels.category ?? "Category", value: categoryText },
                    { label: labels.amountType ?? "Amount Type", value: [amountTypeText, amountText].filter(Boolean).join(" · ") },
                    { label: labels.frequency ?? "Frequency", value: item.frequency && (frequencyLabels[item.frequency] ?? item.frequency) },
                    { label: labels.donorEligibility ?? "Donor Eligibility", value: item.donorEligibility && (donorEligibilityLabels[item.donorEligibility] ?? item.donorEligibility) },
                    { label: labels.memberAssignment ?? "Member Assignment", value: item.memberAssignment && (memberAssignmentLabels[item.memberAssignment] ?? item.memberAssignment) },
                    { label: labels.dueGeneration ?? "Due Generation", value: item.dueGeneration && (dueGenerationLabels[item.dueGeneration] ?? item.dueGeneration) },
                    { label: labels.settlementPolicy ?? "Settlement Policy", value: item.settlementPolicy && (settlementPolicyLabels[item.settlementPolicy] ?? item.settlementPolicy) },
                    { label: labels.description ?? "Description", value: item.description },
                  ];

                  return (
                    <li key={item.id} className="px-4 py-3 sm:px-5">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-3">
                            <p className={cn("min-w-0 break-words text-sm font-medium", item.active === false && "text-[var(--ink-muted)]")}>
                              {item.name}
                              {item.code && (
                                <span className="num ml-1.5 text-[11px] font-normal text-[var(--ink-muted)]">{item.code}</span>
                              )}
                            </p>
                            {(amountText || amountTypeText) && (
                              <span
                                className={cn(
                                  "num shrink-0 whitespace-nowrap",
                                  amountText ? "text-sm font-semibold text-[var(--brand)]" : "text-xs text-[var(--ink-muted)]",
                                )}
                              >
                                {amountText ?? amountTypeText}
                              </span>
                            )}
                          </div>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {item.active === false ? <Badge tone="neutral">{labels.inactive}</Badge> : <Badge tone="success">{labels.active}</Badge>}
                            {item.frequency && <Badge tone="neutral">{frequencyLabels[item.frequency] ?? item.frequency}</Badge>}
                            {item.donorEligibility && (
                              <Badge tone="neutral">{donorEligibilityLabels[item.donorEligibility] ?? item.donorEligibility}</Badge>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 sm:shrink-0 sm:justify-end">
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : item.id)}
                            aria-expanded={isExpanded}
                            className="inline-flex items-center gap-1 rounded-md py-1 text-xs font-medium text-[var(--brand)] hover:underline"
                          >
                            {labels.details ?? "Details"}
                            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", isExpanded && "rotate-180")} />
                          </button>
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => handleEdit(item)}
                              className="h-8 w-8 p-0"
                              aria-label={labels.edit ?? "Edit"}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => onDelete(item)}
                              className="h-8 w-8 p-0 text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                              aria-label={labels.delete ?? "Delete"}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      </div>
                      {isExpanded && (
                        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2.5 text-xs">
                          {details
                            .filter((d) => d.value)
                            .map((d) => (
                              <div key={d.label} className="contents">
                                <dt className="text-[var(--ink-muted)]">{d.label}</dt>
                                <dd className="min-w-0 break-words text-right">{d.value}</dd>
                              </div>
                            ))}
                        </dl>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
      </Card>
    </div>
  );
}

// ----- Events Tab -----
export function EventsTab({
  labels,
  collectionEventItems,
  memberOptions,
  assignmentItems,
  collectionDefinitionItems,
}: EventsTabProps) {
  return (
    <div className="space-y-4">
      {collectionDefinitionItems.map((cat) => (
        <CategoryEventsPanel
          key={cat.id}
          labels={labels}
          category={cat}
          events={collectionEventItems.filter((e) => e.categoryId === cat.id)}
          members={memberOptions}
          assignments={assignmentItems}
          collectionMode={cat.collectionMode}
        />
      ))}
    </div>
  );
}

// ----- Assignments Tab -----
export function AssignmentsTab({
  labels,
  collectionDefinitionItems,
  memberOptions,
  collectionEventItems,
  assignmentItems,
}: AssignmentsTabProps) {
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("");
  const [formState, setFormState] = useState<CollectionState>(undefined);
  const [, startTransition] = useTransition();
  useReloadOnSuccess(formState);

  // 5-step dues generation wizard state
  const [wizardStep, setWizardStep] = useState<number>(1);
  const [wizardData, setWizardData] = useState<{
    categoryId: string;
    startDate: string;
    endDate: string;
    memberIds: string[];
    previewResult?: any;
  }>({ categoryId: "", startDate: "", endDate: "", memberIds: [] });
  const [wizardPending, setWizardPending] = useState(false);
  const [wizardError, setWizardError] = useState<string | null>(null);

  const selectedCategory = collectionDefinitionItems.find(c => c.id === selectedCategoryId);
  const categoryEvents = selectedCategory
    ? collectionEventItems.filter(e => e.categoryId === selectedCategory.id)
    : [];

  const isSelectedMode = selectedCategory?.memberAssignment === MEMBER_ASSIGNMENT.SELECTED;

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    startTransition(async () => {
      const result = await assignMembersToCategoryAction(undefined, formData);
      setFormState(result);
    });
  };

  return (
    <div className="space-y-4">
      {/* Category Selector */}
      <Card className="overflow-hidden">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>{labels.memberAssignments ?? "Member Assignments"}</CardTitle>
        </CardHeader>
        <div className="p-4">
          <label className="block text-sm font-medium text-[var(--ink-muted)] mb-2">{labels.selectCategory}</label>
          <select
            value={selectedCategoryId}
            onChange={(e) => setSelectedCategoryId(e.target.value)}
            className="w-full sm:w-64 rounded-lg border border-[var(--border-subtle)] bg-white px-3.5 py-2.5 text-sm focus:border-[var(--brand)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-soft)]"
          >
            <option value="">{labels.selectCategoryPlaceholder ?? "— Select a category —"}</option>
            {collectionDefinitionItems.filter(c => c.memberAssignment === MEMBER_ASSIGNMENT.SELECTED).map((cat) => (
              <option key={cat.id} value={cat.id}>{cat.name}</option>
            ))}
          </select>
        </div>
      </Card>

      {selectedCategory && isSelectedMode && (
        <>
          {/* Event Selector */}
          <Card className="overflow-hidden">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>{labels.selectEvent}</CardTitle>
            </CardHeader>
            <div className="p-4">
              {categoryEvents.length === 0 ? (
                <p className="text-[11px] text-[var(--ink-muted)]">{labels.noEventsForCategory}</p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {categoryEvents.map((event) => (
                    <div key={event.id} className="rounded-lg border border-[var(--border-subtle)] p-3">
                      <p className="text-sm font-medium">{event.name}</p>
                      <p className="num text-[11px] text-[var(--ink-muted)]">
                        {labels.eventStartDate}: {new Date(event.startDate).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                        {event.endDate ? ` · ${new Date(event.endDate).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}` : ""}
                        · {labels.eventDueDate}: {new Date(event.dueDate).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                        {event.expectedAmountPaise ? ` · ₹${(event.expectedAmountPaise / 100).toLocaleString("en-IN")}` : ""}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>

          {/* Member Assignment Matrix */}
          <Card className="overflow-hidden">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>{labels.assignMembersToCategory ?? "Assign Members to Category"}</CardTitle>
            </CardHeader>
            <form onSubmit={handleSubmit} className="p-4 space-y-4">
              <input type="hidden" name="categoryId" value={selectedCategory.id} />

              <div>
                <label className="block text-sm font-medium text-[var(--ink-muted)] mb-2">
                  {labels.expectedAmountPerMember}
                </label>
                <input
                  name="expectedAmountPaise"
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  defaultValue={selectedCategory.defaultAmountPaise ? String(selectedCategory.defaultAmountPaise / 100) : ""}
                  className="num w-full sm:w-48 rounded-lg border border-[var(--border-subtle)] bg-white px-3.5 py-2.5 text-sm focus:border-[var(--brand)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-soft)]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[var(--ink-muted)] mb-2">
                  {labels.selectMembers}
                </label>
                <div className="max-h-64 overflow-y-auto rounded-lg border border-[var(--border-subtle)]">
                  {memberOptions.length === 0 ? (
                    <p className="px-3 py-3 text-[11px] text-[var(--ink-muted)]">{labels.noActiveMembers}</p>
                  ) : (
                    <ul className="divide-y divide-[var(--border-subtle)] min-w-[600px]">
                      {memberOptions.map((m) => {
                        // Check if already assigned to any event in this category
                        const assignedEvents = categoryEvents.filter(e =>
                          assignmentItems.some(a => a.eventId === e.id && a.memberId === m.id)
                        );
                        const isAssigned = assignedEvents.length > 0;

                        return (
                          <li key={m.id}>
                            <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2 hover:bg-[var(--surface)]">
                              <input
                                type="checkbox"
                                name="memberIds"
                                value={m.id}
                                checked={isAssigned}
                                className="h-4 w-4 rounded border-[var(--border-subtle)] text-[var(--brand)]"
                              />
                              <span className="min-w-0 flex-1 truncate text-sm">{m.fullName}</span>
                              <span className="num shrink-0 text-[11px] text-[var(--ink-muted)]">{m.memberNo}</span>
                              {isAssigned && (
                                <Badge tone="success" className="text-[10px]">{labels.assigned}</Badge>
                              )}
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>

              <Notice state={formState} saved={labels.saved} />
              <div className="flex gap-2">
                <Button type="submit" size="sm" variant="primary" disabled={formState?.ok === true} className="flex-1">
                  <Users className="h-4 w-4" /> {formState?.ok === true ? labels.loading : labels.assignMembersToCategory ?? "Assign Members"}
                </Button>
              </div>
            </form>
          </Card>

          {/* 5-Step Due Generation Wizard */}
          <Card className="overflow-hidden">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>{labels.generateDues ?? "Generate Dues Periods"}</CardTitle>
              <div className="flex items-center gap-2">
                <Badge tone={selectedCategory.dueGeneration === DUE_GENERATION.AUTOMATIC ? "success" : "neutral"}>
                  {selectedCategory.dueGeneration === DUE_GENERATION.AUTOMATIC ? labels.automaticGenerated : labels.adminGenerated}
                </Badge>
                {wizardStep > 1 && wizardStep < 6 && (
                  <span className="text-xs text-[var(--ink-muted)]">
                    {labels.wizardStep} {wizardStep} {labels.wizardOf} 5
                  </span>
                )}
              </div>
            </CardHeader>
            <div className="p-4">
              {wizardStep === 1 && (
                <WizardStep1
                  labels={labels}
                  collectionDefinitionItems={collectionDefinitionItems}
                  wizardData={wizardData}
                  setWizardData={setWizardData}
                  setWizardStep={setWizardStep}
                  wizardPending={wizardPending}
                  setWizardError={setWizardError}
                  wizardError={wizardError}
                />
              )}
              {wizardStep === 2 && (
                <WizardStep2
                  labels={labels}
                  collectionDefinitionItems={collectionDefinitionItems}
                  wizardData={wizardData}
                  setWizardData={setWizardData}
                  setWizardStep={setWizardStep}
                  wizardPending={wizardPending}
                  setWizardError={setWizardError}
                  wizardError={wizardError}
                />
              )}
              {wizardStep === 3 && (
                <WizardStep3
                  labels={labels}
                  memberOptions={memberOptions}
                  wizardData={wizardData}
                  setWizardData={setWizardData}
                  setWizardStep={setWizardStep}
                  wizardPending={wizardPending}
                  setWizardError={setWizardError}
                  wizardError={wizardError}
                />
              )}
              {wizardStep === 4 && (
                <WizardStep4
                  labels={labels}
                  collectionDefinitionItems={collectionDefinitionItems}
                  memberOptions={memberOptions}
                  wizardData={wizardData}
                  setWizardData={setWizardData}
                  setWizardStep={setWizardStep}
                  wizardPending={wizardPending}
                  setWizardError={setWizardError}
                  wizardError={wizardError}
                />
              )}
              {wizardStep === 5 && (
                <WizardStep5
                  labels={labels}
                  wizardData={wizardData}
                  setWizardData={setWizardData}
                  setWizardStep={setWizardStep}
                />
              )}
            </div>
          </Card>
        </>
      )}

      {selectedCategory && !isSelectedMode && (
        <Card className="overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>{labels.assignmentsInfo}</CardTitle>
          </CardHeader>
          <div className="p-4 text-[11px] text-[var(--ink-muted)]">
            {selectedCategory.memberAssignment === MEMBER_ASSIGNMENT.ALL_ELIGIBLE && (
              <p>{labels.allEligibleModeInfo ?? "This category uses 'All Eligible Members' mode. Dues are automatically generated for all active members. Use the 'Generate Dues' section below."}</p>
            )}
          </div>
        </Card>
      )}

      {/* Bulk Generate All Dues */}
      <Card className="overflow-hidden">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>{labels.generateAllDues ?? "Generate All Automatic Dues"}</CardTitle>
          <Zap className="h-5 w-5 text-[var(--warning)]" />
        </CardHeader>
        <div className="p-4">
          <p className="text-[11px] text-[var(--ink-muted)] mb-4">
            {labels.generateAllDuesDesc ?? "Generates dues periods for all categories with 'Automatic' due generation mode for the next 30 days."}
          </p>
          <form
            onSubmit={async (e: React.FormEvent<HTMLFormElement>) => {
              e.preventDefault();
              const result = await generateAllDuesAction(undefined, new FormData());
              setFormState(result);
            }}
          >
            <Button type="submit" size="sm" variant="primary" className="flex-1">
              <Zap className="h-4 w-4" /> {labels.generateAllDuesAction ?? "Generate All Dues Now"}
            </Button>
          </form>
          <Notice state={formState} saved={labels.saved} />
        </div>
      </Card>
    </div>
  );
}

// ----- Main Collections Tab -----
// On phones the icon sits above a smaller, wrapping label so long (incl. Hindi/Urdu) labels aren't cut off
const SUB_TAB_CLASS =
  "min-w-0 flex-col gap-1 px-1 py-2 text-center text-[11px] leading-tight sm:flex-row sm:gap-1.5 sm:px-3 sm:text-sm";

export function CollectionsTab({
  labels,
  collectionDefinitionItems,
  baseCategories,
  subcategories,
  baseCategorySubcategories,
  collectionEventItems,
  memberOptions,
  assignmentItems,
  onDeleteCollectionDefinition,
}: {
  labels: Labels;
  collectionDefinitionItems: CollectionDefinitionsTabProps["items"];
  baseCategories: CollectionDefinitionsTabProps["baseCategories"];
  subcategories: CollectionDefinitionsTabProps["subcategories"];
  baseCategorySubcategories: CollectionDefinitionsTabProps["baseCategorySubcategories"];
  collectionEventItems: CollectionEventItem[];
  memberOptions: MemberOption[];
  assignmentItems: AssignmentsTabProps["assignmentItems"];
  onDeleteCollectionDefinition: (item: any) => void;
}) {
  // One-off events now live on their own page (Collections › Events);
  // the old Events / Assignments sub-tabs were unused and are gone.
  void collectionEventItems;
  void memberOptions;
  void assignmentItems;
  return (
    <CollectionDefinitionsTab
      labels={labels}
      items={collectionDefinitionItems}
      baseCategories={baseCategories}
      subcategories={subcategories}
      baseCategorySubcategories={baseCategorySubcategories}
      onDelete={onDeleteCollectionDefinition}
    />
  );
}

// ----- Wizard Step Components -----
function WizardStep1({
  labels,
  collectionDefinitionItems,
  wizardData,
  setWizardData,
  setWizardStep,
  wizardPending,
  setWizardError,
  wizardError,
}: {
  labels: Labels;
  collectionDefinitionItems: any[];
  wizardData: any;
  setWizardData: React.Dispatch<React.SetStateAction<any>>;
  setWizardStep: React.Dispatch<React.SetStateAction<number>>;
  wizardPending: boolean;
  setWizardError: React.Dispatch<React.SetStateAction<string | null>>;
  wizardError: string | null;
}) {
  const handleNext = () => {
    if (!wizardData.categoryId) {
      setWizardError(labels.selectCategoryError || "Please select a category");
      return;
    }
    setWizardError(null);
    setWizardStep(2);
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--ink-muted)]">{labels.selectCategoryDesc}</p>
      <div>
        <label className="block text-sm font-medium text-[var(--ink-muted)] mb-2">{labels.selectCategory}</label>
        <select
          value={wizardData.categoryId}
          onChange={(e) => setWizardData({ ...wizardData, categoryId: e.target.value })}
          className="w-full sm:w-64 rounded-lg border border-[var(--border-subtle)] bg-white px-3.5 py-2.5 text-sm focus:border-[var(--brand)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-soft)]"
          disabled={wizardPending}
        >
          <option value="">{labels.selectCategoryPlaceholder ?? "— Select a category —"}</option>
          {collectionDefinitionItems.filter(c => c.active && c.defaultAmountPaise && c.defaultAmountPaise > 0).map((cat) => (
            <option key={cat.id} value={cat.id}>{cat.name}</option>
          ))}
        </select>
      </div>
      {wizardError && <p className="text-[var(--danger)] text-sm">{wizardError}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="primary" onClick={handleNext} disabled={wizardPending}>
          {labels.next}
        </Button>
      </div>
    </div>
  );
}

function WizardStep2({
  labels,
  collectionDefinitionItems,
  wizardData,
  setWizardData,
  setWizardStep,
  wizardPending,
  setWizardError,
  wizardError,
}: {
  labels: Labels;
  collectionDefinitionItems: any[];
  wizardData: any;
  setWizardData: React.Dispatch<React.SetStateAction<any>>;
  setWizardStep: React.Dispatch<React.SetStateAction<number>>;
  wizardPending: boolean;
  setWizardError: React.Dispatch<React.SetStateAction<string | null>>;
  wizardError: string | null;
}) {
  const category = collectionDefinitionItems.find(c => c.id === wizardData.categoryId);
  const isSelectedMode = category?.memberAssignment === "SELECTED";

  const handleNext = async () => {
    setWizardError(null);
    try {
      const preview = await previewDuesGenerationAction(
        wizardData.categoryId,
        wizardData.startDate,
        wizardData.endDate,
        isSelectedMode ? wizardData.memberIds : undefined
      );
      if (preview.error) {
        setWizardError(preview.error);
        return;
      }
      setWizardData({ ...wizardData, previewResult: preview });
      setWizardStep(3);
    } catch (err) {
      setWizardError(err instanceof Error ? err.message : "Preview failed");
    }
  };

  const handleBack = () => setWizardStep(1);

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--ink-muted)]">{labels.generationModeDesc}</p>
      <div>
        <label className="block text-sm font-medium text-[var(--ink-muted)] mb-2">{labels.generationMode}</label>
        <div className="flex gap-4">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              name="generationMode"
              value="admin"
              checked={wizardData.generationMode !== "automatic"}
              onChange={() => setWizardData({ ...wizardData, generationMode: "admin" })}
              disabled={wizardPending}
            />
            <span>{labels.adminMode}</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              name="generationMode"
              value="automatic"
              checked={wizardData.generationMode === "automatic"}
              onChange={() => setWizardData({ ...wizardData, generationMode: "automatic" })}
              disabled={wizardPending}
            />
            <span>{labels.automaticMode}</span>
          </label>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="block text-sm font-medium text-[var(--ink-muted)] mb-1">{labels.wizardGenerateFromDate}</label>
          <input
            type="date"
            value={wizardData.startDate}
            onChange={(e) => setWizardData({ ...wizardData, startDate: e.target.value })}
            required
            className="h-11 w-full rounded-lg border border-[var(--border-subtle)] bg-white px-3.5 text-base focus:border-[var(--brand)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-soft)]"
            disabled={wizardPending}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-[var(--ink-muted)] mb-1">{labels.wizardGenerateToDate}</label>
          <input
            type="date"
            value={wizardData.endDate}
            onChange={(e) => setWizardData({ ...wizardData, endDate: e.target.value })}
            required
            className="h-11 w-full rounded-lg border border-[var(--border-subtle)] bg-white px-3.5 text-base focus:border-[var(--brand)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-soft)]"
            disabled={wizardPending}
          />
        </div>
      </div>
      {wizardError && <p className="text-[var(--danger)] text-sm">{wizardError}</p>}
      <div className="flex justify-between gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={handleBack} disabled={wizardPending}>
          {labels.back}
        </Button>
        <Button type="button" size="sm" variant="primary" onClick={handleNext} disabled={wizardPending || !wizardData.startDate || !wizardData.endDate}>
          {labels.next}
        </Button>
      </div>
    </div>
  );
}

function WizardStep3({
  labels,
  memberOptions,
  wizardData,
  setWizardData,
  setWizardStep,
  wizardPending,
  setWizardError,
  wizardError,
}: {
  labels: Labels;
  memberOptions: any[];
  wizardData: any;
  setWizardData: React.Dispatch<React.SetStateAction<any>>;
  setWizardStep: React.Dispatch<React.SetStateAction<number>>;
  wizardPending: boolean;
  setWizardError: React.Dispatch<React.SetStateAction<string | null>>;
  wizardError: string | null;
}) {
  const handleNext = () => {
    setWizardError(null);
    setWizardStep(4);
  };

  const handleBack = () => setWizardStep(2);

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--ink-muted)]">{labels.selectMembersDesc}</p>
      <div className="max-h-64 overflow-y-auto rounded-lg border border-[var(--border-subtle)]">
        {memberOptions.length === 0 ? (
          <p className="px-3 py-3 text-[11px] text-[var(--ink-muted)]">{labels.noActiveMembers}</p>
        ) : (
          <ul className="divide-y divide-[var(--border-subtle)] min-w-[600px]">
            {memberOptions.map((m: any) => {
              const isSelected = wizardData.memberIds?.includes(m.id);
              return (
                <li key={m.id}>
                  <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2 hover:bg-[var(--surface)]">
                    <input
                      type="checkbox"
                      name="memberIds"
                      value={m.id}
                      checked={isSelected}
                      onChange={(e) => {
                        const newIds = e.target.checked
                          ? [...(wizardData.memberIds || []), m.id]
                          : (wizardData.memberIds || []).filter((id: string) => id !== m.id);
                        setWizardData({ ...wizardData, memberIds: newIds });
                      }}
                      className="h-4 w-4 rounded border-[var(--border-subtle)] text-[var(--brand)]"
                      disabled={wizardPending}
                    />
                    <span className="min-w-0 flex-1 truncate text-sm">{m.fullName}</span>
                    <span className="num shrink-0 text-[11px] text-[var(--ink-muted)]">{m.memberNo}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <p className="text-sm text-[var(--ink-muted)]">
        {wizardData.memberIds?.length || 0} {labels.memberCount}
      </p>
      {wizardError && <p className="text-[var(--danger)] text-sm">{wizardError}</p>}
      <div className="flex justify-between gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={handleBack} disabled={wizardPending}>
          {labels.back}
        </Button>
        <Button type="button" size="sm" variant="primary" onClick={handleNext} disabled={wizardPending || !wizardData.memberIds?.length}>
          {labels.next}
        </Button>
      </div>
    </div>
  );
}

function WizardStep4({
  labels,
  collectionDefinitionItems,
  memberOptions,
  wizardData,
  setWizardData,
  setWizardStep,
  wizardPending,
  setWizardError,
  wizardError,
}: {
  labels: Labels;
  collectionDefinitionItems: any[];
  memberOptions: any[];
  wizardData: any;
  setWizardData: React.Dispatch<React.SetStateAction<any>>;
  setWizardStep: React.Dispatch<React.SetStateAction<number>>;
  wizardPending: boolean;
  setWizardError: React.Dispatch<React.SetStateAction<string | null>>;
  wizardError: string | null;
}) {
  const category = collectionDefinitionItems.find(c => c.id === wizardData.categoryId);

  const handleNext = async () => {
    setWizardError(null);
    // Note: we can't set wizardPending from here, we just proceed
    try {
      const formData = new FormData();
      formData.set("categoryId", wizardData.categoryId);
      formData.set("startDate", wizardData.startDate);
      formData.set("endDate", wizardData.endDate);
      formData.set("memberIds", JSON.stringify(wizardData.memberIds || []));
      formData.set("forceRegenerate", "true");
      const result = await generateDuesForCategoryAction(undefined, formData);
      if (result?.error && result.created === 0) {
        setWizardError(result.error);
        return;
      }
      setWizardData({ ...wizardData, result });
      setWizardStep(5);
    } catch (err) {
      setWizardError(err instanceof Error ? err.message : "Generation failed");
    }
  };

  const handleBack = () => setWizardStep(3);

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--ink-muted)]">{labels.reviewDesc}</p>
      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] p-4 space-y-2">
        <div className="flex justify-between">
          <span className="text-[var(--ink-muted)]">{labels.categoryLabel}</span>
          <span className="font-medium">{category?.name}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[var(--ink-muted)]">{labels.modeLabel}</span>
          <span className="font-medium">{wizardData.generationMode === "automatic" ? labels.automaticGenerated : labels.adminGenerated}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[var(--ink-muted)]">{labels.dateRangeLabel}</span>
          <span className="font-medium">{wizardData.startDate} → {wizardData.endDate}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[var(--ink-muted)]">{labels.membersLabel}</span>
          <span className="font-medium">
            {wizardData.memberIds?.length === memberOptions?.length ? labels.allEligible : `${wizardData.memberIds?.length || 0} ${labels.memberCount}`}
          </span>
        </div>
        <div className="flex justify-between border-t border-[var(--border-subtle)] pt-2">
          <span className="text-[var(--ink-muted)]">{labels.summary}</span>
          <span className="font-medium">
            {wizardData.previewResult?.totalPeriods || 0} {labels.wizardDuesGenerated} ({wizardData.previewResult?.totalMembers || 0} {labels.membersLabel.toLowerCase()})
          </span>
        </div>
      </div>
      {wizardError && <p className="text-[var(--danger)] text-sm">{wizardError}</p>}
      <div className="flex justify-between gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={handleBack} disabled={wizardPending}>
          {labels.back}
        </Button>
        <Button type="button" size="sm" variant="primary" onClick={handleNext} disabled={wizardPending}>
          {wizardPending ? labels.generating : labels.generateDuesAction}
        </Button>
      </div>
    </div>
  );
}

function WizardStep5({
  labels,
  wizardData,
  setWizardData,
  setWizardStep,
}: {
  labels: Labels;
  wizardData: any;
  setWizardData: React.Dispatch<React.SetStateAction<any>>;
  setWizardStep: React.Dispatch<React.SetStateAction<number>>;
}) {
  const handleDone = () => {
    setWizardStep(1);
    setWizardData({ categoryId: "", startDate: "", endDate: "", memberIds: [] });
  };

  const result = wizardData.result;

  return (
    <div className="space-y-4 text-center">
      <div className="text-6xl text-[var(--success)] mb-4">✓</div>
      <h3 className="text-lg font-semibold">{labels.wizardSuccess}</h3>
      <p className="text-[var(--ink-muted)]">
        {result?.created || 0} {labels.wizardDuesGenerated}, {result?.skipped || 0} {labels.skipped}
      </p>
      {result?.errors?.length && (
        <div className="text-sm text-[var(--danger)] mt-2">
          {result.errors.join(", ")}
        </div>
      )}
      <div className="flex justify-center">
        <Button type="button" size="sm" variant="primary" onClick={handleDone} className="w-48">
          {labels.wizardDone}
        </Button>
      </div>
    </div>
  );
}