from datetime import datetime
from database.db import db

# 1. Roles Table
class Role(db.Model):
    __tablename__ = 'roles'
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(50), unique=True, nullable=False) # Admin, Operator, Viewer
    description = db.Column(db.String(255))

    def to_dict(self):
        return {
            'id': self.id,
            'name': self.name,
            'description': self.description
        }

# 2. Users Table
class User(db.Model):
    __tablename__ = 'users'
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(100), unique=True, nullable=False)
    password = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(50), default='Viewer') # Admin, Operator, Viewer
    role_id = db.Column(db.Integer, db.ForeignKey('roles.id'), nullable=True)

    def to_dict(self):
        return {
            'id': self.id,
            'name': self.name,
            'email': self.email,
            'role': self.role
        }

# 3. Cameras Table
class Camera(db.Model):
    __tablename__ = 'cameras'
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    location = db.Column(db.String(255), nullable=False)
    ip = db.Column(db.String(100), nullable=False)
    status = db.Column(db.String(50), default='online') # online, offline
    resolution = db.Column(db.String(50), default='1920x1080')
    last_seen = db.Column(db.String(100), default='just now')
    uptime_seconds = db.Column(db.Integer, default=0)
    last_heartbeat = db.Column(db.String(100), nullable=True)
    offline_reason = db.Column(db.String(255), nullable=True)

    def to_dict(self):
        return {
            'id': self.id,
            'name': self.name,
            'location': self.location,
            'ip': self.ip,
            'status': self.status,
            'resolution': self.resolution,
            'lastSeen': self.last_seen
            , 'uptimeSeconds': self.uptime_seconds or 0
            , 'lastHeartbeat': self.last_heartbeat
            , 'offlineReason': self.offline_reason
        }

# 4. Videos Table
class Video(db.Model):
    __tablename__ = 'videos'
    id = db.Column(db.Integer, primary_key=True)
    filename = db.Column(db.String(255), nullable=False)
    filepath = db.Column(db.String(255), nullable=False)
    uploaded_at = db.Column(db.DateTime, default=datetime.utcnow)
    duration = db.Column(db.Float, default=0.0) # in seconds
    camera_id = db.Column(db.Integer, db.ForeignKey('cameras.id'), nullable=True)

    def to_dict(self):
        return {
            'id': self.id,
            'filename': self.filename,
            'filepath': self.filepath,
            'uploadedAt': self.uploaded_at.isoformat() if self.uploaded_at else None,
            'duration': self.duration,
            'cameraId': self.camera_id
        }


class ProcessingJob(db.Model):
    __tablename__ = 'processing_jobs'
    id = db.Column(db.String(36), primary_key=True)
    file_path = db.Column(db.String(500), nullable=False)
    output_path = db.Column(db.String(500), nullable=True)
    speed_limit = db.Column(db.Float, default=60)
    status = db.Column(db.String(20), default='queued', nullable=False)
    progress = db.Column(db.Integer, default=0, nullable=False)
    current_frame = db.Column(db.Integer, default=0, nullable=False)
    total_frames = db.Column(db.Integer, default=0, nullable=False)
    violations_count = db.Column(db.Integer, default=0, nullable=False)
    error = db.Column(db.Text, nullable=True)
    cancel_requested = db.Column(db.Boolean, default=False, nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    started_at = db.Column(db.DateTime, nullable=True)
    completed_at = db.Column(db.DateTime, nullable=True)

    def to_dict(self):
        return {
            'id': self.id,
            'filePath': self.file_path,
            'outputPath': self.output_path,
            'speedLimit': self.speed_limit,
            'status': self.status,
            'progress': self.progress,
            'currentFrame': self.current_frame,
            'totalFrames': self.total_frames,
            'violationsCount': self.violations_count,
            'error': self.error,
            'createdAt': self.created_at.isoformat() if self.created_at else None,
            'startedAt': self.started_at.isoformat() if self.started_at else None,
            'completedAt': self.completed_at.isoformat() if self.completed_at else None,
        }

# 5. Vehicles Table
class Vehicle(db.Model):
    __tablename__ = 'vehicles'
    id = db.Column(db.Integer, primary_key=True)
    license_plate = db.Column(db.String(50), unique=True, nullable=False)
    type = db.Column(db.String(50), nullable=False) # car, motorcycle, truck, bus
    registered_at = db.Column(db.DateTime, default=datetime.utcnow)

    def to_dict(self):
        return {
            'id': self.id,
            'licensePlate': self.license_plate,
            'type': self.type,
            'registeredAt': self.registered_at.isoformat() if self.registered_at else None
        }

# 6. Detections Table
class Detection(db.Model):
    __tablename__ = 'detections'
    id = db.Column(db.Integer, primary_key=True)
    video_id = db.Column(db.Integer, db.ForeignKey('videos.id'), nullable=True)
    camera_id = db.Column(db.Integer, db.ForeignKey('cameras.id'), nullable=True)
    frame_number = db.Column(db.Integer, nullable=False)
    class_name = db.Column(db.String(50), nullable=False) # car, person, motorcycle
    confidence = db.Column(db.Float, nullable=False)
    box_x1 = db.Column(db.Integer, nullable=False)
    box_y1 = db.Column(db.Integer, nullable=False)
    box_x2 = db.Column(db.Integer, nullable=False)
    box_y2 = db.Column(db.Integer, nullable=False)

    def to_dict(self):
        return {
            'id': self.id,
            'videoId': self.video_id,
            'cameraId': self.camera_id,
            'frameNumber': self.frame_number,
            'className': self.class_name,
            'confidence': self.confidence,
            'box': [self.box_x1, self.box_y1, self.box_x2, self.box_y2]
        }

# 7. Violations Table
class Violation(db.Model):
    __tablename__ = 'violations'
    id = db.Column(db.Integer, primary_key=True)
    timestamp = db.Column(db.String(100), nullable=False)
    date = db.Column(db.String(50), nullable=False)
    vehicle = db.Column(db.String(100), nullable=False)
    vehicle_id = db.Column(db.Integer, db.ForeignKey('vehicles.id'), nullable=True)
    type = db.Column(db.String(100), nullable=False) # Helmet Violation, Speed Violation
    location = db.Column(db.String(255), nullable=False)
    speed = db.Column(db.String(50), default='N/A')
    image = db.Column(db.String(50), default='🚗')
    severity = db.Column(db.String(50), default='High') # High, Medium, Critical
    evidence_path = db.Column(db.String(500), nullable=True)
    source_job_id = db.Column(db.String(36), db.ForeignKey('processing_jobs.id'), nullable=True)
    license_plate = db.Column(db.String(24), nullable=True)
    plate_confidence = db.Column(db.Float, nullable=True)
    plate_crop_path = db.Column(db.String(500), nullable=True)
    plate_verified = db.Column(db.Boolean, default=False, nullable=False)
    plate_source = db.Column(db.String(30), nullable=True)

    def to_dict(self):
        return {
            'id': self.id,
            'timestamp': self.timestamp,
            'date': self.date,
            'vehicle': self.vehicle,
            'vehicleId': self.vehicle_id,
            'type': self.type,
            'location': self.location,
            'speed': self.speed,
            'image': self.image,
            'severity': self.severity,
            'evidencePath': self.evidence_path,
            'sourceJobId': self.source_job_id,
            'licensePlate': self.license_plate,
            'plateConfidence': self.plate_confidence,
            'plateCropPath': self.plate_crop_path,
            'plateVerified': self.plate_verified,
            'plateSource': self.plate_source,
        }


class ViolationCase(db.Model):
    """Operator workflow metadata kept separately from immutable detection facts."""
    __tablename__ = 'violation_cases'
    id = db.Column(db.Integer, primary_key=True)
    violation_id = db.Column(db.Integer, db.ForeignKey('violations.id'), unique=True, nullable=False)
    status = db.Column(db.String(30), default='New', nullable=False)
    assigned_user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=True)
    due_date = db.Column(db.String(10), nullable=True)
    priority = db.Column(db.String(20), default='Medium', nullable=False)
    note = db.Column(db.Text, default='', nullable=False)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    def to_dict(self):
        assignee = db.session.get(User, self.assigned_user_id) if self.assigned_user_id else None
        return {
            'violationId': self.violation_id,
            'status': self.status,
            'assignedUserId': self.assigned_user_id,
            'assignedUserName': assignee.name if assignee else None,
            'dueDate': self.due_date,
            'priority': self.priority,
            'note': self.note,
            'updatedAt': self.updated_at.isoformat() if self.updated_at else None,
        }


class ViolationAudit(db.Model):
    __tablename__ = 'violation_audits'
    id = db.Column(db.Integer, primary_key=True)
    violation_id = db.Column(db.Integer, db.ForeignKey('violations.id'), nullable=False)
    actor_user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=True)
    action = db.Column(db.String(80), nullable=False)
    detail = db.Column(db.Text, default='', nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)

    def to_dict(self):
        actor = db.session.get(User, self.actor_user_id) if self.actor_user_id else None
        return {
            'id': self.id,
            'action': self.action,
            'detail': self.detail,
            'actorName': actor.name if actor else 'System',
            'createdAt': self.created_at.isoformat() if self.created_at else None,
        }

# 8. Reports Table
class Report(db.Model):
    __tablename__ = 'reports'
    id = db.Column(db.Integer, primary_key=True)
    generated_at = db.Column(db.String(100), nullable=False)
    period = db.Column(db.String(50), nullable=False) # daily, weekly, monthly
    date_input = db.Column(db.String(50), nullable=False)
    total_violations = db.Column(db.Integer, default=0)
    high_severity = db.Column(db.Integer, default=0)

    def to_dict(self):
        return {
            'id': self.id,
            'generatedAt': self.generated_at,
            'period': self.period,
            'dateInput': self.date_input,
            'total': self.total_violations,
            'highSeverity': self.high_severity
        }

# 9. Notifications Table
class Notification(db.Model):
    __tablename__ = 'notifications'
    id = db.Column(db.Integer, primary_key=True)
    type = db.Column(db.String(50), nullable=False) # helmet, speed, triple, offline, system
    title = db.Column(db.String(150), nullable=False)
    message = db.Column(db.Text, nullable=False)
    time = db.Column(db.String(100), nullable=False)
    severity = db.Column(db.String(50), default='High')
    unread = db.Column(db.Boolean, default=True)
    icon = db.Column(db.String(10), default='🔔')

    def to_dict(self):
        return {
            'id': self.id,
            'type': self.type,
            'title': self.title,
            'message': self.message,
            'time': self.time,
            'severity': self.severity,
            'unread': self.unread,
            'icon': self.icon
        }

# 10. Settings Table
class Setting(db.Model):
    __tablename__ = 'settings'
    id = db.Column(db.Integer, primary_key=True)
    theme = db.Column(db.String(20), default='light') # light, dark
    language = db.Column(db.String(10), default='en') # en, ta, hi
    ai_confidence = db.Column(db.Float, default=0.5)
    notify_email = db.Column(db.Boolean, default=True)
    notify_sms = db.Column(db.Boolean, default=False)
    notify_in_app = db.Column(db.Boolean, default=True)
    critical_only_alerts = db.Column(db.Boolean, default=False)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=True)

    def to_dict(self):
        return {
            'id': self.id,
            'theme': self.theme,
            'language': self.language,
            'aiConfidence': self.ai_confidence,
            'notifyEmail': self.notify_email,
            'notifySms': self.notify_sms,
            'notifyInApp': self.notify_in_app,
            'criticalOnlyAlerts': self.critical_only_alerts,
            'userId': self.user_id
        }

# 11. Logs Table
class Log(db.Model):
    __tablename__ = 'logs'
    id = db.Column(db.Integer, primary_key=True)
    timestamp = db.Column(db.DateTime, default=datetime.utcnow)
    level = db.Column(db.String(20), default='INFO') # INFO, WARNING, ERROR
    message = db.Column(db.Text, nullable=False)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=True)

    def to_dict(self):
        return {
            'id': self.id,
            'timestamp': self.timestamp.isoformat() if self.timestamp else None,
            'level': self.level,
            'message': self.message,
            'userId': self.user_id
        }


# 12. e-Challan Drafts Table
class EChallan(db.Model):
    __tablename__ = 'e_challans'
    id = db.Column(db.Integer, primary_key=True)
    challan_number = db.Column(db.String(40), unique=True, nullable=False)
    violation_id = db.Column(db.Integer, db.ForeignKey('violations.id'), nullable=True)
    plate_number = db.Column(db.String(40), nullable=False)
    vehicle_label = db.Column(db.String(100), nullable=True)
    violation_type = db.Column(db.String(100), nullable=False)
    location = db.Column(db.String(255), nullable=False)
    section_code = db.Column(db.String(80), nullable=False, default='MV Act Sec 177')
    fine_amount = db.Column(db.Integer, nullable=False, default=1000)
    status = db.Column(db.String(30), nullable=False, default='Draft')  # Draft, Reviewed, Issued, Cancelled
    notes = db.Column(db.Text, nullable=True)
    issued_by_user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    violation = db.relationship('Violation', backref='challans')
    issuer = db.relationship('User', foreign_keys=[issued_by_user_id])

    def to_dict(self):
        return {
            'id': self.id,
            'challanNumber': self.challan_number,
            'violationId': self.violation_id,
            'plateNumber': self.plate_number,
            'vehicleLabel': self.vehicle_label,
            'violationType': self.violation_type,
            'location': self.location,
            'sectionCode': self.section_code,
            'fineAmount': self.fine_amount,
            'status': self.status,
            'notes': self.notes or '',
            'issuedByUserId': self.issued_by_user_id,
            'issuedByName': self.issuer.name if self.issuer else 'System',
            'evidencePath': self.violation.evidence_path if self.violation else None,
            'plateCropPath': self.violation.plate_crop_path if self.violation else None,
            'createdAt': self.created_at.isoformat() if self.created_at else None,
            'updatedAt': self.updated_at.isoformat() if self.updated_at else None,
        }


# 13. Privacy & Retention Policy Table
class PrivacyPolicy(db.Model):
    __tablename__ = 'privacy_policies'
    id = db.Column(db.Integer, primary_key=True)
    blur_faces = db.Column(db.Boolean, default=True)
    blur_plates = db.Column(db.Boolean, default=False)
    auto_anonymize = db.Column(db.Boolean, default=True)
    retention_days = db.Column(db.Integer, default=90)
    updated_by_user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=True)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    updater = db.relationship('User', foreign_keys=[updated_by_user_id])

    def to_dict(self):
        return {
            'id': self.id,
            'blurFaces': bool(self.blur_faces),
            'blurPlates': bool(self.blur_plates),
            'autoAnonymize': bool(self.auto_anonymize),
            'retentionDays': int(self.retention_days or 90),
            'updatedByName': self.updater.name if self.updater else 'Default policy',
            'updatedAt': self.updated_at.isoformat() if self.updated_at else None,
        }
