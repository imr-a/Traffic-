"""Unified Speed Estimation, Wrong-Way Detection, and Red-Light Violation service."""
from __future__ import annotations

import base64
import math
import os
import subprocess
from collections import Counter, deque
from functools import lru_cache
from pathlib import Path
from typing import Any
from uuid import uuid4

import cv2
import numpy as np

from config import Config

try:
    import imageio_ffmpeg
except ImportError:
    imageio_ffmpeg = None

BACKEND_ROOT = Path(__file__).resolve().parents[1]
VEHICLE_MODEL_CANDIDATES = (
    BACKEND_ROOT / 'yolov8n.pt',
    BACKEND_ROOT / 'models' / 'yolov8n.pt',
)
VEHICLE_CLASSES = {
    1: 'Bicycle',
    2: 'Car',
    3: 'Motorcycle',
    5: 'Bus',
    7: 'Truck',
}
VALID_DIRECTIONS = {'DOWN', 'UP', 'LEFT', 'RIGHT'}
VALID_SIGNALS = {'RED', 'GREEN'}

# BGR colors for OpenCV overlays
COLOR_NORMAL = (232, 189, 56)      # cyan-blue
COLOR_SPEED = (36, 191, 251)       # amber
COLOR_WRONG_WAY = (60, 146, 251)   # orange
COLOR_RED_LIGHT = (94, 63, 244)    # rose-red
COLOR_GREEN_LINE = (129, 185, 16)  # emerald
COLOR_WHITE = (248, 250, 252)
COLOR_DARK_BG = (15, 23, 42)


def _encode_jpeg_data_url(image: np.ndarray, quality: int = 84) -> str:
    ok, buf = cv2.imencode('.jpg', image, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
    if not ok:
        return ''
    return f"data:image/jpeg;base64,{base64.b64encode(buf.tobytes()).decode('ascii')}"


def _save_evidence_image(image: np.ndarray, prefix: str = 'rule') -> str:
    target_dir = Path(Config.VIOLATION_FOLDER) / 'images'
    target_dir.mkdir(parents=True, exist_ok=True)
    filename = f'{prefix}_{uuid4().hex}.jpg'
    cv2.imwrite(str(target_dir / filename), image, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
    return f'images/{filename}'


def _resize_for_processing(frame: np.ndarray, max_side: int = 960) -> tuple[np.ndarray, float]:
    h, w = frame.shape[:2]
    largest = max(h, w)
    if largest <= max_side:
        return frame, 1.0
    scale = max_side / float(largest)
    resized = cv2.resize(
        frame,
        (max(1, int(round(w * scale))), max(1, int(round(h * scale)))),
        interpolation=cv2.INTER_AREA,
    )
    return resized, scale


def _load_vehicle_model():
    """Return a fresh YOLO detector/tracker instance per analysis so ByteTrack state is isolated."""
    from ultralytics import YOLO

    for candidate in VEHICLE_MODEL_CANDIDATES:
        if candidate.is_file():
            return YOLO(str(candidate))
    raise RuntimeError('Local YOLOv8n vehicle model was not found in backend/ or backend/models/.')


@lru_cache(maxsize=1)
def _check_model_exists() -> str:
    for candidate in VEHICLE_MODEL_CANDIDATES:
        if candidate.is_file():
            return str(candidate)
    return ''


def rules_status() -> dict[str, Any]:
    model_path = _check_model_exists()
    return {
        'modelAvailable': bool(model_path),
        'modelName': Path(model_path).name if model_path else None,
        'ffmpegAvailable': imageio_ffmpeg is not None,
        'supportedRules': ['Speed Violation', 'Wrong Way', 'Red Light Violation'],
    }


class SimpleCentroidTracker:
    """Fallback IoU/distance tracker used only if ByteTrack fails on an input stream."""

    def __init__(self, max_age: int = 12) -> None:
        self.max_age = max_age
        self.next_id = 1
        self.tracks: dict[int, dict[str, Any]] = {}

    def assign(self, detections: list[dict[str, Any]], frame_idx: int) -> list[dict[str, Any]]:
        used: set[int] = set()
        for det in detections:
            x1, y1, x2, y2 = det['box']
            cx, cy = (x1 + x2) / 2.0, (y1 + y2) / 2.0
            max_dist = max(75.0, max(x2 - x1, y2 - y1) * 0.9)
            best_tid = None
            best_dist = max_dist
            for tid, state in self.tracks.items():
                if tid in used or state['cls_id'] != det['cls_id']:
                    continue
                if frame_idx - state['last_frame'] > self.max_age:
                    continue
                dist = math.hypot(cx - state['center'][0], cy - state['center'][1])
                if dist < best_dist:
                    best_dist = dist
                    best_tid = tid
            if best_tid is None:
                best_tid = self.next_id
                self.next_id += 1
            self.tracks[best_tid] = {
                'cls_id': det['cls_id'],
                'center': (cx, cy),
                'last_frame': frame_idx,
            }
            used.add(best_tid)
            det['track_id'] = best_tid
        return detections


class RuleSpeedEstimator:
    """Estimates vehicle speed in km/h from video timestamps and original pixel displacement."""

    def __init__(self, pixels_per_meter: float = 12.0, speed_limit_kmh: float = 40.0) -> None:
        self.ppm = max(1.0, float(pixels_per_meter))
        self.speed_limit = max(5.0, float(speed_limit_kmh))
        self.history: dict[int, deque[tuple[float, float, float]]] = {}
        self.speeds: dict[int, float] = {}
        self.all_readings: dict[int, list[float]] = {}
        self.max_speeds: dict[int, float] = {}
        self.over_limit_streak: dict[int, int] = {}
        self.violated_ids: set[int] = set()

    def update(self, track_id: int, point_orig_px: tuple[float, float], timestamp_sec: float) -> tuple[float, bool, bool]:
        """Return (smoothed_speed_kmh, is_currently_overspeed, is_new_violation)."""
        hist = self.history.setdefault(track_id, deque(maxlen=8))
        hist.append((point_orig_px[0], point_orig_px[1], timestamp_sec))
        if len(hist) < 3:
            return self.speeds.get(track_id, 0.0), False, False

        x0, y0, t0 = hist[0]
        x1, y1, t1 = hist[-1]
        dt = t1 - t0
        if dt <= 0.02:
            return self.speeds.get(track_id, 0.0), False, False

        pixel_dist = math.hypot(x1 - x0, y1 - y0)
        if pixel_dist < 6.0:
            raw_speed = 0.0
        else:
            raw_speed = (pixel_dist / self.ppm / dt) * 3.6
            # Guard against extreme teleportation spikes from sudden ID switches.
            if raw_speed > 220.0:
                return self.speeds.get(track_id, 0.0), False, False

        prev = self.speeds.get(track_id, raw_speed)
        smoothed = round(0.65 * raw_speed + 0.35 * prev, 1)
        self.speeds[track_id] = smoothed
        self.all_readings.setdefault(track_id, []).append(smoothed)
        if smoothed > self.max_speeds.get(track_id, 0.0):
            self.max_speeds[track_id] = smoothed

        is_over = smoothed > self.speed_limit
        if is_over and len(hist) >= 3:
            self.over_limit_streak[track_id] = self.over_limit_streak.get(track_id, 0) + 1
        else:
            self.over_limit_streak[track_id] = 0

        is_new_violation = False
        if (
            track_id not in self.violated_ids
            and self.over_limit_streak[track_id] >= 2
        ):
            self.violated_ids.add(track_id)
            is_new_violation = True
        return smoothed, is_over, is_new_violation


class RuleWrongWayDetector:
    """Detects vehicles driving opposite to the configured expected lane direction."""

    def __init__(self, expected_direction: str, frame_w: int, frame_h: int) -> None:
        self.expected_direction = expected_direction if expected_direction in VALID_DIRECTIONS else 'DOWN'
        axis_len = frame_h if self.expected_direction in {'DOWN', 'UP'} else frame_w
        self.threshold_px = max(24.0, axis_len * 0.035)
        self.history: dict[int, deque[tuple[float, float]]] = {}
        self.violated_ids: set[int] = set()

    def update(self, track_id: int, centroid_px: tuple[float, float]) -> tuple[bool, bool]:
        """Return (is_wrong_way, is_new_violation)."""
        hist = self.history.setdefault(track_id, deque(maxlen=10))
        hist.append(centroid_px)
        if track_id in self.violated_ids:
            return True, False
        if len(hist) < 4:
            return False, False

        dx = hist[-1][0] - hist[0][0]
        dy = hist[-1][1] - hist[0][1]
        is_wrong = False
        if self.expected_direction == 'DOWN':
            is_wrong = dy < -self.threshold_px and abs(dy) >= abs(dx) * 0.7
        elif self.expected_direction == 'UP':
            is_wrong = dy > self.threshold_px and abs(dy) >= abs(dx) * 0.7
        elif self.expected_direction == 'RIGHT':
            is_wrong = dx < -self.threshold_px and abs(dx) >= abs(dy) * 0.7
        elif self.expected_direction == 'LEFT':
            is_wrong = dx > self.threshold_px and abs(dx) >= abs(dy) * 0.7

        if is_wrong:
            self.violated_ids.add(track_id)
            return True, True
        return False, False


class RuleSignalViolationDetector:
    """Detects vehicles crossing a virtual stop line while signal state is RED."""

    def __init__(
        self,
        stop_line_ratio: float,
        signal_state: str,
        expected_direction: str,
        frame_w: int,
        frame_h: int,
    ) -> None:
        ratio = min(0.90, max(0.15, float(stop_line_ratio)))
        self.signal_state = signal_state if signal_state in VALID_SIGNALS else 'RED'
        self.expected_direction = expected_direction if expected_direction in VALID_DIRECTIONS else 'DOWN'
        self.vertical_mode = self.expected_direction in {'DOWN', 'UP'}
        self.stop_line_coord = int(round((frame_h if self.vertical_mode else frame_w) * ratio))
        self.stop_line_ratio = ratio
        self.previous_coord: dict[int, float] = {}
        self.violated_ids: set[int] = set()

    def update(self, track_id: int, anchor_px: tuple[float, float]) -> tuple[bool, bool]:
        """Return (is_red_light_violator, is_new_violation)."""
        current = anchor_px[1] if self.vertical_mode else anchor_px[0]
        prev = self.previous_coord.get(track_id)
        self.previous_coord[track_id] = current

        if track_id in self.violated_ids:
            return True, False
        if self.signal_state != 'RED' or prev is None:
            return False, False

        crossed = False
        if self.expected_direction in {'DOWN', 'RIGHT'}:
            crossed = prev < self.stop_line_coord <= current
        else:
            crossed = prev > self.stop_line_coord >= current

        if crossed:
            self.violated_ids.add(track_id)
            return True, True
        return False, False


def _draw_stop_line(
    frame: np.ndarray,
    stop_line_ratio: float,
    signal_state: str,
    expected_direction: str,
) -> None:
    h, w = frame.shape[:2]
    color = COLOR_RED_LIGHT if signal_state == 'RED' else COLOR_GREEN_LINE
    label = f"STOP LINE · {'RED SIGNAL' if signal_state == 'RED' else 'GREEN GO'}"
    vertical_mode = expected_direction in {'DOWN', 'UP'}

    if vertical_mode:
        y = int(round(h * stop_line_ratio))
        cv2.line(frame, (0, y), (w, y), color, 3, cv2.LINE_AA)
        cv2.rectangle(frame, (12, max(8, y - 28)), (250, max(32, y - 4)), COLOR_DARK_BG, -1)
        cv2.putText(frame, label, (20, max(24, y - 11)), cv2.FONT_HERSHEY_SIMPLEX, 0.52, color, 2, cv2.LINE_AA)
    else:
        x = int(round(w * stop_line_ratio))
        cv2.line(frame, (x, 0), (x, h), color, 3, cv2.LINE_AA)
        cv2.rectangle(frame, (min(w - 230, x + 8), 14), (min(w - 8, x + 230), 40), COLOR_DARK_BG, -1)
        cv2.putText(frame, label, (min(w - 222, x + 15), 32), cv2.FONT_HERSHEY_SIMPLEX, 0.5, color, 2, cv2.LINE_AA)


def _draw_hud(
    frame: np.ndarray,
    expected_direction: str,
    signal_state: str,
    active_count: int,
    violation_total: int,
    timestamp_sec: float,
) -> None:
    w = frame.shape[1]
    cv2.rectangle(frame, (10, 10), (min(w - 10, 420), 42), COLOR_DARK_BG, -1)
    cv2.rectangle(frame, (10, 10), (min(w - 10, 420), 42), (71, 85, 105), 1)
    hud_text = f"FLOW {expected_direction} | {signal_state} | VEH {active_count} | VIOL {violation_total} | {timestamp_sec:04.1f}s"
    cv2.putText(frame, hud_text, (18, 31), cv2.FONT_HERSHEY_SIMPLEX, 0.48, COLOR_WHITE, 1, cv2.LINE_AA)


def _draw_vehicle_box(
    frame: np.ndarray,
    box: list[int],
    track_id: int,
    label_text: str,
    color: tuple[int, int, int],
    badges: list[str],
) -> None:
    x1, y1, x2, y2 = box
    thickness = 3 if badges else 2
    cv2.rectangle(frame, (x1, y1), (x2, y2), color, thickness, cv2.LINE_AA)

    top_y = max(22, y1 - 8)
    (tw, th), _ = cv2.getTextSize(label_text, cv2.FONT_HERSHEY_SIMPLEX, 0.48, 1)
    cv2.rectangle(frame, (x1, top_y - th - 6), (x1 + tw + 10, top_y + 4), color, -1)
    cv2.putText(frame, label_text, (x1 + 5, top_y - 1), cv2.FONT_HERSHEY_SIMPLEX, 0.48, (10, 14, 24), 2, cv2.LINE_AA)

    if badges:
        badge_text = ' · '.join(badges)
        (bw, bh), _ = cv2.getTextSize(badge_text, cv2.FONT_HERSHEY_SIMPLEX, 0.46, 1)
        by = min(frame.shape[0] - 8, y2 + bh + 10)
        cv2.rectangle(frame, (x1, by - bh - 5), (x1 + bw + 10, by + 4), color, -1)
        cv2.putText(frame, badge_text, (x1 + 5, by - 1), cv2.FONT_HERSHEY_SIMPLEX, 0.46, (10, 14, 24), 2, cv2.LINE_AA)


def _transcode_to_h264(raw_path: Path, final_path: Path) -> bool:
    """Convert OpenCV mp4v video into browser-playable H.264 MP4 using imageio_ffmpeg."""
    if not raw_path.is_file():
        return False
    ffmpeg_exe = 'ffmpeg'
    if imageio_ffmpeg is not None:
        try:
            ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
        except Exception:
            ffmpeg_exe = 'ffmpeg'

    pending_path = final_path.with_suffix('.pending.mp4')
    cmd = [
        ffmpeg_exe, '-y', '-i', str(raw_path),
        '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '26',
        '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
        str(pending_path),
    ]
    try:
        proc = subprocess.run(cmd, capture_output=True, timeout=180, check=False)
        if proc.returncode == 0 and pending_path.is_file() and pending_path.stat().st_size > 0:
            os.replace(pending_path, final_path)
            raw_path.unlink(missing_ok=True)
            return True
    except (OSError, subprocess.TimeoutExpired):
        pass
    pending_path.unlink(missing_ok=True)
    raw_path.unlink(missing_ok=True)
    return False


def _detect_with_tracking(model, frame: np.ndarray, use_bytetrack: bool, fallback_tracker: SimpleCentroidTracker, frame_idx: int) -> tuple[list[dict[str, Any]], bool]:
    """Run YOLOv8n ByteTrack on a frame, gracefully falling back to centroid tracking if needed."""
    detections: list[dict[str, Any]] = []
    if use_bytetrack:
        try:
            results = model.track(
                source=frame,
                persist=True,
                tracker='bytetrack.yaml',
                classes=list(VEHICLE_CLASSES.keys()),
                imgsz=640,
                conf=0.28,
                verbose=False,
            )
            if results and results[0].boxes is not None:
                boxes = results[0].boxes
                ids = boxes.id.int().tolist() if boxes.id is not None else []
                for idx, box in enumerate(boxes):
                    x1, y1, x2, y2 = [int(round(v)) for v in box.xyxy[0].tolist()]
                    cls_id = int(box.cls[0])
                    if cls_id not in VEHICLE_CLASSES:
                        continue
                    tid = ids[idx] if idx < len(ids) else None
                    detections.append({
                        'box': [x1, y1, x2, y2],
                        'cls_id': cls_id,
                        'class_name': VEHICLE_CLASSES[cls_id],
                        'confidence': float(box.conf[0]),
                        'track_id': tid,
                    })
            if any(d['track_id'] is None for d in detections):
                missing = [d for d in detections if d['track_id'] is None]
                fallback_tracker.assign(missing, frame_idx)
            return detections, True
        except Exception:
            use_bytetrack = False

    results = model.predict(
        source=frame,
        classes=list(VEHICLE_CLASSES.keys()),
        imgsz=640,
        conf=0.28,
        verbose=False,
    )
    if results and results[0].boxes is not None:
        for box in results[0].boxes:
            x1, y1, x2, y2 = [int(round(v)) for v in box.xyxy[0].tolist()]
            cls_id = int(box.cls[0])
            if cls_id not in VEHICLE_CLASSES:
                continue
            detections.append({
                'box': [x1, y1, x2, y2],
                'cls_id': cls_id,
                'class_name': VEHICLE_CLASSES[cls_id],
                'confidence': float(box.conf[0]),
                'track_id': None,
            })
    fallback_tracker.assign(detections, frame_idx)
    return detections, False


def analyze_traffic_rules_video(
    video_path: Path,
    speed_limit_kmh: float = 40.0,
    pixels_per_meter: float = 12.0,
    expected_direction: str = 'DOWN',
    signal_state: str = 'RED',
    stop_line_ratio: float = 0.62,
    enable_speed: bool = True,
    enable_wrong_way: bool = True,
    enable_red_light: bool = True,
    export_video: bool = True,
    max_frames: int = 80,
) -> dict[str, Any]:
    """Analyze a traffic video for Speed Estimation, Wrong-Way Driving, and Red-Light Violations."""
    expected_direction = (expected_direction or 'DOWN').upper()
    if expected_direction not in VALID_DIRECTIONS:
        expected_direction = 'DOWN'
    signal_state = (signal_state or 'RED').upper()
    if signal_state not in VALID_SIGNALS:
        signal_state = 'RED'
    stop_line_ratio = min(0.90, max(0.15, float(stop_line_ratio)))
    speed_limit_kmh = min(200.0, max(5.0, float(speed_limit_kmh)))
    pixels_per_meter = min(200.0, max(1.0, float(pixels_per_meter)))

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise ValueError('Could not open the uploaded video file.')

    source_fps = float(cap.get(cv2.CAP_PROP_FPS) or 25.0)
    if source_fps <= 0 or math.isnan(source_fps):
        source_fps = 25.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    orig_w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
    orig_h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
    duration_sec = round(total_frames / source_fps, 2) if total_frames > 0 else 0.0

    # Sample evenly across the clip so CPU processing stays fast (~10-25s) while tracking smoothly.
    frame_step = max(1, math.ceil(total_frames / float(max_frames))) if total_frames > 0 else 1
    out_fps = max(4.0, min(15.0, round(source_fps / frame_step, 1)))

    model = _load_vehicle_model()
    fallback_tracker = SimpleCentroidTracker()
    speed_estimator = RuleSpeedEstimator(pixels_per_meter=pixels_per_meter, speed_limit_kmh=speed_limit_kmh)
    wrong_way_detector = RuleWrongWayDetector(expected_direction, orig_w or 960, orig_h or 540)
    signal_detector = RuleSignalViolationDetector(stop_line_ratio, signal_state, expected_direction, orig_w or 960, orig_h or 540)

    writer = None
    raw_video_path = None
    final_video_name = None
    final_video_path = None
    use_bytetrack = True

    vehicle_meta: dict[int, dict[str, Any]] = {}
    violations: list[dict[str, Any]] = []
    violation_counts: Counter[str] = Counter()
    frames_processed = 0
    frame_idx = 0
    sample_preview_url = ''

    try:
        while cap.isOpened() and frames_processed < max_frames:
            ok, raw_frame = cap.read()
            if not ok:
                break
            if frame_idx % frame_step != 0:
                frame_idx += 1
                continue

            if orig_w == 0 or orig_h == 0:
                orig_h, orig_w = raw_frame.shape[:2]
                wrong_way_detector = RuleWrongWayDetector(expected_direction, orig_w, orig_h)
                signal_detector = RuleSignalViolationDetector(stop_line_ratio, signal_state, expected_direction, orig_w, orig_h)

            frame, scale = _resize_for_processing(raw_frame, max_side=960)
            fh, fw = frame.shape[:2]
            inv_scale = 1.0 / scale if scale > 0 else 1.0
            timestamp_sec = frame_idx / source_fps

            if export_video and writer is None:
                upload_dir = Path(Config.UPLOAD_FOLDER)
                upload_dir.mkdir(parents=True, exist_ok=True)
                final_video_name = f'rules_{uuid4().hex}.mp4'
                raw_video_path = upload_dir / f'rules_raw_{uuid4().hex}.mp4'
                final_video_path = upload_dir / final_video_name
                fourcc = cv2.VideoWriter_fourcc(*'mp4v')
                writer = cv2.VideoWriter(str(raw_video_path), fourcc, out_fps, (fw, fh))

            detections, use_bytetrack = _detect_with_tracking(
                model, frame, use_bytetrack, fallback_tracker, frame_idx
            )

            annotated = frame.copy()
            if enable_red_light:
                _draw_stop_line(annotated, stop_line_ratio, signal_state, expected_direction)

            pending_events: list[dict[str, Any]] = []
            for det in detections:
                tid = int(det['track_id'])
                x1, y1, x2, y2 = det['box']
                cls_name = det['class_name']
                cx_scaled, cy_scaled = (x1 + x2) / 2.0, (y1 + y2) / 2.0
                cx_orig, cy_orig = cx_scaled * inv_scale, cy_scaled * inv_scale
                # Bottom-center anchor reflects wheel position at stop lines.
                anchor_orig = (cx_orig, y2 * inv_scale)

                info = vehicle_meta.setdefault(tid, {
                    'trackId': tid,
                    'vehicleClass': cls_name,
                    'framesSeen': 0,
                    'firstSeenSec': round(timestamp_sec, 2),
                    'lastSeenSec': round(timestamp_sec, 2),
                    'maxConfidence': det['confidence'],
                    'flags': [],
                })
                info['framesSeen'] += 1
                info['lastSeenSec'] = round(timestamp_sec, 2)
                if det['confidence'] > info['maxConfidence']:
                    info['maxConfidence'] = det['confidence']

                speed_kmh, is_over, new_speed_viol = speed_estimator.update(tid, (cx_orig, cy_orig), timestamp_sec)
                is_wrong, new_wrong_viol = wrong_way_detector.update(tid, (cx_orig, cy_orig)) if enable_wrong_way else (False, False)
                is_red, new_red_viol = signal_detector.update(tid, anchor_orig) if enable_red_light else (False, False)

                badges: list[str] = []
                box_color = COLOR_NORMAL
                if enable_speed and (is_over or tid in speed_estimator.violated_ids):
                    badges.append('OVERSPEED')
                    box_color = COLOR_SPEED
                if enable_wrong_way and is_wrong:
                    badges.append('WRONG WAY')
                    box_color = COLOR_WRONG_WAY
                if enable_red_light and is_red:
                    badges.append('RED LIGHT')
                    box_color = COLOR_RED_LIGHT

                label = f"#{tid} {cls_name}"
                if enable_speed and speed_kmh > 0:
                    label += f" {speed_kmh:.1f} km/h"
                _draw_vehicle_box(annotated, [x1, y1, x2, y2], tid, label, box_color, badges)

                if enable_speed and new_speed_viol:
                    info['flags'].append('Speed Violation')
                    pending_events.append({
                        'type': 'Speed Violation',
                        'trackId': tid,
                        'vehicleClass': cls_name,
                        'speedKmh': speed_kmh,
                        'speedText': f'{speed_kmh:.1f} km/h',
                        'severity': 'Critical' if speed_kmh >= speed_limit_kmh * 1.35 else 'High',
                        'timestampSeconds': round(timestamp_sec, 2),
                        'confidence': round(info['maxConfidence'], 3),
                        'detail': f"{cls_name} #{tid} recorded at {speed_kmh:.1f} km/h (limit {speed_limit_kmh:.0f} km/h).",
                        'focusBox': [x1, y1, x2, y2],
                    })
                if enable_wrong_way and new_wrong_viol:
                    info['flags'].append('Wrong Way')
                    pending_events.append({
                        'type': 'Wrong Way',
                        'trackId': tid,
                        'vehicleClass': cls_name,
                        'speedKmh': speed_kmh,
                        'speedText': f'{speed_kmh:.1f} km/h' if speed_kmh > 0 else 'N/A',
                        'severity': 'Critical',
                        'timestampSeconds': round(timestamp_sec, 2),
                        'confidence': round(info['maxConfidence'], 3),
                        'detail': f"{cls_name} #{tid} moving against expected {expected_direction} flow.",
                        'focusBox': [x1, y1, x2, y2],
                    })
                if enable_red_light and new_red_viol:
                    info['flags'].append('Red Light Violation')
                    pending_events.append({
                        'type': 'Red Light Violation',
                        'trackId': tid,
                        'vehicleClass': cls_name,
                        'speedKmh': speed_kmh,
                        'speedText': f'{speed_kmh:.1f} km/h' if speed_kmh > 0 else 'N/A',
                        'severity': 'Critical',
                        'timestampSeconds': round(timestamp_sec, 2),
                        'confidence': round(info['maxConfidence'], 3),
                        'detail': f"{cls_name} #{tid} crossed stop line ({int(stop_line_ratio * 100)}%) during RED signal.",
                        'focusBox': [x1, y1, x2, y2],
                    })

            _draw_hud(
                annotated,
                expected_direction,
                signal_state,
                len(detections),
                len(violations) + len(pending_events),
                timestamp_sec,
            )

            # Save snapshot evidence for any new violation detected on this frame.
            for event in pending_events:
                snap = annotated.copy()
                fx1, fy1, fx2, fy2 = event.pop('focusBox')
                cv2.rectangle(snap, (max(0, fx1 - 4), max(0, fy1 - 4)), (min(fw - 1, fx2 + 4), min(fh - 1, fy2 + 4)), COLOR_WHITE, 2, cv2.LINE_AA)
                evidence_path = _save_evidence_image(snap, prefix='rule')
                event['evidencePath'] = evidence_path
                event['previewDataUrl'] = _encode_jpeg_data_url(snap, quality=80)
                violations.append(event)
                violation_counts[event['type']] += 1

            if writer is not None:
                writer.write(annotated)

            if not sample_preview_url and (detections or frames_processed == 0):
                sample_preview_url = _encode_jpeg_data_url(annotated, quality=78)
            elif frames_processed == 0:
                sample_preview_url = _encode_jpeg_data_url(annotated, quality=78)

            frames_processed += 1
            frame_idx += 1
    finally:
        cap.release()
        if writer is not None:
            writer.release()

    annotated_video_url = None
    if export_video and raw_video_path and final_video_path and final_video_name:
        if _transcode_to_h264(raw_video_path, final_video_path):
            annotated_video_url = f'/uploads/{final_video_name}'

    # Build vehicle telemetry summary sorted by peak speed descending.
    vehicle_speeds: list[dict[str, Any]] = []
    class_counts: Counter[str] = Counter()
    all_avg_speeds: list[float] = []
    global_max_speed = 0.0

    for tid, info in vehicle_meta.items():
        class_counts[info['vehicleClass']] += 1
        readings = speed_estimator.all_readings.get(tid, [])
        avg_spd = round(sum(readings) / len(readings), 1) if readings else 0.0
        peak_spd = round(speed_estimator.max_speeds.get(tid, 0.0), 1)
        if avg_spd > 0:
            all_avg_speeds.append(avg_spd)
        if peak_spd > global_max_speed:
            global_max_speed = peak_spd
        vehicle_speeds.append({
            'trackId': tid,
            'vehicleClass': info['vehicleClass'],
            'framesSeen': info['framesSeen'],
            'firstSeenSec': info['firstSeenSec'],
            'lastSeenSec': info['lastSeenSec'],
            'avgSpeedKmh': avg_spd,
            'peakSpeedKmh': peak_spd,
            'confidence': round(info['maxConfidence'], 2),
            'flags': sorted(set(info['flags'])),
        })

    vehicle_speeds.sort(key=lambda item: (len(item['flags']), item['peakSpeedKmh']), reverse=True)
    overall_avg_speed = round(sum(all_avg_speeds) / len(all_avg_speeds), 1) if all_avg_speeds else 0.0

    return {
        'summary': {
            'totalVehicles': len(vehicle_meta),
            'framesProcessed': frames_processed,
            'sourceTotalFrames': total_frames,
            'sourceFps': round(source_fps, 1),
            'durationSeconds': duration_sec,
            'frameStep': frame_step,
            'tracker': 'ByteTrack' if use_bytetrack else 'CentroidFallback',
            'avgSpeedKmh': overall_avg_speed,
            'maxSpeedKmh': global_max_speed,
            'overspeedCount': int(violation_counts.get('Speed Violation', 0)),
            'wrongWayCount': int(violation_counts.get('Wrong Way', 0)),
            'redLightCount': int(violation_counts.get('Red Light Violation', 0)),
            'totalViolations': len(violations),
        },
        'config': {
            'speedLimitKmh': speed_limit_kmh,
            'pixelsPerMeter': pixels_per_meter,
            'expectedDirection': expected_direction,
            'signalState': signal_state,
            'stopLineRatio': stop_line_ratio,
            'enableSpeed': enable_speed,
            'enableWrongWay': enable_wrong_way,
            'enableRedLight': enable_red_light,
        },
        'classCounts': dict(class_counts.most_common()),
        'vehicleSpeeds': vehicle_speeds[:40],
        'violations': violations,
        'annotatedVideoUrl': annotated_video_url,
        'samplePreviewUrl': sample_preview_url,
    }
