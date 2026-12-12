import { HttpException } from "../exceptions/http.execption.js";
import type { IBudgetRepository } from "../repositories/budget.repository.js";
import type { CreateBudgetInput, ListBudgetInput } from "../requests/budget.request.js";
import type { CreateBudgetResponse, ListBudgetResponse } from "../responses/budget.response.js";

export interface IBudgetService {
  create(userId: string, input: CreateBudgetInput): Promise<CreateBudgetResponse>;
  list(userId: string, limit: number, offset: number, input: ListBudgetInput): Promise<{ items: ListBudgetResponse[]; total: number }>;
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
    const dateParts = new Intl.DateTimeFormat("en", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts();
    const { year, month, day } = Object.fromEntries(dateParts.map(({ type, value }) => [type, value]));
    const { items, total } = await this.budgetRepo.list(userId, limit, offset, `${year}-${month}-${day}`, filters);

    return {
      total,
      items: items.map(({ createdAt, updatedAt, ...item }) => ({
        ...item,
        createdAt: createdAt.toISOString(),
        updatedAt: updatedAt.toISOString(),
      })),
    };
  }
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
