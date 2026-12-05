import "server-only";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { EncryptJWT, jwtDecrypt } from "jose";

/**
 * Right after a member's login is made, the admin sees the new password once,
 * to send it on WhatsApp. It travels to the member page in a short-lived,
 * encrypted, http-only cookie (never in the URL, never in the database, never
 * logged) and is gone after 10 minutes or when the admin closes the card.
 */
const COOKIE = "masjid_new_login";
const MAX_AGE_SECONDS = 10 * 60;

function key(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("AUTH_SECRET is missing or too short.");
  return new Uint8Array(createHash("sha256").update(`${secret}:new-login`).digest());
}

export async function setCredentialFlash(memberId: string, password: string): Promise<void> {
  const token = await new EncryptJWT({ memberId, password })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SECONDS}s`)
    .encrypt(key());
  const store = await cookies();
  store.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/members",
    maxAge: MAX_AGE_SECONDS,
  });
}

/** The new password for this member, if it was just made in this browser. */
export async function readCredentialFlash(memberId: string): Promise<string | null> {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtDecrypt(token, key());
    return payload.memberId === memberId && typeof payload.password === "string" ? payload.password : null;
  } catch {
    return null;
  }
}

export async function clearCredentialFlash(): Promise<void> {
  const store = await cookies();
  store.set(COOKIE, "", { path: "/members", maxAge: 0 });
}
