import express, { Router } from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import { env } from "./config/env.js";
import { db, initializeDatabase, pool } from "./db/index.js";
import { redisClient } from "./redis/redis-client.js";
import { errorMiddleware } from "./middlewares/error.middleware.js";
import * as repositories from "./repositories/index.js";
import * as services from "./services/index.js";
import * as controllers from "./controllers/index.js";
import * as routes from "./routes/index.js";
import { smtpTransport } from "./mail/mail-client.js";
import * as google from "./google/index.js";

const app = express();

app.use(cookieParser());
app.use(cors({ origin: env.FRONTEND_ORIGINS, credentials: true }));
app.use(express.json({ limit: "300kb" }));

// lib service
const mailService = new services.MailService(smtpTransport);
const googleAuthService = new google.GoogleAuthService(google.googleClient, env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET);

const sessionRepository = new repositories.SessionRepository(db);

const authRepository = new repositories.AuthRepository(db);
const authOtpRepository = new repositories.AuthOtpRepository(redisClient);
const authService = new services.AuthService(authRepository, authOtpRepository, sessionRepository, mailService, googleAuthService);
const authController = new controllers.AuthController(authService);
const authRoute = new routes.AuthRoute(authController);

const userRepository = new repositories.UserRepository(db);
const userService = new services.UserService(userRepository);
const userController = new controllers.UserController(userService);
const userRoute = new routes.UserRoute(userController);

const ledgerEntryRepository = new repositories.LedgerEntryRepository(db);
const ledgerEntryService = new services.LedgerEntryService(ledgerEntryRepository);
const ledgerEntryController = new controllers.LedgerEntryController(ledgerEntryService);
const ledgerEntryRoute = new routes.LedgerEntryRoute(ledgerEntryController);

const accountRepository = new repositories.AccountRepository(db, ledgerEntryRepository);
const accountService = new services.AccountService(accountRepository);
const accountController = new controllers.AccountController(accountService);
const accountRoute = new routes.AccountRoute(accountController);

const budgetRepository = new repositories.BudgetRepository(db);
const budgetService = new services.BudgetService(budgetRepository);
const budgetController = new controllers.BudgetController(budgetService);
const budgetRoute = new routes.BudgetRoute(budgetController);

const categoryRepository = new repositories.CategoryRepository(db);
const categoryService = new services.CategoryService(categoryRepository);
const categoryController = new controllers.CategoryController(categoryService);
const categoryRoute = new routes.CategoryRoute(categoryController);

const exchangeRateRepository = new repositories.ExchangeRateRepository(db);
const exchangeRateService = new services.ExchangeRateService(exchangeRateRepository);
const exchangeRateController = new controllers.ExchangeRateController(exchangeRateService);
const exchangeRateRoute = new routes.ExchangeRateRoute(exchangeRateController);

const transactionRepository = new repositories.TransactionRepository(db);
const transactionService = new services.TransactionService(
  db,
  transactionRepository,
  accountRepository,
  categoryRepository,
  ledgerEntryRepository,
  exchangeRateRepository,
  userRepository,
);
const transactionController = new controllers.TransactionController(transactionService);
const transactionRoute = new routes.TransactionRoute(transactionController);

const analyticsRepository = new repositories.AnalyticsRepository(db);
const analyticsService = new services.AnalyticsService(analyticsRepository, userService);
const analyticsController = new controllers.AnalyticsController(analyticsService);
const analyticsRoute = new routes.AnalyticsRoute(analyticsController);

const apiRouter = Router();

apiRouter.use(authRoute.getPath(), authRoute.getRouter());
apiRouter.use(userRoute.getPath(), userRoute.getRouter());
apiRouter.use(userRoute.getPath(), userRoute.getApiRouter());
apiRouter.use(accountRoute.getPath(), accountRoute.getRouter());
apiRouter.use(budgetRoute.getPath(), budgetRoute.getRouter());
apiRouter.use(categoryRoute.getPath(), categoryRoute.getRouter());
apiRouter.use(exchangeRateRoute.getPath(), exchangeRateRoute.getRouter());
apiRouter.use(ledgerEntryRoute.getPath(), ledgerEntryRoute.getRouter());
apiRouter.use(transactionRoute.getPath(), transactionRoute.getRouter());
apiRouter.use(analyticsRoute.getPath(), analyticsRoute.getRouter());

app.use("/api", apiRouter);
app.use(errorMiddleware);


// initdatabase
await initializeDatabase();
redisClient.connect();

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

    void Promise.allSettled([
      pool.end(),
      redisClient.disconnect(),
    ]).then(([postgresResult, redisResult]) => {
      if (postgresResult.status === "rejected") {
        console.error("Could not close PostgreSQL pool", postgresResult.reason);
        process.exitCode = 1;
      }

      if (redisResult.status === "rejected") {
        console.error("Could not close Redis client", redisResult.reason);
        process.exitCode = 1;
      }
    });
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
