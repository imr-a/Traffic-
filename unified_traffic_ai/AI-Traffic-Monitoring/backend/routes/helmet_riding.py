from datetime import datetime
from pathlib import Path
from uuid import uuid4

from flask import Blueprint, current_app, g, jsonify, request
from werkzeug.utils import secure_filename

from auth import token_required
from config import Config
from database.db import db
from database.models import Notification, Violation, ViolationAudit
from services.helmet_riding_service import (
    analyze_helmet_riding_image,
    analyze_helmet_riding_video,
    helmet_riding_status,
)

helmet_riding_bp = Blueprint('helmet_riding', __name__)
ALLOWED_IMAGE_EXTENSIONS = {'jpg', 'jpeg', 'png', 'webp'}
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


@helmet_riding_bp.route('/status', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def status():
    return jsonify(helmet_riding_status()), 200


@helmet_riding_bp.route('/analyze', methods=['POST'])
@token_required({'Admin', 'Operator'})
def analyze():
    """Run Helmet & Triple Riding detection using unified_traffic.pt on an uploaded image or video."""
    upload = request.files.get('file')
    if not upload or not upload.filename:
        return jsonify({'error': 'Upload a traffic image or video file first.'}), 400

    safe_name = secure_filename(upload.filename) or 'traffic_media'
    extension = Path(safe_name).suffix.lower().lstrip('.')
    is_image = extension in ALLOWED_IMAGE_EXTENSIONS
    is_video = extension in ALLOWED_VIDEO_EXTENSIONS
    if not is_image and not is_video:
        return jsonify({'error': 'Unsupported file type. Upload JPG, PNG, WebP, MP4, AVI, MOV, MKV, FLV, WMV, or WebM.'}), 400

    confidence = _parse_float(request.form.get('confidence'), 0.2, 0.1, 0.95)
    enable_helmet = _parse_bool(request.form.get('enableHelmet'), True)
    enable_triple = _parse_bool(request.form.get('enableTriple'), True)
    export_video = _parse_bool(request.form.get('exportVideo'), True)
    save_to_ledger = _parse_bool(request.form.get('saveToLedger'), True)
    custom_location = (request.form.get('location') or '').strip()
    location_label = custom_location or f'Helmet & Riding · {safe_name}'

    if not (enable_helmet or enable_triple):
        return jsonify({'error': 'Enable Helmet detection, Triple Riding detection, or both.'}), 400

    temp_dir = Path(Config.UPLOAD_FOLDER)
    temp_dir.mkdir(parents=True, exist_ok=True)
    source_path = temp_dir / f'hr_src_{uuid4().hex}.{extension}'
    try:
        upload.save(source_path)
        if is_video:
            result = analyze_helmet_riding_video(
                video_path=source_path,
                confidence=confidence,
                enable_helmet=enable_helmet,
                enable_triple=enable_triple,
                export_video=export_video,
            )
        else:
            result = analyze_helmet_riding_image(
                image_path=source_path,
                confidence=confidence,
                enable_helmet=enable_helmet,
                enable_triple=enable_triple,
            )
    except (RuntimeError, ValueError) as error:
        return jsonify({'error': str(error)}), 422
    except Exception:
        current_app.logger.exception('Helmet & triple riding analysis failed for %s', upload.filename)
        return jsonify({'error': 'Helmet & triple riding analysis failed. Verify the media file and unified_traffic.pt model.'}), 500
    finally:
        source_path.unlink(missing_ok=True)

    saved_count = 0
    if save_to_ledger and result.get('violations'):
        now = datetime.now()
        timestamp_str = now.strftime('%Y-%m-%d %H:%M:%S')
        date_str = now.strftime('%Y-%m-%d')
        time_str = now.strftime('%I:%M %p')
        actor_id = g.current_user.get('user_id')

        for item in result['violations']:
            v_type = item['type']
            is_helmet = v_type == 'Helmet Violation'
            notif_type = 'helmet' if is_helmet else 'triple'
            icon = '🪖' if is_helmet else '🏍️'
            vehicle_label = item.get('vehicleLabel') or f"Rider #{item.get('trackId', 1)}"

            violation = Violation(
                timestamp=timestamp_str,
                date=date_str,
                vehicle=vehicle_label,
                type=v_type,
                location=location_label,
                speed='N/A',
                image=icon,
                severity=item.get('severity', 'High'),
                evidence_path=item.get('evidencePath'),
                plate_confidence=item.get('confidence'),
                plate_verified=False,
                plate_source='unified-traffic-pt',
            )
            db.session.add(violation)
            db.session.flush()
            db.session.add(ViolationAudit(
                violation_id=violation.id,
                actor_user_id=actor_id,
                action='Detected via unified_traffic.pt',
                detail=f"{item.get('detail', v_type)} Source: {safe_name}.",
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
