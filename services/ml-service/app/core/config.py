"""Application configuration for the ML Inference Service.

Settings are sourced from environment variables (see the root `.env` /
`.env.example`) via pydantic-settings so the service behaves identically
whether run locally or inside the `ml-service` Docker container.
"""

from functools import lru_cache
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Service
    ML_SERVICE_PORT: int = 8001
    LOG_LEVEL: str = "info"

    # Model
    MODEL_PATH: str = "/app/models/model.json"
    FRAUD_THRESHOLD: float = 0.5
    SHAP_TOP_N_FEATURES: int = 5

    # Feature ordering must match the training pipeline in `dummy_model.py`
    # exactly: time_seconds, v1..v28, amount.
    @property
    def FEATURE_COLUMNS(self) -> List[str]:
        return ["time_seconds"] + [f"v{i}" for i in range(1, 29)] + ["amount"]


@lru_cache
def get_settings() -> Settings:
    return Settings()
