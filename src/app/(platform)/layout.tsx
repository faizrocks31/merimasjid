import { redirect } from "next/navigation";
import { passwordText } from "@/i18n/password";
import { getCurrentUser } from "@/lib/auth";
import { ROLES } from "@/lib/constants";
import { getPlatformDictionary, PLATFORM_LOCALES } from "@/i18n/platform";
import { Logo } from "@/components/logo";
import { UserMenu } from "@/components/layout/user-menu";
import { LocaleSwitcher } from "@/components/layout/locale-switcher";
import { PlatformNav } from "./platform-nav";

export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/change-password");
  if (user.role !== ROLES.SUPER_ADMIN) redirect("/dashboard");
  if (!user.isPlatformAdmin) redirect("/login");

  const { locale, t } = await getPlatformDictionary();
  const nav = { masjids: t("navMasjids"), addMasjid: t("navAddMasjid") };

  // The platform screens are Hindi or English only, so always left-to-right,
  // even when the language cookie (shared with the masjid screens) says Urdu.
  return (
    <div dir="ltr" lang={locale} className="flex min-h-screen bg-[var(--surface)]">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-e border-[var(--border-subtle)] bg-[var(--surface-raised)] lg:flex">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <Logo size="sm" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[var(--ink)]">{t("platformAdmin")}</p>
            <p className="truncate text-[11px] text-[var(--ink-muted)]">{t("masjidManagement")}</p>
          </div>
        </div>
        <PlatformNav labels={nav} variant="sidebar" />
        <div className="mt-auto border-t border-[var(--border-subtle)] p-4">
          <LocaleSwitcher current={locale} label={t("language")} locales={PLATFORM_LOCALES} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface)]/95 px-4 backdrop-blur lg:px-8">
          <div className="flex min-w-0 items-center gap-2">
            <span className="lg:hidden">
              <Logo size="sm" />
            </span>
            <span className="truncate text-sm font-semibold text-[var(--ink)]">{t("platformAdmin")}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="lg:hidden">
              <LocaleSwitcher current={locale} label="" compact locales={PLATFORM_LOCALES} />
            </span>
            <UserMenu name={user.name} role={user.role} signOutLabel={t("signOut")} changePasswordLabel={passwordText(locale).changeVoluntary} />
          </div>
        </header>

        <main className="flex-1 px-4 pb-28 pt-5 lg:px-8 lg:pb-10 lg:pt-6">{children}</main>
      </div>

      <PlatformNav labels={nav} variant="bottom" />
    </div>
  );
}
