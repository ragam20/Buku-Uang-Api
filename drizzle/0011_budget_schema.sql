LOCK TABLE "public"."budgets" IN ACCESS EXCLUSIVE MODE;
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM "public"."budgets") THEN
		RAISE EXCEPTION 'Budget schema migration requires an empty budgets table. Existing budgets need an explicit owner and currency mapping.';
	END IF;
END;
$$;
--> statement-breakpoint
CREATE TYPE "public"."budget_period_type" AS ENUM('weekly', 'monthly', 'yearly', 'custom');--> statement-breakpoint
CREATE TYPE "public"."budget_scope" AS ENUM('overall', 'category');--> statement-breakpoint
CREATE TABLE "budget_categories" (
	"budget_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	CONSTRAINT "budget_categories_pkey" PRIMARY KEY("budget_id","category_id")
);
--> statement-breakpoint
ALTER TABLE "budgets" RENAME COLUMN "limit" TO "amount";--> statement-breakpoint
ALTER TABLE "budgets" DROP CONSTRAINT "budget_limit_must_greater_than_zero";--> statement-breakpoint
ALTER TABLE "budgets" ADD COLUMN "user_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "budgets" ADD COLUMN "name" varchar NOT NULL;--> statement-breakpoint
ALTER TABLE "budgets" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "budgets" ADD COLUMN "scope" "budget_scope" NOT NULL;--> statement-breakpoint
ALTER TABLE "budgets" ADD COLUMN "currency" varchar(3) NOT NULL;--> statement-breakpoint
ALTER TABLE "budgets" ADD COLUMN "period_type" "budget_period_type" NOT NULL;--> statement-breakpoint
ALTER TABLE "budget_categories" ADD CONSTRAINT "budget_categories_budget_id_budgets_id_fk" FOREIGN KEY ("budget_id") REFERENCES "public"."budgets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_categories" ADD CONSTRAINT "budget_categories_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" DROP COLUMN "status";--> statement-breakpoint
ALTER TABLE "budgets" DROP COLUMN "current";--> statement-breakpoint
ALTER TABLE "budgets" DROP COLUMN "deleted_at";--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budget_amount_positive" CHECK ("budgets"."amount" > 0 AND "budgets"."amount" <> 'NaN'::numeric);
