/**
 * Rewrites stored mobile numbers to the one 10-digit format.
 *
 *   npx tsx scripts/normalize-mobiles.ts           # dry run: shows what would change
 *   npx tsx scripts/normalize-mobiles.ts --apply   # makes the changes
 *
 * Touches User.phone, Member.phone and Member.alternatePhone only, and only
 * where the stored value is a valid number in another form ("+919876543210",
 * "98765 43210", "09876543210"). It never deletes anything, never changes an
 * invalid value, and skips a login whose normalised number already belongs to
 * another login (those are listed, for a person to sort out).
 *
 * Take a backup first (npm run backup) before running with --apply on a live
 * database.
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { normalizeMobile, maskMobile } from "../src/lib/phone";

const url = process.env.DATABASE_URL;
if (!url || !url.trim()) throw new Error("DATABASE_URL is not set.");
const apply = process.argv.includes("--apply");

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

async function main() {
  console.log(apply ? "Mode: APPLY (changes will be written)" : "Mode: DRY RUN (nothing is written)");

  const users = await prisma.user.findMany({ select: { id: true, name: true, phone: true } });
  const holder = new Map<string, string>(); // normalised number -> user id already holding it
  for (const u of users) {
    const n = normalizeMobile(u.phone);
    if (n && u.phone === n) holder.set(n, u.id);
  }

  let userChanges = 0;
  const skipped: string[] = [];
  const invalid: string[] = [];
  for (const u of users) {
    if (!u.phone) continue;
    const n = normalizeMobile(u.phone);
    if (!n) {
      invalid.push(`login ${u.name}: ${JSON.stringify(u.phone)}`);
      continue;
    }
    if (n === u.phone) continue;
    const other = holder.get(n);
    if (other && other !== u.id) {
      skipped.push(`login ${u.name}: ${maskMobile(n)} already belongs to another login`);
      continue;
    }
    holder.set(n, u.id);
    userChanges++;
    console.log(`  login ${u.name}: ${maskMobile(u.phone)} -> 10 digits`);
    if (apply) await prisma.user.update({ where: { id: u.id }, data: { phone: n } });
  }

  const members = await prisma.member.findMany({
    select: { id: true, memberNo: true, fullName: true, phone: true, alternatePhone: true },
  });
  let memberChanges = 0;
  for (const m of members) {
    const data: { phone?: string; alternatePhone?: string } = {};
    for (const field of ["phone", "alternatePhone"] as const) {
      const raw = m[field];
      if (!raw) continue;
      const n = normalizeMobile(raw);
      if (!n) invalid.push(`member #${m.memberNo} ${m.fullName} ${field}: ${JSON.stringify(raw)}`);
      else if (n !== raw) data[field] = n;
    }
    if (Object.keys(data).length === 0) continue;
    memberChanges++;
    console.log(`  member #${m.memberNo} ${m.fullName}: ${Object.keys(data).join(", ")} -> 10 digits`);
    if (apply) await prisma.member.update({ where: { id: m.id }, data });
  }

  console.log(`\nLogins ${apply ? "changed" : "to change"}: ${userChanges}`);
  console.log(`Members ${apply ? "changed" : "to change"}: ${memberChanges}`);
  if (skipped.length) console.log(`\nSkipped (number already on another login):\n  ${skipped.join("\n  ")}`);
  if (invalid.length) console.log(`\nNot a valid mobile, left as it is:\n  ${invalid.join("\n  ")}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
