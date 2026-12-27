import os
import json
from uuid import uuid4
from flask import Blueprint, request, jsonify, send_file
from werkzeug.utils import secure_filename
from services.yolo11_detection import Yolo11DetectionService
from config import Config

yolo11_analysis_bp = Blueprint('yolo11_analysis', __name__)

# Initialize YOLO11 service with the model
PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
TRAINED_MODEL_PATH_3 = os.path.join(PROJECT_ROOT, 'runs', 'unified_traffic-3', 'weights', 'best.pt')
TRAINED_MODEL_PATH_1 = os.path.join(PROJECT_ROOT, 'runs', 'unified_traffic', 'weights', 'best.pt')
BASE_MODEL_PATH = os.path.join(PROJECT_ROOT, 'models', 'AI-Traffic-Monitoring', 'ai-model', 'weights', 'yolo11l.pt')
FAST_MODEL_PATH = os.path.join(PROJECT_ROOT, 'AI-Traffic-Monitoring', 'backend', 'yolov8n.pt')

# Use standard general object detection model (person, motorcycle, bus, car, truck, etc.) for Video Analysis
YOLO11_MODEL_PATH = (
    FAST_MODEL_PATH if os.path.isfile(FAST_MODEL_PATH)
    else BASE_MODEL_PATH
)

yolo11_service = Yolo11DetectionService(YOLO11_MODEL_PATH)

ALLOWED_VIDEO_EXTENSIONS = {'mp4', 'avi', 'mov', 'mkv', 'flv', 'wmv', 'webm'}

def allowed_video_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_VIDEO_EXTENSIONS

@yolo11_analysis_bp.route('/analyze-video', methods=['POST'])
def analyze_video():
    """
    Analyzes a video file using YOLO11 and returns detections.
    Accepts either a file upload or a file path.
    
    POST /yolo11/analyze-video
    Request:
        - file: (multipart) video file to analyze, OR
        - filePath: (JSON) path to existing video file
        - saveOutput: (JSON, optional) whether to save annotated video (default: true)
    
    Response:
        {
            'message': 'Video analyzed successfully',
            'metadata': { ... },
            'detections': [ ... ],
            'outputVideoPath': '/uploads/...',
            'statistics': { ... }
        }
    """
    video_path = None
    
    try:
        # Check if file is uploaded or path is provided
        if 'file' in request.files:
            file = request.files['file']
            if file and file.filename and allowed_video_file(file.filename):
                filename = secure_filename(file.filename)
                filename = f"{uuid4().hex}_{filename}"
                video_path = os.path.join(Config.UPLOAD_FOLDER, filename)
                file.save(video_path)
            else:
                return jsonify({'error': 'Invalid video file format'}), 400
        else:
            data = request.get_json(silent=True) or {}
            video_path = data.get('filePath')
            if not video_path:
                return jsonify({'error': 'Either file upload or filePath is required'}), 400

        if not os.path.exists(video_path):
            return jsonify({'error': f'Video file not found: {video_path}'}), 404

        # Get analysis parameters
        save_output = request.args.get('saveOutput', 'true').lower() == 'true'
        confidence = float(request.args.get('confidence', 0.25))

        # Prepare output path if saving
        output_video_path = None
        if save_output:
            base_name = os.path.splitext(os.path.basename(video_path))[0]
            output_video_path = os.path.join(Config.UPLOAD_FOLDER, f"{base_name}_analyzed.mp4")

        # Analyze video
        print(f"Starting YOLO11 analysis on video: {video_path}")
        all_detections, output_path, metadata = yolo11_service.analyze_video(
            video_path, 
            output_video_path,
            confidence
        )

        # Prepare statistics
        statistics = {
            'totalDetections': metadata['total_detections'],
            'classDistribution': metadata['class_counts'],
            'averageDetectionsPerFrame': (
                metadata['total_detections'] / metadata['total_frames'] 
                if metadata['total_frames'] > 0 else 0
            )
        }

        response_data = {
            'message': 'Video analyzed successfully',
            'metadata': metadata,
            'statistics': statistics,
            'totalFramesProcessed': len(all_detections),
            'outputVideoPath': f"/uploads/{os.path.basename(output_path)}" if output_path else None,
            'detectionsSummary': {
                'totalDetections': metadata['total_detections'],
                'classCount': metadata['class_counts'],
                'framesWithDetections': sum(1 for d in all_detections if d['detections'])
            }
        }

        return jsonify(response_data), 200

    except FileNotFoundError as e:
        return jsonify({'error': str(e)}), 404
    except ValueError as e:
        return jsonify({'error': str(e)}), 400
    except Exception as e:
        print(f"Error analyzing video: {e}")
        return jsonify({'error': f'Error analyzing video: {str(e)}'}), 500


@yolo11_analysis_bp.route('/detect-frame', methods=['POST'])
def detect_frame():
    """
    Detects objects in a single frame using YOLO11.
    
    POST /yolo11/detect-frame
    Request (multipart):
        - frame: image file to analyze
    
    Response:
        {
            'detections': [ ... ],
            'frameInfo': { width, height, ... }
        }
    """
    try:
        if 'frame' not in request.files:
            return jsonify({'error': 'No frame provided'}), 400

        file = request.files['frame']
        if not file or file.filename == '':
            return jsonify({'error': 'No selected frame'}), 400

        # Read frame
        import numpy as np
        from PIL import Image
        import io
        
        img = Image.open(io.BytesIO(file.read()))
        frame = np.array(img)

        # Detect objects
        detections, annotated_frame = yolo11_service.detect_objects_with_visualization(frame)

        frame_info = {
            'width': frame.shape[1],
            'height': frame.shape[0],
            'channels': frame.shape[2] if len(frame.shape) > 2 else 1
        }

        return jsonify({
            'detections': detections,
            'frameInfo': frame_info,
            'totalDetections': len(detections)
        }), 200

    except Exception as e:
        print(f"Error detecting frame: {e}")
        return jsonify({'error': f'Error detecting frame: {str(e)}'}), 500


@yolo11_analysis_bp.route('/status', methods=['GET'])
def status():
    """
    Returns YOLO11 service status and model information.
    """
    model_loaded = yolo11_service.model is not None
    
    return jsonify({
        'engine': 'YOLOv11',
        'modelLoaded': model_loaded,
        'modelPath': yolo11_service.model_path,
        'status': 'ready' if model_loaded else 'error'
    }), 200 if model_loaded else 503
