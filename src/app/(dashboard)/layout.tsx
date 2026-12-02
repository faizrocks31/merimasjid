import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ROLES } from "@/lib/constants";
import { getDictionary } from "@/i18n";
import { StaffShell } from "@/components/layout/staff-shell";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role === ROLES.MEMBER) redirect("/portal");
  if (user.role === ROLES.SUPER_ADMIN && user.isPlatformAdmin) redirect("/platform");

  const { locale, t } = await getDictionary();

  return (
    <StaffShell user={user} locale={locale} t={t}>
      {children}
    </StaffShell>
  );
}
