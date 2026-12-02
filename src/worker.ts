import { db, pool } from "./db/index.js";
import { backgroundConnection, backgroundQueue } from "./jobs/background.queue.js";
import { createBackgroundWorker } from "./jobs/background.worker.js";
import { registerExchangeRateScheduler } from "./jobs/exchanrate.scheduler.js";
import { ExchangeRateJob } from "./jobs/exchange-rate.job.js";
import { createWorkerConnection } from "./redis/bullmq.connection.js";
import { ExchangeRateRepository } from "./repositories/exchange-rate.repository.js";
import { ExchangeRateService } from "./services/exchange-rate.service.js";

async function main() {
  const exchangeRepo = new ExchangeRateRepository(db);
  const exchangeService = new ExchangeRateService(exchangeRepo);
  const exchangeRateJob = new ExchangeRateJob(exchangeService);

  const connection = createWorkerConnection();
  const worker = createBackgroundWorker(exchangeRateJob, connection);
  let isShuttingDown = false;

  async function shutdown() {
    if (isShuttingDown) return;
    isShuttingDown = true;

    const timeout = setTimeout(() => {
      console.error("[Worker] Shutdown timed out");
      process.exit(1);
    }, 30_000).unref();

    function reportShutdownError(error: unknown) {
      console.error("[Worker] Shutdown failed", error);
      process.exitCode = 1;
    }

    try {
      await worker.close().catch(reportShutdownError);
      await backgroundQueue.close().catch(reportShutdownError);
      await Promise.all([
        connection.quit().catch(reportShutdownError),
        backgroundConnection.quit().catch(reportShutdownError),
        pool.end().catch(reportShutdownError),
      ]);
    } finally {
      clearTimeout(timeout);
    }
  }

  function handleSignal(signal: NodeJS.Signals) {
    if (isShuttingDown) return;
    console.log(`[Worker] Received ${signal}`);
    void shutdown();
  }

  process.on("SIGINT", handleSignal);
  process.on("SIGTERM", handleSignal);

  try {
    await registerExchangeRateScheduler();
    if (isShuttingDown) return;

    await worker.waitUntilReady();
    if (!isShuttingDown) console.log("[Worker] Started successfully");
  } catch (error) {
    if (isShuttingDown) return;
    console.error("[Worker] Startup failed", error);
    process.exitCode = 1;
    await shutdown();
  }
}

main().catch((error) => {
  console.error("[Worker] Startup failed", error);
  process.exit(1);
});
