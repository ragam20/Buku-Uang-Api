CREATE TYPE "public"."category_types_enum" AS ENUM ('expense', 'income');--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "category_type" "public"."category_types_enum";--> statement-breakpoint
UPDATE "categories" AS c
SET "category_type" = lower(ct."name")::"public"."category_types_enum"
FROM "category_types" AS ct
WHERE c."category_type_id" = ct."id";--> statement-breakpoint
ALTER TABLE "categories" DROP COLUMN "category_type_id";--> statement-breakpoint
DROP TABLE "category_types";
