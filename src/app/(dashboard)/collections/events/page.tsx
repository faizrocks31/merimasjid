import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { getDictionary } from "@/i18n";
import { prisma } from "@/lib/db";
import { can } from "@/lib/permissions";
import { PageHeader } from "@/components/ui";
import { listEvents, EVENT_FREQUENCIES } from "@/modules/events/events";
import { eventStrings } from "./strings";
import { EventsClient } from "./events-client";

export const dynamic = "force-dynamic";

export default async function EventsPage() {
  const user = await requireStaff();
  if (!can(user.role, "collection:read")) redirect("/dashboard");
  const { locale } = await getDictionary();
  const s = eventStrings(locale);
  const masjidId = user.masjidId!;
  const canWrite = can(user.role, "collection:write");

  const [events, collections, members] = await Promise.all([
    listEvents(masjidId),
    prisma.collectionDefinition.findMany({
      where: { masjidId, active: true, frequency: { in: [...EVENT_FREQUENCIES] } },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    canWrite
      ? prisma.member.findMany({
          where: { masjidId, status: "ACTIVE" },
          orderBy: { fullName: "asc" },
          select: { id: true, memberNo: true, fullName: true },
        })
      : Promise.resolve([]),
  ]);

  return (
    <>
      <PageHeader title={s.title} description={s.desc} />
      <EventsClient strings={s} events={events} collections={collections} members={members} canWrite={canWrite} />
    </>
  );
}
