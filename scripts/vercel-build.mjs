/**
 * Vercel build: `node scripts/vercel-build.mjs` (see vercel.ts).
 *
 * Production builds apply pending database migrations first, so a deploy can
 * never ship code that needs a column the live database does not have yet.
 * Preview and development builds never touch the database.
 *
 * If a migration fails, the build fails and Vercel keeps serving the previous
 * deployment; the live site is not left half-updated.
 *
 * DIRECT_DATABASE_URL (optional): a non-pooled connection string for the
 * migration step. Neon's pooled URL usually works for `migrate deploy`, but
 * if it ever hangs on the advisory lock, set this to the direct URL.
 */
import { execSync } from "node:child_process";

function run(cmd, env = process.env) {
  console.log(`\n> ${cmd}`);
  execSync(cmd, { stdio: "inherit", env });
}

const isProduction = process.env.VERCEL_ENV === "production";

if (isProduction) {
  if (!process.env.DATABASE_URL && !process.env.DIRECT_DATABASE_URL) {
    console.error("Production build: DATABASE_URL is not set, so migrations cannot run. Stopping the build.");
    process.exit(1);
  }
  const env = process.env.DIRECT_DATABASE_URL
    ? { ...process.env, DATABASE_URL: process.env.DIRECT_DATABASE_URL }
    : process.env;
  run("npx prisma migrate deploy", env);
} else {
  console.log(`Build for "${process.env.VERCEL_ENV ?? "local"}": skipping database migrations.`);
}

run("npx prisma generate");
run("npx next build");
