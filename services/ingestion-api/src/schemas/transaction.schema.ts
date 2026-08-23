import Ajv, { AnySchemaObject, ErrorObject } from "ajv";
import addFormats from "ajv-formats";

export interface TransactionRequest {
  transaction_id: string;
  timestamp: string;
  amount: number;
  time_seconds: number;
  v1: number;
  v2: number;
  v3: number;
  v4: number;
  v5: number;
  v6: number;
  v7: number;
  v8: number;
  v9: number;
  v10: number;
  v11: number;
  v12: number;
  v13: number;
  v14: number;
  v15: number;
  v16: number;
  v17: number;
  v18: number;
  v19: number;
  v20: number;
  v21: number;
  v22: number;
  v23: number;
  v24: number;
  v25: number;
  v26: number;
  v27: number;
  v28: number;
}

const V_FEATURE_COUNT = 28;

function buildVFeatureProperties(): Record<string, { type: "number" }> {
  const properties: Record<string, { type: "number" }> = {};
  for (let i = 1; i <= V_FEATURE_COUNT; i += 1) {
    properties[`v${i}`] = { type: "number" };
  }
  return properties;
}

function buildVFeatureRequiredList(): string[] {
  const required: string[] = [];
  for (let i = 1; i <= V_FEATURE_COUNT; i += 1) {
    required.push(`v${i}`);
  }
  return required;
}

const transactionSchema: AnySchemaObject = {
  type: "object",
  properties: {
    transaction_id: { type: "string", format: "uuid" },
    timestamp: { type: "string", format: "date-time" },
    amount: { type: "number", exclusiveMinimum: 0 },
    time_seconds: { type: "integer", minimum: 0 },
    ...buildVFeatureProperties(),
  },
  required: ["transaction_id", "timestamp", "amount", "time_seconds", ...buildVFeatureRequiredList()],
  additionalProperties: false,
};

const ajv = new Ajv({ allErrors: true, coerceTypes: false });
addFormats(ajv);

export const validateTransaction = ajv.compile<TransactionRequest>(transactionSchema);

export function formatAjvErrors(errors: ErrorObject[] | null | undefined): string[] {
  if (!errors) return [];
  return errors.map((error) => {
    const path = error.instancePath ? error.instancePath.replace(/^\//, "") : "(root)";
    return `${path} ${error.message}`.trim();
  });
}
