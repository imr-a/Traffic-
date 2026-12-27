"""C. Weather Robustness: Day, Night, Rain, and Fog real YOLOv8n detection comparison."""
from __future__ import annotations

import base64
import time
from pathlib import Path
from typing import Any

import cv2
import numpy as np

BACKEND_ROOT = Path(__file__).resolve().parents[1]
VEHICLE_MODEL_CANDIDATES = (
    BACKEND_ROOT / 'yolov8n.pt',
    BACKEND_ROOT / 'models' / 'yolov8n.pt',
)
VEHICLE_CLASSES = {1: 'Bicycle', 2: 'Car', 3: 'Motorcycle', 5: 'Bus', 7: 'Truck'}


def _encode_jpeg_data_url(image: np.ndarray, quality: int = 80) -> str:
    ok, buf = cv2.imencode('.jpg', image, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
    if not ok:
        return ''
    return f"data:image/jpeg;base64,{base64.b64encode(buf.tobytes()).decode('ascii')}"


def _resize_max_side(image: np.ndarray, max_side: int = 960) -> np.ndarray:
    h, w = image.shape[:2]
    if max(h, w) <= max_side:
        return image
    scale = max_side / float(max(h, w))
    return cv2.resize(image, (max(1, int(w * scale)), max(1, int(h * scale))), interpolation=cv2.INTER_AREA)


def _load_vehicle_model():
    from services.model_loader import _load_cached_yolo

    for candidate in VEHICLE_MODEL_CANDIDATES:
        if candidate.is_file():
            return _load_cached_yolo(str(candidate.resolve()))
    raise RuntimeError('Local YOLOv8n vehicle model was not found.')


def _apply_night(image: np.ndarray) -> np.ndarray:
    """Gamma darkening + cool ambient tint + subtle low-light sensor noise."""
    norm = image.astype(np.float32) / 255.0
    dark = np.power(norm, 2.35) * 0.62
    # Slightly cool blue shadows
    dark[:, :, 0] = np.clip(dark[:, :, 0] * 1.12, 0.0, 1.0)
    dark[:, :, 2] = np.clip(dark[:, :, 2] * 0.88, 0.0, 1.0)
    rng = np.random.default_rng(42)
    noise = rng.normal(0.0, 0.018, size=dark.shape).astype(np.float32)
    return np.clip((dark + noise) * 255.0, 0, 255).astype(np.uint8)


def _apply_rain(image: np.ndarray) -> np.ndarray:
    """Diagonal motion-blurred rain streaks + overcast contrast drop."""
    rng = np.random.default_rng(7)
    h, w = image.shape[:2]
    rain_layer = np.zeros((h, w), dtype=np.float32)
    num_drops = max(180, (h * w) // 2600)
    xs = rng.integers(0, w, size=num_drops)
    ys = rng.integers(0, h, size=num_drops)
    for x, y in zip(xs, ys):
        length = int(rng.integers(14, 30))
        cv2.line(rain_layer, (int(x), int(y)), (int(x + length * 0.35), int(y + length)), 1.0, 1)
    rain_layer = cv2.GaussianBlur(rain_layer, (3, 3), 0)
    rain_bgr = np.dstack([rain_layer] * 3) * 145.0
    overcast = image.astype(np.float32) * 0.78 + 22.0
    # Slight haze veil + rain streaks
    return np.clip(overcast + rain_bgr * 0.55, 0, 255).astype(np.uint8)


def _apply_fog(image: np.ndarray) -> np.ndarray:
    """Atmospheric scattering veil increasing haze density smoothly toward horizon."""
    h, w = image.shape[:2]
    y_grad = np.linspace(0.72, 0.34, h, dtype=np.float32)[:, None, None]
    veil = np.full((h, w, 3), 222.0, dtype=np.float32)
    foggy = image.astype(np.float32) * (1.0 - y_grad) + veil * y_grad
    return np.clip(foggy, 0, 255).astype(np.uint8)


def run_weather_robustness_test(image_path: Path, confidence: float = 0.25) -> dict[str, Any]:
    """Run real YOLOv8n inference across Day, Night, Rain, and Fog versions of an uploaded image."""
    raw = cv2.imread(str(image_path))
    if raw is None:
        raise ValueError('Could not read the uploaded image file.')

    day_img = _resize_max_side(raw, max_side=960)
    conditions = [
        ('day', 'Day (Baseline)', day_img, (16, 185, 129)),
        ('night', 'Night (Low-Light)', _apply_night(day_img), (96, 165, 250)),
        ('rain', 'Rain (Overcast)', _apply_rain(day_img), (56, 189, 248)),
        ('fog', 'Fog (Dense Haze)', _apply_fog(day_img), (251, 191, 36)),
    ]

    model = _load_vehicle_model()
    conf_thr = max(0.1, min(0.9, float(confidence)))
    results_out = []
    baseline_count = None

    for key, label, frame, color_rgb in conditions:
        t0 = time.perf_counter()
        preds = model.predict(
            source=frame,
            classes=list(VEHICLE_CLASSES.keys()),
            conf=conf_thr,
            imgsz=640,
            verbose=False,
        )
        latency_ms = round((time.perf_counter() - t0) * 1000.0, 1)
        fps = round(1000.0 / max(1.0, latency_ms), 1)

        annotated = frame.copy()
        confs = []
        color_bgr = (color_rgb[2], color_rgb[1], color_rgb[0])
        if preds and preds[0].boxes is not None:
            for box in preds[0].boxes:
                x1, y1, x2, y2 = [int(round(v)) for v in box.xyxy[0].tolist()]
                cls_id = int(box.cls[0])
                c = float(box.conf[0])
                confs.append(c)
                cv2.rectangle(annotated, (x1, y1), (x2, y2), color_bgr, 2, cv2.LINE_AA)
                tag = f"{VEHICLE_CLASSES.get(cls_id, 'veh')} {int(c * 100)}%"
                cv2.putText(annotated, tag, (x1, max(16, y1 - 5)), cv2.FONT_HERSHEY_SIMPLEX, 0.45, color_bgr, 1, cv2.LINE_AA)

        det_count = len(confs)
        if baseline_count is None:
            baseline_count = det_count
        retention_pct = (
            round((det_count / float(baseline_count)) * 100.0, 1)
            if baseline_count > 0
            else (100.0 if det_count == 0 else 100.0)
        )
        mean_conf = round((sum(confs) / len(confs)) * 100.0, 1) if confs else 0.0

        results_out.append({
            'id': key,
            'label': label,
            'detections': det_count,
            'retentionPct': min(150.0, retention_pct),
            'meanConfidencePct': mean_conf,
            'latencyMs': latency_ms,
            'estimatedFps': fps,
            'previewDataUrl': _encode_jpeg_data_url(annotated, quality=78),
        })

    adverse = [r for r in results_out if r['id'] != 'day']
    avg_retention = round(sum(r['retentionPct'] for r in adverse) / len(adverse), 1) if adverse else 100.0
    weakest = min(adverse, key=lambda r: r['retentionPct']) if adverse else None

    return {
        'confidenceThreshold': conf_thr,
        'baselineDetections': baseline_count or 0,
        'avgAdverseRetentionPct': avg_retention,
        'weakestCondition': weakest['label'] if weakest else 'None',
        'conditions': results_out,
        'note': 'Real YOLOv8n inference executed on physics-transformed Day/Night/Rain/Fog variants of the uploaded image.',
    }
