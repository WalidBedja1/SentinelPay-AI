export interface TransactionPayload {
  transaction_id: string;
  timestamp: string;
  amount: number;
  time_seconds: number;
  [feature: string]: string | number;
}

export type TransactionStatus = "APPROVED" | "BLOCKED";

export interface TransactionApiResponse {
  status: TransactionStatus;
  fraud_probability: number;
  latency_ms: number;
  transaction_id: string;
  shap_explanation: Record<string, number> | null;
}

export interface TransactionRecord extends TransactionApiResponse {
  amount: number;
  receivedAt: string;
}
