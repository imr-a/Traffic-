import os
from flask import Blueprint, request, jsonify, send_file
from controllers.detection_controller import DetectionController
from services.model_metrics import evaluate_model
from services.video_jobs import cancel_job, get_job, retry_job, submit_video_job
from auth import token_required

detection_bp = Blueprint('detection', __name__)

@detection_bp.route('/process-video', methods=['POST'])
@token_required({'Admin', 'Operator'})
def process_video():
    data = request.get_json() or {}
    file_path = data.get('filePath')
    speed_limit = data.get('speedLimit', 60)
    
    if not file_path:
        return jsonify({'error': 'filePath is required'}), 400
        
    job, error, status_code = submit_video_job(file_path, speed_limit)
    if error:
        return jsonify(error), status_code
    return jsonify({
        'message': 'Video processing queued',
        'job': job.to_dict(),
        'statusUrl': f'/api/detection/jobs/{job.id}',
    }), status_code


@detection_bp.route('/jobs/<job_id>', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def job_status(job_id):
    job = get_job(job_id)
    if job is None:
        return jsonify({'error': 'Processing job not found'}), 404
    return jsonify(job.to_dict()), 200


@detection_bp.route('/jobs/<job_id>/cancel', methods=['POST'])
@token_required({'Admin', 'Operator'})
def cancel_processing_job(job_id):
    job, error, status_code = cancel_job(job_id)
    if error:
        return jsonify({'error': error}), status_code
    return jsonify(job.to_dict()), status_code


@detection_bp.route('/jobs/<job_id>/retry', methods=['POST'])
@token_required({'Admin', 'Operator'})
def retry_processing_job(job_id):
    job, error, status_code = retry_job(job_id)
    if error:
        return jsonify({'error': error}), status_code
    return jsonify(job.to_dict()), status_code


@detection_bp.route('/jobs/<job_id>/download', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def download_processing_result(job_id):
    job = get_job(job_id)
    if job is None:
        return jsonify({'error': 'Processing job not found'}), 404
    if job.status != 'completed' or not job.output_path or not os.path.isfile(job.output_path):
        return jsonify({'error': 'A completed result is not available'}), 404
    return send_file(job.output_path, as_attachment=True, download_name=f'{job.id}_analyzed.mp4')

@detection_bp.route('/stream-status', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def stream_status():
    # Returns simulated state of active RTSP inference loops
    return jsonify({
        'engine': 'YOLOv8n',
        'activeStreamsCount': 3,
        'averageFps': 29.8,
        'gpuAcceleration': False,
        'uptime': '14h 25m',
        'models': {
            'helmet': {
                'available': DetectionController.helmet_service.model_available,
                'path': DetectionController.helmet_service.model_path,
            },
            'tripleRiding': {
                'available': DetectionController.triple_service.model_available,
                'path': DetectionController.triple_service.model_path,
            },
            'speed': {
                'available': True,
                'pixelsPerMeter': DetectionController.speed_service.pixels_per_meter,
                'fps': DetectionController.speed_service.fps,
            },
        },
    }), 200


@detection_bp.route('/model-metrics/<model_name>', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def model_metrics(model_name):
    response, status_code = evaluate_model(model_name)
    return jsonify(response), status_code
