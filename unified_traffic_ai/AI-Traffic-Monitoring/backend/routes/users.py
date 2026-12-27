from flask import Blueprint, request, jsonify
from controllers.user_controller import UserController
from auth import token_required

users_bp = Blueprint('users', __name__)

@users_bp.route('', methods=['GET'])
@users_bp.route('/', methods=['GET'])
@token_required({'Admin'})
def get_users():
    response, status_code = UserController.get_all_users()
    return jsonify(response), status_code

@users_bp.route('', methods=['POST'])
@users_bp.route('/', methods=['POST'])
@token_required({'Admin'})
def create_user():
    data = request.get_json() or {}
    response, status_code = UserController.create_user(
        data.get('name'), data.get('email'), data.get('password'), data.get('role', 'Viewer')
    )
    return jsonify(response), status_code

@users_bp.route('/<int:user_id>', methods=['PUT'])
@token_required({'Admin'})
def update_user(user_id):
    data = request.get_json() or {}
    name = data.get('name')
    email = data.get('email')
    role = data.get('role')
    
    response, status_code = UserController.update_user(user_id, name, email, role)
    return jsonify(response), status_code

@users_bp.route('/<int:user_id>', methods=['DELETE'])
@token_required({'Admin'})
def delete_user(user_id):
    response, status_code = UserController.delete_user(user_id)
    return jsonify(response), status_code
