import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getDictionary } from "@/i18n";
import { ROLES } from "@/lib/constants";
import { StaffShell } from "@/components/layout/staff-shell";
import { PortalShell } from "@/components/layout/portal-shell";

/**
 * Receipts are reachable by staff and by the member who owns them, so this
 * route sits outside the staff-only dashboard layout. Each still gets their
 * usual frame: staff the sidebar and bottom menu, members the portal tabs.
 */
export default async function ReceiptLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/change-password");

  const { locale, t } = await getDictionary();

  if (user.role === ROLES.MEMBER) {
    return (
      <PortalShell user={user} locale={locale} t={t}>
        {children}
      </PortalShell>
    );
  }

  return (
    <StaffShell user={user} locale={locale} t={t}>
      <div className="mx-auto max-w-5xl print:max-w-none">{children}</div>
    </StaffShell>
  );
}
