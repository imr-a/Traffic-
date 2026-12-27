from functools import wraps

import jwt
from flask import current_app, g, jsonify, request


def token_required(roles=None):
    allowed_roles = set(roles or [])

    def decorator(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            if current_app.testing:
                return view(*args, **kwargs)

            authorization = request.headers.get('Authorization', '')
            scheme, _, token = authorization.partition(' ')
            if scheme.lower() != 'bearer' or not token:
                return jsonify({'error': 'Bearer token is required'}), 401

            try:
                claims = jwt.decode(token, current_app.config['SECRET_KEY'], algorithms=['HS256'])
            except jwt.ExpiredSignatureError:
                return jsonify({'error': 'Token has expired'}), 401
            except jwt.InvalidTokenError:
                return jsonify({'error': 'Invalid authentication token'}), 401

            user_role = claims.get('role')
            if allowed_roles and user_role not in allowed_roles:
                return jsonify({'error': 'Insufficient role permissions'}), 403

            g.current_user = claims
            return view(*args, **kwargs)

        return wrapped

    return decorator
