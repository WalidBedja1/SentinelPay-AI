"""Bronze -> Silver medallion step.

Reads the raw NDJSON transaction batches the Ingestion API flushed to the
`bronze` MinIO bucket for the DAG's logical date, compacts them into a single
columnar Parquet file, and writes it to the `silver` bucket under the same
`year=/month=/day=` partitioning scheme.
"""

import io
import json
import os
from datetime import datetime, timedelta

import boto3
import pandas as pd
from airflow import DAG
from airflow.operators.python import PythonOperator

MINIO_ENDPOINT = os.environ.get("MINIO_ENDPOINT", "minio:9000")
MINIO_ACCESS_KEY = os.environ.get("MINIO_ACCESS_KEY", "minioadmin")
MINIO_SECRET_KEY = os.environ.get("MINIO_SECRET_KEY", "minioadmin")
BUCKET_BRONZE = os.environ.get("MINIO_BUCKET_BRONZE", "bronze")
BUCKET_SILVER = os.environ.get("MINIO_BUCKET_SILVER", "silver")

RECORD_COLUMNS = ["transaction_id", "timestamp", "amount", "time_seconds"] + [
    f"v{i}" for i in range(1, 29)
]


def get_s3_client():
    return boto3.client(
        "s3",
        endpoint_url=f"http://{MINIO_ENDPOINT}",
        aws_access_key_id=MINIO_ACCESS_KEY,
        aws_secret_access_key=MINIO_SECRET_KEY,
    )


def compact_bronze_to_silver(**context) -> None:
    execution_date = context["ds"]  # YYYY-MM-DD
    year, month, day = execution_date.split("-")
    prefix = f"year={year}/month={month}/day={day}/"

    s3 = get_s3_client()
    paginator = s3.get_paginator("list_objects_v2")

    records = []
    object_count = 0
    for page in paginator.paginate(Bucket=BUCKET_BRONZE, Prefix=prefix):
        for obj in page.get("Contents", []):
            object_count += 1
            body = s3.get_object(Bucket=BUCKET_BRONZE, Key=obj["Key"])["Body"].read().decode("utf-8")
            for line in body.splitlines():
                line = line.strip()
                if not line:
                    continue
                records.append(json.loads(line))

    if not records:
        print(f"[bronze_to_silver] No bronze objects found for prefix '{prefix}'. Skipping.")
        return

    df = pd.DataFrame(records)
    for col in RECORD_COLUMNS:
        if col not in df.columns:
            df[col] = None
    df = df[RECORD_COLUMNS]

    buffer = io.BytesIO()
    df.to_parquet(buffer, engine="pyarrow", index=False)
    buffer.seek(0)

    silver_key = f"year={year}/month={month}/day={day}/data_{execution_date}.parquet"
    s3.put_object(Bucket=BUCKET_SILVER, Key=silver_key, Body=buffer.getvalue())

    print(
        f"[bronze_to_silver] Compacted {object_count} bronze object(s) / {len(df)} row(s) "
        f"into 's3://{BUCKET_SILVER}/{silver_key}'."
    )


default_args = {
    "owner": "sentinelpay-ai",
    "retries": 1,
    "retry_delay": timedelta(minutes=5),
}

with DAG(
    dag_id="dag_bronze_to_silver",
    description="Compacts raw NDJSON transaction batches from bronze into partitioned Parquet in silver.",
    default_args=default_args,
    schedule="@daily",
    start_date=datetime(2024, 1, 1),
    catchup=False,
    tags=["sentinelpay", "medallion", "bronze", "silver"],
) as dag:
    compact_task = PythonOperator(
        task_id="compact_bronze_to_silver",
        python_callable=compact_bronze_to_silver,
    )
