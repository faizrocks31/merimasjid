import { getDictionary } from "@/i18n";
import { CheckCircle } from "lucide-react";
import { Button, PageHeader } from "@/components/ui";
import { requirePortalMember } from "@/modules/portal/queries";
import { getUnreadNotificationCount, getMemberNotificationsUI } from "@/modules/portal/notification-queries";
import { markAllNotificationsReadActionDirect } from "@/modules/portal/notification-actions";
import { NotificationList } from "./notification-list";

export const dynamic = "force-dynamic";

export default async function PortalNotificationsPage() {
  const { user, member } = await requirePortalMember();
  const { t, locale } = await getDictionary();
  const notifications = await getMemberNotificationsUI(member.id, user.masjidId!, locale);
  const unreadCount = await getUnreadNotificationCount(member.id, user.masjidId!);

  return (
    <>
      <PageHeader
        title={t("portalNotifications")}
        description={unreadCount > 0 ? `${unreadCount} ${t("portalUnread")}` : t("portalAllCaughtUp")}
      />

      {unreadCount > 0 && (
        <form action={markAllNotificationsReadActionDirect} className="mb-3 flex justify-end">
          <Button type="submit" variant="secondary" size="sm" className="min-h-[44px] text-sm">
            <CheckCircle className="h-4 w-4" /> {t("portalMarkAllRead")}
          </Button>
        </form>
      )}
      <div>
        <NotificationList
          notifications={notifications}
          labels={{
            paymentReceived: t("portalPaymentReceived"),
            duesReminder: t("portalDuesReminder"),
            announcement: t("portalAnnouncement"),
            expenseApproved: t("portalExpenseApproved"),
            markedRead: t("portalMarkedRead"),
            markAsRead: t("portalMarkAsRead"),
            noNotifications: t("portalNoNotifications"),
            noNotificationsDesc: t("portalNoNotificationsDesc"),
            unread: t("portalUnread"),
            purpose: t("purpose"),
            receiptNo: t("receiptNo"),
          }}
        />
      </div>
    </>
  );
}