/**
 * Gives every member who has a valid mobile number a login, now that email is
 * no longer needed for one.
 *
 *   npx tsx scripts/backfill-member-logins.ts           # dry run
 *   npx tsx scripts/backfill-member-logins.ts --apply   # write
 *
 * Same rules as adding a member in the app:
 *  - a number that already has a login is linked to that login (one person,
 *    one login, in every masjid);
 *  - otherwise a login is made with a random password nobody knows. The
 *    admin then presses "Send password" on the Members page, which makes the
 *    member's own password and opens WhatsApp with it.
 * Members without a valid number are skipped and listed. Nothing is deleted.
 * Run normalize-mobiles.ts first, and take a backup before --apply.
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { normalizeMobile, maskMobile } from "../src/lib/phone";

const url = process.env.DATABASE_URL;
if (!url || !url.trim()) throw new Error("DATABASE_URL is not set.");
const apply = process.argv.includes("--apply");
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

async function main() {
  console.log(apply ? "Mode: APPLY" : "Mode: DRY RUN (nothing is written)");
  const members = await prisma.member.findMany({
    where: { userId: null },
    select: { id: true, memberNo: true, fullName: true, phone: true, email: true, masjid: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
  });
  let linked = 0;
  let created = 0;
  const skipped: string[] = [];
  for (const m of members) {
    const phone = normalizeMobile(m.phone);
    if (!phone) {
      skipped.push(`${m.masjid.name} #${m.memberNo} ${m.fullName}`);
      continue;
    }
    const existing = await prisma.user.findFirst({
      where: { phone: { in: [phone, `+91${phone}`, `91${phone}`, `0${phone}`] } },
      select: { id: true },
    });
    if (existing) {
      linked++;
      console.log(`  link   ${m.masjid.name} #${m.memberNo} ${m.fullName} -> existing login ${maskMobile(phone)}`);
      if (apply) await prisma.member.update({ where: { id: m.id }, data: { userId: existing.id } });
      continue;
    }
    created++;
    console.log(`  create ${m.masjid.name} #${m.memberNo} ${m.fullName} login ${maskMobile(phone)}`);
    if (apply) {
      const emailFree = m.email
        ? !(await prisma.user.findFirst({ where: { email: { equals: m.email, mode: "insensitive" } }, select: { id: true } }))
        : false;
      await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            name: m.fullName,
            phone,
            email: emailFree ? m.email!.toLowerCase() : null,
            passwordHash: await bcrypt.hash(randomBytes(24).toString("base64url"), 12),
            mustChangePassword: true,
            passwordResetAt: new Date(),
          },
        });
        await tx.member.update({ where: { id: m.id }, data: { userId: user.id } });
      });
    }
  }
  console.log(`\nLogins ${apply ? "created" : "to create"}: ${created}. Members ${apply ? "linked" : "to link"} to an existing login: ${linked}.`);
  if (skipped.length) console.log(`No valid mobile, skipped (${skipped.length}):\n  ${skipped.join("\n  ")}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
