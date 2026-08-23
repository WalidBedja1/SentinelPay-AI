import { Request, Response } from "express";
import pino from "pino";
import { env } from "../config/env";
import { formatAjvErrors, validateTransaction, TransactionRequest } from "../schemas/transaction.schema";
import { bufferService } from "../services/buffer.service";
import { predictFraud } from "../services/ml-client.service";

const logger = pino({ level: env.LOG_LEVEL, name: "transaction-controller" });

export async function createTransaction(req: Request, res: Response): Promise<void> {
  const startedAt = process.hrtime.bigint();

  const valid = validateTransaction(req.body);
  if (!valid) {
    res.status(400).json({
      error: "VALIDATION_FAILED",
      details: formatAjvErrors(validateTransaction.errors),
    });
    return;
  }

  const transaction = req.body as TransactionRequest;

  try {
    const prediction = await predictFraud(transaction);

    bufferService.add(transaction);

    const latencyMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;

    res.status(200).json({
      status: prediction.is_fraud ? "BLOCKED" : "APPROVED",
      fraud_probability: prediction.fraud_probability,
      latency_ms: Number(latencyMs.toFixed(2)),
      transaction_id: transaction.transaction_id,
      shap_explanation: prediction.is_fraud ? prediction.shap_values : null,
    });
  } catch (error) {
    logger.error({ err: error, transaction_id: transaction.transaction_id }, "Transaction scoring failed");
    res.status(500).json({
      error: "INTERNAL_SERVER_ERROR",
      message: "ML Service unreachable",
    });
  }
}

export function getHealth(_req: Request, res: Response): void {
  res.status(200).json({
    status: "UP",
    buffer_size: bufferService.getSize(),
  });
}
