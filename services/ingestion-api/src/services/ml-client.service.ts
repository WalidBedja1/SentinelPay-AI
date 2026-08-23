import axios, { AxiosInstance } from "axios";
import pino from "pino";
import { env } from "../config/env";
import { TransactionRequest } from "../schemas/transaction.schema";

const logger = pino({ level: env.LOG_LEVEL, name: "ml-client" });

export interface MlPredictionResponse {
  is_fraud: boolean;
  fraud_probability: number;
  shap_values: Record<string, number>;
  inference_time_ms: number;
}

const mlClient: AxiosInstance = axios.create({
  baseURL: env.ML_SERVICE_URL,
  timeout: env.ML_SERVICE_TIMEOUT_MS,
  headers: { "Content-Type": "application/json" },
});

export async function predictFraud(transaction: TransactionRequest): Promise<MlPredictionResponse> {
  const { timestamp, ...mlPayload } = transaction;
  void timestamp; // the ML service schema does not include the raw timestamp field

  try {
    const response = await mlClient.post<MlPredictionResponse>("/predict", mlPayload);
    return response.data;
  } catch (error) {
    logger.error({ err: error, transaction_id: transaction.transaction_id }, "ML service call failed");
    throw new Error("ML Service unreachable");
  }
}
