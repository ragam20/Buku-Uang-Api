import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import { env } from "./config/env.js"
import { initializeDatabase, pool } from "./db/index.js";
import { errorMiddleware } from "./middlewares/error.middleware.js";

const app = express();

app.use(cookieParser());
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: "300kb" }));
app.use(errorMiddleware);


// initdatabase
await initializeDatabase();

// https://expressjs.com/en/advanced/healthcheck-graceful-shutdown
const server = app.listen(env.APP_PORT)
let shuttingDown = false;

function shutdown(signal: "SIGTERM" | "SIGINT") {
  if (shuttingDown) return;
  shuttingDown = true;

  console.log(`Received ${signal}`);

  setTimeout(() => {
    console.error("Shutdown timed out");
    process.exit(1)
  }, 8_000).unref();


  server.close((error) => {
    if (error) {
      console.error("Failed to connect HTTP server", error);
      process.exitCode = 1;
    }

    void pool.end().catch((error: unknown) => {
      console.error("Could not close PostgreSQL pool", error);
      process.exitCode = 1;
    });
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
