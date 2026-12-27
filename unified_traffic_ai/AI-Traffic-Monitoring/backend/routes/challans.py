from datetime import datetime
from uuid import uuid4

from flask import Blueprint, g, jsonify, request

from auth import token_required
from database.db import db
from database.models import EChallan, Notification, Violation, ViolationAudit

challans_bp = Blueprint('challans', __name__)

FINE_SCHEDULE = {
    'Helmet Violation': ('MV Act Sec 129', 1000),
    'Triple Riding': ('MV Act Sec 128', 1000),
    'Speed Violation': ('MV Act Sec 183', 2000),
    'Wrong Way': ('MV Act Sec 184', 5000),
    'Red Light Violation': ('MV Act Sec 119/177', 1000),
    'Lane Violation': ('MV Act Sec 177A', 500),
    'Plate Detection': ('MV Act Sec 177 (Review)', 500),
}
VALID_STATUSES = {'Draft', 'Reviewed', 'Issued', 'Cancelled'}


def _generate_challan_number() -> str:
    return f"CH-{datetime.now().strftime('%Y%m%d')}-{uuid4().hex[:6].upper()}"


@challans_bp.route('/fine-schedule', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def fine_schedule():
    return jsonify({
        k: {'sectionCode': v[0], 'fineAmount': v[1]} for k, v in FINE_SCHEDULE.items()
    }), 200


@challans_bp.route('', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def list_challans():
    challans = EChallan.query.order_by(EChallan.id.desc()).all()
    items = [c.to_dict() for c in challans]
    summary = {
        'total': len(items),
        'draft': sum(1 for c in items if c['status'] == 'Draft'),
        'reviewed': sum(1 for c in items if c['status'] == 'Reviewed'),
        'issued': sum(1 for c in items if c['status'] == 'Issued'),
        'cancelled': sum(1 for c in items if c['status'] == 'Cancelled'),
        'totalFineAmount': sum(int(c['fineAmount'] or 0) for c in items if c['status'] != 'Cancelled'),
    }
    return jsonify({'challans': items, 'summary': summary}), 200


@challans_bp.route('/draft', methods=['POST'])
@token_required({'Admin', 'Operator'})
def create_draft():
    """Generate a structured e-Challan draft from a real Violation record."""
    payload = request.get_json() or {}
    violation_id = payload.get('violationId')
    if not violation_id:
        return jsonify({'error': 'violationId is required to draft an e-Challan.'}), 400

    violation = db.session.get(Violation, int(violation_id))
    if not violation:
        return jsonify({'error': 'Violation record not found.'}), 404

    existing = EChallan.query.filter(
        EChallan.violation_id == violation.id,
        EChallan.status != 'Cancelled',
    ).first()
    if existing and not payload.get('force'):
        return jsonify({
            'message': 'An active e-Challan already exists for this violation.',
            'challan': existing.to_dict(),
            'duplicate': True,
        }), 200

    default_section, default_fine = FINE_SCHEDULE.get(violation.type, ('MV Act Sec 177', 500))
    plate_number = (
        payload.get('plateNumber')
        or violation.license_plate
        or violation.vehicle
        or 'UNVERIFIED'
    ).strip().upper()
    section_code = (payload.get('sectionCode') or default_section).strip()
    try:
        fine_amount = max(0, int(payload.get('fineAmount', default_fine)))
    except (TypeError, ValueError):
        fine_amount = default_fine

    actor_id = g.current_user.get('user_id')
    challan = EChallan(
        challan_number=_generate_challan_number(),
        violation_id=violation.id,
        plate_number=plate_number,
        vehicle_label=violation.vehicle,
        violation_type=violation.type,
        location=violation.location,
        section_code=section_code,
        fine_amount=fine_amount,
        status='Draft',
        notes=(payload.get('notes') or 'Draft generated from verified AI detection record. Officer review required before official issuance.').strip(),
        issued_by_user_id=actor_id,
    )
    db.session.add(challan)
    db.session.flush()
    db.session.add(ViolationAudit(
        violation_id=violation.id,
        actor_user_id=actor_id,
        action='e-Challan draft generated',
        detail=f"Draft {challan.challan_number} created ({section_code}, INR {fine_amount}) for {plate_number}.",
    ))
    db.session.add(Notification(
        type='system',
        title=f'e-Challan Draft: {challan.challan_number}',
        message=f'Draft challan prepared for {plate_number} ({violation.type}, ₹{fine_amount}).',
        time=datetime.now().strftime('%I:%M %p'),
        severity='Medium',
        unread=True,
        icon='🧾',
    ))
    db.session.commit()
    return jsonify({'challan': challan.to_dict(), 'duplicate': False}), 201


@challans_bp.route('/<int:challan_id>', methods=['PUT'])
@token_required({'Admin', 'Operator'})
def update_challan(challan_id):
    challan = db.session.get(EChallan, challan_id)
    if not challan:
        return jsonify({'error': 'e-Challan record not found.'}), 404

    payload = request.get_json() or {}
    changes = []

    if 'status' in payload:
        new_status = str(payload['status']).strip()
        if new_status not in VALID_STATUSES:
            return jsonify({'error': f"Status must be one of: {', '.join(sorted(VALID_STATUSES))}"}), 400
        if new_status != challan.status:
            changes.append(f"status: {challan.status} -> {new_status}")
            challan.status = new_status

    if 'plateNumber' in payload and str(payload['plateNumber']).strip():
        plate = str(payload['plateNumber']).strip().upper()
        if plate != challan.plate_number:
            changes.append(f"plate: {challan.plate_number} -> {plate}")
            challan.plate_number = plate

    if 'sectionCode' in payload and str(payload['sectionCode']).strip():
        challan.section_code = str(payload['sectionCode']).strip()

    if 'fineAmount' in payload:
        try:
            fine = max(0, int(payload['fineAmount']))
            if fine != challan.fine_amount:
                changes.append(f"fine: INR {challan.fine_amount} -> INR {fine}")
                challan.fine_amount = fine
        except (TypeError, ValueError):
            return jsonify({'error': 'fineAmount must be a non-negative integer.'}), 400

    if 'notes' in payload:
        challan.notes = str(payload['notes']).strip()

    if challan.violation_id and changes:
        db.session.add(ViolationAudit(
            violation_id=challan.violation_id,
            actor_user_id=g.current_user.get('user_id'),
            action='e-Challan updated',
            detail=f"{challan.challan_number}: {'; '.join(changes)}",
        ))

    db.session.commit()
    return jsonify({'challan': challan.to_dict()}), 200


@challans_bp.route('/<int:challan_id>', methods=['DELETE'])
@token_required({'Admin'})
def delete_challan(challan_id):
    challan = db.session.get(EChallan, challan_id)
    if not challan:
        return jsonify({'error': 'e-Challan record not found.'}), 404
    db.session.delete(challan)
    db.session.commit()
    return jsonify({'deleted': True, 'id': challan_id}), 200
