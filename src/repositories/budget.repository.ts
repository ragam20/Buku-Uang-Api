import { and, count, desc, eq, exists, getTableColumns, gte, inArray, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import type { Database } from "../db/index.js";
import { account, budget, budgetCategory, category, currency, transaction } from "../db/schema/index.js";
import type { BudgetFilters, BudgetMetrics, BudgetPage, BudgetWithMetrics, CreateBudgetResult, NewBudget } from "../types/budget.types.js";
import { resolvedHistoricalRateQuery } from "./historical-rate.query.js";

export interface IBudgetRepository {
  create(input: NewBudget, categoryIds: string[]): Promise<CreateBudgetResult>;
  list(userId: string, limit: number, offset: number, today: string, filters: BudgetFilters): Promise<BudgetPage>;
  findById(userId: string, id: string, today: string): Promise<BudgetWithMetrics | undefined>;
  delete(userId: string, id: string): Promise<boolean>;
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

  public async list(userId: string, limit: number, offset: number, today: string, filters: BudgetFilters): Promise<BudgetPage> {
    return this.db.transaction(async (tx) => {
      const matchesBudget = and(
        eq(budget.userId, userId),
        filters.search ? sql`strpos(lower(${budget.name}), lower(${filters.search})) > 0` : undefined,
        filters.status ? eq(budgetStatusOn(today), filters.status) : undefined,
        filters.scope ? eq(budget.scope, filters.scope) : undefined,
        filters.currency ? eq(budget.currency, filters.currency) : undefined,
        filters.startDate ? gte(budget.endDate, filters.startDate) : undefined,
        filters.endDate ? lte(budget.startDate, filters.endDate) : undefined,
        filters.categoryId ? exists(tx.select({ id: budgetCategory.categoryId }).from(budgetCategory).where(and(
          eq(budgetCategory.budgetId, budget.id), eq(budgetCategory.categoryId, filters.categoryId),
        ))) : undefined,
      );

      const pagination = filters.financialStatus === undefined ? { limit, offset } : undefined;
      const metrics = budgetMetricsQuery(tx, today, matchesBudget, pagination);

      const matchesFinancialStatus = filters.financialStatus ? eq(metrics.financialStatus, filters.financialStatus) : undefined;
      const totalField = count().as("total");
      const totals = (matchesFinancialStatus
        ? tx.select({ total: totalField }).from(metrics).where(matchesFinancialStatus)
        : tx.select({ total: totalField }).from(budget).where(matchesBudget)).as("totals");
      const pageQuery = tx.select().from(metrics).where(matchesFinancialStatus).$dynamic();
      if (matchesFinancialStatus) {
        pageQuery.orderBy(desc(metrics.createdAt), desc(metrics.id)).limit(limit).offset(offset);
      }
      const page = pageQuery.as("budget_page");
      const rows = await tx.with(metrics).select().from(totals).leftJoin(page, sql`true`)
        .orderBy(desc(page.createdAt), desc(page.id));
      const total = rows[0]?.totals.total ?? 0;
      const items = rows.flatMap(({ budget_page }) => budget_page === null ? [] : [budget_page]);
      if (items.length === 0) return { items: [], total };

      const links = await tx.select().from(budgetCategory).where(inArray(budgetCategory.budgetId, items.map(({ id }) => id)))
        .orderBy(budgetCategory.categoryId);
      const categoriesByBudget = new Map<string, string[]>();
      for (const { budgetId, categoryId } of links) {
        const categoryIds = categoriesByBudget.get(budgetId) ?? [];
        categoryIds.push(categoryId);
        categoriesByBudget.set(budgetId, categoryIds);
      }
      return { items: items.map((item) => ({ ...item, categoryIds: categoriesByBudget.get(item.id) ?? [] })), total };
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
  }

  public async findById(userId: string, id: string, today: string): Promise<BudgetWithMetrics | undefined> {
    return this.db.transaction(async (tx) => {
      const matchesBudget = and(eq(budget.userId, userId), eq(budget.id, id));
      const metrics = budgetMetricsQuery(tx, today, matchesBudget);
      const [item] = await tx.with(metrics).select().from(metrics);
      if (!item) return undefined;

      const links = await tx.select({ categoryId: budgetCategory.categoryId }).from(budgetCategory)
        .where(eq(budgetCategory.budgetId, item.id)).orderBy(budgetCategory.categoryId);
      return { ...item, categoryIds: links.map(({ categoryId }) => categoryId) };
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
  }

  public async delete(userId: string, id: string): Promise<boolean> {
    const [deleted] = await this.db.delete(budget)
      .where(and(eq(budget.userId, userId), eq(budget.id, id)))
      .returning({ id: budget.id });
    return deleted !== undefined;
  }
}

function budgetStatusOn(today: string): SQL<BudgetMetrics["status"]> {
  return sql<BudgetMetrics["status"]>`CASE
    WHEN ${today}::date < ${budget.startDate} THEN 'upcoming'
    WHEN ${today}::date > ${budget.endDate} THEN 'completed'
    ELSE 'active'
  END`;
}

function budgetMetricsQuery(
  tx: Pick<Database, "select" | "$with">,
  today: string,
  matchesBudget: SQL | undefined,
  pagination?: { limit: number; offset: number },
) {
  const candidateQuery = tx.select({ ...getTableColumns(budget), status: budgetStatusOn(today).as("status") })
    .from(budget).where(matchesBudget).$dynamic();
  if (pagination) {
    candidateQuery.orderBy(desc(budget.createdAt), desc(budget.id)).limit(pagination.limit).offset(pagination.offset);
  }
  const candidates = candidateQuery.as("budget_candidates");

  const sourceCurrency = sql<string | null>`upper(${account.currency_code})`;
  const expenseGroups = tx.select({
    sourceCurrency: sourceCurrency.as("source_currency"),
    date: transaction.transactionDate,
    snapshotRate: sql<string | null>`CASE
      WHEN ${sourceCurrency} = ${candidates.currency} THEN 1
      WHEN ${sourceCurrency} IS NOT NULL AND ${transaction.exchangeRateCurrency} = ${candidates.currency}
        THEN ${transaction.appliedExchangeRate}
    END`.as("snapshot_rate"),
    amount: sql<string>`SUM(${transaction.amount})`.as("expense_amount"),
  }).from(transaction)
    .leftJoin(account, and(eq(account.id, transaction.accountId), eq(account.userId, transaction.userId)))
    .where(and(
      eq(transaction.userId, candidates.userId),
      eq(transaction.type, "expense"),
      isNull(transaction.deletedAt),
      gte(transaction.transactionDate, candidates.startDate),
      lte(transaction.transactionDate, candidates.endDate),
      or(eq(candidates.scope, "overall"), exists(tx.select({ id: budgetCategory.categoryId }).from(budgetCategory)
        .where(and(eq(budgetCategory.budgetId, candidates.id), eq(budgetCategory.categoryId, transaction.categoryId))))),
    )).groupBy(sourceCurrency, transaction.transactionDate, sql`snapshot_rate`).as("expense_groups");

  const historicalRate = resolvedHistoricalRateQuery(tx, {
    base: sql`CASE WHEN ${expenseGroups.snapshotRate} IS NULL THEN ${expenseGroups.sourceCurrency} END`,
    quote: candidates.currency,
    date: expenseGroups.date,
  }).as("historical_rate");
  const rate = sql`COALESCE(${expenseGroups.snapshotRate}, ${historicalRate.rate})`;
  const expenseTotals = tx.select({
    spentAmount: sql<string>`COALESCE(SUM(${expenseGroups.amount} * ${rate}), 0)`.as("spent_amount"),
    calculationComplete: sql<boolean>`COUNT(*) FILTER (WHERE ${rate} IS NULL) = 0`.as("calculation_complete"),
  }).from(expenseGroups).leftJoinLateral(historicalRate, sql`true`).as("expense_totals");

  const spent = expenseTotals.spentAmount;
  const remaining = sql`${candidates.amount} - ${spent}`;
  const daysRemaining = sql<number>`GREATEST(${candidates.endDate} - GREATEST(${today}::date, ${candidates.startDate}) + 1, 0)`;
  return tx.$with("budget_metrics").as(tx.select({
    id: candidates.id,
    name: candidates.name,
    description: candidates.description,
    scope: candidates.scope,
    amount: candidates.amount,
    currency: candidates.currency,
    periodType: candidates.periodType,
    startDate: candidates.startDate,
    endDate: candidates.endDate,
    createdAt: candidates.createdAt,
    updatedAt: candidates.updatedAt,
    status: candidates.status,
    financialStatus: sql<BudgetMetrics["financialStatus"]>`CASE
      WHEN ${spent} * 5 < ${candidates.amount} * 4 THEN 'on_track'
      WHEN ${spent} < ${candidates.amount} THEN 'warning'
      WHEN ${spent} = ${candidates.amount} THEN 'reached'
      ELSE 'over_budget'
    END`.as("financial_status"),
    spentAmount: sql<string>`ROUND(${spent}, 4)::text`.as("spent_amount"),
    remainingAmount: sql<string>`ROUND(${remaining}, 4)::text`.as("remaining_amount"),
    usagePercentage: sql<string>`ROUND(${spent} * 100 / ${candidates.amount}::numeric(40, 20), 4)::text`.as("usage_percentage"),
    daysRemaining: daysRemaining.as("days_remaining"),
    dailyRemainingAllowance: sql<string | null>`CASE
      WHEN ${candidates.status} = 'active' AND (${remaining}) > 0
      THEN ROUND((${remaining}) / (${daysRemaining}), 4)::text
    END`.as("daily_remaining_allowance"),
    calculationComplete: expenseTotals.calculationComplete,
  }).from(candidates).crossJoinLateral(expenseTotals));
}
