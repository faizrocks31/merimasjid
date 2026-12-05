import "server-only";
import { headers } from "next/headers";

/** The site's own address, for links in messages ("https://…"). */
export async function appBaseUrl(): Promise<string> {
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host");
    if (host) return `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}`;
  } catch {
    // no request (tests, scripts)
  }
  return process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
}
