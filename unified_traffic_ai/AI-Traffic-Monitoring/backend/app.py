import os
os.environ["TORCH_FORCE_NO_WEIGHTS_ONLY_LOAD"] = "1"
try:
    import torch
    import ultralytics.nn.tasks as ultralytics_tasks
    torch.serialization.add_safe_globals([ultralytics_tasks.DetectionModel])
except (ImportError, AttributeError):
    # Detection endpoints handle an unavailable optional AI stack themselves;
    # the REST API should remain usable for its non-AI features.
    pass
from flask import Flask, send_from_directory, jsonify
from flask_cors import CORS
try:
    from flask_migrate import Migrate
except ImportError:
    Migrate = None
from werkzeug.security import generate_password_hash
from sqlalchemy import text

from database.db import db
from database.models import User, Role, Camera, Violation, Notification, Setting, Log
from config import Config
from auth import token_required


def initialize_firebase_admin():
    """Optionally initialize Firebase Admin when a service account is supplied."""
    service_key = Config.FIREBASE_SERVICE_ACCOUNT_PATH
    if not service_key:
        return

    if not os.path.isabs(service_key):
        service_key = os.path.join(os.path.dirname(__file__), service_key)
    if not os.path.isfile(service_key):
        print(f"Firebase Admin service account was not found: {service_key}")
        return

    try:
        import firebase_admin
        from firebase_admin import credentials
        if not firebase_admin._apps:
            firebase_admin.initialize_app(credentials.Certificate(service_key))
        print('Firebase Admin initialized.')
    except ImportError:
        print('Firebase Admin SDK is not installed; using Firebase public token verification.')
    except Exception as error:
        print(f'Firebase Admin initialization warning: {error}')

# Import Blueprints
from routes.auth import auth_bp
from routes.camera import camera_bp
from routes.detection import detection_bp
from routes.upload import upload_bp
from routes.reports import reports_bp
from routes.violations import violations_bp
from routes.users import users_bp
from routes.notifications import notifications_bp
from routes.datasets import datasets_bp
from routes.data_integration import data_integration_bp
from routes.settings import settings_bp
from routes.yolo11_analysis import yolo11_analysis_bp
from routes.anpr import anpr_bp
from routes.heatmap import heatmap_bp
from routes.traffic_rules import traffic_rules_bp
from routes.helmet_riding import helmet_riding_bp
from routes.signal import signal_bp
from routes.challans import challans_bp
from routes.privacy import privacy_bp
from routes.research import research_bp

def create_app():
    app = Flask(__name__)
    app.config.from_object(Config)
    initialize_firebase_admin()

    # Enable CORS for API routes and protected evidence media endpoints.
    CORS(app, resources={
        r"/api/*": {"origins": app.config['CORS_ORIGINS']},
        r"/violations/*": {"origins": app.config['CORS_ORIGINS']},
        r"/uploads/*": {"origins": app.config['CORS_ORIGINS']},
    })

    @app.errorhandler(413)
    def request_entity_too_large(_error):
        limit_mb = app.config['MAX_CONTENT_LENGTH'] // (1024 * 1024)
        return jsonify({'error': f'Uploaded file exceeds the {limit_mb} MB limit'}), 413

    # Initialize SQLite Database
    db.init_app(app)
    if os.getenv('FLASK_ENV') == 'production' and Migrate is None:
        raise RuntimeError('Flask-Migrate is required in production')
    if Migrate is not None:
        Migrate(app, db, directory=os.path.join(os.path.dirname(__file__), 'migrations'))

    # Ensure target uploads, violations, and reports directories exist
    Config.init_folders()

    # Serve static uploaded files locally
    @app.route('/uploads/<filename>')
    def uploaded_file(filename):
        return send_from_directory(Config.UPLOAD_FOLDER, filename)

    @app.route('/violations/<path:filename>')
    @token_required({'Admin', 'Operator', 'Viewer'})
    def violation_file(filename):
        return send_from_directory(Config.VIOLATION_FOLDER, filename)

    # Register blueprints under API routes
    app.register_blueprint(auth_bp, url_prefix='/api/auth')
    app.register_blueprint(camera_bp, url_prefix='/api/cameras')
    app.register_blueprint(detection_bp, url_prefix='/api/detection')
    app.register_blueprint(upload_bp, url_prefix='/api/upload')
    app.register_blueprint(reports_bp, url_prefix='/api/reports')
    app.register_blueprint(violations_bp, url_prefix='/api/violations')
    app.register_blueprint(users_bp, url_prefix='/api/users')
    app.register_blueprint(notifications_bp, url_prefix='/api/notifications')
    app.register_blueprint(datasets_bp, url_prefix='/api/datasets')
    app.register_blueprint(data_integration_bp, url_prefix='/api/data-integration')
    app.register_blueprint(settings_bp, url_prefix='/api/settings')
    app.register_blueprint(yolo11_analysis_bp, url_prefix='/api/yolo11')
    app.register_blueprint(anpr_bp, url_prefix='/api/anpr')
    app.register_blueprint(heatmap_bp, url_prefix='/api/heatmap')
    app.register_blueprint(traffic_rules_bp, url_prefix='/api/traffic-rules')
    app.register_blueprint(helmet_riding_bp, url_prefix='/api/helmet-riding')
    app.register_blueprint(signal_bp, url_prefix='/api/signal')
    app.register_blueprint(challans_bp, url_prefix='/api/challans')
    app.register_blueprint(privacy_bp, url_prefix='/api/privacy')
    app.register_blueprint(research_bp, url_prefix='/api/research')

    # Root route catalog
    @app.route('/')
    @app.route('/api')
    def api_root():
        return jsonify({
            'status': 'online',
            'projectName': 'AI Traffic Monitoring system backend API',
            'version': '1.0.0',
            'engine': 'YOLOv8n'
        }), 200

    # Public non-sensitive aggregate telemetry for the landing page
    @app.route('/api/public/summary', methods=['GET'])
    def public_summary():
        from services.benchmark_service import _load_eval_store, _read_training_csv_metrics

        cameras = Camera.query.all()
        total_cams = len(cameras)
        online_cams = sum(1 for c in cameras if str(c.status).lower() == 'online')
        health_pct = round((online_cams / total_cams) * 100, 1) if total_cams else 0.0

        violations = Violation.query.all()
        plate_rows = [
            v for v in violations
            if getattr(v, 'license_plate', None) or v.type == 'Plate Detection'
        ]
        ocr_confs = [
            float(v.plate_confidence)
            for v in plate_rows
            if isinstance(v.plate_confidence, (int, float))
        ]
        avg_ocr_conf = round((sum(ocr_confs) / len(ocr_confs)) * 100, 1) if ocr_confs else None

        training_runs = _read_training_csv_metrics()
        primary_run = training_runs[0] if training_runs else None
        eval_store = _load_eval_store()
        cpu_bench = eval_store.get('cpuBenchmark') or {}
        yolo_cpu = next((r for r in (cpu_bench.get('results') or []) if r.get('id') == 'yolov8n'), None)

        return jsonify({
            'status': 'online',
            'camerasOnline': online_cams,
            'camerasTotal': total_cams,
            'cameraHealthPct': health_pct,
            'totalViolations': len(violations),
            'plateRecordsCount': len(plate_rows),
            'avgOcrConfidencePct': avg_ocr_conf,
            'mAP50': primary_run.get('mAP50') if primary_run else None,
            'f1': primary_run.get('f1') if primary_run else None,
            'cpuFps': yolo_cpu.get('estimatedFps') if yolo_cpu else None,
            'e2eLatencyMs': yolo_cpu.get('e2eLatencyMs') if yolo_cpu else None,
            'hardwareTier': 'Local CPU' if yolo_cpu else None,
        }), 200

    # Auto-seed database with default operator roles, mock cameras, and alerts
    with app.app_context():
        if app.config.get('TESTING') or os.getenv('FLASK_ENV') != 'production':
            db.create_all()
            ensure_case_columns()
            ensure_camera_diagnostic_columns()
            ensure_setting_columns()
            ensure_violation_plate_columns()
            seed_database()

    return app


def ensure_case_columns():
    """Small SQLite-compatible migration for local development case workflow."""
    if not Config.SQLALCHEMY_DATABASE_URI.startswith('sqlite'):
        return
    columns = {row[1] for row in db.session.execute(text('PRAGMA table_info(violation_cases)')).all()}
    for name, definition in [('due_date', 'VARCHAR(10)'), ('priority', "VARCHAR(20) NOT NULL DEFAULT 'Medium'")]:
        if name not in columns:
            db.session.execute(text(f'ALTER TABLE violation_cases ADD COLUMN {name} {definition}'))
    db.session.commit()


def ensure_camera_diagnostic_columns():
    """Small SQLite-compatible migration for local camera diagnostics."""
    if not Config.SQLALCHEMY_DATABASE_URI.startswith('sqlite'):
        return
    columns = {row[1] for row in db.session.execute(text('PRAGMA table_info(cameras)')).all()}
    for name, definition in [('uptime_seconds', 'INTEGER DEFAULT 0'), ('last_heartbeat', 'VARCHAR(100)'), ('offline_reason', 'VARCHAR(255)')]:
        if name not in columns:
            db.session.execute(text(f'ALTER TABLE cameras ADD COLUMN {name} {definition}'))
    db.session.commit()


def ensure_setting_columns():
    """Small SQLite-compatible migration for notification delivery rules."""
    if not Config.SQLALCHEMY_DATABASE_URI.startswith('sqlite'):
        return
    columns = {row[1] for row in db.session.execute(text('PRAGMA table_info(settings)')).all()}
    if 'critical_only_alerts' not in columns:
        db.session.execute(text('ALTER TABLE settings ADD COLUMN critical_only_alerts BOOLEAN DEFAULT 0'))
    db.session.commit()


def ensure_violation_plate_columns():
    """Small SQLite-compatible migration for plate OCR and human verification fields."""
    if not Config.SQLALCHEMY_DATABASE_URI.startswith('sqlite'):
        return
    columns = {row[1] for row in db.session.execute(text('PRAGMA table_info(violations)')).all()}
    additions = [
        ('license_plate', 'VARCHAR(24)'), ('plate_confidence', 'FLOAT'),
        ('plate_crop_path', 'VARCHAR(500)'), ('plate_verified', 'BOOLEAN DEFAULT 0'),
        ('plate_source', 'VARCHAR(30)'),
    ]
    for name, definition in additions:
        if name not in columns:
            db.session.execute(text(f'ALTER TABLE violations ADD COLUMN {name} {definition}'))
    db.session.commit()

def seed_database():
    # 1. Seed Roles
    if not Role.query.first():
        r_admin = Role(name="Admin", description="Full control over dashboard settings, camera configurations, and user management")
        r_operator = Role(name="Operator", description="Enforce monitoring rules, process uploader feeds, and audit violations")
        r_viewer = Role(name="Viewer", description="Read-only access to recorded violation lists and analytics summaries")
        db.session.add_all([r_admin, r_operator, r_viewer])
        db.session.commit()
        print("Database seeded with default roles.")

    # 2. Seed Users
    if not User.query.first():
        admin_role = Role.query.filter_by(name="Admin").first()
        viewer_role = Role.query.filter_by(name="Viewer").first()

        admin = User(name="Imran Khan", email="imran@example.com", password=generate_password_hash("password123"), role="Admin", role_id=admin_role.id if admin_role else None)
        viewer = User(name="Ravi Singh", email="ravi@example.com", password=generate_password_hash("password123"), role="Viewer", role_id=viewer_role.id if viewer_role else None)
        
        db.session.add_all([admin, viewer])
        db.session.commit()
        print("Database seeded with default user credentials.")

    # 3. Seed default Settings
    if not Setting.query.first():
        admin_user = User.query.filter_by(email="imran@example.com").first()
        if admin_user:
            setting = Setting(theme="light", language="en", ai_confidence=0.5, notify_email=True, notify_sms=False, notify_in_app=True, user_id=admin_user.id)
            db.session.add(setting)
            db.session.commit()
            print("Database seeded with default settings.")

    # 4. Seed default Cameras
    if not Camera.query.first():
        c1 = Camera(name="North Gate Camera", location="North Gate Road Cross", ip="192.168.1.101", status="online", resolution="1920x1080", last_seen="2 mins ago")
        c2 = Camera(name="Market Area Camera", location="Central Market St.", ip="192.168.1.102", status="online", resolution="1920x1080", last_seen="1 min ago")
        c3 = Camera(name="Highway 7 Camera", location="Outer Ring Bypass Lane 2", ip="192.168.1.103", status="offline", resolution="1280x720", last_seen="2 hours ago")
        db.session.add_all([c1, c2, c3])
        db.session.commit()
        print("Database seeded with default camera profiles.")

    # 5. Logs (violations & notifications are populated strictly by real runtime detections)

    # 7. Seed default Logs
    if not Log.query.first():
        admin_user = User.query.filter_by(email="imran@example.com").first()
        log1 = Log(level="INFO", message="AI Surveillance engine loaded successfully", user_id=admin_user.id if admin_user else None)
        log2 = Log(level="INFO", message="Database tables initialized and populated", user_id=admin_user.id if admin_user else None)
        db.session.add_all([log1, log2])
        db.session.commit()
        print("Database seeded with initial logs.")

if __name__ == '__main__':
    app = create_app()
    # Keep local development API separate from other local Flask services.
    port = int(os.getenv('PORT', 5001))
    app.run(host='0.0.0.0', port=port, debug=app.config['DEBUG'])
