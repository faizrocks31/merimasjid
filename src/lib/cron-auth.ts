import { NextResponse } from "next/server";

/**
 * Guards the /api/cron/* endpoints. Vercel Cron sends
 * `Authorization: Bearer <CRON_SECRET>` when the CRON_SECRET environment
 * variable is set on the project. Without the secret, anybody who knows the
 * URL could trigger these jobs, so a missing or wrong secret is refused.
 *
 * Returns a 401/500 response to send straight back, or null when the request
 * is allowed to continue.
 */
export function requireCronAuth(request: Request): NextResponse | null {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error("CRON_SECRET is not set; refusing to run cron endpoint.");
    return NextResponse.json({ success: false, error: "Cron is not configured" }, { status: 500 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  return null;
}
