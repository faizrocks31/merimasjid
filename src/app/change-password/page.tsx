import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ROLES } from "@/lib/constants";
import { getPasswordText, passwordText, fill } from "@/i18n/password";
import { daysLeftToChange } from "@/lib/password-policy";
import { prisma } from "@/lib/db";
import { Logo } from "@/components/logo";
import { ChangePasswordForm } from "./change-password-form";

export const dynamic = "force-dynamic";

export default async function ChangePasswordPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  // The platform admin works in Hindi or English only.
  const found = await getPasswordText();
  const locale = user.isPlatformAdmin && found.locale === "ur" ? "hi" : found.locale;
  const p = passwordText(locale);

  const row = await prisma.user.findUnique({
    where: { id: user.id },
    select: { mustChangePassword: true, passwordResetAt: true },
  });
  const left = row ? daysLeftToChange(row) : null;
  const back = user.isPlatformAdmin ? "/platform" : user.role === ROLES.MEMBER ? "/portal" : "/dashboard";

  return (
    <main dir={locale === "ur" ? "rtl" : "ltr"} className="flex min-h-screen items-center justify-center bg-[var(--surface)] px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <Logo size="lg" />
          <h1 className="mt-5 text-xl font-semibold tracking-tight text-[var(--ink)]">
            {user.mustChangePassword ? p.changeTitle : p.changeVoluntary}
          </h1>
          {user.mustChangePassword ? <p className="mt-1 text-sm text-[var(--ink-muted)]">{p.changeIntro}</p> : null}
          {user.mustChangePassword && left !== null ? (
            <p role="status" className="mt-3 rounded-lg border border-[#efdcb8] bg-[var(--warning-soft)] px-3 py-2 text-xs font-medium text-[var(--warning)]">
              {fill(p.daysLeft, { n: left })}
            </p>
          ) : null}
        </div>
        <ChangePasswordForm
          mustChange={user.mustChangePassword}
          backHref={back}
          labels={{
            currentPassword: p.currentPassword,
            newPassword: p.newPassword,
            confirmPassword: p.confirmPassword,
            hintMin: p.hintMin,
            save: p.save,
            saving: p.saving,
            signOut: p.signOut,
            errMismatch: p.errMismatch,
          }}
        />
      </div>
    </main>
  );
}
