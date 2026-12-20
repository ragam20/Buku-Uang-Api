ALTER TABLE "categories" ALTER COLUMN "category_type_id" DROP NOT NULL;--> statement-breakpoint
INSERT INTO "category_types" ("name")
SELECT types.name
FROM (VALUES ('income'), ('expense')) AS types(name)
WHERE NOT EXISTS (
  SELECT 1
  FROM "category_types" AS existing
  WHERE lower(existing.name) = types.name AND existing.deleted_at IS NULL
);
