"""Model training medallion step.

Trains an XGBoost fraud classifier on the latest gold dataset, evaluates it
on a held-out split using imbalance-sensitive metrics (PR-AUC, recall,
precision), and publishes the artifact to the MinIO `models` bucket -
both a date-versioned copy and a `latest/model.json` pointer.
"""

import io
import os
import tempfile
from datetime import datetime, timedelta

import boto3
import pandas as pd
import xgboost as xgb
from airflow import DAG
from airflow.exceptions import AirflowSkipException
from airflow.operators.python import PythonOperator
from sklearn.metrics import average_precision_score, precision_score, recall_score, roc_auc_score
from sklearn.model_selection import train_test_split

MINIO_ENDPOINT = os.environ.get("MINIO_ENDPOINT", "minio:9000")
MINIO_ACCESS_KEY = os.environ.get("MINIO_ACCESS_KEY", "minioadmin")
MINIO_SECRET_KEY = os.environ.get("MINIO_SECRET_KEY", "minioadmin")
BUCKET_GOLD = os.environ.get("MINIO_BUCKET_GOLD", "gold")
BUCKET_MODELS = os.environ.get("MINIO_BUCKET_MODELS", "models")

FEATURE_COLUMNS = ["time_seconds"] + [f"v{i}" for i in range(1, 29)] + ["amount"]


def get_s3_client():
    return boto3.client(
        "s3",
        endpoint_url=f"http://{MINIO_ENDPOINT}",
        aws_access_key_id=MINIO_ACCESS_KEY,
        aws_secret_access_key=MINIO_SECRET_KEY,
    )


def train_xgboost(**context) -> dict:
    execution_date = context["ds"]
    s3 = get_s3_client()

    paginator = s3.get_paginator("list_objects_v2")
    frames = []
    for page in paginator.paginate(Bucket=BUCKET_GOLD):
        for obj in page.get("Contents", []):
            if not obj["Key"].endswith(".parquet"):
                continue
            body = s3.get_object(Bucket=BUCKET_GOLD, Key=obj["Key"])["Body"].read()
            frames.append(pd.read_parquet(io.BytesIO(body), engine="pyarrow"))

    if not frames:
        raise AirflowSkipException("No gold dataset available yet. Skipping training run.")

    df = pd.concat(frames, ignore_index=True).drop_duplicates()
    X = df[FEATURE_COLUMNS]
    y = df["Class"].astype(int)

    if y.nunique() < 2:
        raise AirflowSkipException("Gold dataset does not contain both classes. Skipping training run.")

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    model = xgb.XGBClassifier(
        n_estimators=120,
        max_depth=4,
        learning_rate=0.12,
        subsample=0.9,
        colsample_bytree=0.9,
        objective="binary:logistic",
        eval_metric="aucpr",
        tree_method="hist",
        random_state=42,
        n_jobs=-1,
    )
    model.fit(X_train, y_train)

    y_proba = model.predict_proba(X_test)[:, 1]
    y_pred = (y_proba >= 0.5).astype(int)

    metrics = {
        "precision": float(precision_score(y_test, y_pred, zero_division=0)),
        "recall": float(recall_score(y_test, y_pred, zero_division=0)),
        "roc_auc": float(roc_auc_score(y_test, y_proba)),
        "pr_auc": float(average_precision_score(y_test, y_proba)),
        "n_train": int(len(X_train)),
        "n_test": int(len(X_test)),
    }
    print(f"[train_xgboost] Evaluation metrics: {metrics}")

    fd, tmp_path = tempfile.mkstemp(suffix=".json")
    os.close(fd)
    try:
        model.save_model(tmp_path)
        with open(tmp_path, "rb") as f:
            model_bytes = f.read()
    finally:
        os.remove(tmp_path)

    year, month, day = execution_date.split("-")
    versioned_key = f"year={year}/month={month}/day={day}/xgboost_model_{execution_date}.json"
    latest_key = "latest/model.json"

    s3.put_object(Bucket=BUCKET_MODELS, Key=versioned_key, Body=model_bytes)
    s3.put_object(Bucket=BUCKET_MODELS, Key=latest_key, Body=model_bytes)

    print(
        f"[train_xgboost] Model published to 's3://{BUCKET_MODELS}/{versioned_key}' "
        f"and 's3://{BUCKET_MODELS}/{latest_key}'."
    )

    return metrics


default_args = {
    "owner": "sentinelpay-ai",
    "retries": 1,
    "retry_delay": timedelta(minutes=5),
}

with DAG(
    dag_id="dag_train_xgboost",
    description="Retrains the XGBoost fraud classifier on the latest gold dataset and publishes it to the model registry.",
    default_args=default_args,
    schedule="@weekly",
    start_date=datetime(2024, 1, 1),
    catchup=False,
    tags=["sentinelpay", "training", "xgboost"],
) as dag:
    train_task = PythonOperator(
        task_id="train_xgboost",
        python_callable=train_xgboost,
    )
