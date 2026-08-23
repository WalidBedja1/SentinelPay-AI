#!/bin/sh
###############################################################################
# SentinelPay AI - MinIO Bucket Bootstrap
#
# Runs once via the `minio-init` service (minio/mc image) after MinIO reports
# healthy. Provisions the bronze / silver / gold / models buckets used across
# the ingestion pipeline, the Airflow medallion DAGs, and the model registry.
###############################################################################
set -e

MC_HOST_ALIAS="local"

echo "[minio-init] Waiting for MinIO alias configuration..."
until mc alias set "${MC_HOST_ALIAS}" "http://minio:9000" "${MINIO_ROOT_USER}" "${MINIO_ROOT_PASSWORD}" > /dev/null 2>&1; do
  echo "[minio-init] MinIO not ready yet, retrying in 2s..."
  sleep 2
done

echo "[minio-init] Connected to MinIO. Provisioning buckets..."

for bucket in bronze silver gold models; do
  if mc ls "${MC_HOST_ALIAS}/${bucket}" > /dev/null 2>&1; then
    echo "[minio-init] Bucket '${bucket}' already exists, skipping."
  else
    mc mb "${MC_HOST_ALIAS}/${bucket}"
    echo "[minio-init] Created bucket '${bucket}'."
  fi
done

echo "[minio-init] Bucket provisioning complete: bronze, silver, gold, models."
