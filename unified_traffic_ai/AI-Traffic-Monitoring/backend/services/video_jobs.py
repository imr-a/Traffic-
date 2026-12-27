import os
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

from flask import current_app

from config import Config
from controllers.detection_controller import DetectionController
from database.db import db
from database.models import ProcessingJob


_executor = ThreadPoolExecutor(max_workers=int(os.getenv('VIDEO_WORKERS', '2')))
_jobs_lock = threading.Lock()


def _job_output_path(job_id):
    return os.path.join(Config.UPLOAD_FOLDER, f'{job_id}_analyzed.mp4')


def _update_job(job_id, **values):
    job = ProcessingJob.query.get(job_id)
    if job is None:
        return None
    for key, value in values.items():
        setattr(job, key, value)
    db.session.commit()
    return job


def _run_job(app, job_id):
    with app.app_context():
        job = ProcessingJob.query.get(job_id)
        if job is None:
            return
        try:
            _update_job(job_id, status='running', started_at=datetime.utcnow(), error=None)

            def progress_callback(current_frame, total_frames):
                progress = int((current_frame / total_frames) * 100) if total_frames else 0
                _update_job(job_id, progress=min(progress, 100), current_frame=current_frame, total_frames=total_frames)

            def cancel_callback():
                current_job = ProcessingJob.query.get(job_id)
                return current_job is None or current_job.cancel_requested

            result, status_code = DetectionController.process_video_upload(
                job.file_path,
                speed_limit=job.speed_limit,
                job_id=job.id,
                output_path=_job_output_path(job.id),
                progress_callback=progress_callback,
                cancel_callback=cancel_callback,
            )
            if status_code != 200:
                _update_job(job_id, status='failed', error=result.get('error', 'Video processing failed'), completed_at=datetime.utcnow())
            elif result.get('cancelled'):
                _update_job(job_id, status='cancelled', completed_at=datetime.utcnow())
            else:
                _update_job(
                    job_id,
                    status='completed',
                    progress=100,
                    current_frame=result.get('totalFrames', 0),
                    total_frames=result.get('totalFrames', 0),
                    violations_count=result.get('violationsCount', 0),
                    output_path=_job_output_path(job.id),
                    completed_at=datetime.utcnow(),
                )
        except Exception as error:
            db.session.rollback()
            _update_job(job_id, status='failed', error=str(error), completed_at=datetime.utcnow())
        finally:
            db.session.remove()


def submit_video_job(file_path, speed_limit=60):
    if not os.path.exists(file_path):
        return None, {'error': 'File not found'}, 404

    job_id = str(uuid.uuid4())
    job = ProcessingJob(id=job_id, file_path=file_path, speed_limit=float(speed_limit), status='queued')
    db.session.add(job)
    db.session.commit()
    _executor.submit(_run_job, current_app._get_current_object(), job_id)
    return job, None, 202


def get_job(job_id):
    return ProcessingJob.query.get(job_id)


def cancel_job(job_id):
    job = get_job(job_id)
    if job is None:
        return None, 'Job not found', 404
    if job.status in {'completed', 'failed', 'cancelled'}:
        return job, 'Job is no longer running', 409
    job.cancel_requested = True
    db.session.commit()
    return job, None, 202


def retry_job(job_id):
    job = get_job(job_id)
    if job is None:
        return None, 'Job not found', 404
    if job.status not in {'failed', 'cancelled'}:
        return job, 'Only failed or cancelled jobs can be retried', 409
    job.status = 'queued'
    job.progress = 0
    job.current_frame = 0
    job.violations_count = 0
    job.error = None
    job.cancel_requested = False
    job.completed_at = None
    db.session.commit()
    _executor.submit(_run_job, current_app._get_current_object(), job.id)
    return job, None, 202
