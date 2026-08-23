"""Model lifecycle management for the ML Inference Service.

`ModelRegistry` is instantiated once and attached to `app.state` during the
FastAPI lifespan startup hook in `main.py`, so the XGBoost booster and its
SHAP explainer are loaded exactly once per process and reused across every
`/predict` request (avoids per-request disk I/O and explainer construction).
"""

from typing import List, Optional

import shap
import xgboost as xgb
from loguru import logger


class ModelRegistry:
    def __init__(self) -> None:
        self.model: Optional[xgb.XGBClassifier] = None
        self.explainer: Optional[shap.TreeExplainer] = None
        self.feature_columns: List[str] = []

    @property
    def is_loaded(self) -> bool:
        return self.model is not None and self.explainer is not None

    def load(self, model_path: str, feature_columns: List[str]) -> None:
        logger.info("Loading XGBoost model from '{}'...", model_path)
        model = xgb.XGBClassifier()
        model.load_model(model_path)

        logger.info("Building SHAP TreeExplainer...")
        explainer = shap.TreeExplainer(model)

        self.model = model
        self.explainer = explainer
        self.feature_columns = feature_columns
        logger.info("Model and explainer ready ({} features).", len(feature_columns))
