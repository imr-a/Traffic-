from datetime import datetime
from flask import Blueprint, request, jsonify, g
from database.models import Violation, ViolationAudit, ViolationCase, User
from database.db import db
from auth import token_required

violations_bp = Blueprint('violations', __name__)

def _serialize_violation(violation, case=None):
    data = violation.to_dict()
    case_dict = case.to_dict() if case else None
    data['caseStatus'] = case_dict['status'] if case_dict else 'New'
    data['casePriority'] = case_dict['priority'] if case_dict else (data.get('severity') or 'Medium')
    data['assignedUserId'] = case_dict['assignedUserId'] if case_dict else None
    data['assignedUserName'] = case_dict['assignedUserName'] if case_dict else None
    data['dueDate'] = case_dict['dueDate'] if case_dict else None
    data['caseNote'] = case_dict['note'] if case_dict else ''
    data['caseUpdatedAt'] = case_dict['updatedAt'] if case_dict else None
    return data


@violations_bp.route('', methods=['GET'])
@violations_bp.route('/', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def get_violations():
    # Query parameters
    search = request.args.get('search', '').lower()
    violation_type = request.args.get('type', 'All')
    date_filter = request.args.get('date', '')

    try:
        query = Violation.query.order_by(Violation.id.desc())
        
        # Apply filters
        if violation_type != 'All':
            query = query.filter_by(type=violation_type)
            
        if date_filter:
            query = query.filter_by(date=date_filter)

        violations = query.all()
        
        # Perform text search locally for simplicity
        if search:
            violations = [
                v for v in violations
                if search in (v.vehicle or '').lower()
                or search in (v.license_plate or '').lower()
                or search in (v.location or '').lower()
            ]

        ids = [v.id for v in violations]
        case_map = {
            c.violation_id: c
            for c in ViolationCase.query.filter(ViolationCase.violation_id.in_(ids)).all()
        } if ids else {}

        return jsonify([_serialize_violation(v, case_map.get(v.id)) for v in violations]), 200
    except Exception as e:
        return jsonify({'error': f'Failed to retrieve violations: {e}'}), 500

@violations_bp.route('/<int:violation_id>', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def get_violation_details(violation_id):
    try:
        violation = db.session.get(Violation, violation_id)
        if not violation:
            return jsonify({'error': 'Violation record not found'}), 404
        case = ViolationCase.query.filter_by(violation_id=violation_id).first()
        return jsonify(_serialize_violation(violation, case)), 200
    except Exception as e:
        return jsonify({'error': f'Failed to retrieve violation detail: {e}'}), 500


@violations_bp.route('/<int:violation_id>', methods=['DELETE'])
@token_required({'Admin', 'Operator'})
def delete_violation(violation_id):
    violation = db.session.get(Violation, violation_id)
    if not violation:
        return jsonify({'error': 'Violation record not found'}), 404
    try:
        ViolationAudit.query.filter_by(violation_id=violation_id).delete()
        ViolationCase.query.filter_by(violation_id=violation_id).delete()
        db.session.delete(violation)
        db.session.commit()
        return jsonify({'message': f'Violation record #{violation_id} deleted.'}), 200
    except Exception:
        db.session.rollback()
        return jsonify({'error': 'Unable to delete violation record.'}), 500


CASE_STATUSES = {'New', 'Under review', 'Verified', 'Closed'}
CASE_PRIORITIES = {'Low', 'Medium', 'High', 'Critical'}


@violations_bp.route('/<int:violation_id>/case', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def get_case(violation_id):
    violation = db.session.get(Violation, violation_id)
    if not violation:
        return jsonify({'error': 'Violation record not found'}), 404
    case = ViolationCase.query.filter_by(violation_id=violation_id).first()
    audits = ViolationAudit.query.filter_by(violation_id=violation_id).order_by(ViolationAudit.created_at.desc()).all()
    return jsonify({'case': case.to_dict() if case else {'violationId': violation_id, 'status': 'New', 'priority': violation.severity or 'Medium', 'note': ''}, 'audit': [entry.to_dict() for entry in audits]}), 200


@violations_bp.route('/<int:violation_id>/case', methods=['PUT'])
@token_required({'Admin', 'Operator'})
def update_case(violation_id):
    violation = db.session.get(Violation, violation_id)
    if not violation:
        return jsonify({'error': 'Violation record not found'}), 404
    data = request.get_json() or {}
    status = data.get('status', 'New')
    assigned_user_id = data.get('assignedUserId')
    due_date = data.get('dueDate') or None
    priority = data.get('priority', 'Medium')
    note = data.get('note', '')
    if status not in CASE_STATUSES:
        return jsonify({'error': 'Invalid case status'}), 400
    if priority not in CASE_PRIORITIES:
        return jsonify({'error': 'Invalid case priority'}), 400
    if due_date:
        try:
            datetime.strptime(due_date, '%Y-%m-%d')
        except (TypeError, ValueError):
            return jsonify({'error': 'Due date must use YYYY-MM-DD'}), 400
    if assigned_user_id is not None and not db.session.get(User, assigned_user_id):
        return jsonify({'error': 'Assigned user was not found'}), 400
    if not isinstance(note, str) or len(note) > 4000:
        return jsonify({'error': 'Review note must be text under 4000 characters'}), 400
    case = ViolationCase.query.filter_by(violation_id=violation_id).first()
    if not case:
        case = ViolationCase(violation_id=violation_id)
        db.session.add(case)
    before = case.to_dict()
    case.status, case.assigned_user_id, case.due_date, case.priority, case.note, case.updated_at = status, assigned_user_id, due_date, priority, note.strip(), datetime.utcnow()
    actor_id = g.current_user.get('user_id')
    detail = f"Status: {before.get('status', 'New')} → {status}; priority: {priority}; assignment and due date updated"
    db.session.add(ViolationAudit(violation_id=violation_id, actor_user_id=actor_id, action='Case updated', detail=detail))
    try:
        db.session.commit()
        return jsonify({'message': 'Case workflow updated', 'case': case.to_dict()}), 200
    except Exception:
        db.session.rollback()
        return jsonify({'error': 'Unable to update the case workflow'}), 500
