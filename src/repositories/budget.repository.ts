import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Database } from "../db/index.js";
import { budget, budgetCategory, category, currency } from "../db/schema/index.js";
import type { Budget } from "../types/budget.types.js";

type NewBudget = Pick<Budget,
  "userId" | "name" | "description" | "scope" | "amount" | "currency" | "periodType" | "startDate" | "endDate"
>;
type CreateBudgetResult = Budget | "unsupported-currency" | "invalid-categories" | "duplicate";

export interface IBudgetRepository {
  create(input: NewBudget, categoryIds: string[]): Promise<CreateBudgetResult>;
}

export class BudgetRepository implements IBudgetRepository {
  constructor(private readonly db: Database) { }

  public async create(input: NewBudget, categoryIds: string[]): Promise<CreateBudgetResult> {
    const { userId, scope, startDate, endDate } = input;

    return this.db.transaction(async (tx) => {
      // Serialize creates in this group so each duplicate check sees the preceding commit.
      const lockKey = JSON.stringify(["budgets", userId.toLowerCase(), scope, input.currency, startDate, endDate]);
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);

      const [supportedCurrency] = await tx.select({ code: currency.code }).from(currency)
        .where(eq(currency.code, input.currency)).for("key share");
      if (!supportedCurrency) return "unsupported-currency";

      if (categoryIds.length > 0) {
        const categories = await tx.select({ id: category.id }).from(category)
          .where(and(
            inArray(category.id, categoryIds),
            eq(category.userId, userId),
            eq(category.categoryType, "expense"),
            isNull(category.deletedAt),
          ))
          .orderBy(category.id)
          .for("share");
        if (categories.length !== categoryIds.length) return "invalid-categories";
      }

      const categorySet = sql.join(categoryIds.map((id) => sql`${id}::uuid`), sql`, `);
      const [duplicate] = await tx.select({ id: budget.id }).from(budget)
        .where(and(
          eq(budget.userId, userId),
          eq(budget.scope, scope),
          eq(budget.currency, input.currency),
          eq(budget.startDate, startDate),
          eq(budget.endDate, endDate),
          sql`ARRAY(
            SELECT ${budgetCategory.categoryId}
            FROM ${budgetCategory}
            WHERE ${budgetCategory.budgetId} = ${budget.id}
            ORDER BY ${budgetCategory.categoryId}
          ) = ARRAY[${categorySet}]::uuid[]`,
        ))
        .limit(1);
      if (duplicate) return "duplicate";

      const [created] = await tx.insert(budget).values(input).returning();
      if (!created) throw new Error("Budget insert returned no row");

      if (categoryIds.length > 0) {
        await tx.insert(budgetCategory).values(categoryIds.map((categoryId) => ({ budgetId: created.id, categoryId })));
      }
      return created;
    }, { isolationLevel: "read committed" });
  }
}
