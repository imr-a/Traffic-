from datetime import datetime, timedelta
from pathlib import Path
from uuid import uuid4

from flask import Blueprint, current_app, g, jsonify, request
from werkzeug.utils import secure_filename

from auth import token_required
from config import Config
from database.db import db
from database.models import Log, PrivacyPolicy, User, Violation, ViolationAudit, ViolationCase
from services.privacy_service import compute_storage_footprint, redact_image

privacy_bp = Blueprint('privacy', __name__)
ALLOWED_IMAGE_EXTENSIONS = {'jpg', 'jpeg', 'png', 'webp'}


def _get_or_create_policy() -> PrivacyPolicy:
    policy = PrivacyPolicy.query.first()
    if policy is None:
        policy = PrivacyPolicy(
            blur_faces=True,
            blur_plates=False,
            auto_anonymize=True,
            retention_days=90,
        )
        db.session.add(policy)
        db.session.commit()
    return policy


def _parse_violation_date(value: str | None):
    if not value:
        return None
    for fmt in ('%Y-%m-%d', '%Y-%m-%d %H:%M:%S'):
        try:
            return datetime.strptime(str(value).strip()[:len(fmt)], fmt)
        except ValueError:
            continue
    return None


@privacy_bp.route('/overview', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def overview():
    policy = _get_or_create_policy()
    cutoff = datetime.now() - timedelta(days=int(policy.retention_days or 90))
    violations = Violation.query.all()
    expired_count = 0
    for v in violations:
        dt = _parse_violation_date(v.date or v.timestamp)
        if dt and dt < cutoff:
            expired_count += 1

    return jsonify({
        'policy': policy.to_dict(),
        'storage': compute_storage_footprint(),
        'records': {
            'totalViolations': len(violations),
            'expiredViolations': expired_count,
            'totalAuditEntries': ViolationAudit.query.count(),
            'totalSystemLogs': Log.query.count(),
            'retentionCutoffDate': cutoff.strftime('%Y-%m-%d'),
        },
    }), 200


@privacy_bp.route('/policy', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def get_policy():
    return jsonify(_get_or_create_policy().to_dict()), 200


@privacy_bp.route('/policy', methods=['PUT'])
@token_required({'Admin'})
def update_policy():
    policy = _get_or_create_policy()
    payload = request.get_json() or {}
    if 'blurFaces' in payload:
        policy.blur_faces = bool(payload['blurFaces'])
    if 'blurPlates' in payload:
        policy.blur_plates = bool(payload['blurPlates'])
    if 'autoAnonymize' in payload:
        policy.auto_anonymize = bool(payload['autoAnonymize'])
    if 'retentionDays' in payload:
        try:
            days = int(payload['retentionDays'])
            policy.retention_days = max(7, min(730, days))
        except (TypeError, ValueError):
            return jsonify({'error': 'retentionDays must be between 7 and 730.'}), 400
    actor_id = g.current_user.get('user_id')
    policy.updated_by_user_id = actor_id
    db.session.add(Log(
        level='INFO',
        message=(
            f"Privacy policy updated: blurFaces={policy.blur_faces}, "
            f"blurPlates={policy.blur_plates}, retentionDays={policy.retention_days}"
        ),
        user_id=actor_id,
    ))
    db.session.commit()
    return jsonify(policy.to_dict()), 200


@privacy_bp.route('/redact', methods=['POST'])
@token_required({'Admin', 'Operator'})
def redact():
    """Apply real face & license-plate Gaussian blur redaction to an uploaded image."""
    upload = request.files.get('file')
    if not upload or not upload.filename:
        return jsonify({'error': 'Upload a JPG, PNG, or WebP image first.'}), 400
    safe_name = secure_filename(upload.filename) or 'image.jpg'
    ext = Path(safe_name).suffix.lower().lstrip('.')
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        return jsonify({'error': 'Unsupported image format. Upload JPG, PNG, or WebP.'}), 400

    blur_faces = str(request.form.get('blurFaces', 'true')).lower() not in {'0', 'false', 'no'}
    blur_plates = str(request.form.get('blurPlates', 'true')).lower() not in {'0', 'false', 'no'}
    try:
        strength = int(request.form.get('blurStrength', 51))
    except (TypeError, ValueError):
        strength = 51

    temp_dir = Path(Config.UPLOAD_FOLDER)
    temp_dir.mkdir(parents=True, exist_ok=True)
    source_path = temp_dir / f'redact_{uuid4().hex}.{ext}'
    try:
        upload.save(source_path)
        result = redact_image(source_path, blur_faces=blur_faces, blur_plates=blur_plates, strength=strength)
    except (RuntimeError, ValueError) as error:
        return jsonify({'error': str(error)}), 422
    except Exception:
        current_app.logger.exception('Privacy redaction failed for %s', upload.filename)
        return jsonify({'error': 'Image redaction failed. Verify the uploaded image and local models.'}), 500
    finally:
        source_path.unlink(missing_ok=True)

    db.session.add(Log(
        level='INFO',
        message=f"Privacy redaction processed {safe_name}: {result['facesBlurred']} face(s), {result['platesBlurred']} plate(s) blurred.",
        user_id=g.current_user.get('user_id'),
    ))
    db.session.commit()
    return jsonify(result), 200


@privacy_bp.route('/purge-expired', methods=['POST'])
@token_required({'Admin'})
def purge_expired():
    """Delete Violation & related audit records older than the configured retentionDays."""
    policy = _get_or_create_policy()
    cutoff = datetime.now() - timedelta(days=int(policy.retention_days or 90))
    all_violations = Violation.query.all()
    purged_ids = []
    for v in all_violations:
        dt = _parse_violation_date(v.date or v.timestamp)
        if dt and dt < cutoff:
            purged_ids.append(v.id)
            ViolationAudit.query.filter_by(violation_id=v.id).delete()
            ViolationCase.query.filter_by(violation_id=v.id).delete()
            db.session.delete(v)

    db.session.add(Log(
        level='WARNING' if purged_ids else 'INFO',
        message=f"Retention cleanup executed (cutoff {cutoff.strftime('%Y-%m-%d')}): {len(purged_ids)} expired record(s) removed.",
        user_id=g.current_user.get('user_id'),
    ))
    db.session.commit()
    return jsonify({
        'purgedCount': len(purged_ids),
        'cutoffDate': cutoff.strftime('%Y-%m-%d'),
    }), 200


@privacy_bp.route('/audit', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def unified_audit():
    """Return real combined ViolationAudit and system Log entries sorted newest first."""
    users = {u.id: u.name for u in User.query.all()}
    audits = ViolationAudit.query.order_by(ViolationAudit.id.desc()).limit(100).all()
    logs = Log.query.order_by(Log.id.desc()).limit(60).all()

    events = []
    for a in audits:
        events.append({
            'id': f'va-{a.id}',
            'category': 'Violation Audit',
            'level': 'INFO',
            'action': a.action,
            'detail': a.detail or '',
            'actor': users.get(a.actor_user_id, 'System'),
            'violationId': a.violation_id,
            'timestamp': a.created_at.isoformat() if a.created_at else None,
        })
    for log in logs:
        events.append({
            'id': f'lg-{log.id}',
            'category': 'System Log',
            'level': log.level or 'INFO',
            'action': 'System Event',
            'detail': log.message,
            'actor': users.get(log.user_id, 'System'),
            'violationId': None,
            'timestamp': log.timestamp.isoformat() if log.timestamp else None,
        })

    events.sort(key=lambda item: item['timestamp'] or '', reverse=True)
    return jsonify({'events': events[:150]}), 200
