"use client";

import Link from "next/link";
import { useActionState } from "react";
import { format } from "date-fns";
import { Bell, CheckCircle, Clock, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui";
import { markNotificationReadAction, type NotificationState } from "@/modules/portal/notification-actions";

type Labels = Record<string, string>;

type Notification = {
  id: string;
  template: string;
  status: string;
  createdAt: string;
  channel: string;
  title?: string;
  body?: string;
  readAt?: string | null;
  purpose?: string;
  amountText?: string;
  receiptNo?: string;
  paymentId?: string;
};

export function NotificationList({
  notifications,
  labels,
}: {
  notifications: Notification[];
  labels: Labels;
}) {
  const [, markAsRead] = useActionState(markNotificationReadAction, undefined);

  if (notifications.length === 0) {
    return (
      <div className="p-10 text-center">
        <Bell className="mx-auto h-12 w-12 text-[var(--ink-muted)]" />
        <h3 className="mt-3 text-base font-medium">{labels.noNotifications}</h3>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">{labels.noNotificationsDesc}</p>
      </div>
    );
  }

  const meta = (template: string) => {
    switch (template) {
      case "payment_received":
        return { Icon: CheckCircle, tile: "bg-emerald-50 text-emerald-700", bar: "border-s-emerald-500", label: labels.paymentReceived };
      case "dues_reminder":
        return { Icon: Clock, tile: "bg-rose-50 text-rose-600", bar: "border-s-rose-500", label: labels.duesReminder };
      case "announcement":
        return { Icon: AlertCircle, tile: "bg-sky-50 text-sky-700", bar: "border-s-sky-500", label: labels.announcement };
      case "expense_approved":
        return { Icon: CheckCircle, tile: "bg-indigo-50 text-indigo-600", bar: "border-s-indigo-500", label: labels.expenseApproved };
      default:
        return { Icon: Bell, tile: "bg-slate-100 text-slate-600", bar: "border-s-slate-400", label: template };
    }
  };

  return (
    <ul className="space-y-3">
      {notifications.map((n) => {
        const isUnread = !n.readAt;
        const m = meta(n.template);
        // Old messages were stored with Telegram HTML tags; show plain text.
        const text = (n.body ?? n.title ?? "").replace(/<[^>]+>/g, "");
        return (
          <li key={n.id} className={`rounded-2xl border border-[var(--border-subtle)] border-s-4 bg-[var(--surface-raised)] p-3.5 shadow-sm ${m.bar} ${isUnread ? "ring-1 ring-[var(--brand-soft)]" : ""}`}>
            <div className="flex items-start gap-3">
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${m.tile}`}><m.Icon className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="min-w-0 flex-1 truncate text-[15px] font-bold">{m.label}</p>
                  {isUnread && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-red-500" aria-label={labels.unread} />}
                </div>
                <p className="num text-[13px] text-[var(--ink-muted)]">{format(new Date(n.createdAt), "d MMM yyyy, h:mm a")}</p>
              </div>
            </div>
            {n.paymentId ? (
              <div className="mt-2.5 space-y-1 rounded-xl bg-[var(--surface)] px-3 py-2.5 text-[15px] leading-relaxed text-[var(--ink)]">
                {n.purpose && <p className="font-semibold [overflow-wrap:anywhere]">{n.purpose}</p>}
                <p className="num">
                  {n.amountText}
                  {n.receiptNo && (
                    <>
                      {" · "}{labels.receiptNo}:{" "}
                      <Link href={`/receipts/${n.paymentId}`} className="font-semibold text-[var(--brand)] hover:underline">{n.receiptNo}</Link>
                    </>
                  )}
                </p>
              </div>
            ) : text && <p className="mt-2.5 whitespace-pre-line break-words rounded-xl bg-[var(--surface)] px-3 py-2.5 text-[15px] leading-relaxed text-[var(--ink)]">{text}</p>}
            {isUnread && (
              <form action={(fd) => markAsRead(fd)} className="mt-2 flex justify-end">
                <input type="hidden" name="notificationId" value={n.id} />
                <Button type="submit" variant="ghost" size="sm" className="min-h-[44px] text-sm font-semibold text-[var(--brand)]">
                  <CheckCircle className="h-4 w-4" /> {labels.markAsRead ?? labels.unread}
                </Button>
              </form>
            )}
          </li>
        );
      })}
    </ul>
  );
}
