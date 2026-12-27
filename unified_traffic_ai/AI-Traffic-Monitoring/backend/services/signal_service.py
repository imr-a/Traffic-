"""Adaptive traffic signal timing simulation & CV-assisted emergency/ambulance detection."""
from __future__ import annotations

import base64
from pathlib import Path
from typing import Any

import cv2
import numpy as np

BACKEND_ROOT = Path(__file__).resolve().parents[1]
VEHICLE_MODEL_CANDIDATES = (
    BACKEND_ROOT / 'yolov8n.pt',
    BACKEND_ROOT / 'models' / 'yolov8n.pt',
)
# COCO vehicle classes that can represent an ambulance / emergency unit
CANDIDATE_VEHICLE_CLASSES = {
    2: 'Car',
    5: 'Bus',
    7: 'Truck',
}
LANE_ORDER = ('North', 'South', 'East', 'West')

COLOR_AMBULANCE = (94, 63, 244)  # rose-red BGR
COLOR_NORMAL = (232, 189, 56)    # cyan-blue BGR
COLOR_WHITE = (248, 250, 252)


def _encode_jpeg_data_url(image: np.ndarray, quality: int = 84) -> str:
    ok, buf = cv2.imencode('.jpg', image, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
    if not ok:
        return ''
    return f"data:image/jpeg;base64,{base64.b64encode(buf.tobytes()).decode('ascii')}"


def _resize_max_side(image: np.ndarray, max_side: int = 1024) -> np.ndarray:
    h, w = image.shape[:2]
    largest = max(h, w)
    if largest <= max_side:
        return image
    scale = max_side / float(largest)
    return cv2.resize(image, (max(1, int(w * scale)), max(1, int(h * scale))), interpolation=cv2.INTER_AREA)


def _load_vehicle_model():
    from services.model_loader import _load_cached_yolo

    for candidate in VEHICLE_MODEL_CANDIDATES:
        if candidate.is_file():
            return _load_cached_yolo(str(candidate.resolve()))
    raise RuntimeError('Local YOLOv8n vehicle model was not found in backend/.')


def compute_adaptive_timing(
    lane_counts: dict[str, Any],
    base_cycle_sec: int = 120,
    min_green_sec: int = 12,
    max_green_sec: int = 60,
    yellow_sec: int = 3,
    all_red_sec: int = 2,
    emergency_lane: str | None = None,
) -> dict[str, Any]:
    """Compute density-proportional adaptive green times and compare against fixed timing."""
    counts = {}
    for lane in LANE_ORDER:
        try:
            counts[lane] = max(0, int(lane_counts.get(lane, 0)))
        except (TypeError, ValueError):
            counts[lane] = 0

    base_cycle_sec = min(240, max(60, int(base_cycle_sec)))
    min_green_sec = min(30, max(8, int(min_green_sec)))
    max_green_sec = min(90, max(min_green_sec + 5, int(max_green_sec)))
    yellow_sec = min(6, max(2, int(yellow_sec)))
    all_red_sec = min(4, max(1, int(all_red_sec)))

    overhead = len(LANE_ORDER) * (yellow_sec + all_red_sec)
    usable_green = max(len(LANE_ORDER) * min_green_sec, base_cycle_sec - overhead)
    total_vehicles = sum(counts.values())
    fixed_green = max(min_green_sec, round(usable_green / len(LANE_ORDER)))

    # Proportional allocation weighted by real lane queue demand.
    allocations = {}
    if total_vehicles == 0:
        for lane in LANE_ORDER:
            allocations[lane] = fixed_green
    else:
        raw = {}
        for lane in LANE_ORDER:
            share = counts[lane] / float(total_vehicles)
            val = share * usable_green
            raw[lane] = max(min_green_sec, min(max_green_sec, val))
        raw_total = sum(raw.values()) or 1.0
        scale = usable_green / raw_total
        for lane in LANE_ORDER:
            allocations[lane] = int(max(min_green_sec, min(max_green_sec, round(raw[lane] * scale))))

    active_emergency = emergency_lane if emergency_lane in LANE_ORDER else None
    phase_order = list(LANE_ORDER)
    if active_emergency:
        # Green-corridor preemption: move emergency lane to front and boost green hold.
        phase_order.remove(active_emergency)
        phase_order.insert(0, active_emergency)
        allocations[active_emergency] = max(allocations[active_emergency], min(max_green_sec, 45))

    adaptive_cycle = sum(allocations.values()) + overhead
    fixed_cycle = fixed_green * len(LANE_ORDER) + overhead

    # Simplified delay proxy (average vehicle queue wait in seconds):
    # higher green ratio on busy lanes reduces total queue-weighted delay.
    def _weighted_delay(green_map: dict[str, int], cycle: int) -> float:
        if total_vehicles == 0:
            return round(cycle * 0.25, 1)
        delay_sum = 0.0
        for lane, q in counts.items():
            g = green_map[lane]
            red_ratio = max(0.0, (cycle - g) / float(cycle))
            delay_sum += q * (0.5 * cycle * (red_ratio ** 2))
        return round(delay_sum / float(total_vehicles), 1)

    fixed_map = {lane: fixed_green for lane in LANE_ORDER}
    fixed_avg_wait = _weighted_delay(fixed_map, fixed_cycle)
    adaptive_avg_wait = _weighted_delay(allocations, adaptive_cycle)
    wait_reduction_pct = (
        round(((fixed_avg_wait - adaptive_avg_wait) / fixed_avg_wait) * 100.0, 1)
        if fixed_avg_wait > 0
        else 0.0
    )

    phases = []
    for idx, lane in enumerate(phase_order):
        q = counts[lane]
        congestion = 'CRITICAL' if q >= 18 else 'HIGH' if q >= 11 else 'MODERATE' if q >= 5 else 'LOW'
        phases.append({
            'order': idx + 1,
            'lane': lane,
            'vehicleCount': q,
            'fixedGreenSec': fixed_green,
            'adaptiveGreenSec': allocations[lane],
            'yellowSec': yellow_sec,
            'allRedSec': all_red_sec,
            'deltaSec': allocations[lane] - fixed_green,
            'congestionLevel': congestion,
            'emergencyPriority': lane == active_emergency,
        })

    return {
        'phases': phases,
        'summary': {
            'totalVehicles': total_vehicles,
            'fixedCycleSec': fixed_cycle,
            'adaptiveCycleSec': adaptive_cycle,
            'fixedAvgWaitSec': fixed_avg_wait,
            'adaptiveAvgWaitSec': adaptive_avg_wait,
            'waitReductionPct': max(0.0, wait_reduction_pct),
            'emergencyLane': active_emergency,
            'corridorActive': active_emergency is not None,
        },
        'config': {
            'baseCycleSec': base_cycle_sec,
            'minGreenSec': min_green_sec,
            'maxGreenSec': max_green_sec,
            'yellowSec': yellow_sec,
            'allRedSec': all_red_sec,
        },
    }


def _score_emergency_cues(crop: np.ndarray, cls_id: int) -> tuple[float, list[str]]:
    """Score visual emergency vehicle cues (white body, red medical stripe, blue/red roof beacon)."""
    if crop is None or crop.size == 0:
        return 0.0, []
    h, w = crop.shape[:2]
    if h < 24 or w < 24:
        return 0.0, []

    hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
    total_px = float(h * w)

    # White emergency chassis (low saturation, high brightness)
    white_mask = cv2.inRange(hsv, np.array([0, 0, 175]), np.array([180, 58, 255]))
    white_ratio = float(np.count_nonzero(white_mask)) / total_px

    # Vivid red stripe / cross / lightbar
    red1 = cv2.inRange(hsv, np.array([0, 110, 90]), np.array([12, 255, 255]))
    red2 = cv2.inRange(hsv, np.array([166, 110, 90]), np.array([180, 255, 255]))
    red_mask = cv2.bitwise_or(red1, red2)
    red_ratio = float(np.count_nonzero(red_mask)) / total_px

    # Upper roof zone (top 28%) for flashing blue / red beacon lightbar
    roof_h = max(8, int(h * 0.28))
    roof_hsv = hsv[:roof_h, :]
    roof_px = float(roof_h * w)
    roof_red = cv2.bitwise_or(
        cv2.inRange(roof_hsv, np.array([0, 125, 135]), np.array([12, 255, 255])),
        cv2.inRange(roof_hsv, np.array([166, 125, 135]), np.array([180, 255, 255])),
    )
    roof_blue = cv2.inRange(roof_hsv, np.array([96, 120, 120]), np.array([132, 255, 255]))
    beacon_ratio = float(np.count_nonzero(cv2.bitwise_or(roof_red, roof_blue))) / roof_px

    cues = []
    score = 0.0
    if cls_id in (5, 7):
        score += 0.14
        cues.append('Large utility/van chassis')
    if white_ratio >= 0.28:
        score += min(0.32, white_ratio * 0.65)
        cues.append(f'White body ({int(white_ratio * 100)}%)')
    if red_ratio >= 0.035:
        score += min(0.32, red_ratio * 3.0)
        cues.append(f'Red emergency markings ({int(red_ratio * 100)}%)')
    if beacon_ratio >= 0.018:
        score += min(0.34, beacon_ratio * 6.5)
        cues.append(f'Roof lightbar hue ({beacon_ratio * 100:.1f}%)')

    return min(0.99, round(score, 3)), cues


def detect_emergency_vehicles(
    media_path: Path,
    is_video: bool = False,
    threshold: float = 0.45,
) -> dict[str, Any]:
    """Detect vehicles and evaluate CV emergency/ambulance cues on an image or video."""
    model = _load_vehicle_model()
    frames: list[np.ndarray] = []

    if is_video:
        cap = cv2.VideoCapture(str(media_path))
        if not cap.isOpened():
            raise ValueError('Could not open the uploaded video file.')
        total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        step = max(1, total // 10) if total > 10 else 1
        idx = 0
        try:
            while cap.isOpened() and len(frames) < 10:
                ok, frame = cap.read()
                if not ok:
                    break
                if idx % step == 0:
                    frames.append(_resize_max_side(frame, 1024))
                idx += 1
        finally:
            cap.release()
    else:
        img = cv2.imread(str(media_path))
        if img is None:
            raise ValueError('Could not read the uploaded image file.')
        frames.append(_resize_max_side(img, 1024))

    if not frames:
        raise ValueError('No readable frames found in the uploaded file.')

    best_frame = frames[0].copy()
    best_score = 0.0
    best_candidates: list[dict[str, Any]] = []
    total_vehicles_seen = 0
    emergency_found = False

    for frame_num, frame in enumerate(frames):
        results = model.predict(
            source=frame,
            classes=list(CANDIDATE_VEHICLE_CLASSES.keys()),
            conf=0.28,
            imgsz=640,
            verbose=False,
        )
        annotated = frame.copy()
        frame_candidates = []
        frame_top = 0.0

        if results and results[0].boxes is not None:
            for idx, box in enumerate(results[0].boxes, start=1):
                cls_id = int(box.cls[0])
                x1, y1, x2, y2 = [int(round(v)) for v in box.xyxy[0].tolist()]
                h, w = frame.shape[:2]
                x1, y1 = max(0, x1), max(0, y1)
                x2, y2 = min(w, x2), min(h, y2)
                crop = frame[y1:y2, x1:x2]
                score, cues = _score_emergency_cues(crop, cls_id)
                is_emerg = score >= threshold
                color = COLOR_AMBULANCE if is_emerg else COLOR_NORMAL
                label = (
                    f"PRIORITY AMBULANCE {int(score * 100)}%"
                    if is_emerg
                    else f"{CANDIDATE_VEHICLE_CLASSES[cls_id]} ({int(score * 100)}%)"
                )
                cv2.rectangle(annotated, (x1, y1), (x2, y2), color, 3 if is_emerg else 2, cv2.LINE_AA)
                (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.5, 1)
                top_y = max(th + 10, y1 - 6)
                cv2.rectangle(annotated, (x1, top_y - th - 6), (x1 + tw + 10, top_y + 3), color, -1)
                cv2.putText(annotated, label, (x1 + 5, top_y - 2), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (10, 14, 24), 2, cv2.LINE_AA)

                total_vehicles_seen += 1
                if score > frame_top:
                    frame_top = score
                if is_emerg:
                    emergency_found = True

                frame_candidates.append({
                    'id': idx,
                    'vehicleClass': CANDIDATE_VEHICLE_CLASSES[cls_id],
                    'emergencyScore': score,
                    'isEmergency': is_emerg,
                    'cues': cues,
                    'box': [x1, y1, x2, y2],
                    'frameIndex': frame_num + 1,
                })

        if frame_top >= best_score or frame_num == 0:
            best_score = frame_top
            best_frame = annotated
            best_candidates = sorted(frame_candidates, key=lambda c: c['emergencyScore'], reverse=True)

    return {
        'emergencyDetected': emergency_found,
        'peakScore': best_score,
        'threshold': threshold,
        'framesScanned': len(frames),
        'totalVehiclesEvaluated': total_vehicles_seen,
        'candidates': best_candidates[:12],
        'annotatedDataUrl': _encode_jpeg_data_url(best_frame, quality=85),
        'methodNote': 'YOLOv8n vehicle localization + CV emergency cue heuristic (white chassis, red stripe, roof lightbar hue). Operator confirms green-corridor dispatch.',
    }
