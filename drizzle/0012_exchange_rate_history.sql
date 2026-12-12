CREATE TABLE "exchange_rate_history" (
	"base" varchar(3) NOT NULL,
	"quote" varchar(3) NOT NULL,
	"rate" numeric(30, 15) NOT NULL,
	"rate_date" date NOT NULL,
	"source" varchar NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL,
	CONSTRAINT "exchange_rate_history_pkey" PRIMARY KEY("base","quote","rate_date"),
	CONSTRAINT "exchange_rate_history_rate_positive" CHECK ("exchange_rate_history"."rate" > 0 AND "exchange_rate_history"."rate" <> 'NaN'::numeric)
);
--> statement-breakpoint
INSERT INTO "exchange_rate_history" ("base", "quote", "rate", "rate_date", "source", "fetched_at")
SELECT "base", "quote", round("rate", 15), "rate_date", "provider", "updated_at"
FROM "exchange_rates"
WHERE "rate_date" BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'
  AND "base" ~ '^[A-Z]{3}$'
  AND "quote" ~ '^[A-Z]{3}$'
  AND "base" <> "quote"
  AND round("rate", 15) > 0
  AND round("rate", 15) < 1000000000000000;
