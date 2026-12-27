from flask import Blueprint, request, jsonify
from controllers.camera_controller import CameraController
from auth import token_required

camera_bp = Blueprint('camera', __name__)

@camera_bp.route('', methods=['GET'])
@camera_bp.route('/', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def get_cameras():
    response, status_code = CameraController.get_all_cameras()
    return jsonify(response), status_code

@camera_bp.route('', methods=['POST'])
@camera_bp.route('/', methods=['POST'])
@token_required({'Admin'})
def add_camera():
    data = request.get_json() or {}
    name = data.get('name')
    location = data.get('location')
    ip = data.get('ip')
    resolution = data.get('resolution', '1920x1080')
    
    response, status_code = CameraController.add_camera(name, location, ip, resolution)
    return jsonify(response), status_code

@camera_bp.route('/<int:camera_id>/toggle', methods=['POST'])
@token_required({'Admin'})
def toggle_camera(camera_id):
    response, status_code = CameraController.toggle_camera_status(camera_id)
    return jsonify(response), status_code

@camera_bp.route('/<int:camera_id>', methods=['PUT'])
@token_required({'Admin'})
def update_camera(camera_id):
    data = request.get_json() or {}
    response, status_code = CameraController.update_camera(
        camera_id,
        data.get('name'),
        data.get('location'),
        data.get('ip'),
        data.get('resolution'),
        data.get('status'),
    )
    return jsonify(response), status_code

@camera_bp.route('/<int:camera_id>', methods=['DELETE'])
@token_required({'Admin'})
def delete_camera(camera_id):
    response, status_code = CameraController.delete_camera(camera_id)
    return jsonify(response), status_code

@camera_bp.route('/<int:camera_id>/diagnostics', methods=['POST'])
@token_required({'Admin'})
def diagnose_camera(camera_id):
    response, status_code = CameraController.diagnose_camera(camera_id)
    return jsonify(response), status_code
