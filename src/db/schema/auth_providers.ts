import {
  pgTable,
  uuid,
  varchar,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import { user } from "./users.js";

export const authProvider = pgTable(
  "auth_providers",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, {
        onDelete: "cascade",
      }),

    provider: varchar("provider", {
      length: 30,
    }).notNull(),

    providerUserId: varchar("provider_user_id", {
      length: 255,
    }).notNull(),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("auth_providers_identity_unique")
      .on(table.provider, table.providerUserId),

    uniqueIndex("auth_providers_user_provider_unique")
      .on(table.userId, table.provider),
  ],
);
