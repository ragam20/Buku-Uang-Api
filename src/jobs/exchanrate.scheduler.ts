import { backgroundQueue } from "./background.queue.js";
import { EXCHANGE_RATE_SYNC_JOB } from "./exchange-rate.job.js";

export const EXCHANGE_RATE_SCHEDULER_ID = "exchange-rate-scheduler";

/**
 * Registers or updates the recurring exchange rate synchronization job.
 *
 * Schedule:
 * - Runs every 12 hours.
 *
 * Retry policy:
 * - Maximum of 3 attempts, including the initial attempt.
 * - Exponential backoff with an initial delay of 5 seconds.
 *
 * Job retention:
 * - Retains up to 100 completed jobs.
 * - Retains up to 1000 failed jobs.
 *
 * Uses a consistent scheduler ID to prevent duplicate scheduler registrations.
 *
 * @returns A promise that resolves when the scheduler is registered or updated.
 * @throws If the scheduler registration fails.
 */
export async function registerExchangeRateScheduler() {
  await backgroundQueue.upsertJobScheduler(
    EXCHANGE_RATE_SCHEDULER_ID,
    {
      every: 12 * 60 * 60 * 1000,
    },
    {
      name: EXCHANGE_RATE_SYNC_JOB,
      data: {},
      opts: {
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 5000,
        },
        removeOnComplete: {
          count: 100,
        },
        removeOnFail: {
          count: 1000,
        }
      }
    }
  )
}
