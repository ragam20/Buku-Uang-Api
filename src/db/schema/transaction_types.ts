import { pgTable, uuid, varchar } from "drizzle-orm/pg-core";

export const transactionType = pgTable("transaction_types", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 40 })
});
