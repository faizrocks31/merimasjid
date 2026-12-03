import { Badge } from "@/components/ui";
import { getDictionary, type TranslationKey } from "@/i18n";

// Status badges are server components: they read the active language, so the
// labels follow EN / हि / ار like the rest of the page.
type Tone = "success" | "warning" | "danger" | "neutral" | "brand";
type Entry = { tone: Tone; key: TranslationKey };

const PERIOD: Record<string, Entry> = {
  PENDING: { tone: "neutral", key: "pending" },
  PARTIAL: { tone: "warning", key: "partial" },
  PAID: { tone: "success", key: "paid" },
  WAIVED: { tone: "brand", key: "waived" },
};

const PAYMENT: Record<string, Entry> = {
  SUCCESS: { tone: "success", key: "success" },
  REVERSED: { tone: "danger", key: "reversed" },
};

const EXPENSE: Record<string, Entry> = {
  PENDING: { tone: "warning", key: "pendingApproval" },
  APPROVED: { tone: "success", key: "approved" },
  REJECTED: { tone: "danger", key: "rejected" },
};

const MEMBER: Record<string, Entry> = {
  ACTIVE: { tone: "success", key: "active" },
  INACTIVE: { tone: "neutral", key: "inactive" },
};

const VERIFICATION: Record<string, Entry> = {
  VERIFIED: { tone: "success", key: "verified" },
  MANUAL: { tone: "neutral", key: "manualEntry" },
};

async function StatusBadge({ map, status }: { map: Record<string, Entry>; status: string }) {
  const entry = map[status];
  if (!entry) return <Badge tone="neutral">{status}</Badge>;
  const { t } = await getDictionary();
  return <Badge tone={entry.tone}>{t(entry.key)}</Badge>;
}

export function PeriodStatusBadge({ status }: { status: string }) {
  return <StatusBadge map={PERIOD} status={status} />;
}

export function PaymentStatusBadge({ status }: { status: string }) {
  return <StatusBadge map={PAYMENT} status={status} />;
}

export function ExpenseStatusBadge({ status }: { status: string }) {
  return <StatusBadge map={EXPENSE} status={status} />;
}

export function MemberStatusBadge({ status }: { status: string }) {
  return <StatusBadge map={MEMBER} status={status} />;
}

export function VerificationBadge({ status }: { status: string }) {
  return <StatusBadge map={VERIFICATION} status={status} />;
}
