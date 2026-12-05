import { normalizeMobile } from "@/lib/phone";
import type { prisma } from "@/lib/db";

type Db = Pick<typeof prisma, "member" | "user">;

/**
 * The ways one number may still be stored by older code, until the stored
 * numbers are normalised: "9876543210", "+919876543210", "919876543210",
 * "09876543210". Lookups match all of them.
 */
export function storedForms(mobile: string): string[] {
  return [mobile, `+91${mobile}`, `91${mobile}`, `0${mobile}`];
}

export type NumberClash =
  | { kind: "same"; field: "alternatePhone" }
  | { kind: "taken"; field: "phone" | "alternatePhone"; memberNo: string; fullName: string };

/**
 * One number, one member, inside a masjid: a member's primary or alternate
 * number may not be the primary or alternate number of any other member of
 * the same masjid, and a member's two numbers must differ. Another masjid
 * may hold the same number (one person can belong to two masjids).
 *
 * Pass numbers already normalised. Returns the first clash, or null.
 */
export async function findMemberNumberClash(
  db: Db,
  masjidId: string,
  numbers: { phone?: string | null; alternatePhone?: string | null },
  excludeMemberId?: string,
): Promise<NumberClash | null> {
  const phone = numbers.phone ?? null;
  const alt = numbers.alternatePhone ?? null;
  if (phone && alt && phone === alt) return { kind: "same", field: "alternatePhone" };

  for (const field of ["phone", "alternatePhone"] as const) {
    const n = field === "phone" ? phone : alt;
    if (!n) continue;
    const forms = storedForms(n);
    const other = await db.member.findFirst({
      where: {
        masjidId,
        ...(excludeMemberId ? { NOT: { id: excludeMemberId } } : {}),
        OR: [{ phone: { in: forms } }, { alternatePhone: { in: forms } }],
      },
      select: { memberNo: true, fullName: true },
      orderBy: { createdAt: "asc" },
    });
    if (other) return { kind: "taken", field, memberNo: other.memberNo, fullName: other.fullName };
  }
  return null;
}

/** The login (User) that holds this number, in any stored form. */
export async function findUserByMobile(db: Db, raw: string | null | undefined, excludeUserId?: string) {
  const n = normalizeMobile(raw);
  if (!n) return null;
  return db.user.findFirst({
    where: { phone: { in: storedForms(n) }, ...(excludeUserId ? { NOT: { id: excludeUserId } } : {}) },
    select: { id: true, name: true, email: true, phone: true },
  });
}
