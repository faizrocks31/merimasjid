import { NextResponse } from "next/server";
import { syncAllSubscriptionStatuses } from "@/lib/subscription";
import { requireCronAuth } from "@/lib/cron-auth";

/**
 * Vercel Cron endpoint – runs periodically to update subscription status and denormalized fields.
 * Returns a simple JSON report of how many masjids were updated and any errors.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = requireCronAuth(request);
  if (denied) return denied;

  try {
    const { updated, errors } = await syncAllSubscriptionStatuses();
    return NextResponse.json({ success: true, updated, errors });
  } catch (e) {
    console.error("Subscription sync failed", e);
    return NextResponse.json({ success: false, error: (e as Error).message }, { status: 500 });
  }
}
