import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ROLES } from "@/lib/constants";
import { getDictionary } from "@/i18n";
import { mobileText } from "@/i18n/mobile";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) {
    if (user.role === ROLES.MEMBER) redirect("/portal");
    if (user.role === ROLES.SUPER_ADMIN && user.isPlatformAdmin) redirect("/platform");
    redirect("/dashboard");
  }

  const { locale, t } = await getDictionary();
  const m = mobileText(locale);

  const labels: Record<string, string> = {
    appName: t("appName"),
    signIn: t("signIn"),
    username: m.loginLabel,
    usernamePlaceholder: m.loginPlaceholder,
    usernameHelp: m.loginHelp,
    password: t("password"),
    loading: t("loading"),
    back: t("back"),
  };

  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-12">
      <LoginForm locale={locale} labels={labels} />
    </main>
  );
}
