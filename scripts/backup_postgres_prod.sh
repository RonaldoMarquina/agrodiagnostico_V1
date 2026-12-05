#!/usr/bin/env bash
# Respaldo diario cifrable/comprimido de todas las bases PostgreSQL de AgroDiagnóstico V1.
#
# Instalación recomendada en cron (ejecutar cada día a las 03:30 UTC):
#   chmod 700 scripts/backup_postgres_prod.sh
#   crontab -e
#   30 3 * * * /opt/agrodiagnostico/scripts/backup_postgres_prod.sh >> /var/log/agrodiagnostico-backup.log 2>&1
#
# Restauración de emergencia (ejemplo para `diagnosis_db`):
#   gunzip -c /opt/agrodiagnostico/backups/postgres/YYYYMMDD_HHMMSS_diagnosis_db.sql.gz \
#     | docker compose --env-file .env.prod -f docker-compose.yml -f docker-compose.prod.yml exec -T postgres \
#       psql -U postgres -d diagnosis_db

set -euo pipefail

REPO_DIR="${REPO_DIR:-/opt/agrodiagnostico}"
ENV_FILE="${ENV_FILE:-${REPO_DIR}/.env.prod}"
BACKUP_DIR="${BACKUP_DIR:-${REPO_DIR}/backups/postgres}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
DATABASES=("identity_db" "diagnosis_db" "ai_inference_db" "notification_db")

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

TIMESTAMP="$(date -u +%Y%m%d_%H%M%S)"
cd "${REPO_DIR}"

echo "[$(date -u +%FT%TZ)] Iniciando respaldo PostgreSQL (${TIMESTAMP})..."

for db in "${DATABASES[@]}"; do
  OUT_FILE="${BACKUP_DIR}/${TIMESTAMP}_${db}.sql.gz"
  docker compose --env-file "${ENV_FILE}" -f docker-compose.yml -f docker-compose.prod.yml \
    exec -T postgres pg_dump -U postgres --no-owner --no-privileges "${db}" \
    | gzip -9 > "${OUT_FILE}"
  chmod 600 "${OUT_FILE}"
  SIZE="$(du -h "${OUT_FILE}" | cut -f1)"
  echo "[$(date -u +%FT%TZ)] Respaldo completado: ${db} (${SIZE})"
done

# Limpiar respaldos anteriores a RETENTION_DAYS días
find "${BACKUP_DIR}" -type f -name '*.sql.gz' -mtime "+${RETENTION_DAYS}" -delete

echo "[$(date -u +%FT%TZ)] Respaldo diario finalizado correctamente (retención: ${RETENTION_DAYS} días)."
