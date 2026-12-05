import "server-only";
import { getEffectiveSubscription } from "@/lib/subscription";
import { getSubscriptionTone } from "@/lib/subscription-plans";
import type { PlatformKey, PlatformT } from "@/i18n/platform";

/** Badge tone for a masjid's own status. */
export function statusTone(status: string): "success" | "warning" | "neutral" | "brand" {
  if (status === "ACTIVE") return "success";
  if (status === "FROZEN") return "brand";
  if (status === "SUSPENDED") return "warning";
  return "neutral";
}

export function statusLabel(t: PlatformT, status: string): string {
  const key = `status${status}` as PlatformKey;
  return t(key) === key ? status : t(key);
}

export type PlanSummary = {
  planName: string;
  statusLabel: string;
  /** "Starter · Paid"; just "Trial" when the plan and its status are the same word. */
  badge: string;
  tone: ReturnType<typeof getSubscriptionTone>;
  endsAt: Date | null;
  pricePaise: number;
};

/**
 * The masjid's plan as the subscription rules see it today (the same check the
 * masjid screens use), named in the admin's language.
 */
export async function planSummary(t: PlatformT, masjidId: string): Promise<PlanSummary> {
  const eff = await getEffectiveSubscription(masjidId);
  const endsAt = eff.status === "TRIAL" ? eff.trialEndsAt : (eff.subscription?.endsAt ?? null);
  const planName = t(`planName${eff.plan.code}` as PlatformKey);
  const label = t(`sub${eff.status}` as PlatformKey);
  return {
    planName,
    statusLabel: label,
    badge: planName === label ? label : `${planName} · ${label}`,
    tone: getSubscriptionTone(eff.status),
    endsAt,
    pricePaise: eff.plan.priceMonthlyPaise,
  };
}

export function formatDate(d: Date | null | undefined, locale: string): string {
  if (!d) return "—";
  return new Date(d).toLocaleDateString(locale === "en" ? "en-IN" : "hi-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}
