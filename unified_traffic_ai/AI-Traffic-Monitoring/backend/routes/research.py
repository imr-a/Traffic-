from collections import defaultdict
from datetime import datetime
from pathlib import Path
from uuid import uuid4

from flask import Blueprint, current_app, jsonify, request
from werkzeug.utils import secure_filename

from auth import token_required
from config import Config
from database.db import db
from database.models import Camera, Notification, Violation, ViolationAudit
from services.benchmark_service import (
    evaluate_ocr_pairs,
    evaluate_speed_pairs,
    evaluate_tracking_pairs,
    get_benchmark_overview,
    run_live_latency_benchmark,
    save_cloud_gpu_benchmark,
)
from services.forecasting_service import build_traffic_forecast
from services.reliability_service import evaluate_reliability
from services.weather_benchmark_service import run_weather_robustness_test

research_bp = Blueprint('research', __name__)
ALLOWED_IMAGE_EXTENSIONS = {'jpg', 'jpeg', 'png', 'webp'}


def _parse_float(value, default, min_v, max_v):
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return default
    return min(max_v, max(min_v, parsed))


def _parse_int(value, default, min_v, max_v):
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        return default
    return min(max_v, max(min_v, parsed))


# ---------- A. Reliability Engine ----------
@research_bp.route('/reliability', methods=['GET', 'POST'])
@token_required({'Admin', 'Operator', 'Viewer'})
def reliability():
    payload = request.get_json(silent=True) or {}
    min_conf = _parse_float(payload.get('minConfidence', request.args.get('minConfidence', 0.35)), 0.35, 0.05, 0.95)
    min_votes = _parse_int(payload.get('minVotes', request.args.get('minVotes', 1)), 1, 1, 10)
    temperature = _parse_float(payload.get('temperature', request.args.get('temperature', 1.15)), 1.15, 0.25, 5.0)

    violations = Violation.query.order_by(Violation.id.desc()).all()
    audits_by_viol = defaultdict(list)
    for audit in ViolationAudit.query.all():
        audits_by_viol[audit.violation_id].append(audit.detail or '')

    return jsonify(evaluate_reliability(
        violations=violations,
        audits_by_violation=audits_by_viol,
        min_confidence=min_conf,
        min_votes=min_votes,
        temperature=temperature,
    )), 200


# ---------- B. Traffic Forecasting ----------
@research_bp.route('/forecast', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def forecast():
    horizon = _parse_int(request.args.get('horizon', 8), 8, 4, 24)
    violations = Violation.query.all()
    return jsonify(build_traffic_forecast(violations, horizon_hours=horizon)), 200


@research_bp.route('/forecast/push-alerts', methods=['POST'])
@token_required({'Admin', 'Operator'})
def push_forecast_alerts():
    horizon = _parse_int((request.get_json(silent=True) or {}).get('horizon', 8), 8, 4, 24)
    data = build_traffic_forecast(Violation.query.all(), horizon_hours=horizon)
    alerts = data.get('alerts') or []
    created = 0
    now_str = datetime.now().strftime('%I:%M %p')
    for alert in alerts:
        db.session.add(Notification(
            type='system',
            title=f"Forecast {alert['level']}: {alert['label']}",
            message=alert['message'],
            time=now_str,
            severity='Critical' if alert['level'] == 'CRITICAL' else 'High',
            unread=True,
            icon='📈',
        ))
        created += 1
    if created:
        db.session.commit()
    return jsonify({'createdAlerts': created, 'alerts': alerts}), 200


# ---------- C. Weather Robustness ----------
@research_bp.route('/weather-test', methods=['POST'])
@token_required({'Admin', 'Operator'})
def weather_test():
    upload = request.files.get('file')
    if not upload or not upload.filename:
        return jsonify({'error': 'Upload a JPG, PNG, or WebP road image first.'}), 400
    safe_name = secure_filename(upload.filename) or 'road.jpg'
    ext = Path(safe_name).suffix.lower().lstrip('.')
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        return jsonify({'error': 'Unsupported image format. Upload JPG, PNG, or WebP.'}), 400
    conf = _parse_float(request.form.get('confidence', 0.25), 0.25, 0.1, 0.9)

    temp_dir = Path(Config.UPLOAD_FOLDER)
    temp_dir.mkdir(parents=True, exist_ok=True)
    source_path = temp_dir / f'weather_{uuid4().hex}.{ext}'
    try:
        upload.save(source_path)
        result = run_weather_robustness_test(source_path, confidence=conf)
    except (RuntimeError, ValueError) as error:
        return jsonify({'error': str(error)}), 422
    except Exception:
        current_app.logger.exception('Weather robustness test failed for %s', upload.filename)
        return jsonify({'error': 'Weather robustness test failed. Verify the image and YOLOv8n model.'}), 500
    finally:
        source_path.unlink(missing_ok=True)

    return jsonify(result), 200


# ---------- D. Research Benchmark Dashboard ----------
@research_bp.route('/benchmarks', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def benchmarks():
    return jsonify(get_benchmark_overview(Violation.query.all(), Camera.query.all())), 200


@research_bp.route('/benchmarks/run-latency', methods=['POST'])
@token_required({'Admin', 'Operator'})
def run_latency():
    runs = _parse_int((request.get_json(silent=True) or {}).get('runs', 2), 2, 1, 5)
    try:
        return jsonify(run_live_latency_benchmark(runs=runs)), 200
    except Exception:
        current_app.logger.exception('Live latency benchmark failed')
        return jsonify({'error': 'Latency benchmark failed. Verify local model weights.'}), 500


@research_bp.route('/benchmarks/evaluate-ocr', methods=['POST'])
@token_required({'Admin', 'Operator'})
def eval_ocr():
    payload = request.get_json(silent=True) or {}
    try:
        return jsonify(evaluate_ocr_pairs(payload.get('pairs') or [])), 200
    except ValueError as err:
        return jsonify({'error': str(err)}), 400


@research_bp.route('/benchmarks/evaluate-speed', methods=['POST'])
@token_required({'Admin', 'Operator'})
def eval_speed():
    payload = request.get_json(silent=True) or {}
    try:
        return jsonify(evaluate_speed_pairs(payload.get('pairs') or [])), 200
    except ValueError as err:
        return jsonify({'error': str(err)}), 400


@research_bp.route('/benchmarks/evaluate-tracking', methods=['POST'])
@token_required({'Admin', 'Operator'})
def eval_tracking():
    payload = request.get_json(silent=True) or {}
    try:
        return jsonify(evaluate_tracking_pairs(payload.get('rows') or [])), 200
    except ValueError as err:
        return jsonify({'error': str(err)}), 400


@research_bp.route('/benchmarks/cloud-gpu', methods=['POST'])
@token_required({'Admin', 'Operator'})
def record_cloud_gpu():
    payload = request.get_json(silent=True) or {}
    try:
        return jsonify(save_cloud_gpu_benchmark(payload)), 200
    except ValueError as err:
        return jsonify({'error': str(err)}), 400
