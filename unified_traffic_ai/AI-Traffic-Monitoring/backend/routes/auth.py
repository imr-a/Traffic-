from flask import Blueprint, request, jsonify
from controllers.auth_controller import AuthController

auth_bp = Blueprint('auth', __name__)

@auth_bp.route('/login', methods=['POST'])
def login():
    data = request.get_json() or {}
    email = data.get('email')
    password = data.get('password')
    
    response, status_code = AuthController.login(email, password)
    return jsonify(response), status_code

@auth_bp.route('/firebase', methods=['POST'])
def firebase_login():
    data = request.get_json() or {}
    response, status_code = AuthController.login_with_firebase(data.get('idToken'))
    return jsonify(response), status_code

@auth_bp.route('/register', methods=['POST'])
def register():
    data = request.get_json() or {}
    name = data.get('name')
    email = data.get('email')
    password = data.get('password')
    role = data.get('role', 'Viewer')
    
    response, status_code = AuthController.register(name, email, password, role)
    return jsonify(response), status_code

@auth_bp.route('/forgot-password', methods=['POST'])
def forgot_password():
    data = request.get_json() or {}
    email = data.get('email')
    
    response, status_code = AuthController.forgot_password(email)
    return jsonify(response), status_code
