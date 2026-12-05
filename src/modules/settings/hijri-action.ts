"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { parseHijriSettings } from "@/lib/hijri";

export async function saveHijriSettingsAction(input: { adjustment: number; events: string[] }): Promise<{ ok: boolean; error?: string }> {
  const user = await requireStaff();
  if (!can(user.role, "settings:write")) return { ok: false, error: "Not allowed" };
  const settings = parseHijriSettings(input);
  await prisma.masjid.update({ where: { id: user.masjidId! }, data: { hijriSettings: settings } });
  revalidatePath("/settings");
  revalidatePath("/portal");
  return { ok: true };
}
