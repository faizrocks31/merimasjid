-- The schema has had CollectionDefinition.showInPaymentReceived for a while, but
-- no migration created it, so a database built from migrations alone (a new
-- server, a test database) was missing the column and creating a masjid failed.
-- IF NOT EXISTS keeps this safe on a database where the column was added by hand.
ALTER TABLE "CollectionDefinition" ADD COLUMN IF NOT EXISTS "showInPaymentReceived" BOOLEAN NOT NULL DEFAULT true;
