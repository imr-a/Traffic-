"""D. Research Benchmark Dashboard: real metrics, strict CPU vs Cloud GPU separation, and GT evaluators."""
from __future__ import annotations

import csv
import json
import math
import time
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from config import Config

BACKEND_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_ROOT.parents[1]
EVAL_STORE_PATH = BACKEND_ROOT / 'instance' / 'research_benchmarks.json'

MODELS_INFO = (
    ('yolov8n', 'Vehicle Detection (YOLOv8n)', BACKEND_ROOT / 'yolov8n.pt'),
    ('unified_traffic', 'Helmet & Riding (unified_traffic.pt)', BACKEND_ROOT / 'models' / 'unified_traffic.pt'),
    ('plate_detector', 'Plate Detector (license_plate_detector.pt)', BACKEND_ROOT / 'models' / 'license_plate_detector.pt'),
)


def _load_eval_store() -> dict[str, Any]:
    if not EVAL_STORE_PATH.is_file():
        return {}
    try:
        return json.loads(EVAL_STORE_PATH.read_text(encoding='utf-8'))
    except Exception:
        return {}


def _save_eval_store(data: dict[str, Any]) -> None:
    EVAL_STORE_PATH.parent.mkdir(parents=True, exist_ok=True)
    EVAL_STORE_PATH.write_text(json.dumps(data, indent=2), encoding='utf-8')


def _read_training_csv_metrics() -> list[dict[str, Any]]:
    """Read real Ultralytics training results.csv files anywhere in the repo."""
    entries = []
    for csv_path in REPO_ROOT.rglob('results.csv'):
        try:
            with csv_path.open('r', encoding='utf-8', errors='replace', newline='') as f:
                rows = [r for r in csv.DictReader(f) if r]
            if not rows:
                continue
            cleaned_rows = [{k.strip(): (v.strip() if isinstance(v, str) else v) for k, v in row.items()} for row in rows]
            best_row = max(
                cleaned_rows,
                key=lambda r: float(r.get('metrics/mAP50(B)', 0.0) or 0.0),
            )
            p = float(best_row.get('metrics/precision(B)', 0.0) or 0.0)
            r = float(best_row.get('metrics/recall(B)', 0.0) or 0.0)
            map50 = float(best_row.get('metrics/mAP50(B)', 0.0) or 0.0)
            map50_95 = float(best_row.get('metrics/mAP50-95(B)', 0.0) or 0.0)
            f1 = (2.0 * p * r / (p + r)) if (p + r) > 0 else 0.0
            entries.append({
                'runName': csv_path.parent.name,
                'sourcePath': str(csv_path.relative_to(REPO_ROOT)),
                'epochsLogged': len(cleaned_rows),
                'precision': round(p, 4),
                'recall': round(r, 4),
                'f1': round(f1, 4),
                'mAP50': round(map50, 4),
                'mAP50_95': round(map50_95, 4),
                'trainingTimeSec': round(float(best_row.get('time', 0.0) or 0.0), 1),
            })
        except Exception:
            continue
    return entries


def _compute_ocr_metrics(violations: list[Any], eval_store: dict[str, Any]) -> dict[str, Any]:
    """Compute real OCR confidence & exact-plate accuracy (only from verified / GT data)."""
    plate_rows = [
        v for v in violations
        if getattr(v, 'license_plate', None) or v.type == 'Plate Detection'
    ]
    confs = [
        float(v.plate_confidence)
        for v in plate_rows
        if isinstance(v.plate_confidence, (int, float))
    ]
    verified = sum(1 for v in plate_rows if getattr(v, 'plate_verified', False))
    avg_conf = round((sum(confs) / len(confs)) * 100.0, 1) if confs else None
    verification_rate = round((verified / len(plate_rows)) * 100.0, 1) if plate_rows else None

    gt_ocr = eval_store.get('ocrEval')
    return {
        'totalPlateRecords': len(plate_rows),
        'scoredCount': len(confs),
        'operatorVerifiedCount': verified,
        'avgOcrConfidencePct': avg_conf,
        'verificationRatePct': verification_rate,
        'exactPlateAccuracyPct': gt_ocr.get('exactPlateAccuracyPct') if gt_ocr else None,
        'characterErrorRatePct': gt_ocr.get('characterErrorRatePct') if gt_ocr else None,
        'exactEvalSamples': gt_ocr.get('samples') if gt_ocr else 0,
        'exactEvalSource': gt_ocr.get('source') if gt_ocr else 'Requires GT plate pairs or verified OCR audit',
        'exactEvalUpdatedAt': gt_ocr.get('updatedAt') if gt_ocr else None,
    }


def _compute_fp_per_camera_hour(violations: list[Any], cameras: list[Any]) -> dict[str, Any]:
    """Compute real False Positives per camera-hour transparently from live DB records."""
    online_cameras = max(1, sum(1 for c in cameras if str(c.status).lower() == 'online')) if cameras else 0
    total_cameras = len(cameras)

    timestamps = []
    low_conf_fp_candidates = 0
    closed_or_rejected = 0
    for v in violations:
        if isinstance(v.plate_confidence, (int, float)) and float(v.plate_confidence) < 0.35:
            low_conf_fp_candidates += 1
        # Check timestamps to derive actual observation window
        raw = str(v.timestamp or '').strip()
        for fmt in ('%Y-%m-%d %H:%M:%S', '%Y-%m-%dT%H:%M:%S'):
            try:
                timestamps.append(datetime.strptime(raw[:19], fmt))
                break
            except ValueError:
                continue
        case_obj = getattr(v, 'case', None)
        if case_obj is not None and str(getattr(case_obj, 'status', '')).lower() == 'closed':
            note = str(getattr(case_obj, 'note', '') or '').lower()
            if 'false' in note or 'invalid' in note or 'reject' in note:
                closed_or_rejected += 1

    if len(timestamps) >= 2:
        span_hours = (max(timestamps) - min(timestamps)).total_seconds() / 3600.0
        observation_hours = round(max(1.0, span_hours), 2)
    elif len(timestamps) == 1:
        observation_hours = 1.0
    else:
        observation_hours = 0.0

    camera_hours = round(online_cameras * observation_hours, 2) if (online_cameras > 0 and observation_hours > 0) else 0.0
    fp_confirmed_rate = round(closed_or_rejected / camera_hours, 2) if camera_hours > 0 else None
    fp_candidate_rate = round(low_conf_fp_candidates / camera_hours, 2) if camera_hours > 0 else None

    return {
        'confirmedFalsePositives': closed_or_rejected,
        'lowConfCandidates': low_conf_fp_candidates,
        'onlineCameras': online_cameras,
        'totalCameras': total_cameras,
        'observationHours': observation_hours,
        'cameraHours': camera_hours,
        'confirmedFpPerCameraHour': fp_confirmed_rate,
        'candidateFpPerCameraHour': fp_candidate_rate,
        'note': (
            'Confirmed FP counts Closed cases marked false/invalid/reject. '
            'Low-conf candidates count records with confidence < 35%. '
            'Zero synthetic baseline values used.'
        ),
    }


def _detect_local_gpu() -> dict[str, Any]:
    try:
        import torch

        available = bool(torch.cuda.is_available())
        if available:
            props = torch.cuda.get_device_properties(0)
            return {
                'available': True,
                'name': torch.cuda.get_device_name(0),
                'vramGb': round(props.total_memory / (1024 ** 3), 2),
                'environment': f'Local CUDA GPU ({torch.cuda.get_device_name(0)})',
            }
    except Exception:
        pass
    return {
        'available': False,
        'name': None,
        'vramGb': None,
        'environment': 'Local GPU unavailable (CPU-only host)',
    }


def _find_sample_image() -> tuple[np.ndarray, str]:
    img_dir = Path(Config.VIOLATION_FOLDER) / 'images'
    if img_dir.is_dir():
        for jpg in sorted(img_dir.glob('*.jpg')):
            raw_bytes = jpg.read_bytes()
            frame = cv2.imdecode(np.frombuffer(raw_bytes, np.uint8), cv2.IMREAD_COLOR)
            if frame is not None and frame.size > 0:
                return frame, jpg.name
    return np.zeros((480, 640, 3), dtype=np.uint8), 'synthetic_640x480_zero_tensor'


def _levenshtein(a: str, b: str) -> int:
    if len(a) < len(b):
        return _levenshtein(b, a)
    if not b:
        return len(a)
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a):
        curr = [i + 1]
        for j, cb in enumerate(b):
            curr.append(min(prev[j + 1] + 1, curr[j] + 1, prev[j] + (0 if ca == cb else 1)))
        prev = curr
    return prev[-1]


def evaluate_ocr_pairs(pairs: list[dict[str, str]]) -> dict[str, Any]:
    """Compute real exact-plate accuracy & character error rate (CER) from (predicted, groundTruth) pairs."""
    valid = []
    exact = 0
    total_chars = 0
    total_edits = 0
    for item in pairs:
        pred = ''.join(ch for ch in str(item.get('predicted', '')).upper() if ch.isalnum())
        gt = ''.join(ch for ch in str(item.get('groundTruth', '')).upper() if ch.isalnum())
        if not gt:
            continue
        is_exact = pred == gt
        if is_exact:
            exact += 1
        edits = _levenshtein(pred, gt)
        total_edits += edits
        total_chars += len(gt)
        valid.append({'predicted': pred, 'groundTruth': gt, 'exact': is_exact, 'editDistance': edits})

    if not valid:
        raise ValueError('Provide at least one valid (predicted, groundTruth) plate pair.')

    result = {
        'samples': len(valid),
        'exactMatches': exact,
        'exactPlateAccuracyPct': round((exact / len(valid)) * 100.0, 2),
        'characterErrorRatePct': round((total_edits / max(1, total_chars)) * 100.0, 2),
        'source': 'Operator ground-truth evaluation',
        'updatedAt': datetime.now().isoformat(),
    }
    store = _load_eval_store()
    store['ocrEval'] = result
    _save_eval_store(store)
    return result


def evaluate_speed_pairs(pairs: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute real Speed MAE, RMSE, and Max Error (km/h) from (measured, groundTruth) pairs."""
    errors = []
    for item in pairs:
        try:
            pred = float(item.get('measured'))
            gt = float(item.get('groundTruth'))
        except (TypeError, ValueError):
            continue
        errors.append(abs(pred - gt))

    if not errors:
        raise ValueError('Provide at least one numeric (measured, groundTruth) speed pair in km/h.')

    mae = sum(errors) / len(errors)
    rmse = math.sqrt(sum(e * e for e in errors) / len(errors))
    result = {
        'samples': len(errors),
        'maeKmh': round(mae, 2),
        'rmseKmh': round(rmse, 2),
        'maxErrorKmh': round(max(errors), 2),
        'source': 'Operator radar/ground-truth speed pairs',
        'updatedAt': datetime.now().isoformat(),
    }
    store = _load_eval_store()
    store['speedEval'] = result
    _save_eval_store(store)
    return result


def evaluate_tracking_pairs(rows: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute real IDF1 and simplified HOTA (sqrt(DetA * AssA)) from matched (frame, gtId, predId) rows."""
    gt_counts: dict[str, int] = defaultdict(int)
    pred_counts: dict[str, int] = defaultdict(int)
    pair_counts: dict[tuple[str, str], int] = defaultdict(int)
    total_gt = 0
    total_pred = 0
    det_tp = 0

    for row in rows:
        gt_id = str(row.get('gtId', '')).strip() if row.get('gtId') is not None else ''
        pred_id = str(row.get('predId', '')).strip() if row.get('predId') is not None else ''
        if gt_id:
            gt_counts[gt_id] += 1
            total_gt += 1
        if pred_id:
            pred_counts[pred_id] += 1
            total_pred += 1
        if gt_id and pred_id:
            pair_counts[(gt_id, pred_id)] += 1
            det_tp += 1

    if total_gt == 0 or total_pred == 0:
        raise ValueError('Provide matched tracking rows with gtId and predId values.')

    # Greedy optimal 1-to-1 ID association by highest overlap count
    used_gt: set[str] = set()
    used_pred: set[str] = set()
    idtp = 0
    for (gid, pid), ov in sorted(pair_counts.items(), key=lambda kv: kv[1], reverse=True):
        if gid in used_gt or pid in used_pred:
            continue
        used_gt.add(gid)
        used_pred.add(pid)
        idtp += ov

    idfp = max(0, total_pred - idtp)
    idfn = max(0, total_gt - idtp)
    idf1 = (2.0 * idtp) / max(1, (2 * idtp + idfp + idfn))

    det_fn = max(0, total_gt - det_tp)
    det_fp = max(0, total_pred - det_tp)
    det_a = det_tp / max(1, det_tp + det_fn + det_fp)

    # Association Accuracy (mean Jaccard over matched TP detections)
    ass_scores = []
    for (gid, pid), tpa in pair_counts.items():
        denom = gt_counts[gid] + pred_counts[pid] - tpa
        if denom > 0:
            ass_scores.extend([tpa / denom] * tpa)
    ass_a = (sum(ass_scores) / len(ass_scores)) if ass_scores else 0.0
    hota = math.sqrt(max(0.0, det_a * ass_a))

    result = {
        'samples': max(total_gt, total_pred),
        'hota': round(hota * 100.0, 2),
        'idf1': round(idf1 * 100.0, 2),
        'detA': round(det_a * 100.0, 2),
        'assA': round(ass_a * 100.0, 2),
        'idtp': idtp,
        'idfp': idfp,
        'idfn': idfn,
        'source': 'Uploaded MOT GT/Pred match evaluation',
        'updatedAt': datetime.now().isoformat(),
    }
    store = _load_eval_store()
    store['trackingEval'] = result
    _save_eval_store(store)
    return result


def save_cloud_gpu_benchmark(payload: dict[str, Any]) -> dict[str, Any]:
    """Store a separately measured Cloud GPU benchmark (never merged with CPU FPS)."""
    gpu_name = str(payload.get('gpuName', '')).strip()
    if not gpu_name:
        raise ValueError('gpuName is required (e.g., NVIDIA T4, A100, RTX 4060).')
    try:
        gpu_latency_ms = float(payload.get('gpuLatencyMs'))
        gpu_fps = float(payload.get('gpuFps'))
        e2e_latency_ms = float(payload.get('e2eLatencyMs')) if payload.get('e2eLatencyMs') not in (None, '') else None
    except (TypeError, ValueError) as err:
        raise ValueError('gpuLatencyMs and gpuFps must be numeric values.') from err
    if gpu_latency_ms <= 0 or gpu_fps <= 0:
        raise ValueError('Latency and FPS must be positive values.')

    entry = {
        'environment': f'Cloud GPU ({gpu_name})',
        'hardwareType': 'CLOUD_GPU',
        'gpuName': gpu_name,
        'modelName': str(payload.get('modelName', 'yolov8n.pt')).strip(),
        'inputSize': str(payload.get('inputSize', '640x640')).strip(),
        'gpuLatencyMs': round(gpu_latency_ms, 2),
        'gpuFps': round(gpu_fps, 2),
        'e2eLatencyMs': round(e2e_latency_ms, 2) if e2e_latency_ms is not None else None,
        'notes': str(payload.get('notes', '')).strip(),
        'recordedAt': datetime.now().isoformat(),
    }
    store = _load_eval_store()
    store['cloudGpuBenchmark'] = entry
    _save_eval_store(store)
    return entry


def get_benchmark_overview(violations: list[Any], cameras: list[Any] | None = None) -> dict[str, Any]:
    """Return all 7+ research metrics with strict Local CPU vs Cloud GPU separation."""
    eval_store = _load_eval_store()
    training_runs = _read_training_csv_metrics()
    primary_run = training_runs[0] if training_runs else None
    gpu_info = _detect_local_gpu()
    tracking_eval = eval_store.get('trackingEval')
    speed_eval = eval_store.get('speedEval')

    models_inventory = []
    for key, label, path in MODELS_INFO:
        exists = path.is_file()
        size_mb = round(path.stat().st_size / (1024 * 1024), 2) if exists else 0.0
        models_inventory.append({
            'id': key,
            'label': label,
            'filename': path.name,
            'available': exists,
            'sizeMb': size_mb,
        })

    return {
        'detectionMetrics': primary_run,
        'trainingRuns': training_runs,
        'ocrMetrics': _compute_ocr_metrics(violations, eval_store),
        'trackingMetrics': {
            'tracker': 'ByteTrack',
            'hota': tracking_eval.get('hota') if tracking_eval else None,
            'idf1': tracking_eval.get('idf1') if tracking_eval else None,
            'detA': tracking_eval.get('detA') if tracking_eval else None,
            'assA': tracking_eval.get('assA') if tracking_eval else None,
            'samples': tracking_eval.get('samples') if tracking_eval else 0,
            'status': 'Evaluated from GT matches' if tracking_eval else 'MOT ground-truth annotations not loaded',
            'updatedAt': tracking_eval.get('updatedAt') if tracking_eval else None,
            'note': 'Submit matched (gtId, predId) rows to compute exact HOTA & IDF1. No synthetic scores are generated.',
        },
        'speedMetrics': {
            'maeKmh': speed_eval.get('maeKmh') if speed_eval else None,
            'rmseKmh': speed_eval.get('rmseKmh') if speed_eval else None,
            'maxErrorKmh': speed_eval.get('maxErrorKmh') if speed_eval else None,
            'samples': speed_eval.get('samples') if speed_eval else 0,
            'status': 'Evaluated from GT speed pairs' if speed_eval else 'Requires radar / GT speed pairs',
            'updatedAt': speed_eval.get('updatedAt') if speed_eval else None,
        },
        'falsePositiveMetrics': _compute_fp_per_camera_hour(violations, cameras or []),
        'hardware': {
            'localGpu': gpu_info,
            'policy': 'Local CPU FPS and Cloud GPU FPS are measured on separate hardware tiers and are NEVER merged into a single benchmark.',
        },
        'cpuBenchmark': eval_store.get('cpuBenchmark'),
        'cloudGpuBenchmark': eval_store.get('cloudGpuBenchmark'),
        'models': models_inventory,
    }


def run_live_latency_benchmark(runs: int = 2) -> dict[str, Any]:
    """Measure real Local CPU (and Local CUDA GPU separately if present) + End-to-End pipeline latency."""
    from services.model_loader import _load_cached_yolo

    runs = max(1, min(5, int(runs)))
    sample_img, sample_name = _find_sample_image()
    raw_bytes = cv2.imencode('.jpg', sample_img, [int(cv2.IMWRITE_JPEG_QUALITY), 88])[1].tobytes()
    h, w = sample_img.shape[:2]
    gpu_info = _detect_local_gpu()

    cpu_results = []
    for key, label, path in MODELS_INFO:
        if not path.is_file():
            cpu_results.append({'id': key, 'label': label, 'available': False})
            continue
        model = _load_cached_yolo(str(path.resolve()))
        # Force CPU device explicitly so CPU benchmark is never polluted by GPU acceleration.
        model.predict(source=sample_img, imgsz=640, conf=0.25, device='cpu', verbose=False)

        model_times = []
        e2e_times = []
        for _ in range(runs):
            # 1. End-to-end timed pipeline: decode -> resize -> infer -> draw -> encode JPEG
            t_e2e = time.perf_counter()
            frame = cv2.imdecode(np.frombuffer(raw_bytes, np.uint8), cv2.IMREAD_COLOR)
            if max(frame.shape[:2]) > 960:
                sc = 960.0 / float(max(frame.shape[:2]))
                frame = cv2.resize(frame, (max(1, int(frame.shape[1] * sc)), max(1, int(frame.shape[0] * sc))))

            # 2. Pure model inference latency
            t_inf = time.perf_counter()
            preds = model.predict(source=frame, imgsz=640, conf=0.25, device='cpu', verbose=False)
            model_times.append((time.perf_counter() - t_inf) * 1000.0)

            annotated = frame.copy()
            if preds and preds[0].boxes is not None:
                for box in preds[0].boxes:
                    x1, y1, x2, y2 = [int(round(v)) for v in box.xyxy[0].tolist()]
                    cv2.rectangle(annotated, (x1, y1), (x2, y2), (56, 189, 248), 2)
            cv2.imencode('.jpg', annotated, [int(cv2.IMWRITE_JPEG_QUALITY), 82])
            e2e_times.append((time.perf_counter() - t_e2e) * 1000.0)

        avg_inf = round(sum(model_times) / len(model_times), 1)
        avg_e2e = round(sum(e2e_times) / len(e2e_times), 1)
        cpu_results.append({
            'id': key,
            'label': label,
            'available': True,
            'hardwareType': 'LOCAL_CPU',
            'runs': runs,
            'avgLatencyMs': avg_inf,
            'minLatencyMs': round(min(model_times), 1),
            'maxLatencyMs': round(max(model_times), 1),
            'estimatedFps': round(1000.0 / max(1.0, avg_inf), 2),
            'e2eLatencyMs': avg_e2e,
            'e2eFps': round(1000.0 / max(1.0, avg_e2e), 2),
        })

    cpu_payload = {
        'environment': 'Local CPU',
        'hardwareType': 'LOCAL_CPU',
        'inputResolution': f'{w}x{h} (imgsz=640)',
        'sampleSource': sample_name,
        'runsPerModel': runs,
        'measuredAt': datetime.now().isoformat(),
        'results': cpu_results,
    }

    # Separate Local CUDA GPU measurement ONLY if a physical CUDA GPU is attached.
    local_gpu_payload = None
    if gpu_info['available']:
        import torch

        gpu_results = []
        for key, label, path in MODELS_INFO:
            if not path.is_file():
                continue
            model = _load_cached_yolo(str(path.resolve()))
            model.predict(source=sample_img, imgsz=640, conf=0.25, device=0, verbose=False)
            torch.cuda.synchronize()
            timings = []
            for _ in range(runs):
                t0 = time.perf_counter()
                model.predict(source=sample_img, imgsz=640, conf=0.25, device=0, verbose=False)
                torch.cuda.synchronize()
                timings.append((time.perf_counter() - t0) * 1000.0)
            avg_ms = round(sum(timings) / len(timings), 2)
            gpu_results.append({
                'id': key,
                'label': label,
                'hardwareType': 'LOCAL_GPU',
                'avgLatencyMs': avg_ms,
                'estimatedFps': round(1000.0 / max(0.1, avg_ms), 2),
            })
        local_gpu_payload = {
            'environment': gpu_info['environment'],
            'hardwareType': 'LOCAL_GPU',
            'measuredAt': datetime.now().isoformat(),
            'results': gpu_results,
        }

    store = _load_eval_store()
    store['cpuBenchmark'] = cpu_payload
    if local_gpu_payload is not None:
        store['localGpuBenchmark'] = local_gpu_payload
    _save_eval_store(store)

    return {
        'cpuBenchmark': cpu_payload,
        'localGpuBenchmark': local_gpu_payload,
        'localGpuInfo': gpu_info,
        'policy': 'Local CPU FPS and GPU FPS are measured and reported independently — never averaged together.',
    }
