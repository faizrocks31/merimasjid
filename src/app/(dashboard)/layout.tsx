import { redirect } from "next/navigation";
import { PauseCircle, Snowflake } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { ROLES } from "@/lib/constants";
import { getDictionary } from "@/i18n";
import { StaffShell } from "@/components/layout/staff-shell";
import { Logo } from "@/components/logo";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/change-password");
  if (user.role === ROLES.MEMBER) redirect("/portal");
  if (user.role === ROLES.SUPER_ADMIN && user.isPlatformAdmin) redirect("/platform");

  const { locale, t } = await getDictionary();

  // A suspended masjid: say so plainly instead of letting every page fail
  // with a server error. Its data stays as it is.
  if (user.masjid?.status === "SUSPENDED") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--surface)] px-4">
        <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-white p-6 text-center shadow-sm">
          <div className="mb-4 flex justify-center">
            <Logo size="lg" />
          </div>
          <PauseCircle className="mx-auto h-10 w-10 text-[var(--warning)]" aria-hidden="true" />
          <h1 className="mt-3 text-xl font-semibold text-[var(--ink)]">{t("masjidSuspendedTitle")}</h1>
          <p className="mt-1 text-sm font-medium text-[var(--ink)]">{user.masjid.name}</p>
          <p className="mt-3 text-sm text-[var(--ink-muted)]">{t("masjidSuspendedBody")}</p>
          {/* A plain link: a prefetched Link to a GET logout route would sign the user out. */}
          <a
            href="/logout"
            className="mt-6 inline-flex h-11 items-center justify-center rounded-lg border border-[var(--border-subtle)] px-5 text-sm font-medium text-[var(--ink)] hover:bg-[var(--surface)]"
          >
            {t("signOut")}
          </a>
        </div>
      </main>
    );
  }

  return (
    <StaffShell user={user} locale={locale} t={t}>
      {user.masjid?.status === "FROZEN" ? (
        <p role="status" className="mb-4 flex items-start gap-2 rounded-xl border border-[#c9dcef] bg-[#eaf2fb] px-4 py-3 text-sm text-[#255a8f]">
          <Snowflake className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {t("masjidFrozenBanner")}
        </p>
      ) : null}
      {children}
    </StaffShell>
  );
}
