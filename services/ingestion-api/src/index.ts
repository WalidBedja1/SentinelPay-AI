import cors from "cors";
import express, { NextFunction, Request, Response } from "express";
import pino from "pino";
import pinoHttp from "pino-http";
import { env } from "./config/env";
import { createTransaction, getHealth } from "./controllers/transaction.controller";

const logger = pino({ level: env.LOG_LEVEL, name: "ingestion-api" });

const app = express();

app.use(
  cors({
    origin: env.CORS_ORIGIN,
    methods: ["GET", "POST"],
  })
);
app.use(express.json({ limit: "256kb" }));
app.use(pinoHttp({ logger }));

app.post("/api/v1/transactions", createTransaction);
app.get("/health", getHealth);

// Malformed JSON bodies are rejected by express.json() before reaching the
// controller, so they must be normalized to the VALIDATION_FAILED contract.
app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (err instanceof SyntaxError && "body" in err) {
    res.status(400).json({ error: "VALIDATION_FAILED", details: ["Malformed JSON payload"] });
    return;
  }
  next(err);
});

app.listen(env.PORT, () => {
  logger.info(`SentinelPay AI Ingestion API listening on port ${env.PORT}`);
});
