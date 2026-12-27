from database.db import db
from database.models import Log, Role, Setting, User
from werkzeug.security import generate_password_hash

VALID_ROLES = {'Admin', 'Operator', 'Viewer'}


class UserController:
    @staticmethod
    def create_user(name, email, password, role='Viewer'):
        clean_name = name.strip() if isinstance(name, str) else ''
        normalized_email = email.strip().lower() if isinstance(email, str) else ''
        if not clean_name or not normalized_email or not isinstance(password, str) or not password:
            return {'error': 'Name, email, and password are required'}, 400
        if role not in VALID_ROLES:
            return {'error': 'Invalid user role'}, 400
        if User.query.filter_by(email=normalized_email).first():
            return {'error': 'Email address already registered'}, 409

        try:
            role_obj = Role.query.filter_by(name=role).first()
            user = User(
                name=clean_name,
                email=normalized_email,
                password=generate_password_hash(password),
                role=role,
                role_id=role_obj.id if role_obj else None,
            )
            db.session.add(user)
            db.session.commit()
            return {'message': 'User created successfully', 'user': user.to_dict()}, 201
        except Exception as e:
            db.session.rollback()
            return {'error': f'Failed to create user: {e}'}, 500

    @staticmethod
    def get_all_users():
        try:
            users = User.query.all()
            return [u.to_dict() for u in users], 200
        except Exception as e:
            return {'error': f'Failed to retrieve users: {e}'}, 500

    @staticmethod
    def update_user(user_id, name, email, role):
        try:
            user = db.session.get(User, user_id)
            if not user:
                return {'error': 'User not found'}, 404

            if name is not None:
                if not isinstance(name, str) or not name.strip():
                    return {'error': 'Name cannot be empty'}, 400
                user.name = name.strip()

            if email is not None:
                if not isinstance(email, str) or not email.strip():
                    return {'error': 'Email cannot be empty'}, 400
                normalized_email = email.strip().lower()
                existing = User.query.filter(
                    User.email == normalized_email,
                    User.id != user_id,
                ).first()
                if existing:
                    return {'error': 'Email address already registered'}, 409
                user.email = normalized_email

            if role is not None:
                if role not in VALID_ROLES:
                    return {'error': 'Invalid user role'}, 400
                role_obj = Role.query.filter_by(name=role).first()
                user.role = role
                user.role_id = role_obj.id if role_obj else None

            db.session.commit()
            return {
                'message': 'User updated successfully',
                'user': user.to_dict()
            }, 200
        except Exception as e:
            db.session.rollback()
            return {'error': f'Failed to update user: {e}'}, 500

    @staticmethod
    def delete_user(user_id):
        try:
            user = db.session.get(User, user_id)
            if not user:
                return {'error': 'User not found'}, 404

            Setting.query.filter_by(user_id=user_id).update({'user_id': None})
            Log.query.filter_by(user_id=user_id).update({'user_id': None})
            db.session.delete(user)
            db.session.commit()
            return {'message': 'User deleted successfully'}, 200
        except Exception as e:
            db.session.rollback()
            return {'error': f'Failed to delete user: {e}'}, 500
