import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { listNotifications } from "@/lib/services/notify";
import { NotificationList } from "@/components/account/notification-list";

export const metadata: Metadata = { title: "Notifications", robots: { index: false, follow: false } };

export default async function AccountNotificationsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/account/notifications");

  const notifications = await listNotifications(user.id);
  const unread = notifications.filter((item) => !item.readAt).length;

  return (
    <div>
      <h2 className="text-xl">Notifications</h2>
      <p className="mt-1 text-sm text-ink-soft">
        Order confirmations, dispatch notices and refund updates for this account. {unread > 0 ? `${unread} unread.` : "All read."}
      </p>
      <NotificationList initial={notifications} limit={50} />
    </div>
  );
}
