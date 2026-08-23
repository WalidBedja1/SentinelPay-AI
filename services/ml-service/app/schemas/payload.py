"""Pydantic v2 request/response schemas for the ML Inference Service."""

from typing import Dict

from pydantic import BaseModel, Field


class TransactionPayload(BaseModel):
    transaction_id: str
    amount: float
    time_seconds: int

    v1: float
    v2: float
    v3: float
    v4: float
    v5: float
    v6: float
    v7: float
    v8: float
    v9: float
    v10: float
    v11: float
    v12: float
    v13: float
    v14: float
    v15: float
    v16: float
    v17: float
    v18: float
    v19: float
    v20: float
    v21: float
    v22: float
    v23: float
    v24: float
    v25: float
    v26: float
    v27: float
    v28: float

    model_config = {
        "json_schema_extra": {
            "example": {
                "transaction_id": "3f7b1c2e-4a5d-4e8f-9c1a-2b3c4d5e6f7a",
                "amount": 149.62,
                "time_seconds": 406,
                **{f"v{i}": 0.0 for i in range(1, 29)},
            }
        }
    }


class PredictionResponse(BaseModel):
    is_fraud: bool
    fraud_probability: float = Field(..., ge=0.0, le=1.0)
    shap_values: Dict[str, float]
    inference_time_ms: float


class HealthResponse(BaseModel):
    model_config = {"protected_namespaces": ()}

    status: str
    model_loaded: bool
