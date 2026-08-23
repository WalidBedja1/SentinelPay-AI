# syntax=docker/dockerfile:1
FROM apache/airflow:2.8.4-python3.10

# Extra libraries needed by the medallion DAGs: MinIO/S3 access, Parquet I/O,
# and the imbalance-aware training pipeline (SMOTE + XGBoost).
USER airflow
RUN pip install --no-cache-dir \
    boto3==1.34.106 \
    pandas==2.2.2 \
    pyarrow==16.1.0 \
    scikit-learn==1.5.0 \
    imbalanced-learn==0.12.3 \
    xgboost==2.0.3

COPY dags /opt/airflow/dags
