from datetime import datetime, timedelta, timezone
import secrets
import jwt
from werkzeug.security import generate_password_hash, check_password_hash
from database.db import db
from database.models import Role, User
from config import Config
from services.firebase_auth import verify_google_token


def _normalize_email(email):
    if not isinstance(email, str):
        return ''
    return email.strip().lower()

class AuthController:
    @staticmethod
    def create_token(user):
        token = jwt.encode(
            {
                'user_id': user.id,
                'email': user.email,
                'role': user.role,
                'exp': datetime.now(timezone.utc) + timedelta(hours=24)
            },
            Config.SECRET_KEY,
            algorithm='HS256'
        )
        return token.decode('utf-8') if isinstance(token, bytes) else token

    @staticmethod
    def login(email, password):
        normalized_email = _normalize_email(email)
        if not normalized_email or not isinstance(password, str) or not password:
            return {'error': 'Email and password are required'}, 400

        user = User.query.filter_by(email=normalized_email).first()
        if not user or not check_password_hash(user.password, password):
            return {'error': 'Invalid email or password credentials'}, 401

        # Generate JWT token
        try:
            token = AuthController.create_token(user)
                
            return {
                'message': 'Login successful',
                'token': token,
                'user': user.to_dict()
            }, 200
        except Exception as e:
            return {'error': f'Failed to generate token: {e}'}, 500

    @staticmethod
    def login_with_firebase(id_token):
        if not isinstance(id_token, str) or not id_token.strip():
            return {'error': 'Firebase ID token is required'}, 400

        claims, verification_error = verify_google_token(id_token.strip())
        if verification_error:
            return {'error': verification_error}, 503

        email = (claims.get('email') or '').strip().lower()
        if not email or not claims.get('email_verified'):
            return {'error': 'A verified Google email address is required'}, 401

        # Any verified Google account can enter the local workspace with the role
        # configured for this local Firebase-enabled environment.
        google_role = Config.GOOGLE_LOGIN_ROLE
        if google_role not in {'Admin', 'Operator', 'Viewer'}:
            google_role = 'Admin'
        configured_role = Role.query.filter_by(name=google_role).first()
        user = User.query.filter_by(email=email).first()
        if not user:
            display_name = (claims.get('name') or email.split('@')[0]).strip()[:100]
            user = User(
                name=display_name,
                email=email,
                password=generate_password_hash(secrets.token_urlsafe(32)),
                role=google_role,
                role_id=configured_role.id if configured_role else None,
            )
            try:
                db.session.add(user)
                db.session.commit()
            except Exception:
                db.session.rollback()
                return {'error': 'Unable to create the Google account profile. Please try again.'}, 500
        elif user.role != google_role:
            # Existing accounts created before this configuration change receive a
            # fresh Admin token on their next verified Google sign-in as well.
            user.role = google_role
            user.role_id = configured_role.id if configured_role else user.role_id
            try:
                db.session.commit()
            except Exception:
                db.session.rollback()
                return {'error': 'Unable to synchronize the Google account role. Please try again.'}, 500

        try:
            return {
                'message': 'Google sign-in successful',
                'token': AuthController.create_token(user),
                'user': user.to_dict()
            }, 200
        except Exception:
            return {'error': 'Failed to create a secure application session'}, 500

    @staticmethod
    def register(name, email, password, role='Viewer'):
        clean_name = name.strip() if isinstance(name, str) else ''
        normalized_email = _normalize_email(email)
        if not clean_name or not normalized_email or not isinstance(password, str) or not password:
            return {'error': 'Name, email, and password are required fields'}, 400

        existing = User.query.filter_by(email=normalized_email).first()
        if existing:
            return {'error': 'Email address already registered'}, 409

        try:
            hashed_pw = generate_password_hash(password)
            # Always assign Viewer role for public self-registration
            viewer_role = Role.query.filter_by(name='Viewer').first()
            new_user = User(
                name=clean_name,
                email=normalized_email,
                password=hashed_pw,
                role='Viewer',
                role_id=viewer_role.id if viewer_role else None,
            )
            db.session.add(new_user)
            db.session.commit()
            return {
                'message': 'User registered successfully',
                'user': new_user.to_dict()
            }, 201
        except Exception as e:
            db.session.rollback()
            return {'error': f'Registration failed: {e}'}, 500

    @staticmethod
    def forgot_password(email):
        normalized_email = _normalize_email(email)
        if not normalized_email:
            return {'error': 'Email is required'}, 400

        user = User.query.filter_by(email=normalized_email).first()
        if user:
            # Simulate sending recovery email without exposing account existence
            print(f"Dispatched recovery link to user {user.email}")

        # Return identical response regardless of whether the account exists
        return {'message': 'If the email exists, reset instructions have been sent'}, 200
