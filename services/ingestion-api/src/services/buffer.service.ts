import pino from "pino";
import { env } from "../config/env";
import { TransactionRequest } from "../schemas/transaction.schema";
import { publishBatch } from "./minio.publisher";

const logger = pino({ level: env.LOG_LEVEL, name: "buffer-service" });

class BufferService {
  private buffer: TransactionRequest[] = [];
  private lastFlushAt: number = Date.now();
  private flushing = false;

  constructor() {
    setInterval(() => {
      const elapsed = Date.now() - this.lastFlushAt;
      if (this.buffer.length > 0 && elapsed >= env.BUFFER_FLUSH_INTERVAL_MS) {
        void this.flush();
      }
    }, 1000);
  }

  public add(transaction: TransactionRequest): void {
    this.buffer.push(transaction);
    if (this.buffer.length >= env.BUFFER_FLUSH_SIZE) {
      void this.flush();
    }
  }

  public getSize(): number {
    return this.buffer.length;
  }

  private async flush(): Promise<void> {
    if (this.flushing || this.buffer.length === 0) return;

    this.flushing = true;
    const batch = this.buffer;
    this.buffer = [];
    this.lastFlushAt = Date.now();

    try {
      await publishBatch(batch);
    } catch (error) {
      logger.error({ err: error, batchSize: batch.length }, "Batch flush failed, transactions dropped from buffer");
    } finally {
      this.flushing = false;
    }
  }
}

export const bufferService = new BufferService();
