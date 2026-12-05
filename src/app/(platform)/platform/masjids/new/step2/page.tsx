import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ROLES } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { getPlatformDictionary, pickStrings, STEP2_KEYS } from "@/i18n/platform";
import { Card, PageHeader } from "@/components/ui";
import { PlatformMasjidStep2Form } from "../../masjid-form-step2";

export const dynamic = "force-dynamic";

export default async function NewMasjidStep2Page({ searchParams }: { searchParams: Promise<{ masjidId?: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.role !== ROLES.SUPER_ADMIN || !user.isPlatformAdmin) redirect("/dashboard");

  const { masjidId } = await searchParams;
  if (!masjidId) redirect("/platform/masjids/new");

  const masjid = await prisma.masjid.findUnique({ where: { id: masjidId }, select: { id: true, name: true, deletedAt: true } });
  if (!masjid) redirect("/platform/masjids/new");
  if (masjid.deletedAt) redirect(`/platform/masjids/${masjid.id}`);

  const { t } = await getPlatformDictionary();

  return (
    <>
      <PageHeader title={t("adminFor", { name: masjid.name })} description={t("newMasjidDesc")} />
      <Card className="max-w-2xl p-4 sm:p-6">
        <PlatformMasjidStep2Form masjidId={masjid.id} t={pickStrings(t, STEP2_KEYS)} />
      </Card>
    </>
  );
}
