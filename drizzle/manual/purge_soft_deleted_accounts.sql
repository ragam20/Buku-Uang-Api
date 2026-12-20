-- Run after all three transaction account foreign keys use ON DELETE SET NULL.
-- The ledger account foreign key cascades this deletion to ledger_entries.
DELETE FROM "public"."accounts"
WHERE "deleted_at" IS NOT NULL;
