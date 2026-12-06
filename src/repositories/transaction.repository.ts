
import { sql } from "drizzle-orm";
import type { Database } from "../db/index.js";
import { transaction } from "../db/schema/index.js";
import type { NewTransaction, Transaction } from "../types/transaction.types.js";

type NewIncomeExpense = NewTransaction & {
  type: "income" | "expense";
  accountId: string;
  categoryId: string;
};

type NewTransfer = NewTransaction & {
  type: "transfer";
  sourceAccountId: string;
  destinationAccountId: string;
  destinationAmount: string;
  appliedExchangeRate: string;
};

type TransferCalculationInput = {
  amount: string;
  rate: string;
  sourceScale: number;
  destinationScale: number;
  sourceBalance: string;
  destinationBalance: string;
};

type TransferCalculation = {
  validAmount: boolean;
  validRate: boolean;
  rateIsOne: boolean;
  destinationAmount: string;
  validDestinationAmount: boolean;
  balancesFit: boolean;
};

export interface ITransactionRepository {
  create: (newTransaction: NewIncomeExpense | NewTransfer, executor?: Pick<Database, "insert">) => Promise<Transaction>;
  calculateTransfer(input: TransferCalculationInput, executor: Pick<Database, "execute">): Promise<TransferCalculation>;
  delete: () => Promise<void>;
  update: () => Promise<void>;
  findAll: () => Promise<void>;
  findById: () => Promise<void>;
}

export class TransactionRepository implements ITransactionRepository {
  constructor(private readonly db: Database) { }

  public async create(newTransaction: NewIncomeExpense | NewTransfer, executor: Pick<Database, "insert"> = this.db): Promise<Transaction> {
    const [created] = await executor.insert(transaction).values(newTransaction).returning();
    if (!created) throw new Error("Transaction insert returned no row");
    return created;
  };

  public async calculateTransfer(
    { amount, rate, sourceScale, destinationScale, sourceBalance, destinationBalance }: TransferCalculationInput,
    executor: Pick<Database, "execute">,
  ): Promise<TransferCalculation> {
    const { rows: [calculated] } = await executor.execute<TransferCalculation>(sql`
      WITH input AS (
        SELECT ${amount}::numeric AS amount, ${rate}::numeric AS rate
      ), converted AS (
        SELECT amount, rate, round(amount * rate, ${destinationScale}::integer) AS received
        FROM input
      )
      SELECT
        amount > 0 AND amount < 10000000000000000
          AND amount = trunc(amount, ${sourceScale}::integer) AS "validAmount",
        rate > 0 AND rate < 1000000000000000 AND rate = trunc(rate, 18) AS "validRate",
        rate = 1 AS "rateIsOne",
        received::text AS "destinationAmount",
        received > 0 AND received < 10000000000000000 AS "validDestinationAmount",
        abs(${sourceBalance}::numeric - amount) < 10000000000000000
          AND abs(${destinationBalance}::numeric + received) < 10000000000000000 AS "balancesFit"
      FROM converted
    `);
    if (!calculated) throw new Error("Transfer calculation returned no row");
    return calculated;
  }

  public async delete(): Promise<void> { };
  public async update(): Promise<void> { };
  public async findAll(): Promise<void> { };
  public async findById(): Promise<void> { };
}
