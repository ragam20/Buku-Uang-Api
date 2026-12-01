ALTER TABLE "exchange_rates" RENAME COLUMN "source" TO "provider";--> statement-breakpoint
ALTER TABLE "exchange_rates" RENAME COLUMN "fetch_at" TO "updated_at";--> statement-breakpoint
ALTER TABLE "exchange_rates" ALTER COLUMN "rate" SET DATA TYPE numeric(33, 18);--> statement-breakpoint
ALTER TABLE "exchange_rates" ADD COLUMN "rate_date" date;--> statement-breakpoint
ALTER TABLE "exchange_rates" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "exchange_rates"
  ALTER COLUMN "updated_at" DROP DEFAULT,
  ALTER COLUMN "updated_at" SET DATA TYPE timestamp with time zone USING "updated_at" AT TIME ZONE 'UTC';--> statement-breakpoint
UPDATE "exchange_rates"
SET "created_at" = coalesce("updated_at", now()),
    "updated_at" = coalesce("updated_at", now());--> statement-breakpoint
ALTER TABLE "exchange_rates"
  ALTER COLUMN "updated_at" SET DEFAULT now(),
  ALTER COLUMN "updated_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "exchange_rates" ADD CONSTRAINT "exchange_rates_different_currency" CHECK ("exchange_rates"."base" <> "exchange_rates"."quote") NOT VALID;
