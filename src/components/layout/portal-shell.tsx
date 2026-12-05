import Link from "next/link";
import { passwordText } from "@/i18n/password";
import { getCurrentUser } from "@/lib/auth";
import type { Translator } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { UserMenu } from "@/components/layout/user-menu";
import { mobileText, roleLabels } from "@/i18n/mobile";
import { LocaleSwitcher } from "@/components/layout/locale-switcher";
import { Logo } from "@/components/logo";
import { PortalNav } from "@/app/(portal)/portal-nav";

type User = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

/** The member portal frame (header + tabs). Shared by the portal and the receipt page. */
export function PortalShell({
  user,
  locale,
  t,
  children,
}: {
  user: User;
  locale: Locale;
  t: Translator;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[var(--surface)]">
      <header className="no-print sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--surface-raised)]">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-2 px-3 sm:px-4 lg:px-6">
          <Link href="/portal" className="flex min-w-0 flex-1 items-center gap-2">
            <Logo size="sm" />
            <span className="min-w-0 truncate text-sm font-semibold">{user.masjid?.name ?? t("appName")}</span>
          </Link>
          <div className="flex shrink-0 items-center gap-1.5">
            <LocaleSwitcher current={locale} label={t("language")} compact />
            <UserMenu
              name={user.name}
              role={user.role}
              signOutLabel={t("signOut")}
              changePasswordLabel={passwordText(locale).changeVoluntary}
              otherPlaces={user.places.filter((p) => !(p.masjidId === user.masjidId && p.role === user.role))}
              switchLabel={mobileText(locale).switchTitle}
              roleLabels={roleLabels(mobileText(locale))}
            />
          </div>
        </div>
        <PortalNav
          labels={{
            overview: t("portalHome"),
            qibla: t("portalQibla"),
            dues: t("dues"),
            receipts: t("myReceipts"),
            notifications: t("portalNotifications"),
            profile: t("profile"),
          }}
        />
      </header>
      <main className="mx-auto max-w-4xl px-4 pb-28 pt-4 lg:pb-16 lg:pt-6 lg:px-6 print:m-0 print:max-w-none print:p-0">{children}</main>
    </div>
  );
}
