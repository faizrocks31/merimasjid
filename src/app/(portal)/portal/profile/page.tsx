import { Phone, MapPin, CalendarDays, Mail, Bell, Settings } from "lucide-react";
import { getDictionary } from "@/i18n";
import { formatDate } from "@/lib/dates";
import { Badge, Card, CardBody, CardHeader, CardTitle } from "@/components/ui";
import { MemberStatusBadge } from "@/components/status-badges";
import { requirePortalMember } from "@/modules/portal/queries";
import { prisma } from "@/lib/db";
import { PreferencesForm } from "./preferences-form";

export const dynamic = "force-dynamic";

export default async function PortalProfilePage() {
  const { user, member } = await requirePortalMember();
  const { t } = await getDictionary();

  // The masjid's global toggle decides whether Telegram is even available to
  // this member; the member's own preference is a further opt-in on top.
  const masjidSettings = await prisma.masjidNotificationSettings.findUnique({
    where: { masjidId: member.masjidId },
  });
  const telegramAllowed = masjidSettings?.telegramEnabled ?? true;

  let botUsername: string | null = null;
  if (process.env.TELEGRAM_BOT_TOKEN) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/getMe`);
      const data = await res.json();
      if (data.ok) botUsername = data.result.username;
    } catch {}
  }

  const labels: Record<string, string> = {
    receiveTelegram: t("receiveTelegram"),
    receiveInApp: t("receiveInApp"),
    receiveEmail: t("receiveEmail"),
    quietHours: t("quietHours"),
    quietHoursStart: t("quietHoursStart"),
    quietHoursEnd: t("quietHoursEnd"),
    selectTime: t("selectTime"),
    hour: t("hour"),
    minute: t("minute"),
    am: t("am"),
    pm: t("pm"),
    done: t("done"),
    cancelPicker: t("cancelPicker"),
    saveTime: t("saveTime"),
    quietHoursHint: t("quietHoursHint"),
    timezone: t("timezone"),
    savePreferences: t("savePreferences"),
    preferencesSaved: t("preferencesSaved"),
    loading: t("loading"),
    notificationsEnabled: t("notificationsEnabled"),
    notificationsDisabled: t("notificationsDisabled"),
    inAppNotificationsDesc: t("inAppNotificationsDesc"),
    emailNotificationsDesc: t("portalEmailDesc"),
    botNotConfigured: t("portalChannelSoon"),
    telegramLinked: t("telegramLinked"),
    telegramNotLinked: t("telegramNotLinked"),
    linkTelegramHint: t("linkTelegramHint"),
  };

  return (
    <>
      {/* Profile card: brand header with initials, then coloured detail tiles */}
      <section className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] shadow-sm">
        <div className="relative bg-[var(--brand)] px-4 pb-14 pt-5 text-white">
          <div className="pointer-events-none absolute -end-8 -top-8 h-32 w-32 rounded-full bg-white/10" />
          <p className="text-sm text-white/80">{t("memberProfile")}</p>
        </div>
        <div className="relative -mt-11 px-4 pb-4">
          <div className="flex flex-col gap-2">
            <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-amber-400 text-3xl font-bold text-white shadow-lg ring-4 ring-[var(--surface-raised)]">
              {member.fullName.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xl font-bold leading-tight text-[var(--ink)]">{member.fullName}</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="num rounded-full bg-[var(--brand-soft)] px-2.5 py-0.5 text-sm font-semibold text-[var(--brand-deep)]">{member.memberNo}</span>
                <MemberStatusBadge status={member.status} />
              </div>
            </div>
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <Item tile="bg-emerald-50 text-emerald-700" icon={<Phone className="h-5 w-5" />} label={t("phone")} value={member.phone ?? "—"} mono />
            <Item tile="bg-sky-50 text-sky-700" icon={<Mail className="h-5 w-5" />} label={t("email")} value={user.email ?? "—"} />
            <Item tile="bg-indigo-50 text-indigo-600" icon={<CalendarDays className="h-5 w-5" />} label={t("startDate")} value={formatDate(member.joinDate)} mono />
            <Item tile="bg-rose-50 text-rose-600" icon={<MapPin className="h-5 w-5" />} label={t("address")} value={member.address ?? "—"} />
          </div>
        </div>
      </section>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle>{t("notificationPreferences")}</CardTitle>
          <Bell className="h-4 w-4 text-[var(--ink-muted)]" />
        </CardHeader>
        <PreferencesForm
          labels={labels}
          member={{
            notifyTelegram: member.notifyTelegram,
            notifyInApp: member.notifyInApp,
            notifyEmail: member.notifyEmail,
            quietHoursStart: member.quietHoursStart,
            quietHoursEnd: member.quietHoursEnd,
            timezone: member.timezone,
            telegramChatId: member.telegramChatId,
          }}
          env={{
            botUsername,
            hasBotToken: !!process.env.TELEGRAM_BOT_TOKEN,
            telegramAllowed,
          }}
        />
      </Card>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle>{t("profile")}</CardTitle>
          <Settings className="h-4 w-4 text-[var(--ink-muted)]" />
        </CardHeader>
        <CardBody className="space-y-2 text-xs text-[var(--ink-muted)]">
          <p>{t("masjidName")}: <span className="text-[var(--ink)]">{member.masjid.name}</span></p>
          <p>{t("phone")}: <span className="num text-[var(--ink)]">{member.masjid.phone ?? "—"}</span></p>
          <p>{t("email")}: <span className="text-[var(--ink)]">{member.masjid.email ?? "—"}</span></p>
          <p className="pt-2">{t("taxNote")}</p>
          <Badge tone="brand">{t("portalAccount")}</Badge>
        </CardBody>
      </Card>
    </>
  );
}

function Item({ icon, label, value, mono, tile }: { icon: React.ReactNode; label: string; value: string; mono?: boolean; tile: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2.5">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tile}`}>{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] text-[var(--ink-muted)]">{label}</p>
        <p className={`[overflow-wrap:anywhere] whitespace-pre-line text-[15px] font-semibold text-[var(--ink)] ${mono ? "num" : ""}`}>{value}</p>
      </div>
    </div>
  );
}
