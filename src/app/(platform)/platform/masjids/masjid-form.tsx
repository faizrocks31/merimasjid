"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Save } from "lucide-react";
import { updateMasjidAction, type MasjidActionState } from "@/modules/platform/actions";
import { Button, Input, Textarea } from "@/components/ui";
import { FormAlert, FormField, NativeSelect, useKeepValuesSubmit } from "./form-bits";
import type { EDIT_KEYS } from "@/i18n/platform";

const PLANS = ["TRIAL", "STARTER", "PROFESSIONAL", "ENTERPRISE"] as const;

type Labels = Record<(typeof EDIT_KEYS)[number], string>;

interface MasjidFormValues {
  id: string;
  name: string;
  slug: string;
  receiptPrefix: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  financialYearStartMonth: number;
  receiptFooter: string | null;
  /** Current plan code, or "" when the masjid has no live plan. */
  planCode: string;
  /** How many receipts already carry the current prefix. */
  receiptCount: number;
}

/**
 * Edits a masjid's details. Status is deliberately not on this form: suspend
 * and activate are separate, confirmed buttons on the masjid's page.
 */
export function PlatformMasjidForm({ masjid, t }: { masjid: MasjidFormValues; t: Labels }) {
  const [state, formAction, pending] = useActionState<MasjidActionState, FormData>(
    (prev, fd) => updateMasjidAction(prev, fd),
    undefined,
  );
  const onSubmit = useKeepValuesSubmit(formAction);
  const [prefix, setPrefix] = useState(masjid.receiptPrefix);
  const prefixChanged = prefix !== masjid.receiptPrefix && masjid.receiptCount > 0;
  const [planCode, setPlanCode] = useState(masjid.planCode || "TRIAL");
  const planChanged = planCode !== (masjid.planCode || "TRIAL");
  const planLabel = (code: string) => t[`plan${code}` as keyof Labels] ?? code;
  const months = t.months.split(",");

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      <input type="hidden" name="masjidId" value={masjid.id} />
      <FormAlert text={state?.error ? (t[state.code as keyof Labels] ?? state.error) : null} />

      <FormField label={t.masjidName} htmlFor="name">
        <Input id="name" name="name" required maxLength={200} defaultValue={masjid.name} />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label={t.receiptPrefix} htmlFor="receiptPrefix" hint={t.receiptPrefixHint}>
          <Input
            id="receiptPrefix"
            name="receiptPrefix"
            required
            maxLength={8}
            className="font-mono uppercase"
            value={prefix}
            onChange={(e) => setPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
          />
        </FormField>
        <FormField label={t.slug} htmlFor="slug" hint={t.slugHint}>
          <Input id="slug" name="slug" required className="font-mono" autoCapitalize="none" defaultValue={masjid.slug} />
        </FormField>
      </div>
      {prefixChanged ? (
        <p role="alert" className="rounded-lg border border-[#efdcb8] bg-[var(--warning-soft)] px-3 py-2 text-sm text-[var(--warning)]">
          {t.receiptPrefixChangeWarn.replace("{count}", String(masjid.receiptCount))}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label={t.masjidPhone} htmlFor="phone">
          <Input id="phone" name="phone" type="tel" inputMode="numeric" defaultValue={masjid.phone ?? ""} placeholder="98765 43210" />
        </FormField>
        <FormField label={t.masjidEmail} htmlFor="email" optional={t.optional}>
          <Input id="email" name="email" type="email" defaultValue={masjid.email ?? ""} placeholder="masjid@example.com" />
        </FormField>
      </div>

      <FormField label={t.address} htmlFor="address" optional={t.optional}>
        <Textarea id="address" name="address" rows={2} defaultValue={masjid.address ?? ""} placeholder={t.addressPh} />
      </FormField>

      <FormField label={t.financialYear} htmlFor="financialYearStartMonth">
        <NativeSelect id="financialYearStartMonth" name="financialYearStartMonth" defaultValue={String(masjid.financialYearStartMonth)}>
          {months.map((label, i) => (
            <option key={label} value={String(i + 1)}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </FormField>

      <FormField label={t.plan} htmlFor="planCode" hint={t.planChangeHint}>
        <NativeSelect id="planCode" name="planCode" value={planCode} onChange={(e) => setPlanCode(e.target.value)}>
          {PLANS.map((code) => (
            <option key={code} value={code}>
              {planLabel(code)}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      {planChanged ? (
        <p role="status" className="rounded-lg border border-[#efdcb8] bg-[var(--warning-soft)] px-3 py-2 text-sm text-[var(--warning)]">
          {t.planChangeWarn.replace("{from}", planLabel(masjid.planCode || "TRIAL")).replace("{to}", planLabel(planCode))}
        </p>
      ) : null}

      <FormField label={t.receiptFooter} htmlFor="receiptFooter" optional={t.optional}>
        <Textarea id="receiptFooter" name="receiptFooter" rows={2} defaultValue={masjid.receiptFooter ?? ""} />
      </FormField>

      <p className="text-xs text-[var(--ink-muted)]">{t.statusChangeHint}</p>

      <div className="flex flex-col-reverse gap-2 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:justify-end">
        <Link href={`/platform/masjids/${masjid.id}`}>
          <Button type="button" variant="secondary" className="w-full">
            {t.cancel}
          </Button>
        </Link>
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          <Save className="h-4 w-4" aria-hidden="true" />
          {pending ? t.saving : t.save}
        </Button>
      </div>
    </form>
  );
}
