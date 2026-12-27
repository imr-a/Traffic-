from flask import Blueprint, request, jsonify
from database.models import Notification
from database.db import db
from auth import token_required

notifications_bp = Blueprint('notifications', __name__)

@notifications_bp.route('', methods=['GET'])
@notifications_bp.route('/', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def get_notifications():
    unread_only = request.args.get('unread', 'false').lower() == 'true'
    alert_type = request.args.get('type', 'all')

    try:
        query = Notification.query
        
        if unread_only:
            query = query.filter_by(unread=True)
            
        if alert_type != 'all':
            query = query.filter_by(type=alert_type)

        notifications = query.order_by(Notification.id.desc()).all()
        return jsonify([n.to_dict() for n in notifications]), 200
    except Exception as e:
        return jsonify({'error': f'Failed to retrieve notifications: {e}'}), 500

@notifications_bp.route('/<int:notif_id>/read', methods=['POST'])
@token_required({'Admin', 'Operator'})
def mark_as_read(notif_id):
    try:
        notification = Notification.query.get(notif_id)
        if not notification:
            return jsonify({'error': 'Notification not found'}), 404
            
        notification.unread = False
        db.session.commit()
        return jsonify({'message': 'Notification marked as read', 'notification': notification.to_dict()}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': f'Failed to mark notification: {e}'}), 500

@notifications_bp.route('/<int:notif_id>/acknowledge', methods=['POST'])
@token_required({'Admin', 'Operator'})
def acknowledge_notification(notif_id):
    """Acknowledgement is intentionally persisted as a read alert state."""
    try:
        notification = Notification.query.get(notif_id)
        if not notification:
            return jsonify({'error': 'Notification not found'}), 404
        notification.unread = False
        db.session.commit()
        return jsonify({'message': 'Alert acknowledged', 'notification': notification.to_dict()}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': f'Failed to acknowledge notification: {e}'}), 500

@notifications_bp.route('/mark-all-read', methods=['POST'])
@token_required({'Admin', 'Operator'})
def mark_all_as_read():
    try:
        unread_notifications = Notification.query.filter_by(unread=True).all()
        for n in unread_notifications:
            n.unread = False
        db.session.commit()
        return jsonify({'message': 'All notifications marked as read'}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': f'Failed to mark notifications: {e}'}), 500

@notifications_bp.route('/<int:notif_id>', methods=['DELETE'])
@token_required({'Admin', 'Operator'})
def delete_notification(notif_id):
    try:
        notification = Notification.query.get(notif_id)
        if not notification:
            return jsonify({'error': 'Notification not found'}), 404
            
        db.session.delete(notification)
        db.session.commit()
        return jsonify({'message': 'Notification cleared'}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': f'Failed to clear notification: {e}'}), 500

@notifications_bp.route('/clear-all', methods=['DELETE'])
@token_required({'Admin', 'Operator'})
def clear_all_notifications():
    try:
        Notification.query.delete()
        db.session.commit()
        return jsonify({'message': 'All notifications cleared successfully'}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': f'Failed to clear notifications: {e}'}), 500
