-- Masjid setting: an admin may approve or reject an expense they entered
-- themselves even when another admin exists. Off by default (separation of duties).
ALTER TABLE "Masjid" ADD COLUMN "allowSelfExpenseApproval" BOOLEAN NOT NULL DEFAULT false;
