from pathlib import Path
from uuid import uuid4

from flask import Blueprint, current_app, jsonify, request
from werkzeug.utils import secure_filename

from auth import token_required
from config import Config
from database.models import Camera, Violation
from services.heatmap_service import build_zone_heatmap, generate_video_heatmap

heatmap_bp = Blueprint('heatmap', __name__)
ALLOWED_VIDEO_EXTENSIONS = {'mp4', 'avi', 'mov', 'mkv', 'flv', 'wmv', 'webm'}


@heatmap_bp.route('/zones', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def get_zone_heatmap():
    """Return live aggregated camera & violation heatmap metrics from the database."""
    cameras = Camera.query.order_by(Camera.id.asc()).all()
    violations = Violation.query.order_by(Violation.id.desc()).all()
    return jsonify(build_zone_heatmap(cameras, violations)), 200


@heatmap_bp.route('/video', methods=['POST'])
@token_required({'Admin', 'Operator'})
def video_heatmap():
    """Generate a real YOLOv8n vehicle-density heatmap from an uploaded road video."""
    upload = request.files.get('file')
    if not upload or not upload.filename:
        return jsonify({'error': 'Upload a traffic video file first.'}), 400
    extension = Path(secure_filename(upload.filename)).suffix.lower().lstrip('.')
    if extension not in ALLOWED_VIDEO_EXTENSIONS:
        return jsonify({'error': 'Unsupported video format. Upload MP4, AVI, MOV, MKV, FLV, WMV, or WebM.'}), 400

    colormap = request.args.get('colormap', 'turbo')
    temp_dir = Path(Config.UPLOAD_FOLDER)
    temp_dir.mkdir(parents=True, exist_ok=True)
    source_path = temp_dir / f'heatmap_{uuid4().hex}.{extension}'
    try:
        upload.save(source_path)
        result = generate_video_heatmap(source_path, colormap=colormap)
    except (RuntimeError, ValueError) as error:
        return jsonify({'error': str(error)}), 422
    except Exception:
        current_app.logger.exception('Video heatmap generation failed for %s', upload.filename)
        return jsonify({'error': 'Heatmap generation failed. Verify the video and local YOLO model.'}), 500
    finally:
        source_path.unlink(missing_ok=True)

    return jsonify(result), 200
