import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { getDictionary } from "@/i18n";
import { prisma } from "@/lib/db";
import { can } from "@/lib/permissions";
import { PageHeader } from "@/components/ui";
import { DueGenerationWizard } from "./wizard";
import { wizardStrings } from "./strings";
import { isJummaDefinition } from "@/lib/dues-generation";

export const dynamic = "force-dynamic";

export default async function DueGenerationWizardPage({
  searchParams,
}: {
  searchParams: Promise<{ collection?: string; slot?: string }>;
}) {
  const sp = await searchParams;
  const user = await requireStaff();
  if (!can(user.role, "collection:write")) redirect("/dashboard");
  const { locale, t } = await getDictionary();
  const masjidId = user.masjidId!;

  const [collectionDefinitions, members] = await Promise.all([
    prisma.collectionDefinition.findMany({
      where: { masjidId, active: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        frequency: true,
        defaultAmountPaise: true,
        memberAssignment: true,
        baseCategory: { select: { code: true } },
      },
    }),
    prisma.member.findMany({
      where: { masjidId, status: "ACTIVE" },
      select: { id: true, memberNo: true, fullName: true, phone: true },
      orderBy: { fullName: "asc" },
    }),
  ]);

  // Jumma is not generated per member, so it is not offered here.
  const generatable = collectionDefinitions.filter((d) => !isJummaDefinition(d)).map(({ baseCategory: _b, ...d }) => d);

  return (
    <>
      <PageHeader title={t("generateDues")} description={wizardStrings(locale).pageDesc} />
      <DueGenerationWizard
        strings={wizardStrings(locale)}
        locale={locale}
        collectionDefinitions={generatable}
        members={members}
        canEditDefinitions={can(user.role, "settings:write")}
        initialCategoryId={sp.collection}
        initialSlot={sp.slot}
      />
    </>
  );
}
