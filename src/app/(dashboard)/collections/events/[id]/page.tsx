import { notFound, redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { getDictionary } from "@/i18n";
import { can } from "@/lib/permissions";
import { getEvent } from "@/modules/events/events";
import { eventStrings } from "../strings";
import { EventDetailClient } from "./event-detail-client";

export const dynamic = "force-dynamic";

export default async function EventDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const user = await requireStaff();
  if (!can(user.role, "collection:read")) redirect("/dashboard");
  const { locale } = await getDictionary();
  const { id } = await params;
  const sp = await searchParams;

  const data = await getEvent(user.masjidId!, id);
  if (!data) notFound();

  return (
    <EventDetailClient
      strings={eventStrings(locale)}
      event={data.event}
      members={data.members}
      expenses={data.expenses}
      canAddExpense={can(user.role, "expense:create")}
      canWrite={can(user.role, "collection:write")}
      canTakePayment={can(user.role, "payment:create")}
      justCreated={sp.created ? Number(sp.created) : null}
    />
  );
}
