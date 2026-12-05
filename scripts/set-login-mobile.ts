/**
 * Gives an existing login its mobile number (the new login name).
 *
 *   npx tsx scripts/set-login-mobile.ts --email someone@example.com --phone 9876543210          # dry run
 *   npx tsx scripts/set-login-mobile.ts --email someone@example.com --phone 9876543210 --apply  # write
 *
 * Refuses if the number is not valid or already belongs to another login.
 * Changes only User.phone; the password stays as it is.
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { normalizeMobile, maskMobile } from "../src/lib/phone";

const url = process.env.DATABASE_URL;
if (!url || !url.trim()) throw new Error("DATABASE_URL is not set.");
const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const apply = process.argv.includes("--apply");
const email = arg("email")?.trim().toLowerCase();
const phone = normalizeMobile(arg("phone"));
if (!email || !phone) throw new Error("Usage: --email <email> --phone <10-digit mobile> [--apply]");

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

async function main() {
  const user = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true, name: true, phone: true } });
  if (!user) throw new Error(`No login with email ${email}.`);
  const holder = await prisma.user.findFirst({
    where: { phone: { in: [phone!, `+91${phone}`, `91${phone}`, `0${phone}`] }, NOT: { id: user.id } },
    select: { name: true },
  });
  if (holder) throw new Error(`${maskMobile(phone)} already belongs to another login (${holder.name}). Nothing changed.`);
  console.log(`${user.name}: ${maskMobile(user.phone)} -> ${maskMobile(phone)} ${apply ? "(written)" : "(dry run)"}`);
  if (apply) await prisma.user.update({ where: { id: user.id }, data: { phone } });
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
