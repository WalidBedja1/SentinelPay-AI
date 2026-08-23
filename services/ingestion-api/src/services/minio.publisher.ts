import { randomUUID } from "crypto";
import { Client } from "minio";
import pino from "pino";
import { env } from "../config/env";
import { TransactionRequest } from "../schemas/transaction.schema";

const logger = pino({ level: env.LOG_LEVEL, name: "minio-publisher" });

const minioClient = new Client({
  endPoint: env.MINIO_HOST,
  port: env.MINIO_PORT,
  useSSL: env.MINIO_USE_SSL,
  accessKey: env.MINIO_ACCESS_KEY,
  secretKey: env.MINIO_SECRET_KEY,
});

function buildObjectKey(now: Date): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const day = String(now.getUTCDate()).padStart(2, "0");
  const timestamp = now.getTime();
  const uuid = randomUUID();
  return `year=${year}/month=${month}/day=${day}/batch_${timestamp}_${uuid}.ndjson`;
}

export async function publishBatch(transactions: TransactionRequest[]): Promise<void> {
  if (transactions.length === 0) return;

  const ndjson = transactions.map((tx) => JSON.stringify(tx)).join("\n") + "\n";
  const buffer = Buffer.from(ndjson, "utf-8");
  const objectKey = buildObjectKey(new Date());

  try {
    await minioClient.putObject(env.MINIO_BUCKET_BRONZE, objectKey, buffer, buffer.length, {
      "Content-Type": "application/x-ndjson",
    });
    logger.info(
      { bucket: env.MINIO_BUCKET_BRONZE, objectKey, batchSize: transactions.length },
      "Flushed transaction batch to MinIO"
    );
  } catch (error) {
    logger.error({ err: error, objectKey }, "Failed to flush batch to MinIO");
    throw error;
  }
}
