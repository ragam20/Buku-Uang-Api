ALTER TABLE "accounts" DROP CONSTRAINT "accounts_initial_balance_not_zero";--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_initial_balance_non_negative" CHECK ("accounts"."initial_balance" >= 0);--> statement-breakpoint
INSERT INTO "currencies" ("code", "name", "symbol", "decimal_places")
VALUES ('IDR', 'Indonesian Rupiah', 'Rp', 0), ('USD', 'US Dollar', '$', 2)
ON CONFLICT ("code") DO NOTHING;
