from datetime import datetime
from pathlib import Path
from uuid import uuid4

from flask import Blueprint, current_app, jsonify, request
from werkzeug.utils import secure_filename

from auth import token_required
from config import Config
from database.db import db
from database.models import Camera, Notification, Violation
from services.signal_service import (
    LANE_ORDER,
    compute_adaptive_timing,
    detect_emergency_vehicles,
)

signal_bp = Blueprint('signal', __name__)
ALLOWED_IMAGE_EXTENSIONS = {'jpg', 'jpeg', 'png', 'webp'}
ALLOWED_VIDEO_EXTENSIONS = {'mp4', 'avi', 'mov', 'mkv', 'flv', 'wmv', 'webm'}


@signal_bp.route('/status', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def status():
    """Return initial adaptive timing seeded from real cameras/violations in SQLite."""
    cameras = Camera.query.order_by(Camera.id.asc()).all()
    violations = Violation.query.all()
    lane_counts = {lane: 0 for lane in LANE_ORDER}

    for idx, viol in enumerate(violations):
        loc = (viol.location or '').lower()
        if 'north' in loc:
            lane_counts['North'] += 1
        elif 'south' in loc:
            lane_counts['South'] += 1
        elif 'east' in loc or 'market' in loc:
            lane_counts['East'] += 1
        elif 'west' in loc or 'highway' in loc:
            lane_counts['West'] += 1
        else:
            lane_counts[LANE_ORDER[idx % len(LANE_ORDER)]] += 1

    # Ensure sensible minimum visible queues only from real cameras if DB has few violations
    result = compute_adaptive_timing(lane_counts)
    result['source'] = 'database-live'
    result['onlineCameras'] = sum(1 for c in cameras if str(c.status).lower() == 'online')
    result['totalCameras'] = len(cameras)
    return jsonify(result), 200


@signal_bp.route('/simulate', methods=['POST'])
@token_required({'Admin', 'Operator', 'Viewer'})
def simulate():
    """Run density-based adaptive signal timing & optional ambulance green-corridor preemption."""
    payload = request.get_json() or {}
    lane_counts = payload.get('laneCounts') or {}
    emergency_lane = payload.get('emergencyLane') or None
    base_cycle = payload.get('baseCycleSec', 120)
    min_green = payload.get('minGreenSec', 12)
    max_green = payload.get('maxGreenSec', 60)

    result = compute_adaptive_timing(
        lane_counts=lane_counts,
        base_cycle_sec=base_cycle,
        min_green_sec=min_green,
        max_green_sec=max_green,
        emergency_lane=emergency_lane,
    )

    if payload.get('logAlert') and emergency_lane in LANE_ORDER:
        now = datetime.now()
        db.session.add(Notification(
            type='ambulance',
            title=f'Green Corridor Activated: {emergency_lane} Lane',
            message=f'Emergency ambulance priority preempted {emergency_lane} signal phase for rapid clearance.',
            time=now.strftime('%I:%M %p'),
            severity='Critical',
            unread=True,
            icon='🚑',
        ))
        db.session.commit()

    return jsonify(result), 200


@signal_bp.route('/detect-ambulance', methods=['POST'])
@token_required({'Admin', 'Operator'})
def detect_ambulance():
    """Analyze an uploaded image or video for emergency/ambulance priority cues."""
    upload = request.files.get('file')
    if not upload or not upload.filename:
        return jsonify({'error': 'Upload a traffic image or video file first.'}), 400
    safe_name = secure_filename(upload.filename) or 'media'
    ext = Path(safe_name).suffix.lower().lstrip('.')
    is_image = ext in ALLOWED_IMAGE_EXTENSIONS
    is_video = ext in ALLOWED_VIDEO_EXTENSIONS
    if not is_image and not is_video:
        return jsonify({'error': 'Unsupported file type. Upload JPG, PNG, WebP, MP4, AVI, MOV, MKV, or WebM.'}), 400

    try:
        threshold = float(request.form.get('threshold', 0.45))
    except (TypeError, ValueError):
        threshold = 0.45
    threshold = min(0.95, max(0.2, threshold))

    temp_dir = Path(Config.UPLOAD_FOLDER)
    temp_dir.mkdir(parents=True, exist_ok=True)
    source_path = temp_dir / f'amb_{uuid4().hex}.{ext}'
    try:
        upload.save(source_path)
        result = detect_emergency_vehicles(source_path, is_video=is_video, threshold=threshold)
    except (RuntimeError, ValueError) as error:
        return jsonify({'error': str(error)}), 422
    except Exception:
        current_app.logger.exception('Ambulance detection failed for %s', upload.filename)
        return jsonify({'error': 'Emergency vehicle scan failed. Verify the media and local YOLOv8n model.'}), 500
    finally:
        source_path.unlink(missing_ok=True)

    lane = (request.form.get('lane') or 'North').strip()
    if lane not in LANE_ORDER:
        lane = 'North'
    result['lane'] = lane

    if result.get('emergencyDetected') and str(request.form.get('createAlert', 'true')).lower() not in {'0', 'false', 'no'}:
        db.session.add(Notification(
            type='ambulance',
            title=f'Emergency Vehicle Detected ({lane} Lane)',
            message=f'CV emergency assist flagged a candidate at {round(result["peakScore"] * 100)}% cue score in {safe_name}.',
            time=datetime.now().strftime('%I:%M %p'),
            severity='Critical',
            unread=True,
            icon='🚑',
        ))
        db.session.commit()

    return jsonify(result), 200
