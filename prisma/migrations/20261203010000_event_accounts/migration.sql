-- Which account a collection's money belongs to (GENERAL / FUND / AMANAT).
ALTER TABLE "CollectionDefinition" ADD COLUMN "accountType" TEXT NOT NULL DEFAULT 'GENERAL';

-- Expenses can belong to a fund/amanat collection and to a one-off event.
ALTER TABLE "Expense" ADD COLUMN "collectionDefinitionId" TEXT;
ALTER TABLE "Expense" ADD COLUMN "collectionEventId" TEXT;
CREATE INDEX "Expense_collectionEventId_idx" ON "Expense"("collectionEventId");
CREATE INDEX "Expense_collectionDefinitionId_idx" ON "Expense"("collectionDefinitionId");
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_collectionDefinitionId_fkey" FOREIGN KEY ("collectionDefinitionId") REFERENCES "CollectionDefinition"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_collectionEventId_fkey" FOREIGN KEY ("collectionEventId") REFERENCES "CollectionEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- How a one-off event was closed.
ALTER TABLE "CollectionEvent" ADD COLUMN "closedAt" TIMESTAMP(3);
ALTER TABLE "CollectionEvent" ADD COLUMN "closeOutcome" TEXT;
ALTER TABLE "CollectionEvent" ADD COLUMN "closeAmountPaise" INTEGER;
ALTER TABLE "CollectionEvent" ADD COLUMN "closeNote" TEXT;
