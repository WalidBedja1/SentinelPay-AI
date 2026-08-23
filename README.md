# SentinelPay AI

Real-time credit card fraud detection platform: sub-50ms transaction scoring,
imbalance-aware machine learning, and built-in explainability for regulatory
compliance (DSP2 / GDPR / EU AI Act).

## Business context

Card fraud generates direct financial loss and erodes customer trust. This
platform addresses three critical requirements:

1. **Ultra-low latency (SLA < 50ms)** — transactions are scored synchronously,
   before the bank's final authorization decision.
2. **Severe class imbalance** — fraud represents a small fraction of traffic.
   The model is trained with `scale_pos_weight` and evaluated on PR-AUC /
   recall rather than plain accuracy, to maximize fraud capture while
   minimizing false positives that block legitimate customers.
3. **Explainability & compliance** — every blocked transaction ships with a
   SHAP-based explanation of the top contributing features, satisfying the
   right to an explanation under DSP2, GDPR, and the EU AI Act.

## Architecture

```
                    ┌─────────────────┐
                    │  Frontend (3000) │  React + Vite + Tailwind
                    └────────┬────────┘
                             │ POST /api/v1/transactions
                    ┌────────▼────────┐        ┌──────────────────┐
                    │ Ingestion API    │──────▶│ ML Service (8001) │
                    │ Node/Express     │◀──────│ FastAPI + XGBoost │
                    │ (8000)           │        │ + SHAP            │
                    └────────┬────────┘        └──────────────────┘
                             │ batched NDJSON flush
                    ┌────────▼────────┐
                    │ MinIO (9000/9001)│  bronze / silver / gold / models
                    └────────┬────────┘
                             │
                    ┌────────▼────────┐
                    │ Airflow (8080)   │  bronze→silver→gold→train DAGs
                    └─────────────────┘
```

## Services & ports

| Service            | Host port | Container port | Stack                        |
|--------------------|-----------|-----------------|-------------------------------|
| Frontend Dashboard | 3000      | 3000            | React / Vite / Tailwind       |
| Ingestion API      | 8000      | 8000            | Express / TypeScript / Ajv    |
| ML Service         | 8001      | 8001            | FastAPI / XGBoost / SHAP      |
| MinIO API          | 9000      | 9000            | S3-compatible object storage  |
| MinIO Console      | 9001      | 9001            | Web UI                        |
| Airflow Webserver  | 8080      | 8080            | DAG orchestration             |

All services run on the shared Docker bridge network `fraud-network`.

## Getting started

```bash
cp .env.example .env
docker compose up --build
```

Startup order is enforced via `depends_on: condition: service_healthy` /
`service_completed_successfully`: MinIO must report healthy before bucket
provisioning runs, the ML service must be healthy and buckets provisioned
before the Ingestion API starts, and the Ingestion API must be healthy before
the frontend starts.

Once running:

- Dashboard: http://localhost:3000
- Ingestion API health: http://localhost:8000/health
- ML Service health: http://localhost:8001/health
- MinIO Console: http://localhost:9001 (`minioadmin` / `minioadmin`)
- Airflow UI: http://localhost:8080 (`admin` / `admin`)

## API contracts

### Ingestion API — `POST /api/v1/transactions`

Request body: `transaction_id` (UUIDv4), `timestamp` (ISO-8601), `amount`
(float > 0), `time_seconds` (int >= 0), `v1`..`v28` (floats).

```bash
curl -X POST http://localhost:8000/api/v1/transactions \
  -H "Content-Type: application/json" \
  -d '{
        "transaction_id": "3f7b1c2e-4a5d-4e8f-9c1a-2b3c4d5e6f7a",
        "timestamp": "2026-08-21T10:15:00.000Z",
        "amount": 149.62,
        "time_seconds": 406,
        "v1": -1.35, "v2": -0.07, "v3": 2.53, "v4": 1.37, "v5": -0.33,
        "v6": 0.46, "v7": 0.23, "v8": 0.09, "v9": 0.36, "v10": 0.09,
        "v11": -0.55, "v12": -0.61, "v13": -0.99, "v14": -0.31, "v15": 1.46,
        "v16": -0.47, "v17": 0.20, "v18": 0.02, "v19": 0.40, "v20": 0.25,
        "v21": -0.01, "v22": 0.27, "v23": -0.11, "v24": 0.06, "v25": 0.12,
        "v26": -0.18, "v27": 0.13, "v28": -0.02
      }'
```

Response `200 OK`:

```json
{
  "status": "APPROVED",
  "fraud_probability": 0.0842,
  "latency_ms": 14.2,
  "transaction_id": "3f7b1c2e-4a5d-4e8f-9c1a-2b3c4d5e6f7a",
  "shap_explanation": null
}
```

`shap_explanation` is populated with the top contributing SHAP features
whenever `status` is `BLOCKED`.

### ML Service — `POST /predict`

Internal endpoint (called synchronously by the Ingestion API). Same feature
schema minus `timestamp`, response includes `is_fraud`, `fraud_probability`,
`shap_values`, and `inference_time_ms`.

## Buffer & storage strategy

The Ingestion API keeps validated transactions in an in-memory buffer and
flushes to the MinIO `bronze` bucket when `buffer.length >= 100` **or**
`elapsed_time >= 5000ms`, whichever comes first. Object key format:

```
bronze/year=YYYY/month=MM/day=DD/batch_{timestamp}_{uuid}.ndjson
```

## Data pipeline (Airflow)

- **`dag_bronze_to_silver`** (daily): compacts raw NDJSON batches into
  partitioned Parquet.
- **`dag_silver_to_gold`** (daily): applies SMOTE to confirmed-label data to
  build a balanced training set.
- **`dag_train_xgboost`** (weekly): retrains XGBoost on gold data, evaluates
  with PR-AUC / recall / precision, and publishes the model artifact to the
  MinIO `models` bucket.

## Baseline model

`services/ml-service/dummy_model.py` generates a synthetic, severely
imbalanced dataset (~0.17% fraud) that mirrors the statistical shape of the
reference ULB credit card fraud dataset, and trains an XGBoost baseline at
Docker build time so the ML Service always starts with a working model —
no runtime training step required.

The frontend's "Load Fraud Preset" button generates PCA feature values with
the same signal shifts (`V17`, `V14`, `V12`, `V10`, `V4`, `V11`) used to
synthesize fraud during training, so the demo reliably exercises the
`BLOCKED` path end-to-end.

## Compliance notes

- **DSP2**: synchronous scoring blocks suspicious transactions before final
  authorization.
- **GDPR / AI Act right to explanation**: every blocked transaction carries a
  SHAP feature attribution consumable by fraud analysts and, where required,
  the customer.
- Class imbalance handling (scale_pos_weight, SMOTE, PR-AUC evaluation) is
  designed to minimize false positives that would otherwise disrupt
  legitimate customers.
"# SentinelPay-AI" 
