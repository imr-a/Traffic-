"""Real-time zone violation heatmap & YOLO video vehicle-density heatmap service."""
import base64
import math
import re
from collections import Counter
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np

BACKEND_ROOT = Path(__file__).resolve().parents[1]
VEHICLE_MODEL_CANDIDATES = (
    BACKEND_ROOT / 'yolov8n.pt',
    BACKEND_ROOT / 'models' / 'yolov8n.pt',
)
# COCO class IDs for road vehicles
VEHICLE_CLASSES = {
    1: 'Bicycle',
    2: 'Car',
    3: 'Motorcycle',
    5: 'Bus',
    7: 'Truck',
}
SEVERITY_WEIGHTS = {
    'critical': 4,
    'high': 3,
    'medium': 2,
    'low': 1,
}
COLORMAP_LOOKUP = {
    'turbo': cv2.COLORMAP_TURBO,
    'inferno': cv2.COLORMAP_INFERNO,
    'jet': cv2.COLORMAP_JET,
    'hot': cv2.COLORMAP_HOT,
}
ZONE_NAMES = [
    ['Top-Left', 'Top-Center', 'Top-Right'],
    ['Mid-Left', 'Center Lane', 'Mid-Right'],
    ['Bottom-Left', 'Near-Center', 'Bottom-Right'],
]


def _encode_jpeg_data_url(image, quality=82):
    ok, buf = cv2.imencode('.jpg', image, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
    if not ok:
        return ''
    return f"data:image/jpeg;base64,{base64.b64encode(buf.tobytes()).decode('ascii')}"


def _resize_max_side(image, max_side=960):
    h, w = image.shape[:2]
    largest = max(h, w)
    if largest <= max_side:
        return image
    scale = max_side / float(largest)
    return cv2.resize(image, (max(1, int(w * scale)), max(1, int(h * scale))), interpolation=cv2.INTER_AREA)


def _congestion_level(avg_vehicles):
    if avg_vehicles >= 12:
        return 'CRITICAL'
    if avg_vehicles >= 7:
        return 'HIGH'
    if avg_vehicles >= 3:
        return 'MODERATE'
    return 'LOW'


def _heat_level(score):
    if score >= 75:
        return 'CRITICAL'
    if score >= 50:
        return 'HIGH'
    if score >= 25:
        return 'MODERATE'
    return 'LOW'


def _tokenize_location(value):
    return {tok for tok in re.findall(r'[a-z0-9]+', (value or '').lower()) if len(tok) >= 3}


def _extract_hour(timestamp_text):
    if not timestamp_text:
        return None
    match = re.search(r'(\d{1,2}):(\d{2})', str(timestamp_text))
    if not match:
        return None
    hour = int(match.group(1))
    return hour if 0 <= hour <= 23 else None


def build_zone_heatmap(cameras, violations):
    """Aggregate real camera & violation records into live zone intensity scores."""
    zones = []
    cam_tokens = []
    for cam in cameras:
        cam_dict = cam.to_dict()
        tokens = _tokenize_location(f"{cam_dict.get('name', '')} {cam_dict.get('location', '')}")
        tokens -= {'camera', 'area', 'road', 'lane', 'cross', 'outer', 'ring', 'gate', 'bypass'}
        cam_tokens.append(tokens)
        zones.append({
            'id': f"cam-{cam_dict['id']}",
            'name': cam_dict.get('name') or f"Camera #{cam_dict['id']}",
            'location': cam_dict.get('location') or 'Unassigned location',
            'status': (cam_dict.get('status') or 'offline').lower(),
            'ip': cam_dict.get('ip') or '',
            'resolution': cam_dict.get('resolution') or '',
            'lastSeen': cam_dict.get('lastSeen') or '',
            'isCamera': True,
            'violationCount': 0,
            'weightedScore': 0,
            'typeCounts': {},
            'recentViolations': [],
        })

    zone_by_name = {zone['name'].lower(): zone for zone in zones}
    hourly_buckets = Counter()

    for v in violations:
        vd = v.to_dict()
        hour = _extract_hour(vd.get('timestamp'))
        if hour is not None:
            hourly_buckets[hour] += 1

        loc_text = vd.get('location') or 'Unknown Zone'
        v_tokens = _tokenize_location(loc_text)
        best_idx = None
        best_overlap = 0
        for idx, tokens in enumerate(cam_tokens):
            overlap = len(v_tokens & tokens)
            if overlap > best_overlap:
                best_overlap = overlap
                best_idx = idx

        if best_idx is not None and best_overlap >= 1:
            target = zones[best_idx]
        else:
            key = loc_text.strip().lower()
            target = zone_by_name.get(key)
            if target is None:
                target = {
                    'id': f'loc-{len(zones) + 1}',
                    'name': loc_text.strip() or 'Other Zone',
                    'location': loc_text.strip() or 'Unlinked location',
                    'status': 'unlinked',
                    'ip': '',
                    'resolution': '',
                    'lastSeen': vd.get('timestamp') or '',
                    'isCamera': False,
                    'violationCount': 0,
                    'weightedScore': 0,
                    'typeCounts': {},
                    'recentViolations': [],
                }
                zones.append(target)
                zone_by_name[key] = target

        weight = SEVERITY_WEIGHTS.get((vd.get('severity') or 'medium').lower(), 2)
        target['violationCount'] += 1
        target['weightedScore'] += weight
        v_type = vd.get('type') or 'Other'
        target['typeCounts'][v_type] = target['typeCounts'].get(v_type, 0) + 1
        if len(target['recentViolations']) < 5:
            target['recentViolations'].append({
                'id': vd.get('id'),
                'type': v_type,
                'vehicle': vd.get('licensePlate') or vd.get('vehicle') or 'Unknown',
                'severity': vd.get('severity') or 'Medium',
                'timestamp': vd.get('timestamp') or vd.get('date') or '',
            })

    max_weight = max((z['weightedScore'] for z in zones), default=0)
    # Use a floor so a single incident does not read as 100% critical congestion.
    scale_base = max(max_weight, 10)
    # Assign deterministic well-spaced normalized coordinates for the 2D tactical map.
    count = max(1, len(zones))
    for i, zone in enumerate(zones):
        intensity = round((zone['weightedScore'] / scale_base) * 100) if max_weight > 0 else 0
        zone['intensity'] = intensity
        zone['level'] = _heat_level(intensity)
        if count == 1:
            zone['x'], zone['y'] = 50, 50
        else:
            angle = (2 * math.pi * i / count) - math.pi / 2.2
            radius_x = 31 if count <= 4 else 35
            radius_y = 28 if count <= 4 else 31
            zone['x'] = round(50 + radius_x * math.cos(angle), 1)
            zone['y'] = round(50 + radius_y * math.sin(angle), 1)

    zones.sort(key=lambda z: (z['weightedScore'], z['violationCount']), reverse=True)
    online_cameras = sum(1 for c in cameras if (c.status or '').lower() == 'online')
    avg_intensity = round(sum(z['intensity'] for z in zones) / len(zones)) if zones else 0

    return {
        'summary': {
            'totalZones': len(zones),
            'totalCameras': len(cameras),
            'onlineCameras': online_cameras,
            'totalViolations': len(violations),
            'overallLevel': _heat_level(avg_intensity if violations else 0),
            'hotspotZone': zones[0]['name'] if zones and zones[0]['violationCount'] > 0 else 'None',
            'peakHour': f"{max(hourly_buckets, key=hourly_buckets.get):02d}:00" if hourly_buckets else 'N/A',
        },
        'zones': zones,
        'hourlyActivity': [{'hour': h, 'count': hourly_buckets.get(h, 0)} for h in range(24)],
    }


@lru_cache(maxsize=1)
def _load_vehicle_model():
    from ultralytics import YOLO

    for path in VEHICLE_MODEL_CANDIDATES:
        if path.is_file():
            return YOLO(str(path))
    raise RuntimeError('YOLOv8n vehicle detection weights (yolov8n.pt) were not found.')


def generate_video_heatmap(video_path, max_samples=30, colormap='turbo'):
    """Run YOLOv8n across sampled video frames and build a smooth traffic density heatmap."""
    video_path = Path(video_path)
    if not video_path.is_file():
        raise ValueError('Uploaded video file was not found.')

    capture = cv2.VideoCapture(str(video_path))
    if not capture.isOpened():
        capture.release()
        raise ValueError('Could not open the uploaded video file.')

    frame_count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT))
    fps = float(capture.get(cv2.CAP_PROP_FPS) or 30.0)
    duration_seconds = round(frame_count / fps, 2) if frame_count > 0 and fps > 0 else 0.0
    frame_step = max(1, math.ceil(frame_count / max_samples)) if frame_count > 0 else 15

    model = _load_vehicle_model()
    heatmap_acc = None
    best_frame = None
    best_frame_count = -1
    first_frame = None
    frames_scanned = 0
    total_detections = 0
    peak_vehicles = 0
    class_counts = Counter()
    timeline = []
    frame_number = 0

    try:
        while True:
            ok, frame = capture.read()
            if not ok:
                break
            if frame_number % frame_step == 0:
                if frames_scanned >= max_samples:
                    break
                preview = _resize_max_side(frame, max_side=960)
                if first_frame is None:
                    first_frame = preview.copy()
                if heatmap_acc is None:
                    heatmap_acc = np.zeros((preview.shape[0], preview.shape[1]), dtype=np.float32)

                result = model.predict(
                    source=preview,
                    classes=list(VEHICLE_CLASSES.keys()),
                    conf=0.25,
                    imgsz=640,
                    verbose=False,
                )[0]
                frame_vehicles = 0
                if result.boxes is not None and len(result.boxes) > 0:
                    boxes = result.boxes.xyxy.cpu().tolist()
                    classes = result.boxes.cls.cpu().tolist()
                    h, w = heatmap_acc.shape
                    for box, cls_id in zip(boxes, classes):
                        x1, y1, x2, y2 = [int(v) for v in box]
                        x1, y1 = max(0, x1), max(0, y1)
                        x2, y2 = min(w - 1, x2), min(h - 1, y2)
                        if x2 <= x1 or y2 <= y1:
                            continue
                        cx = (x1 + x2) // 2
                        cy = int(y1 + (y2 - y1) * 0.65)
                        radius = max(16, int(min(x2 - x1, y2 - y1) * 0.45))
                        cv2.circle(heatmap_acc, (cx, cy), radius, 1.0, thickness=-1)
                        heatmap_acc[y1:y2, x1:x2] += 0.25
                        label = VEHICLE_CLASSES.get(int(cls_id), 'Vehicle')
                        class_counts[label] += 1
                        frame_vehicles += 1

                total_detections += frame_vehicles
                if frame_vehicles > peak_vehicles:
                    peak_vehicles = frame_vehicles
                if frame_vehicles > best_frame_count:
                    best_frame_count = frame_vehicles
                    best_frame = preview.copy()

                timeline.append({
                    'time': round(frame_number / fps, 1),
                    'frame': frame_number,
                    'count': frame_vehicles,
                })
                frames_scanned += 1
            frame_number += 1
    finally:
        capture.release()

    if best_frame is None:
        best_frame = first_frame
    if best_frame is None or heatmap_acc is None:
        raise ValueError('No readable frames were found in this video.')

    # Smooth the accumulated density map for a crisp thermal glow.
    blur_ksize = max(31, int(min(heatmap_acc.shape) * 0.14) | 1)
    smoothed = cv2.GaussianBlur(heatmap_acc, (blur_ksize, blur_ksize), 0)
    max_val = float(smoothed.max())
    norm = np.uint8(np.clip((smoothed / max_val) * 255.0, 0, 255)) if max_val > 0 else np.zeros_like(smoothed, dtype=np.uint8)

    cmap_id = COLORMAP_LOOKUP.get((colormap or 'turbo').lower(), cv2.COLORMAP_TURBO)
    thermal_bgr = cv2.applyColorMap(norm, cmap_id)

    # Alpha-blend heatmap strongly over hot zones while preserving road context in cool zones.
    alpha = (norm.astype(np.float32) / 255.0) * 0.72
    alpha_3 = np.dstack([alpha, alpha, alpha])
    base_dimmed = (best_frame.astype(np.float32) * 0.78)
    overlay_bgr = np.uint8(np.clip(base_dimmed * (1.0 - alpha_3) + thermal_bgr.astype(np.float32) * alpha_3, 0, 255))

    # Build 3x3 spatial road congestion grid from the smoothed map.
    gh, gw = norm.shape
    grid_zones = []
    for r in range(3):
        y0, y1 = int(r * gh / 3), int((r + 1) * gh / 3)
        for c in range(3):
            x0, x1 = int(c * gw / 3), int((c + 1) * gw / 3)
            cell = norm[y0:y1, x0:x1]
            score = round(float(cell.mean()) / 2.55, 1) if cell.size else 0.0
            peak = round(float(cell.max()) / 2.55, 1) if cell.size else 0.0
            grid_zones.append({
                'label': ZONE_NAMES[r][c],
                'row': r,
                'col': c,
                'densityScore': min(100.0, score),
                'peakScore': min(100.0, peak),
                'level': _heat_level(peak * 0.65 + score * 0.35),
            })

    avg_vehicles = round(total_detections / max(1, frames_scanned), 2)
    return {
        'overlayDataUrl': _encode_jpeg_data_url(overlay_bgr, quality=84),
        'thermalDataUrl': _encode_jpeg_data_url(thermal_bgr, quality=82),
        'baseFrameDataUrl': _encode_jpeg_data_url(best_frame, quality=80),
        'summary': {
            'framesScanned': frames_scanned,
            'totalFrames': frame_count,
            'durationSeconds': duration_seconds,
            'fps': round(fps, 2),
            'totalVehicleDetections': total_detections,
            'avgVehiclesPerFrame': avg_vehicles,
            'peakVehiclesPerFrame': peak_vehicles,
            'congestionLevel': _congestion_level(avg_vehicles),
            'colormap': (colormap or 'turbo').lower(),
        },
        'classCounts': dict(class_counts.most_common()),
        'gridZones': grid_zones,
        'timeline': timeline,
    }
