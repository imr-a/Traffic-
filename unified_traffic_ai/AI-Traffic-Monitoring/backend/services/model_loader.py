import os
from functools import lru_cache
from pathlib import Path

os.environ.setdefault('TORCH_FORCE_NO_WEIGHTS_ONLY_LOAD', '1')

try:
    from ultralytics import YOLO
except ImportError:
    YOLO = None


BACKEND_ROOT = Path(__file__).resolve().parents[1]
PROJECT_ROOT = Path(__file__).resolve().parents[2]
MODELS_ROOT = BACKEND_ROOT / 'models'
WEIGHTS_ROOT = PROJECT_ROOT / 'ai-model' / 'weights'
UNIFIED_MODEL_RELATIVE = 'backend/models/unified_traffic.pt'


def resolve_weight_path(configured_path, candidates):
    paths = []
    if configured_path:
        paths.append(Path(configured_path))
    paths.append(MODELS_ROOT / 'unified_traffic.pt')
    paths.append(PROJECT_ROOT.parent / 'runs' / 'unified_traffic-3' / 'weights' / 'best.pt')
    paths.extend(MODELS_ROOT / candidate for candidate in candidates)
    paths.extend(WEIGHTS_ROOT / candidate for candidate in candidates)

    for path in paths:
        if not path.is_absolute():
            path = PROJECT_ROOT / path
        if path.is_file() and path.stat().st_size > 100_000:
            return path.resolve()
    return None


@lru_cache(maxsize=4)
def _load_cached_yolo(weight_path_str):
    return YOLO(weight_path_str)


def load_yolo_model(configured_path, candidates):
    weight_path = resolve_weight_path(configured_path, candidates)
    if YOLO is None or weight_path is None:
        return None, str(weight_path) if weight_path else None, 'valid YOLO weights were not found'

    try:
        return _load_cached_yolo(str(weight_path)), str(weight_path), None
    except Exception as error:
        return None, str(weight_path), str(error)
