import { HttpException } from "../exceptions/http.execption.js";
import type { IBudgetRepository } from "../repositories/budget.repository.js";
import type { CreateBudgetInput, ListBudgetInput } from "../requests/budget.request.js";
import type { BudgetDetailResponse, CreateBudgetResponse, ListBudgetResponse } from "../responses/budget.response.js";
import type { BudgetWithMetrics } from "../types/budget.types.js";

export interface IBudgetService {
  create(userId: string, input: CreateBudgetInput): Promise<CreateBudgetResponse>;
  list(userId: string, limit: number, offset: number, input: ListBudgetInput): Promise<{ items: ListBudgetResponse[]; total: number }>;
  findById(userId: string, id: string, timezone: string): Promise<BudgetDetailResponse>;
  delete(userId: string, id: string): Promise<void>;
}

export class BudgetService implements IBudgetService {
  constructor(private readonly budgetRepo: IBudgetRepository) { }

  public async create(userId: string, input: CreateBudgetInput): Promise<CreateBudgetResponse> {
    const { name, description, scope, amount, currency, startDate } = input;
    const endDate = input.periodType === "custom" ? input.endDate : getEndDate(startDate, input.periodType);
    const categoryIds = [...input.categoryIds].sort();
    const created = await this.budgetRepo.create({
      userId,
      name,
      description: description ?? null,
      scope,
      amount,
      currency,
      periodType: input.periodType,
      startDate,
      endDate,
    }, categoryIds);

    if (created === "unsupported-currency") throw new HttpException(400, "Unsupported currency code");
    if (created === "invalid-categories") throw new HttpException(400, "Choose valid expense categories you own");
    if (created === "duplicate") throw new HttpException(409, "A budget with the same scope, currency, dates, and categories already exists");

    return {
      id: created.id,
      name: created.name,
      description: created.description,
      scope: created.scope,
      categoryIds,
      amount: created.amount,
      currency: created.currency,
      periodType: created.periodType,
      startDate: created.startDate,
      endDate: created.endDate,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  }

  public async list(userId: string, limit: number, offset: number, { timezone, ...filters }: ListBudgetInput): Promise<{ items: ListBudgetResponse[]; total: number }> {
    const { items, total } = await this.budgetRepo.list(userId, limit, offset, getToday(timezone), filters);
    return { items: items.map(toBudgetMetricsResponse), total };
  }

  public async findById(userId: string, id: string, timezone: string): Promise<BudgetDetailResponse> {
    const budget = await this.budgetRepo.findById(userId, id, getToday(timezone));
    if (!budget) throw new HttpException(404, "Budget not found");
    return toBudgetMetricsResponse(budget);
  }

  public async delete(userId: string, id: string): Promise<void> {
    const deleted = await this.budgetRepo.delete(userId, id);
    if (!deleted) throw new HttpException(404, "Budget not found");
  }
}

function getToday(timezone: string): string {
  const dateParts = new Intl.DateTimeFormat("en", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts();
  const { year, month, day } = Object.fromEntries(dateParts.map(({ type, value }) => [type, value]));
  return `${year}-${month}-${day}`;
}

function toBudgetMetricsResponse({ createdAt, updatedAt, ...budget }: BudgetWithMetrics): BudgetDetailResponse {
  return {
    ...budget,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

function getEndDate(startDate: string, periodType: Exclude<CreateBudgetInput["periodType"], "custom">): string {
  const end = new Date(`${startDate}T00:00:00Z`);
  const startDay = end.getUTCDate();

  if (periodType === "weekly") {
    end.setUTCDate(startDay + 6);
  } else {
    const months = periodType === "monthly" ? 1 : 12;
    // Clamp overflow to the last day of the target month. Otherwise, end the day before the anniversary.
    end.setUTCMonth(end.getUTCMonth() + months + 1, 0);
    if (startDay <= end.getUTCDate()) end.setUTCDate(startDay - 1);
  }

  if (end.getUTCFullYear() > 9999) throw new HttpException(400, "Budget end date exceeds year 9999");
  return end.toISOString().slice(0, 10);
}
