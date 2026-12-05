-- First-password policy. Additive only: nothing is dropped or rewritten.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "passwordResetAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "passwordChangedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "failedLoginCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "lockedUntil" TIMESTAMP(3);

-- Existing member-portal accounts were created with the mobile number as the
-- password and have never had a way to change it. They must change it now, and
-- get the full 30 days from this migration. Accounts that also work as staff
-- keep the password they chose.
UPDATE "User"
SET "mustChangePassword" = true, "passwordResetAt" = NOW()
WHERE "passwordChangedAt" IS NULL
  AND "id" IN (SELECT "userId" FROM "Member" WHERE "userId" IS NOT NULL)
  AND "id" NOT IN (SELECT "userId" FROM "MasjidUser");
