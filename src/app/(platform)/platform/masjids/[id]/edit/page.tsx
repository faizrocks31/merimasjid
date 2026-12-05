import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ROLES } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { getSubscription } from "@/lib/subscription";
import { getPlatformDictionary, pickStrings, EDIT_KEYS } from "@/i18n/platform";
import { Card, PageHeader } from "@/components/ui";
import { PlatformMasjidForm } from "../../masjid-form";

export const dynamic = "force-dynamic";

export default async function EditMasjidPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.role !== ROLES.SUPER_ADMIN || !user.isPlatformAdmin) redirect("/dashboard");

  const { id } = await params;
  const masjid = await prisma.masjid.findUnique({
    where: { id },
    include: { _count: { select: { payments: true } } },
  });
  if (!masjid) redirect("/platform");
  // A deleted masjid is kept for the record only.
  if (masjid.deletedAt) redirect(`/platform/masjids/${masjid.id}`);

  const { t } = await getPlatformDictionary();
  const subscription = await getSubscription(masjid.id);

  return (
    <>
      <PageHeader title={t("editTitle")} description={masjid.name} />
      <Card className="max-w-2xl p-4 sm:p-6">
        <PlatformMasjidForm
          t={pickStrings(t, EDIT_KEYS)}
          masjid={{
            id: masjid.id,
            name: masjid.name,
            slug: masjid.slug,
            receiptPrefix: masjid.receiptPrefix,
            address: masjid.address,
            phone: masjid.phone,
            email: masjid.email,
            financialYearStartMonth: masjid.financialYearStartMonth,
            receiptFooter: masjid.receiptFooter,
            planCode: subscription && subscription.status !== "CANCELLED" ? subscription.planCode : "",
            receiptCount: masjid._count.payments,
          }}
        />
      </Card>
    </>
  );
}
