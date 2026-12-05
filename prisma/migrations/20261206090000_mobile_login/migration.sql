-- Login by mobile number. Additive: nothing is dropped and no row is rewritten.
-- Email becomes optional (a person may have only a mobile number).
ALTER TABLE "User" ALTER COLUMN "email" DROP NOT NULL;

-- Failed sign-ins per client address (hashed), for the login rate limit.
CREATE TABLE IF NOT EXISTS "LoginThrottle" (
    "key" TEXT NOT NULL,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "windowStart" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "blockedUntil" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "LoginThrottle_pkey" PRIMARY KEY ("key")
);
