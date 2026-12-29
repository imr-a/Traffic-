import os
import secrets
from pathlib import Path
from dotenv import load_dotenv

# Load variables from .env
load_dotenv()


def local_secret_key():
    """Keep development login tokens valid across backend restarts."""
    instance_dir = Path(__file__).resolve().parent / 'instance'
    instance_dir.mkdir(exist_ok=True)
    key_file = instance_dir / '.secret_key'
    if key_file.is_file():
        return key_file.read_text(encoding='utf-8').strip()
    key = secrets.token_urlsafe(32)
    key_file.write_text(key, encoding='utf-8')
    return key

class Config:
    SECRET_KEY = os.getenv('SECRET_KEY') or local_secret_key()
    if os.getenv('FLASK_ENV') == 'production' and not os.getenv('SECRET_KEY'):
        raise RuntimeError('SECRET_KEY must be configured in production')
    SQLALCHEMY_DATABASE_URI = os.getenv('DATABASE_URL', 'sqlite:///traffic_monitoring.db')
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    DEBUG = os.getenv('FLASK_DEBUG', '0').lower() in {'1', 'true', 'yes'}
    MAX_CONTENT_LENGTH = int(os.getenv('MAX_CONTENT_LENGTH', 500 * 1024 * 1024))
    CORS_ORIGINS = [origin.strip() for origin in os.getenv(
        'CORS_ORIGINS',
        'http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174,https://trafficos-iota.vercel.app'
    ).split(',') if origin.strip()]
    # This local workspace is configured for open Google account access. Set this
    # to Viewer or Operator in a deployed environment to apply least privilege.
    GOOGLE_LOGIN_ROLE = os.getenv('GOOGLE_LOGIN_ROLE', 'Admin').strip().title()
    FIREBASE_PROJECT_ID = os.getenv('FIREBASE_PROJECT_ID', 'ai-traffic-monitoring-sy-ffb8e').strip()
    FIREBASE_SERVICE_ACCOUNT_PATH = os.getenv('FIREBASE_SERVICE_ACCOUNT_PATH', '').strip()
    
    # Upload and result folders
    UPLOAD_FOLDER = os.getenv('UPLOAD_FOLDER', 'uploads')
    VIOLATION_FOLDER = os.getenv('VIOLATION_FOLDER', 'violations')
    REPORT_FOLDER = os.getenv('REPORT_FOLDER', 'reports')

    # Ensure directories exist
    @classmethod
    def init_folders(cls):
        for path in [cls.UPLOAD_FOLDER, cls.VIOLATION_FOLDER, cls.REPORT_FOLDER]:
            os.makedirs(path, exist_ok=True)
        # Create violation subfolders
        for sub in ['images', 'videos', 'json', 'csv']:
            os.makedirs(os.path.join(cls.VIOLATION_FOLDER, sub), exist_ok=True)
