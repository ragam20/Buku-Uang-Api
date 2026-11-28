CREATE TYPE "public"."transaction_type" AS ENUM ('income', 'expense', 'transfer', 'balance_adjustment');--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "type" "public"."transaction_type";--> statement-breakpoint
UPDATE "transactions" AS t
SET "type" = tt."name"::"public"."transaction_type"
FROM "transaction_types" AS tt
WHERE t."transaction_type_id" = tt."id";--> statement-breakpoint
ALTER TABLE "transactions" ALTER COLUMN "type" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" DROP COLUMN "transaction_type_id";--> statement-breakpoint
DROP TABLE "transaction_types";--> statement-breakpoint
ALTER TABLE "transactions" ALTER COLUMN "amount" SET DATA TYPE numeric(21, 4);--> statement-breakpoint
ALTER TABLE "transactions" ALTER COLUMN "category_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_category_required" CHECK ("transactions"."category_id" IS NOT NULL OR "transactions"."type" = 'balance_adjustment');
