import dotenv from "dotenv";

dotenv.config();

function requireEnvInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

function parseBool(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  return raw.toLowerCase() === "true";
}

function parseMinioEndpoint(raw: string): { host: string; port: number } {
  const [host, port] = raw.split(":");
  return { host, port: port ? Number.parseInt(port, 10) : 9000 };
}

const minioEndpointRaw = process.env.MINIO_ENDPOINT ?? "minio:9000";
const { host: minioHost, port: minioPort } = parseMinioEndpoint(minioEndpointRaw);

export const env = {
  PORT: requireEnvInt("INGESTION_API_PORT", 8000),
  LOG_LEVEL: process.env.LOG_LEVEL ?? "info",
  CORS_ORIGIN: process.env.CORS_ORIGIN ?? "http://localhost:3000",

  ML_SERVICE_URL: process.env.ML_SERVICE_URL ?? "http://ml-service:8001",
  ML_SERVICE_TIMEOUT_MS: requireEnvInt("ML_SERVICE_TIMEOUT_MS", 2000),

  BUFFER_FLUSH_SIZE: requireEnvInt("BUFFER_FLUSH_SIZE", 100),
  BUFFER_FLUSH_INTERVAL_MS: requireEnvInt("BUFFER_FLUSH_INTERVAL_MS", 5000),

  MINIO_HOST: minioHost,
  MINIO_PORT: minioPort,
  MINIO_ACCESS_KEY: process.env.MINIO_ACCESS_KEY ?? "minioadmin",
  MINIO_SECRET_KEY: process.env.MINIO_SECRET_KEY ?? "minioadmin",
  MINIO_USE_SSL: parseBool("MINIO_USE_SSL", false),
  MINIO_BUCKET_BRONZE: process.env.MINIO_BUCKET_BRONZE ?? "bronze",
};
