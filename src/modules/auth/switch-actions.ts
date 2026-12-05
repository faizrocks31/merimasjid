"use server";

import { redirect } from "next/navigation";
import { createSession, getCurrentUser } from "@/lib/auth";
import { ROLES, type Role } from "@/lib/constants";

/**
 * Moves the signed-in person to another of their places: a masjid where they
 * are staff, or one where they are a member. One mobile number is one login,
 * so this replaces signing out and in again. Only a place the login really
 * has (re-read from the database) can be chosen.
 */
export async function switchPlaceAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const masjidId = String(formData.get("masjidId") ?? "");
  const role = String(formData.get("role") ?? "") as Role;
  const place = user.places.find((p) => p.masjidId === masjidId && p.role === role);
  if (!place) redirect(user.role === ROLES.MEMBER ? "/portal" : "/dashboard");

  await createSession({
    userId: user.id,
    masjidId: place.masjidId,
    role: place.role,
    isPlatformAdmin: user.places.some((p) => p.role === ROLES.SUPER_ADMIN),
  });

  if (user.mustChangePassword) redirect("/change-password");
  if (place.role === ROLES.MEMBER) redirect("/portal");
  if (place.role === ROLES.SUPER_ADMIN) redirect("/platform");
  redirect("/dashboard");
}
