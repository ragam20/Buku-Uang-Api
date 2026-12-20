import { UnrecoverableError, Worker } from "bullmq";
import { BACKGROUND_QUEUE, QUEUE_PREFIX } from "./background.queue.js";
import { EXCHANGE_RATE_SYNC_JOB, ExchangeRateJob } from "./exchange-rate.job.js";
import { Redis } from "ioredis";

export function createBackgroundWorker(exchangeRateJob: ExchangeRateJob, connection: Redis) {
  const worker = new Worker(
    BACKGROUND_QUEUE,
    async (job) => {
      switch (job.name) {
        case EXCHANGE_RATE_SYNC_JOB:
          return exchangeRateJob.execute();

        default:
          throw new UnrecoverableError(
            `Unknown job: ${job.name}`
          );
      }
    },
    {
      connection: connection,
      prefix: QUEUE_PREFIX,
      concurrency: 1
    }
  )

  worker.on("completed", (job) => {
    console.log(`Worker: completed: ${job?.name}`);
  });

  worker.on("failed", (job, err) => {
    console.error(`Worker failed: ${job?.name}`, err);
  });

  worker.on("error", (err) => {
    console.error("Worker error: ", err);
  });

  return worker;
}
