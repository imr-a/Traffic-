from pathlib import Path

from services.model_loader import load_yolo_model, PROJECT_ROOT


MODEL_CONFIG = {
    'helmet': {
        'weights': ('unified_traffic.pt', 'best_helmet.pt', 'best.pt'),
        'data': PROJECT_ROOT / 'ai-model' / 'datasets' / 'helmet_dataset' / 'data.yaml',
    },
    'triple_riding': {
        'weights': ('unified_traffic.pt', 'best_triple.pt', 'triple.pt'),
        'data': PROJECT_ROOT / 'ai-model' / 'datasets' / 'triple_riding_dataset' / 'data.yaml',
    },
}


def _metric(value):
    return round(float(value), 4) if value is not None else None


def evaluate_model(model_name, split='val'):
    config = MODEL_CONFIG.get(model_name)
    if config is None:
        return {'error': f'Unknown model: {model_name}'}, 404

    model, model_path, load_error = load_yolo_model(None, config['weights'])
    data_path = Path(config['data'])
    if model is None:
        return {
            'error': 'A valid trained checkpoint is not available',
            'model': model_name,
            'modelPath': model_path,
            'details': load_error,
        }, 503
    if not data_path.is_file():
        return {
            'error': 'Evaluation dataset configuration is not available',
            'model': model_name,
            'dataPath': str(data_path),
        }, 503

    try:
        results = model.val(data=str(data_path), split=split, verbose=False)
        box_metrics = getattr(results, 'box', None)
        return {
            'model': model_name,
            'modelPath': model_path,
            'dataPath': str(data_path),
            'split': split,
            'metrics': {
                'precision': _metric(getattr(box_metrics, 'mp', None)),
                'recall': _metric(getattr(box_metrics, 'mr', None)),
                'mAP50': _metric(getattr(box_metrics, 'map50', None)),
                'mAP50_95': _metric(getattr(box_metrics, 'map', None)),
            },
        }, 200
    except Exception as error:
        return {
            'error': f'Model evaluation failed: {error}',
            'model': model_name,
            'modelPath': model_path,
            'dataPath': str(data_path),
        }, 500
