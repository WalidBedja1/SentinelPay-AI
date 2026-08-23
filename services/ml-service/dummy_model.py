"""Baseline model bootstrap for SentinelPay AI.

Generates a synthetic, class-imbalanced credit-card transaction dataset that
mirrors the statistical shape of the well-known ULB "Credit Card Fraud
Detection" dataset (Time, V1-V28 PCA components, Amount, Class) and trains an
XGBoost classifier tuned for severe class imbalance (scale_pos_weight).

This script is executed once at Docker image build time (see `Dockerfile`) so
that the ML Inference Service always starts with a working baseline model at
`MODEL_PATH`, without requiring a runtime training step or an external
dataset. Re-running it is idempotent: if a model already exists at
MODEL_PATH, training is skipped.
"""

import os
import sys

import numpy as np
import pandas as pd
import xgboost as xgb
from loguru import logger
from sklearn.metrics import (
    average_precision_score,
    classification_report,
    confusion_matrix,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from app.core.config import get_settings  # noqa: E402

RANDOM_STATE = 42
N_SAMPLES = 60_000
FRAUD_RATIO = 0.0017  # ~0.17% positive class, matching real-world card fraud prevalence
TIME_SPAN_SECONDS = 172_792  # ~2 days, matching the reference dataset's time window

# PCA components with the strongest, well-documented signal for fraud in the
# reference dataset. Values below are the mean shift (in standard deviations)
# applied to the base N(0, 1) distribution for fraudulent transactions.
FRAUD_FEATURE_SHIFTS = {
    "v17": -6.5,
    "v14": -6.0,
    "v12": -5.5,
    "v10": -5.0,
    "v16": -3.0,
    "v3": -3.5,
    "v4": 4.0,
    "v11": 3.5,
}


def generate_synthetic_dataset(
    n_samples: int = N_SAMPLES, fraud_ratio: float = FRAUD_RATIO
) -> pd.DataFrame:
    """Builds a labeled synthetic transaction dataset for baseline training."""
    rng = np.random.default_rng(RANDOM_STATE)

    n_fraud = max(int(n_samples * fraud_ratio), 30)
    n_legit = n_samples - n_fraud

    v_columns = [f"v{i}" for i in range(1, 29)]

    legit_v = rng.normal(loc=0.0, scale=1.0, size=(n_legit, 28))
    fraud_v = rng.normal(loc=0.0, scale=1.3, size=(n_fraud, 28))
    for feature, shift in FRAUD_FEATURE_SHIFTS.items():
        idx = int(feature[1:]) - 1
        fraud_v[:, idx] += shift

    legit_amount = np.clip(rng.lognormal(mean=3.5, sigma=1.2, size=n_legit), 0.5, 25_000)
    fraud_amount = np.clip(rng.lognormal(mean=4.2, sigma=1.9, size=n_fraud), 0.5, 25_000)

    legit_time = rng.uniform(0, TIME_SPAN_SECONDS, size=n_legit)
    fraud_time = rng.uniform(0, TIME_SPAN_SECONDS, size=n_fraud)

    legit_df = pd.DataFrame(legit_v, columns=v_columns)
    legit_df["time_seconds"] = legit_time.astype(int)
    legit_df["amount"] = legit_amount
    legit_df["Class"] = 0

    fraud_df = pd.DataFrame(fraud_v, columns=v_columns)
    fraud_df["time_seconds"] = fraud_time.astype(int)
    fraud_df["amount"] = fraud_amount
    fraud_df["Class"] = 1

    dataset = pd.concat([legit_df, fraud_df], ignore_index=True)
    dataset = dataset.sample(frac=1.0, random_state=RANDOM_STATE).reset_index(drop=True)
    return dataset


def train_model(
    X_train: pd.DataFrame, y_train: pd.Series
) -> xgb.XGBClassifier:
    """Trains an XGBoost classifier with imbalance-aware weighting."""
    n_pos = int(y_train.sum())
    n_neg = int(len(y_train) - n_pos)
    scale_pos_weight = n_neg / max(n_pos, 1)

    logger.info(
        "Training XGBoost | n_train={} | fraud={} | legit={} | scale_pos_weight={:.2f}",
        len(y_train),
        n_pos,
        n_neg,
        scale_pos_weight,
    )

    model = xgb.XGBClassifier(
        n_estimators=120,
        max_depth=4,
        learning_rate=0.12,
        subsample=0.9,
        colsample_bytree=0.9,
        min_child_weight=2,
        objective="binary:logistic",
        eval_metric="aucpr",
        scale_pos_weight=scale_pos_weight,
        tree_method="hist",
        random_state=RANDOM_STATE,
        n_jobs=-1,
    )
    model.fit(X_train, y_train)
    return model


def evaluate_model(model: xgb.XGBClassifier, X_test: pd.DataFrame, y_test: pd.Series, threshold: float) -> None:
    y_proba = model.predict_proba(X_test)[:, 1]
    y_pred = (y_proba >= threshold).astype(int)

    roc_auc = roc_auc_score(y_test, y_proba)
    pr_auc = average_precision_score(y_test, y_proba)

    logger.info("=== Baseline Model Evaluation ===")
    logger.info("ROC-AUC:            {:.4f}", roc_auc)
    logger.info("PR-AUC (avg prec.): {:.4f}", pr_auc)
    logger.info("Confusion Matrix:\n{}", confusion_matrix(y_test, y_pred))
    logger.info(
        "Classification Report:\n{}",
        classification_report(y_test, y_pred, target_names=["legit", "fraud"], digits=4),
    )


def main() -> None:
    settings = get_settings()
    model_path = settings.MODEL_PATH

    if os.path.exists(model_path):
        logger.info("Baseline model already present at '{}', skipping training.", model_path)
        return

    logger.info("No baseline model found at '{}'. Generating synthetic training data...", model_path)
    dataset = generate_synthetic_dataset()

    feature_columns = settings.FEATURE_COLUMNS
    X = dataset[feature_columns]
    y = dataset["Class"]

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, stratify=y, random_state=RANDOM_STATE
    )

    model = train_model(X_train, y_train)
    evaluate_model(model, X_test, y_test, settings.FRAUD_THRESHOLD)

    os.makedirs(os.path.dirname(model_path), exist_ok=True)
    model.save_model(model_path)
    logger.info("Baseline XGBoost model saved to '{}'.", model_path)


if __name__ == "__main__":
    main()
