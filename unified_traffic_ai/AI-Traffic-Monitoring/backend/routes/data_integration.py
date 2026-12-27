from flask import Blueprint, jsonify
from services.data_integration import get_data_integration_service
from auth import token_required

data_integration_bp = Blueprint('data_integration', __name__)

service = get_data_integration_service()

@data_integration_bp.route('/pipelines', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def get_pipelines():
    """
    Get all data pipeline configurations.
    
    GET /api/data-integration/pipelines
    
    Response:
        {
            'helmet': { ... },
            'speed': { ... },
            'vehicle': { ... },
            'triple_riding': { ... },
            'number_plate': { ... }
        }
    """
    try:
        pipelines = service.get_all_pipelines()
        return jsonify(pipelines), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@data_integration_bp.route('/pipelines/<violation_type>', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def get_pipeline(violation_type):
    """
    Get data pipeline configuration for a specific violation type.
    
    GET /api/data-integration/pipelines/{violation_type}
    
    Response:
        {
            'violation_type': 'helmet',
            'model_type': 'classification',
            'dataset': { ... },
            'training_config': { ... }
        }
    """
    try:
        pipeline = service.get_data_pipeline_config(violation_type)
        if 'error' in pipeline:
            return jsonify(pipeline), 404
        return jsonify(pipeline), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@data_integration_bp.route('/training-summary', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def get_training_summary():
    """
    Get summary of available training data for all violation types.
    
    GET /api/data-integration/training-summary
    
    Response:
        {
            'total_violation_types': 5,
            'total_training_samples': 15000,
            'violation_types': { ... }
        }
    """
    try:
        summary = service.get_training_data_summary()
        return jsonify(summary), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@data_integration_bp.route('/classes/<violation_type>', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def get_classes(violation_type):
    """
    Get class mapping for a specific violation type.
    
    GET /api/data-integration/classes/{violation_type}
    
    Response:
        {
            'violation_type': 'helmet',
            'classes': {
                '0': 'person_with_helmet',
                '1': 'person_without_helmet'
            }
        }
    """
    try:
        class_mapping = service.get_class_mapping(violation_type)
        if not class_mapping:
            return jsonify({'error': f'Unknown violation type: {violation_type}'}), 404
        return jsonify({
            'violation_type': violation_type,
            'classes': class_mapping
        }), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@data_integration_bp.route('/inference-prep/<violation_type>', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def get_inference_preparation(violation_type):
    """
    Get inference preparation details for a violation type.
    
    GET /api/data-integration/inference-prep/{violation_type}
    
    Response:
        {
            'violation_type': 'helmet',
            'class_mapping': { ... },
            'preprocessing': { ... },
            'postprocessing': { ... }
        }
    """
    try:
        prep = service.get_inference_preparation(violation_type)
        return jsonify(prep), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@data_integration_bp.route('/status', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def get_integration_status():
    """
    Get overall data integration status.
    
    GET /api/data-integration/status
    
    Response:
        {
            'status': 'ready',
            'datasets_loaded': true,
            'pipelines_configured': 5,
            'training_data_available': true
        }
    """
    try:
        summary = service.get_training_data_summary()
        available = sum(1 for v in summary['violation_types'].values() if v.get('exists', False))
        
        return jsonify({
            'status': 'ready' if available > 0 else 'partial',
            'datasets_loaded': True,
            'pipelines_configured': summary['total_violation_types'],
            'datasets_available': available,
            'total_training_samples': summary['total_training_samples'],
            'training_data_available': summary['total_training_samples'] > 0
        }), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500
