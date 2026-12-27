from datetime import datetime
from pathlib import Path
from uuid import uuid4

from flask import Blueprint, current_app, jsonify, request, g
from werkzeug.utils import secure_filename

from auth import token_required
from database.db import db
from database.models import Notification, Violation, ViolationAudit
from config import Config
from services.anpr_service import (
    plate_status,
    read_plate_from_image,
    read_plates_from_video,
    scan_all_plates_from_image,
    scan_all_plates_from_video,
    validate_plate,
)

anpr_bp = Blueprint('anpr', __name__)
ALLOWED_IMAGE_EXTENSIONS = {'jpg', 'jpeg', 'png', 'webp'}
ALLOWED_VIDEO_EXTENSIONS = {'mp4', 'avi', 'mov', 'mkv', 'flv', 'wmv', 'webm'}


def save_plate_draft(violation, candidate, source):
    if not candidate.get('found'):
        return
    violation.plate_crop_path = candidate['cropPath']
    violation.plate_confidence = candidate['confidence']
    violation.plate_verified = False
    violation.plate_source = 'research-ocr'
    if candidate.get('plate'):
        violation.license_plate = candidate['plate']
    detail = f"OCR candidate: {candidate.get('plate') or candidate['rawText']}; operator verification required"
    if source == 'video':
        detail += f"; scanned {candidate['framesScanned']} frames, {candidate['votes']} matching reads"
    db.session.add(ViolationAudit(
        violation_id=violation.id,
        actor_user_id=g.current_user.get('user_id'),
        action='Plate OCR draft created',
        detail=detail,
    ))
    db.session.commit()
    candidate['violation'] = violation.to_dict()


@anpr_bp.route('/status', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def status():
    return jsonify(plate_status()), 200


@anpr_bp.route('/violations/<int:violation_id>/plate', methods=['PUT'])
@token_required({'Admin', 'Operator'})
def update_plate(violation_id):
    violation = db.session.get(Violation, violation_id)
    if not violation:
        return jsonify({'error': 'Violation record not found'}), 404
    payload = request.get_json() or {}
    plate, valid_format = validate_plate(payload.get('licensePlate', ''))
    confidence = payload.get('confidence')
    if not plate:
        return jsonify({'error': 'A plate value is required'}), 400
    if confidence is not None:
        try:
            confidence = min(1.0, max(0.0, float(confidence)))
        except (TypeError, ValueError):
            return jsonify({'error': 'Confidence must be a value between 0 and 1'}), 400
    violation.license_plate = plate
    violation.plate_confidence = confidence
    violation.plate_verified = bool(payload.get('verified'))
    violation.plate_source = 'operator-verified' if violation.plate_verified else 'operator-entry'
    db.session.add(ViolationAudit(
        violation_id=violation.id,
        actor_user_id=g.current_user.get('user_id'),
        action='Plate updated',
        detail=f"Plate {plate}; Indian format {'valid' if valid_format else 'needs review'}; {'verified' if violation.plate_verified else 'unverified'}"
    ))
    db.session.commit()
    return jsonify({'violation': violation.to_dict(), 'validFormat': valid_format}), 200


@anpr_bp.route('/violations/<int:violation_id>/read-image', methods=['POST'])
@token_required({'Admin', 'Operator'})
def read_image(violation_id):
    """Create an unverified plate-reading draft from uploaded evidence."""
    violation = db.session.get(Violation, violation_id)
    if not violation:
        return jsonify({'error': 'Violation record not found'}), 404
    upload = request.files.get('file')
    if not upload or not upload.filename:
        return jsonify({'error': 'Choose a JPG or PNG evidence image first.'}), 400
    extension = Path(secure_filename(upload.filename)).suffix.lower().lstrip('.')
    if extension not in ALLOWED_IMAGE_EXTENSIONS:
        return jsonify({'error': 'Only JPG and PNG evidence images can be read.'}), 400

    image_dir = Path(Config.VIOLATION_FOLDER) / 'images'
    image_dir.mkdir(parents=True, exist_ok=True)
    source_path = image_dir / f'anpr_source_{uuid4().hex}.{extension}'
    upload.save(source_path)
    try:
        candidate = read_plate_from_image(source_path)
    except (RuntimeError, ValueError) as error:
        return jsonify({'error': str(error)}), 422
    except Exception:
        current_app.logger.exception('Image plate OCR failed for violation %s', violation_id)
        return jsonify({'error': 'Plate OCR could not complete. Verify the local ANPR model files.'}), 500

    save_plate_draft(violation, candidate, 'image')
    return jsonify(candidate), 200


@anpr_bp.route('/violations/<int:violation_id>/read-video', methods=['POST'])
@token_required({'Admin', 'Operator'})
def read_video(violation_id):
    """Create an unverified plate-reading draft from sampled video frames."""
    violation = db.session.get(Violation, violation_id)
    if not violation:
        return jsonify({'error': 'Violation record not found'}), 404
    upload = request.files.get('file')
    if not upload or not upload.filename:
        return jsonify({'error': 'Choose an MP4, AVI, MOV, MKV, FLV, WMV, or WebM video first.'}), 400
    extension = Path(secure_filename(upload.filename)).suffix.lower().lstrip('.')
    if extension not in ALLOWED_VIDEO_EXTENSIONS:
        return jsonify({'error': 'Unsupported video type. Choose MP4, AVI, MOV, MKV, FLV, WMV, or WebM.'}), 400

    video_dir = Path(Config.UPLOAD_FOLDER)
    video_dir.mkdir(parents=True, exist_ok=True)
    source_path = video_dir / f'anpr_source_{uuid4().hex}.{extension}'
    try:
        upload.save(source_path)
        candidate = read_plates_from_video(source_path)
    except (RuntimeError, ValueError) as error:
        return jsonify({'error': str(error)}), 422
    except Exception:
        current_app.logger.exception('Video plate OCR failed for violation %s', violation_id)
        return jsonify({'error': 'Video plate OCR could not complete. Verify the video and local ANPR model files.'}), 500
    finally:
        source_path.unlink(missing_ok=True)

    save_plate_draft(violation, candidate, 'video')
    return jsonify(candidate), 200


@anpr_bp.route('/scan', methods=['POST'])
@token_required({'Admin', 'Operator'})
def scan_media():
    """Standalone number-plate scanner for any uploaded video or image."""
    upload = request.files.get('file')
    if not upload or not upload.filename:
        return jsonify({'error': 'Upload a video or image file first.'}), 400
    extension = Path(secure_filename(upload.filename)).suffix.lower().lstrip('.')
    is_video = extension in ALLOWED_VIDEO_EXTENSIONS
    is_image = extension in ALLOWED_IMAGE_EXTENSIONS
    if not is_video and not is_image:
        return jsonify({'error': 'Unsupported file type. Upload MP4, AVI, MOV, MKV, FLV, WMV, WebM, JPG, PNG, or WebP.'}), 400

    temp_dir = Path(Config.UPLOAD_FOLDER)
    temp_dir.mkdir(parents=True, exist_ok=True)
    source_path = temp_dir / f'anpr_scan_{uuid4().hex}.{extension}'
    try:
        upload.save(source_path)
        result = scan_all_plates_from_video(source_path) if is_video else scan_all_plates_from_image(source_path)
    except (RuntimeError, ValueError) as error:
        return jsonify({'error': str(error)}), 422
    except Exception:
        current_app.logger.exception('Standalone plate scan failed for %s', upload.filename)
        return jsonify({'error': 'Plate detection could not complete. Verify the file and local ANPR models.'}), 500
    finally:
        source_path.unlink(missing_ok=True)

    save_to_ledger = str(request.form.get('saveToLedger', 'true')).lower() not in {'0', 'false', 'no'}
    custom_location = (request.form.get('location') or '').strip()
    source_name = secure_filename(upload.filename) or 'uploaded_media'
    location_label = custom_location or f'ANPR Scan · {source_name}'

    saved_count = 0
    if save_to_ledger and result.get('plates'):
        now = datetime.now()
        timestamp_str = now.strftime('%Y-%m-%d %H:%M:%S')
        date_str = now.strftime('%Y-%m-%d')
        time_str = now.strftime('%I:%M %p')
        actor_id = g.current_user.get('user_id')

        for item in result['plates']:
            plate_text = item['plate']
            valid_fmt = bool(item.get('validFormat'))
            violation = Violation(
                timestamp=timestamp_str,
                date=date_str,
                vehicle=plate_text,
                type='Plate Detection',
                location=location_label,
                speed='N/A',
                image='🚘',
                severity='High' if valid_fmt else 'Medium',
                evidence_path=item.get('evidencePath'),
                license_plate=plate_text,
                plate_confidence=item.get('confidence'),
                plate_crop_path=item.get('cropPath'),
                plate_verified=False,
                plate_source='anpr-scan',
            )
            db.session.add(violation)
            db.session.flush()
            db.session.add(ViolationAudit(
                violation_id=violation.id,
                actor_user_id=actor_id,
                action='Detected via ANPR scan',
                detail=(
                    f"Plate {plate_text} ({'Indian format valid' if valid_fmt else 'needs review'}) "
                    f"from {source_name}; confidence {round(float(item.get('confidence') or 0) * 100)}%; "
                    f"{item.get('votes', 1)} read(s) at {item.get('timestampSeconds', 0)}s"
                ),
            ))
            db.session.add(Notification(
                type='plate',
                title=f'Plate Detected: {plate_text}',
                message=f'Detected {plate_text} at {location_label} ({round(float(item.get("confidence") or 0) * 100)}% confidence).',
                time=time_str,
                severity='High' if valid_fmt else 'Medium',
                unread=True,
                icon='🚘',
            ))
            item['violationId'] = violation.id
            saved_count += 1
        db.session.commit()

    result['savedToLedgerCount'] = saved_count
    result['location'] = location_label
    return jsonify(result), 200
