/**
 * READ-ONLY report before switching the login to mobile numbers.
 *
 *   npx tsx scripts/audit-login-mobiles.ts
 *
 * Uses DATABASE_URL from .env (or the environment). It only runs SELECTs and
 * changes nothing. Numbers are shown as their last 4 digits only.
 *
 * It answers:
 *  1. Which logins have no mobile number (they could not sign in by mobile)?
 *  2. Which numbers are saved in an odd format (+91…, spaces, invalid)?
 *  3. Which number belongs to more than one login (must be merged or fixed)?
 *  4. Inside one masjid, is a member's primary/alternate number also on
 *     another member (the new rule forbids it)?
 *  5. Members whose number differs from the number on their login.
 *  6. Members with a number but no portal login yet.
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

// Kept self-contained (same rules as src/lib/phone.ts) so the script can be
// copied and run on its own against any database.
function normalizeMobile(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  let digits = String(raw).trim().replace(/[\s\-().]/g, "");
  if (digits.startsWith("+")) {
    if (!digits.startsWith("+91")) return null;
    digits = digits.slice(3);
  } else if (/^91\d{10}$/.test(digits)) digits = digits.slice(2);
  else if (/^0\d{10}$/.test(digits)) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}
function maskMobile(mobile: string | null | undefined): string {
  const n = normalizeMobile(mobile) ?? String(mobile ?? "").replace(/\D/g, "");
  return n.length >= 4 ? `******${n.slice(-4)}` : "(blank)";
}

const url = process.env.DATABASE_URL;
if (!url || !url.trim()) throw new Error("DATABASE_URL is not set.");

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

function host(u: string): string {
  try {
    const p = new URL(u);
    return `${p.hostname}/${p.pathname.replace(/^\//, "")}`;
  } catch {
    return "(unparsable)";
  }
}

function maskEmail(e: string | null): string {
  if (!e) return "(no email)";
  const [name, domain] = e.split("@");
  return `${name.slice(0, 2)}***@${domain ?? ""}`;
}

function kind(raw: string | null): "blank" | "ten-digit" | "plus91" | "other-valid" | "invalid" {
  if (!raw || !raw.trim()) return "blank";
  if (/^[6-9]\d{9}$/.test(raw)) return "ten-digit";
  if (/^\+91[6-9]\d{9}$/.test(raw)) return "plus91";
  return normalizeMobile(raw) ? "other-valid" : "invalid";
}

async function main() {
  console.log(`Database: ${host(url!)}`);
  console.log("Mode: READ-ONLY (SELECT only)\n");

  const users = await prisma.user.findMany({
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      status: true,
      memberships: { select: { role: true, status: true, masjid: { select: { name: true, deletedAt: true } } } },
      memberProfiles: { select: { id: true, phone: true, alternatePhone: true, masjidId: true, masjid: { select: { name: true } } } },
    },
  });

  const roleOf = (u: (typeof users)[number]): string => {
    const active = u.memberships.filter((m) => m.status === "ACTIVE");
    if (active.some((m) => m.role === "SUPER_ADMIN")) return "PLATFORM_ADMIN";
    if (active.some((m) => m.role === "ADMIN")) return "MASJID_ADMIN";
    if (active.length > 0) return "STAFF";
    if (u.memberProfiles.length > 0) return "MEMBER";
    return "NO_ACCESS";
  };

  // 1 + 2: per role, how many have a usable number
  console.log("== 1. Logins by role, and their mobile number ==");
  const table = new Map<string, Record<string, number>>();
  for (const u of users) {
    const r = roleOf(u);
    const row = table.get(r) ?? { total: 0, "ten-digit": 0, plus91: 0, "other-valid": 0, invalid: 0, blank: 0 };
    row.total++;
    row[kind(u.phone)]++;
    table.set(r, row);
  }
  console.table(Object.fromEntries(table));

  const missing = users.filter((u) => u.status === "ACTIVE" && !normalizeMobile(u.phone) && roleOf(u) !== "NO_ACCESS");
  console.log(`\nActive logins with NO usable mobile: ${missing.length}`);
  for (const u of missing) {
    const where = u.memberships.map((m) => `${m.role}@${m.masjid.name}`).concat(u.memberProfiles.map((p) => `MEMBER@${p.masjid.name}`));
    const fromProfile = u.memberProfiles.map((p) => normalizeMobile(p.phone)).find(Boolean);
    console.log(
      `  - [${roleOf(u)}] ${u.name} <${maskEmail(u.email)}> stored=${JSON.stringify(u.phone)}` +
        (fromProfile ? ` | member profile has ${maskMobile(fromProfile)}` : "") +
        ` | ${where.join(", ")}`,
    );
  }

  // 3: same number on several logins
  console.log("\n== 3. One number on more than one login (after normalising) ==");
  const byPhone = new Map<string, typeof users>();
  for (const u of users) {
    const n = normalizeMobile(u.phone);
    if (!n) continue;
    byPhone.set(n, [...(byPhone.get(n) ?? []), u]);
  }
  const dupGroups = [...byPhone.entries()].filter(([, list]) => list.length > 1);
  console.log(`Groups: ${dupGroups.length}`);
  for (const [n, list] of dupGroups) {
    console.log(`  ${maskMobile(n)}:`);
    for (const u of list) {
      const where = u.memberships.map((m) => `${m.role}@${m.masjid.name}`).concat(u.memberProfiles.map((p) => `MEMBER@${p.masjid.name}`));
      console.log(`     - ${u.name} <${maskEmail(u.email)}> stored=${JSON.stringify(u.phone)} ${u.status} | ${where.join(", ") || "no access"}`);
    }
  }

  // 4: inside one masjid, a number on two members (primary or alternate)
  console.log("\n== 4. Same number on two members of ONE masjid (primary or alternate) ==");
  const members = await prisma.member.findMany({
    select: { id: true, memberNo: true, fullName: true, phone: true, alternatePhone: true, masjidId: true, userId: true, status: true, masjid: { select: { name: true } } },
  });
  const memberKinds: Record<string, number> = {};
  for (const m of members) {
    memberKinds[`phone:${kind(m.phone)}`] = (memberKinds[`phone:${kind(m.phone)}`] ?? 0) + 1;
    memberKinds[`alt:${kind(m.alternatePhone)}`] = (memberKinds[`alt:${kind(m.alternatePhone)}`] ?? 0) + 1;
  }
  console.log(`Members: ${members.length}. Number formats:`);
  console.table(memberKinds);

  const perMasjid = new Map<string, Map<string, typeof members>>();
  let samePrimaryAlt = 0;
  for (const m of members) {
    const p = normalizeMobile(m.phone);
    const a = normalizeMobile(m.alternatePhone);
    if (p && a && p === a) {
      samePrimaryAlt++;
      console.log(`  primary = alternate: ${m.masjid.name} #${m.memberNo} ${m.fullName} ${maskMobile(p)}`);
    }
    const nums = new Set([p, a].filter((x): x is string => Boolean(x)));
    const map = perMasjid.get(m.masjidId) ?? new Map();
    for (const n of nums) map.set(n, [...(map.get(n) ?? []), m]);
    perMasjid.set(m.masjidId, map);
  }
  let clash = 0;
  for (const [, map] of perMasjid) {
    for (const [n, list] of map) {
      if (list.length < 2) continue;
      clash++;
      console.log(`  ${list[0].masjid.name} ${maskMobile(n)}: ${list.map((m) => `#${m.memberNo} ${m.fullName} (${m.status})`).join(" | ")}`);
    }
  }
  console.log(`Clashing numbers inside a masjid: ${clash}. Members with primary = alternate: ${samePrimaryAlt}`);

  // 5: member number vs login number
  console.log("\n== 5. Member's number differs from the number on their login ==");
  const userById = new Map(users.map((u) => [u.id, u]));
  let mismatch = 0;
  for (const m of members) {
    if (!m.userId) continue;
    const u = userById.get(m.userId);
    const a = normalizeMobile(m.phone);
    const b = normalizeMobile(u?.phone);
    if (a !== b) {
      mismatch++;
      console.log(`  ${m.masjid.name} #${m.memberNo} ${m.fullName}: member=${maskMobile(m.phone)} login=${maskMobile(u?.phone)}`);
    }
  }
  console.log(`Mismatches: ${mismatch}`);

  // 6: members who would get a login once email is no longer needed
  const noLogin = members.filter((m) => !m.userId && normalizeMobile(m.phone));
  console.log(`\n== 6. Members with a valid number but no portal login: ${noLogin.length} ==`);

  // Number shared across masjids: one person, several masjids
  const crossMasjid = new Map<string, Set<string>>();
  for (const m of members) {
    const p = normalizeMobile(m.phone);
    if (!p) continue;
    crossMasjid.set(p, (crossMasjid.get(p) ?? new Set()).add(m.masjid.name));
  }
  const multi = [...crossMasjid.entries()].filter(([, s]) => s.size > 1);
  console.log(`\n== 7. Member numbers present in more than one masjid: ${multi.length} ==`);
  for (const [n, s] of multi) console.log(`  ${maskMobile(n)}: ${[...s].join(", ")}`);

  console.log("\nDone. Nothing was changed.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
