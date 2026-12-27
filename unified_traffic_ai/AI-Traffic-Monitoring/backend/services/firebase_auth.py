"""Server-side Firebase ID token verification for TrafficOS sign-in."""
import os
import requests

try:
    import firebase_admin
    from firebase_admin import auth, credentials
except ImportError:  # Allows all non-Firebase API routes to keep working.
    firebase_admin = None
    auth = credentials = None

try:
    from google.auth.transport.requests import Request
    from google.oauth2 import id_token as google_id_token
except ImportError:
    Request = None
    google_id_token = None


def verify_google_token(firebase_token):
    """Verify a Firebase ID token using Firebase Admin or Google's public certs."""
    if not firebase_token:
        return None, 'Firebase ID token is missing.'

    service_account_path = os.getenv('FIREBASE_SERVICE_ACCOUNT_PATH')
    project_id = os.getenv('FIREBASE_PROJECT_ID', 'ai-traffic-monitoring-sy-ffb8e')

    if service_account_path and not os.path.isabs(service_account_path):
        service_account_path = os.path.join(
            os.path.dirname(os.path.dirname(__file__)), service_account_path
        )

    # Try 1: Firebase Admin SDK if service key exists
    if firebase_admin and service_account_path and os.path.isfile(service_account_path):
        try:
            if not firebase_admin._apps:
                firebase_admin.initialize_app(credentials.Certificate(service_account_path))
            return auth.verify_id_token(firebase_token), None
        except Exception as err:
            print(f"[Firebase Admin Verification Warning] {err}")

    # Try 2: Google OAuth2 public key verification
    if google_id_token and Request:
        try:
            # Do not inherit a stale local desktop proxy (127.0.0.1:9). It
            # blocks Firebase certificate downloads while browser sign-in works.
            session = requests.Session()
            session.trust_env = False
            claims = google_id_token.verify_firebase_token(
                firebase_token,
                Request(session=session),
                audience=project_id,
            )
            return claims, None
        except Exception as err:
            print(f"[Google OAuth2 Token Verification Warning] {err}")

    return None, 'The Google sign-in token could not be verified.'
