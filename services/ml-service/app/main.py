"""SentinelPay AI - ML Inference Service (FastAPI).

Exposes a low-latency `/predict` endpoint backed by an XGBoost classifier
and SHAP TreeExplainer, loaded once at startup via the lifespan handler so
each request only pays for feature-frame construction, tree inference, and
SHAP attribution.
"""

import sys
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from loguru import logger

from app.core.config import get_settings
from app.schemas.payload import HealthResponse, PredictionResponse, TransactionPayload
from app.services.inference import run_inference
from app.services.model_loader import ModelRegistry

settings = get_settings()

logger.remove()
logger.add(sys.stdout, level=settings.LOG_LEVEL.upper())

registry = ModelRegistry()


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Starting SentinelPay AI ML Inference Service...")
    registry.load(settings.MODEL_PATH, settings.FEATURE_COLUMNS)
    yield
    logger.info("Shutting down ML Inference Service.")


app = FastAPI(
    title="SentinelPay AI - ML Inference Service",
    version="1.0.0",
    lifespan=lifespan,
)


@app.post("/predict", response_model=PredictionResponse)
async def predict(payload: TransactionPayload) -> PredictionResponse:
    if not registry.is_loaded:
        raise HTTPException(status_code=503, detail="Model is not loaded yet")

    try:
        result = run_inference(payload, registry, settings)
    except Exception as exc:  # noqa: BLE001
        logger.error("Inference failed for transaction_id={}: {}", payload.transaction_id, exc)
        raise HTTPException(status_code=500, detail="Inference failed") from exc

    logger.info(
        "transaction_id={} fraud_probability={:.4f} is_fraud={} inference_time_ms={:.2f}",
        payload.transaction_id,
        result.fraud_probability,
        result.is_fraud,
        result.inference_time_ms,
    )
    return result


@app.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    return HealthResponse(status="UP", model_loaded=registry.is_loaded)
