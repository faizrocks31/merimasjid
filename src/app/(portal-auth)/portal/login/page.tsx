import { redirect } from "next/navigation";

// Old member-portal sign-in address. Everyone signs in at /login now; this
// stays only so links already sent on WhatsApp keep working.
export default function PortalLoginRedirect(): never {
  redirect("/login");
}
