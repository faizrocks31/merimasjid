"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { createMasjidStep1Action, type MasjidStep1State } from "@/modules/platform/actions";
import { Button, Input, Textarea } from "@/components/ui";
import { FormAlert, FormField, NativeSelect, StepIndicator, toPrefix, toSlug, useKeepValuesSubmit } from "./form-bits";
import type { STEP1_KEYS } from "@/i18n/platform";

type Labels = Record<(typeof STEP1_KEYS)[number], string>;

const PLANS = ["TRIAL", "STARTER", "PROFESSIONAL", "ENTERPRISE"] as const;

export function PlatformMasjidStep1Form({ t }: { t: Labels }) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState<MasjidStep1State, FormData>(
    (prev, fd) => createMasjidStep1Action(prev, fd),
    undefined,
  );

  const onSubmit = useKeepValuesSubmit(formAction);

  // Slug and prefix follow the name until the admin types in them.
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [prefix, setPrefix] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [prefixTouched, setPrefixTouched] = useState(false);

  useEffect(() => {
    if (state?.ok && state.masjidId) {
      router.push(`/platform/masjids/new/step2?masjidId=${state.masjidId}`);
    }
  }, [state, router]);

  const fe = state?.fieldErrors ?? {};
  const err = (field: string) => {
    const key = fe[field] as keyof Labels | undefined;
    return key ? (t[key] ?? key) : undefined;
  };
  const months = t.months.split(",");

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      <StepIndicator step={1} labels={[t.step1, t.step2]} />
      <FormAlert text={state?.error ? (t[state.code as keyof Labels] ?? state.error) : null} />

      <FormField label={t.masjidName} htmlFor="name" error={err("name")}>
        <Input
          id="name"
          name="name"
          required
          maxLength={200}
          placeholder={t.masjidNamePh}
          autoFocus
          value={name}
          aria-invalid={!!fe.name}
          onChange={(e) => {
            const v = e.target.value;
            setName(v);
            if (!slugTouched) setSlug(toSlug(v));
            if (!prefixTouched) setPrefix(toPrefix(v));
          }}
        />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label={t.receiptPrefix} htmlFor="receiptPrefix" hint={t.receiptPrefixHint} error={err("receiptPrefix")}>
          <Input
            id="receiptPrefix"
            name="receiptPrefix"
            required
            maxLength={8}
            autoCapitalize="characters"
            className="font-mono uppercase"
            value={prefix}
            aria-invalid={!!fe.receiptPrefix}
            onChange={(e) => {
              setPrefixTouched(true);
              setPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""));
            }}
          />
        </FormField>
        <FormField label={t.slug} htmlFor="slug" hint={t.slugHint} error={err("slug")}>
          <Input
            id="slug"
            name="slug"
            required
            autoCapitalize="none"
            className="font-mono"
            value={slug}
            aria-invalid={!!fe.slug}
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"));
            }}
          />
        </FormField>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label={t.masjidPhone} htmlFor="phone" hint={t.masjidPhoneHint} error={err("phone")}>
          <Input id="phone" name="phone" type="tel" inputMode="numeric" autoComplete="tel" required placeholder="98765 43210" aria-invalid={!!fe.phone} />
        </FormField>
        <FormField label={t.masjidEmail} htmlFor="email" optional={t.optional} error={err("email")}>
          <Input id="email" name="email" type="email" autoComplete="email" placeholder="masjid@example.com" aria-invalid={!!fe.email} />
        </FormField>
      </div>

      <FormField label={t.address} htmlFor="address" optional={t.optional}>
        <Textarea id="address" name="address" rows={2} placeholder={t.addressPh} />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label={t.financialYear} htmlFor="financialYearStartMonth" error={err("financialYearStartMonth")}>
          <NativeSelect id="financialYearStartMonth" name="financialYearStartMonth" defaultValue="4">
            {months.map((label, i) => (
              <option key={label} value={String(i + 1)}>
                {label}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField label={t.plan} htmlFor="planCode" hint={t.planHint} error={err("planCode")}>
          <NativeSelect id="planCode" name="planCode" defaultValue="TRIAL">
            {PLANS.map((code) => (
              <option key={code} value={code}>
                {t[`plan${code}`]}
              </option>
            ))}
          </NativeSelect>
        </FormField>
      </div>

      <FormField label={t.receiptFooter} htmlFor="receiptFooter" optional={t.optional}>
        <Textarea id="receiptFooter" name="receiptFooter" rows={2} placeholder="Jazak Allah Khair for your contribution." />
      </FormField>

      <div className="flex flex-col-reverse gap-2 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:justify-end">
        <Link href="/platform" className="sm:w-auto">
          <Button type="button" variant="secondary" className="w-full">
            {t.cancel}
          </Button>
        </Link>
        <Button type="submit" disabled={pending || state?.ok} className="w-full sm:w-auto">
          {pending || state?.ok ? t.loading : t.next}
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </form>
  );
}
