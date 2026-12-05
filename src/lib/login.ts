import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { parseLoginId } from "@/lib/phone";
import { storedForms } from "@/lib/member-numbers";
import { verifyPassword } from "@/lib/auth";
import {
  afterFailedLogin,
  isFirstPasswordExpired,
  isTemporarilyLocked,
} from "@/lib/password-policy";

export type LoginUser = {
  id: string;
  passwordHash: string;
  status: string;
  mustChangePassword: boolean;
  passwordResetAt: Date | null;
  failedLoginCount: number;
  lockedUntil: Date | null;
};

export type LoginCheck =
  | { ok: true }
  | { ok: false; reason: "invalid" | "locked" | "expired" };

// A real bcrypt hash of nothing in particular, so a missing user costs the same
// time as a wrong password.
const DUMMY_HASH = "$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv";

/**
 * The password rules shared by the staff and the member login:
 *  - 5 wrong passwords lock the account for 15 minutes (kept in the database,
 *    so it holds across servers and restarts);
 *  - a first password that was handed out and not changed in 30 days no longer
 *    signs in, until a masjid admin resets it.
 * The "expired" answer is only given after the right password, so it never
 * tells a stranger anything about an account.
 */
export async function checkLogin(user: LoginUser | null, password: string, now: Date = new Date()): Promise<LoginCheck> {
  const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user) return { ok: false, reason: "invalid" };

  if (isTemporarilyLocked(user.lockedUntil, now)) return { ok: false, reason: "locked" };

  if (!ok || user.status !== "ACTIVE") {
    const next = afterFailedLogin(user.failedLoginCount, now);
    await prisma.user.update({ where: { id: user.id }, data: next });
    return { ok: false, reason: next.lockedUntil ? "locked" : "invalid" };
  }

  if (isFirstPasswordExpired(user, now)) return { ok: false, reason: "expired" };

  if (user.failedLoginCount !== 0 || user.lockedUntil) {
    await prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null } });
  }
  return { ok: true };
}

/**
 * Where to look for the login a person typed: by mobile number (any older
 * stored form of it too) or by email. Null when the text is neither.
 * More than one match is treated as no match, so an unresolved duplicate
 * number can never sign someone in to the wrong account.
 */
export function loginWhere(raw: unknown): Prisma.UserWhereInput | null {
  const id = parseLoginId(typeof raw === "string" ? raw : "");
  if (!id) return null;
  if ("mobile" in id) return { phone: { in: storedForms(id.mobile) } };
  return { email: { equals: id.email, mode: "insensitive" } };
}

/** The text typed in the login box. Older forms post it as "email". */
export function loginIdFrom(formData: FormData): string {
  return String(formData.get("username") ?? formData.get("email") ?? "").trim();
}

// ---------------------------------------------------------------------------
// Rate limit per client address. The per-account lock (5 wrong passwords)
// does not stop someone trying one password on many mobile numbers, so
// failures are also counted per address: 20 in 15 minutes blocks that
// address for 15 minutes. Kept in the database so it holds across servers.
// ---------------------------------------------------------------------------
export const THROTTLE_MAX_FAILURES = 20;
const THROTTLE_WINDOW_MS = 15 * 60 * 1000;

async function clientKey(): Promise<string | null> {
  try {
    const h = await headers();
    const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim();
    if (!ip) return null;
    return `ip:${createHash("sha256").update(ip).digest("hex").slice(0, 32)}`;
  } catch {
    return null; // no request (scripts, tests)
  }
}

/** True when this address is blocked right now. */
export async function isThrottled(now: Date = new Date()): Promise<boolean> {
  const key = await clientKey();
  if (!key) return false;
  const row = await prisma.loginThrottle.findUnique({ where: { key } });
  return Boolean(row?.blockedUntil && row.blockedUntil > now);
}

/** Counts one failed sign-in from this address. */
export async function recordFailedLogin(now: Date = new Date()): Promise<void> {
  const key = await clientKey();
  if (!key) return;
  const row = await prisma.loginThrottle.findUnique({ where: { key } });
  const fresh = !row || now.getTime() - row.windowStart.getTime() > THROTTLE_WINDOW_MS;
  const failures = fresh ? 1 : row.failures + 1;
  const blockedUntil = failures >= THROTTLE_MAX_FAILURES ? new Date(now.getTime() + THROTTLE_WINDOW_MS) : (fresh ? null : row.blockedUntil);
  await prisma.loginThrottle.upsert({
    where: { key },
    create: { key, failures, windowStart: now, blockedUntil },
    update: { failures, blockedUntil, ...(fresh ? { windowStart: now } : {}) },
  });
}
