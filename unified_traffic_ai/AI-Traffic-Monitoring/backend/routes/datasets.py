from flask import Blueprint, jsonify
from services.dataset_manager import get_dataset_manager
from auth import token_required

datasets_bp = Blueprint('datasets', __name__)

dataset_manager = get_dataset_manager()

@datasets_bp.route('/summary', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def get_datasets_summary():
    """
    Get summary of all available datasets.
    
    GET /api/datasets/summary
    
    Response:
        {
            'total_datasets': 5,
            'available_datasets': ['helmet', 'speed', 'vehicle', ...],
            'total_samples': 15000,
            'total_classes': 20,
            'datasets_detail': { ... }
        }
    """
    try:
        summary = dataset_manager.get_dataset_summary()
        return jsonify(summary), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@datasets_bp.route('/<dataset_name>', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def get_dataset_info(dataset_name):
    """
    Get detailed information about a specific dataset.
    
    GET /api/datasets/{dataset_name}
    
    Response:
        {
            'name': 'helmet',
            'exists': true,
            'path': '/path/to/dataset',
            'classes': ['helmet', 'no_helmet'],
            'train_samples': 5000,
            'test_samples': 1000,
            'valid_samples': 1000,
            'nc': 2
        }
    """
    try:
        dataset = dataset_manager.get_dataset(dataset_name)
        if not dataset:
            return jsonify({'error': f'Dataset {dataset_name} not found'}), 404
        return jsonify(dataset), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@datasets_bp.route('/<dataset_name>/classes', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def get_dataset_classes(dataset_name):
    """
    Get class labels for a dataset.
    
    GET /api/datasets/{dataset_name}/classes
    
    Response:
        {
            'dataset': 'helmet',
            'classes': ['helmet', 'no_helmet'],
            'num_classes': 2
        }
    """
    try:
        classes = dataset_manager.get_class_labels(dataset_name)
        return jsonify({
            'dataset': dataset_name,
            'classes': classes,
            'num_classes': len(classes)
        }), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@datasets_bp.route('/<dataset_name>/training-config', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def get_training_config(dataset_name):
    """
    Get training configuration for a dataset.
    
    GET /api/datasets/{dataset_name}/training-config
    
    Response:
        {
            'dataset': 'helmet',
            'data_yaml': '/path/to/data.yaml',
            'classes': ['helmet', 'no_helmet'],
            'num_classes': 2,
            'train_samples': 5000,
            'val_samples': 1000,
            'test_samples': 1000
        }
    """
    try:
        config = dataset_manager.get_train_config(dataset_name)
        if not config.get('data_yaml'):
            return jsonify({'error': f'Dataset {dataset_name} not configured for training'}), 404
        return jsonify(config), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@datasets_bp.route('/statistics', methods=['GET'])
@token_required({'Admin', 'Operator', 'Viewer'})
def get_statistics():
    """
    Get statistics across all datasets.
    
    GET /api/datasets/statistics
    
    Response:
        {
            'total_samples': 15000,
            'total_classes': 20,
            'datasets': {
                'helmet': {
                    'samples': 5000,
                    'classes': 2,
                    'train': 3500,
                    'val': 1000,
                    'test': 500
                },
                ...
            }
        }
    """
    try:
        summary = dataset_manager.get_dataset_summary()
        
        statistics = {
            'total_samples': summary['total_samples'],
            'total_classes': summary['total_classes'],
            'datasets': {}
        }
        
        for name, detail in summary['datasets_detail'].items():
            if detail.get('exists'):
                statistics['datasets'][name] = {
                    'samples': detail.get('total_samples', 0),
                    'classes': detail.get('nc', 0),
                    'train': detail.get('train_samples', 0),
                    'val': detail.get('valid_samples', 0),
                    'test': detail.get('test_samples', 0),
                }
        
        return jsonify(statistics), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500
