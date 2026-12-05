import { randomInt } from "node:crypto";

// No look-alike characters (i, l, o, 0, 1), so it can be read out or typed
// from a WhatsApp message without mistakes.
const LETTERS = "abcdefghjkmnpqrstuvwxyz";
const DIGITS = "23456789";

/**
 * A first password made by the system for one person: four letters, a dash,
 * four digits ("kmrt-4827"). About 2.6 × 10^9 combinations, and the login also
 * locks after 5 wrong tries, so it cannot be guessed; the person replaces it
 * at the first sign-in.
 */
export function generateFirstPassword(): string {
  const pick = (set: string, n: number) => Array.from({ length: n }, () => set[randomInt(set.length)]).join("");
  return `${pick(LETTERS, 4)}-${pick(DIGITS, 4)}`;
}
