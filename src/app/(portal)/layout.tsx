import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ROLES } from "@/lib/constants";
import { getDictionary } from "@/i18n";
import { PortalShell } from "@/components/layout/portal-shell";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  // Signed out (or session expired): send to the member login instead of
  // throwing a 500. That page lives in the (portal-auth) group so this layout
  // never wraps it.
  const user = await getCurrentUser();
  if (!user) redirect("/portal/login");
  if (user.mustChangePassword) redirect("/change-password");
  // Staff use the operational dashboard; the portal is for member accounts only.
  if (user.role !== ROLES.MEMBER) redirect("/dashboard");
  if (!user.masjidId) redirect("/login");

  const { locale, t } = await getDictionary();

  return (
    <PortalShell user={user} locale={locale} t={t}>
      {children}
    </PortalShell>
  );
}
