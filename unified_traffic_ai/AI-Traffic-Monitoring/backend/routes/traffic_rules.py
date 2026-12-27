from datetime import datetime
from pathlib import Path
from uuid import uuid4

from flask import Blueprint, current_app, g, jsonify, request
from werkzeug.utils import secure_filename

from auth import token_required
from config import Config
from database.db import db
from database.models import Notification, Violation, ViolationAudit
from services.traffic_rules_service import analyze_traffic_rules_video, rules_status

traffic_rules_bp = Blueprint('traffic_rules', __name__)
ALLOWED_VIDEO_EXTENSIONS = {'mp4', 'avi', 'mov', 'mkv', 'flv', 'wmv', 'webm'}


def _parse_bool(value, default=True):
    if value is None:
        return default
    return str(value).strip().lower() not in {'0', 'false', 'no', 'off'}


def _parse_float(value, default, min_value, max_value):
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return default
    return min(max_value, max(min_value, parsed))


@traffic_rules_bp.route('/status', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def status():
    return jsonify(rules_status()), 200


@traffic_rules_bp.route('/analyze', methods=['POST'])
@token_required({'Admin', 'Operator'})
def analyze():
    """Run Speed Estimation, Wrong-Way Detection, and Red-Light Violation analysis on an uploaded video."""
    upload = request.files.get('file')
    if not upload or not upload.filename:
        return jsonify({'error': 'Upload a traffic video file first.'}), 400

    safe_name = secure_filename(upload.filename) or 'traffic_video.mp4'
    extension = Path(safe_name).suffix.lower().lstrip('.')
    if extension not in ALLOWED_VIDEO_EXTENSIONS:
        return jsonify({'error': 'Unsupported video format. Upload MP4, AVI, MOV, MKV, FLV, WMV, or WebM.'}), 400

    speed_limit = _parse_float(request.form.get('speedLimit'), 40.0, 5.0, 200.0)
    pixels_per_meter = _parse_float(request.form.get('pixelsPerMeter'), 12.0, 1.0, 200.0)
    expected_direction = (request.form.get('expectedDirection') or 'DOWN').strip().upper()
    signal_state = (request.form.get('signalState') or 'RED').strip().upper()
    stop_line_ratio = _parse_float(request.form.get('stopLineRatio'), 0.62, 0.15, 0.90)
    enable_speed = _parse_bool(request.form.get('enableSpeed'), True)
    enable_wrong_way = _parse_bool(request.form.get('enableWrongWay'), True)
    enable_red_light = _parse_bool(request.form.get('enableRedLight'), True)
    export_video = _parse_bool(request.form.get('exportVideo'), True)
    save_to_ledger = _parse_bool(request.form.get('saveToLedger'), True)
    custom_location = (request.form.get('location') or '').strip()
    location_label = custom_location or f'Traffic Rules · {safe_name}'

    if not (enable_speed or enable_wrong_way or enable_red_light):
        return jsonify({'error': 'Enable at least one enforcement rule (Speed, Wrong-Way, or Red-Light).'}), 400

    temp_dir = Path(Config.UPLOAD_FOLDER)
    temp_dir.mkdir(parents=True, exist_ok=True)
    source_path = temp_dir / f'rules_src_{uuid4().hex}.{extension}'
    try:
        upload.save(source_path)
        result = analyze_traffic_rules_video(
            video_path=source_path,
            speed_limit_kmh=speed_limit,
            pixels_per_meter=pixels_per_meter,
            expected_direction=expected_direction,
            signal_state=signal_state,
            stop_line_ratio=stop_line_ratio,
            enable_speed=enable_speed,
            enable_wrong_way=enable_wrong_way,
            enable_red_light=enable_red_light,
            export_video=export_video,
        )
    except (RuntimeError, ValueError) as error:
        return jsonify({'error': str(error)}), 422
    except Exception:
        current_app.logger.exception('Traffic rules analysis failed for %s', upload.filename)
        return jsonify({'error': 'Traffic rules analysis failed. Verify the video and local YOLOv8n model.'}), 500
    finally:
        source_path.unlink(missing_ok=True)

    saved_count = 0
    if save_to_ledger and result.get('violations'):
        now = datetime.now()
        timestamp_str = now.strftime('%Y-%m-%d %H:%M:%S')
        date_str = now.strftime('%Y-%m-%d')
        time_str = now.strftime('%I:%M %p')
        actor_id = g.current_user.get('user_id')

        type_meta = {
            'Speed Violation': ('speed', '⚡'),
            'Wrong Way': ('wrong_way', '↩'),
            'Red Light Violation': ('red_light', '🚦'),
        }

        for item in result['violations']:
            v_type = item['type']
            notif_type, icon = type_meta.get(v_type, ('system', '⚠️'))
            vehicle_label = f"{item['vehicleClass']} #{item['trackId']}"
            violation = Violation(
                timestamp=timestamp_str,
                date=date_str,
                vehicle=vehicle_label,
                type=v_type,
                location=location_label,
                speed=item.get('speedText', 'N/A'),
                image=icon,
                severity=item.get('severity', 'High'),
                evidence_path=item.get('evidencePath'),
                plate_confidence=item.get('confidence'),
                plate_verified=False,
                plate_source='traffic-rules-ai',
            )
            db.session.add(violation)
            db.session.flush()
            db.session.add(ViolationAudit(
                violation_id=violation.id,
                actor_user_id=actor_id,
                action=f'Detected via Traffic Rules AI',
                detail=f"{item.get('detail', v_type)} Source: {safe_name} at {item.get('timestampSeconds', 0)}s.",
            ))
            db.session.add(Notification(
                type=notif_type,
                title=f'{v_type}: {vehicle_label}',
                message=f"{item.get('detail', v_type)} Location: {location_label}.",
                time=time_str,
                severity=item.get('severity', 'High'),
                unread=True,
                icon=icon,
            ))
            item['violationId'] = violation.id
            saved_count += 1
        db.session.commit()

    result['savedToLedgerCount'] = saved_count
    result['location'] = location_label
    return jsonify(result), 200
