import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { ROLES } from "@/lib/constants";
import { getPlatformDictionary, pickStrings, STEP1_KEYS } from "@/i18n/platform";
import { Card, PageHeader, Button } from "@/components/ui";
import { PlatformMasjidStep1Form } from "../masjid-form-step1";

export const dynamic = "force-dynamic";

export default async function NewMasjidPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== ROLES.SUPER_ADMIN || !user.isPlatformAdmin) redirect("/dashboard");

  const { t } = await getPlatformDictionary();

  return (
    <>
      <PageHeader
        title={t("newMasjidTitle")}
        description={t("newMasjidDesc")}
        actions={
          <Link href="/platform" className="hidden lg:block">
            <Button variant="secondary" size="sm">
              <ArrowLeft className="h-4 w-4" /> {t("back")}
            </Button>
          </Link>
        }
      />
      <Card className="max-w-2xl p-4 sm:p-6">
        <PlatformMasjidStep1Form t={pickStrings(t, STEP1_KEYS)} />
      </Card>
    </>
  );
}
