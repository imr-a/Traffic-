from flask import Blueprint, jsonify, request

from database.db import db
from database.models import Setting
from auth import token_required

settings_bp = Blueprint('settings', __name__)

DEFAULT_SETTINGS = {
    'theme': 'light',
    'language': 'en',
    'ai_confidence': 0.5,
    'notify_email': True,
    'notify_sms': False,
    'notify_in_app': True,
    'critical_only_alerts': False,
}


def get_or_create_settings():
    setting = Setting.query.order_by(Setting.id.asc()).first()
    if setting is None:
        setting = Setting(**DEFAULT_SETTINGS)
        db.session.add(setting)
        db.session.commit()
    return setting


@settings_bp.route('', methods=['GET'])
@settings_bp.route('/', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def get_settings():
    try:
        return jsonify(get_or_create_settings().to_dict()), 200
    except Exception as error:
        return jsonify({'error': f'Failed to retrieve settings: {error}'}), 500


@settings_bp.route('', methods=['PUT'])
@settings_bp.route('/', methods=['PUT'])
@token_required({'Admin'})
def update_settings():
    data = request.get_json() or {}
    setting = None

    try:
        setting = get_or_create_settings()
        if 'theme' in data and data['theme'] in {'light', 'dark'}:
            setting.theme = data['theme']
        if 'language' in data and isinstance(data['language'], str):
            setting.language = data['language']
        if 'aiConfidence' in data:
            setting.ai_confidence = min(1.0, max(0.0, float(data['aiConfidence'])))
        if 'notifyEmail' in data:
            setting.notify_email = bool(data['notifyEmail'])
        if 'notifySms' in data:
            setting.notify_sms = bool(data['notifySms'])
        if 'notifyInApp' in data:
            setting.notify_in_app = bool(data['notifyInApp'])
        if 'criticalOnlyAlerts' in data:
            setting.critical_only_alerts = bool(data['criticalOnlyAlerts'])

        db.session.commit()
        return jsonify(setting.to_dict()), 200
    except (TypeError, ValueError) as error:
        db.session.rollback()
        return jsonify({'error': f'Invalid settings value: {error}'}), 400
    except Exception as error:
        db.session.rollback()
        return jsonify({'error': f'Failed to update settings: {error}'}), 500
