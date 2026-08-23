"""Silver -> Gold medallion step.

Builds a SMOTE-balanced, training-ready dataset from the silver layer.

Ground-truth fraud labels are rarely available at ingestion time (banks
confirm fraud via chargebacks or analyst review, often days later), so this
DAG assumes a `Class` column (0 = legitimate, 1 = confirmed fraud) has been
appended to silver records out-of-band once a label becomes available. Rows
still awaiting confirmation are excluded from gold rather than guessed at.
"""

import io
import os
from datetime import datetime, timedelta

import boto3
import pandas as pd
from airflow import DAG
from airflow.exceptions import AirflowSkipException
from airflow.operators.python import PythonOperator
from imblearn.over_sampling import SMOTE

MINIO_ENDPOINT = os.environ.get("MINIO_ENDPOINT", "minio:9000")
MINIO_ACCESS_KEY = os.environ.get("MINIO_ACCESS_KEY", "minioadmin")
MINIO_SECRET_KEY = os.environ.get("MINIO_SECRET_KEY", "minioadmin")
BUCKET_SILVER = os.environ.get("MINIO_BUCKET_SILVER", "silver")
BUCKET_GOLD = os.environ.get("MINIO_BUCKET_GOLD", "gold")

FEATURE_COLUMNS = ["time_seconds"] + [f"v{i}" for i in range(1, 29)] + ["amount"]


def get_s3_client():
    return boto3.client(
        "s3",
        endpoint_url=f"http://{MINIO_ENDPOINT}",
        aws_access_key_id=MINIO_ACCESS_KEY,
        aws_secret_access_key=MINIO_SECRET_KEY,
    )


def build_gold_dataset(**context) -> None:
    execution_date = context["ds"]
    s3 = get_s3_client()

    paginator = s3.get_paginator("list_objects_v2")
    frames = []
    for page in paginator.paginate(Bucket=BUCKET_SILVER):
        for obj in page.get("Contents", []):
            if not obj["Key"].endswith(".parquet"):
                continue
            body = s3.get_object(Bucket=BUCKET_SILVER, Key=obj["Key"])["Body"].read()
            frames.append(pd.read_parquet(io.BytesIO(body), engine="pyarrow"))

    if not frames:
        raise AirflowSkipException("No silver parquet files found. Nothing to promote to gold.")

    df = pd.concat(frames, ignore_index=True)

    if "Class" not in df.columns:
        raise AirflowSkipException(
            "Silver dataset has no 'Class' (confirmed fraud) labels yet. "
            "Awaiting analyst review before gold promotion."
        )

    labeled = df.dropna(subset=["Class"]).copy()
    labeled["Class"] = labeled["Class"].astype(int)

    if labeled.empty:
        raise AirflowSkipException("No labeled rows available yet. Skipping gold promotion.")

    for col in FEATURE_COLUMNS:
        if col not in labeled.columns:
            labeled[col] = 0.0

    X = labeled[FEATURE_COLUMNS].fillna(0.0)
    y = labeled["Class"]

    minority_count = int(y.sum())
    if minority_count < 2:
        print(
            f"[silver_to_gold] Only {minority_count} confirmed fraud row(s); "
            "not enough to run SMOTE. Writing labeled data as-is."
        )
        balanced_X, balanced_y = X, y
    else:
        k_neighbors = min(5, minority_count - 1)
        smote = SMOTE(random_state=42, k_neighbors=k_neighbors)
        balanced_X, balanced_y = smote.fit_resample(X, y)
        print(
            f"[silver_to_gold] SMOTE applied (k_neighbors={k_neighbors}): "
            f"{len(X)} -> {len(balanced_X)} rows."
        )

    gold_df = balanced_X.copy()
    gold_df["Class"] = balanced_y

    buffer = io.BytesIO()
    gold_df.to_parquet(buffer, engine="pyarrow", index=False)
    buffer.seek(0)

    year, month, day = execution_date.split("-")
    gold_key = f"year={year}/month={month}/day={day}/gold_dataset_{execution_date}.parquet"
    s3.put_object(Bucket=BUCKET_GOLD, Key=gold_key, Body=buffer.getvalue())

    print(f"[silver_to_gold] Wrote {len(gold_df)} balanced row(s) to 's3://{BUCKET_GOLD}/{gold_key}'.")


default_args = {
    "owner": "sentinelpay-ai",
    "retries": 1,
    "retry_delay": timedelta(minutes=5),
}

with DAG(
    dag_id="dag_silver_to_gold",
    description="Applies SMOTE class-balancing to confirmed-label silver data and writes the gold training dataset.",
    default_args=default_args,
    schedule="@daily",
    start_date=datetime(2024, 1, 1),
    catchup=False,
    tags=["sentinelpay", "medallion", "silver", "gold", "smote"],
) as dag:
    gold_task = PythonOperator(
        task_id="build_gold_dataset",
        python_callable=build_gold_dataset,
    )
