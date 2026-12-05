/**
 * Puts back prayer times that a Masjid-profile save wiped (fixed in
 * updateSettingsAction: it used to set every prayer time to null).
 *
 *   npx tsx scripts/restore-prayer-times.ts           # dry run: only reports
 *   npx tsx scripts/restore-prayer-times.ts --apply   # writes
 *
 * For each masjid whose seven prayer times are all empty, it reads the last
 * "prayerTimes.update" audit row (saved from the Prayer Times tab) and
 * restores the times recorded there. prayerTimesUpdatedAt is left as it is,
 * so members still see when the masjid last set them. A masjid with no such
 * audit row is listed: its admin re-enters the times once.
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const url = process.env.DATABASE_URL;
if (!url || !url.trim()) throw new Error("DATABASE_URL is not set.");
const apply = process.argv.includes("--apply");
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

const FIELDS = ["fajrTime", "sunriseTime", "dhuhrTime", "asrTime", "maghribTime", "ishaTime", "jummahTime"] as const;
type Field = (typeof FIELDS)[number];
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

async function main() {
  const empty = await prisma.masjid.findMany({
    where: { deletedAt: null, AND: FIELDS.map((f) => ({ [f]: null })) },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  console.log(`${empty.length} masjid(s) with no prayer times. ${apply ? "(writing)" : "(dry run)"}`);

  for (const m of empty) {
    const audit = await prisma.auditLog.findFirst({
      where: { masjidId: m.id, action: "prayerTimes.update", afterJson: { not: null } },
      orderBy: { createdAt: "desc" },
      select: { afterJson: true, createdAt: true },
    });
    const saved = audit?.afterJson ? (JSON.parse(audit.afterJson) as Partial<Record<Field, string>>) : {};
    const data: Partial<Record<Field, string>> = {};
    for (const f of FIELDS) if (typeof saved[f] === "string" && HHMM.test(saved[f]!)) data[f] = saved[f];

    if (Object.keys(data).length === 0) {
      console.log(`- ${m.name}: nothing saved to restore from; admin must re-enter the times.`);
      continue;
    }
    console.log(`- ${m.name}: restore from ${audit!.createdAt.toISOString()} -> ${FIELDS.map((f) => `${f.replace("Time", "")} ${data[f] ?? "-"}`).join(", ")}`);
    if (apply) {
      await prisma.$transaction(async (tx) => {
        await tx.masjid.update({ where: { id: m.id }, data });
        await tx.auditLog.create({
          data: {
            masjidId: m.id,
            action: "prayerTimes.restore",
            entityType: "Masjid",
            entityId: m.id,
            afterJson: JSON.stringify(data),
            metadata: JSON.stringify({ reason: "Masjid profile save had cleared prayer times" }),
          },
        });
      });
    }
  }
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
