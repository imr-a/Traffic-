#!/usr/bin/env bash
set -euo pipefail

# Optional: download gitignored model weights into expected paths on startup.
# Set these URLs in Railway Variables (e.g., GitHub Releases / Hugging Face / R2).
download_if_missing() {
  local target="$1"
  local url="${2:-}"
  if [ -n "$url" ] && [ ! -s "$target" ]; then
    echo "[startup] Downloading $target ..."
    mkdir -p "$(dirname "$target")"
    curl -fsSL "$url" -o "$target"
    echo "[startup] Downloaded $target ($(du -h "$target" | cut -f1))"
  fi
}

# Ensure persistent storage folders exist (supports Railway Volume at /data)
mkdir -p \
  "${UPLOAD_FOLDER:-uploads}" \
  "${VIOLATION_FOLDER:-violations}/images" \
  "${VIOLATION_FOLDER:-violations}/videos" \
  "${VIOLATION_FOLDER:-violations}/json" \
  "${VIOLATION_FOLDER:-violations}/csv" \
  "${REPORT_FOLDER:-reports}" \
  models/ocr/trocr_plate \
  instance

download_if_missing "yolov8n.pt" "${MODEL_YOLOV8N_URL:-}"
download_if_missing "models/unified_traffic.pt" "${MODEL_UNIFIED_URL:-}"
download_if_missing "models/license_plate_detector.pt" "${MODEL_PLATE_URL:-}"
download_if_missing "models/ocr/trocr_plate/model.safetensors" "${MODEL_TROCR_URL:-}"

# Ensure database schema and idempotent default seed exist in production
echo "[startup] Ensuring database schema and default seed..."
python -c "
from app import (
    create_app,
    db,
    ensure_case_columns,
    ensure_camera_diagnostic_columns,
    ensure_setting_columns,
    ensure_violation_plate_columns,
    seed_database,
)
app = create_app()
with app.app_context():
    db.create_all()
    ensure_case_columns()
    ensure_camera_diagnostic_columns()
    ensure_setting_columns()
    ensure_violation_plate_columns()
    seed_database()
print('[startup] Database ready.')
"

PORT="${PORT:-5001}"
echo "[startup] Starting Gunicorn on 0.0.0.0:${PORT} ..."
# Single worker avoids duplicating PyTorch/YOLO/EasyOCR memory across processes.
exec gunicorn "app:create_app()" \
  --bind "0.0.0.0:${PORT}" \
  --workers "${GUNICORN_WORKERS:-1}" \
  --threads "${GUNICORN_THREADS:-4}" \
  --timeout "${GUNICORN_TIMEOUT:-300}" \
  --access-logfile - \
  --error-logfile -
