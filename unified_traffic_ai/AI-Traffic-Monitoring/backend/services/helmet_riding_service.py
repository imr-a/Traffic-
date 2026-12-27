"""Unified Helmet Compliance & Triple Riding Detection service powered by unified_traffic.pt."""
from __future__ import annotations

import base64
import math
import os
import subprocess
from collections import Counter
from pathlib import Path
from typing import Any
from uuid import uuid4

import cv2
import numpy as np

from config import Config
from services.helmet_detection import HELMET_CLASSES
from services.model_loader import UNIFIED_MODEL_RELATIVE, load_yolo_model
from services.triple_riding import RIDING_CLASSES

try:
    import imageio_ffmpeg
except ImportError:
    imageio_ffmpeg = None

MODEL_PATH = UNIFIED_MODEL_RELATIVE

# BGR colors for OpenCV overlays
COLOR_WITH_HELMET = (129, 185, 16)     # emerald
COLOR_NO_HELMET = (94, 63, 244)        # rose-red
COLOR_SINGLE_RIDER = (232, 189, 56)    # cyan
COLOR_DOUBLE_RIDER = (36, 191, 251)    # amber
COLOR_TRIPLE_RIDER = (246, 92, 167)    # violet/magenta
COLOR_WHITE = (248, 250, 252)
COLOR_DARK_BG = (15, 23, 42)

CLASS_STYLE = {
    0: ('WITH HELMET', COLOR_WITH_HELMET, False),
    1: ('NO HELMET', COLOR_NO_HELMET, True),
    2: ('SINGLE RIDER', COLOR_SINGLE_RIDER, False),
    3: ('DOUBLE RIDER', COLOR_DOUBLE_RIDER, False),
    4: ('TRIPLE RIDING', COLOR_TRIPLE_RIDER, True),
}


def _encode_jpeg_data_url(image: np.ndarray, quality: int = 84) -> str:
    ok, buf = cv2.imencode('.jpg', image, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
    if not ok:
        return ''
    return f"data:image/jpeg;base64,{base64.b64encode(buf.tobytes()).decode('ascii')}"


def _save_evidence_image(image: np.ndarray, prefix: str = 'hr') -> str:
    target_dir = Path(Config.VIOLATION_FOLDER) / 'images'
    target_dir.mkdir(parents=True, exist_ok=True)
    filename = f'{prefix}_{uuid4().hex}.jpg'
    cv2.imwrite(str(target_dir / filename), image, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
    return f'images/{filename}'


def _resize_for_processing(frame: np.ndarray, max_side: int = 960) -> np.ndarray:
    h, w = frame.shape[:2]
    largest = max(h, w)
    if largest <= max_side:
        return frame
    scale = max_side / float(largest)
    return cv2.resize(
        frame,
        (max(1, int(round(w * scale))), max(1, int(round(h * scale)))),
        interpolation=cv2.INTER_AREA,
    )


def _get_model():
    model, model_path, load_error = load_yolo_model(MODEL_PATH, ('unified_traffic.pt',))
    if model is None:
        raise RuntimeError(f'unified_traffic.pt model could not be loaded: {load_error}')
    return model, model_path


def helmet_riding_status() -> dict[str, Any]:
    model, model_path, load_error = load_yolo_model(MODEL_PATH, ('unified_traffic.pt',))
    return {
        'modelAvailable': model is not None,
        'modelPath': model_path,
        'modelName': Path(model_path).name if model_path else None,
        'error': load_error,
        'helmetClasses': HELMET_CLASSES,
        'ridingClasses': RIDING_CLASSES,
        'ffmpegAvailable': imageio_ffmpeg is not None,
    }


def _draw_detection_box(
    frame: np.ndarray,
    box: list[int],
    label: str,
    color: tuple[int, int, int],
    is_violation: bool,
) -> None:
    x1, y1, x2, y2 = box
    thickness = 3 if is_violation else 2
    cv2.rectangle(frame, (x1, y1), (x2, y2), color, thickness, cv2.LINE_AA)
    (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.48, 1)
    top_y = max(th + 10, y1 - 6)
    cv2.rectangle(frame, (x1, top_y - th - 6), (x1 + tw + 10, top_y + 3), color, -1)
    cv2.putText(frame, label, (x1 + 5, top_y - 2), cv2.FONT_HERSHEY_SIMPLEX, 0.48, (10, 14, 24), 2, cv2.LINE_AA)


def _draw_hud(frame: np.ndarray, counts: Counter[int], viol_count: int, label_suffix: str) -> None:
    w = frame.shape[1]
    hud = (
        f"HELMET OK {counts[0]} | NO HELMET {counts[1]} | "
        f"1R {counts[2]} 2R {counts[3]} 3R {counts[4]} | VIOL {viol_count} | {label_suffix}"
    )
    cv2.rectangle(frame, (10, 10), (min(w - 10, 620), 42), COLOR_DARK_BG, -1)
    cv2.rectangle(frame, (10, 10), (min(w - 10, 620), 42), (71, 85, 105), 1)
    cv2.putText(frame, hud, (18, 31), cv2.FONT_HERSHEY_SIMPLEX, 0.46, COLOR_WHITE, 1, cv2.LINE_AA)


def _transcode_to_h264(raw_path: Path, final_path: Path) -> bool:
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


def _active_classes(enable_helmet: bool, enable_triple: bool) -> list[int]:
    classes: list[int] = []
    if enable_helmet:
        classes.extend(HELMET_CLASSES.keys())
    if enable_triple:
        classes.extend(RIDING_CLASSES.keys())
    return classes


def _compute_summary(
    class_counts: Counter[int],
    violations: list[dict[str, Any]],
    frames_processed: int,
    source_total_frames: int,
    source_fps: float,
    duration_sec: float,
    media_type: str,
    tracker_name: str,
) -> dict[str, Any]:
    with_helmet = int(class_counts[0])
    without_helmet = int(class_counts[1])
    total_helmet = with_helmet + without_helmet
    compliance_pct = round((with_helmet / total_helmet) * 100.0, 1) if total_helmet > 0 else 100.0
    helmet_viols = sum(1 for v in violations if v['type'] == 'Helmet Violation')
    triple_viols = sum(1 for v in violations if v['type'] == 'Triple Riding')

    return {
        'mediaType': media_type,
        'tracker': tracker_name,
        'framesProcessed': frames_processed,
        'sourceTotalFrames': source_total_frames,
        'sourceFps': round(source_fps, 1),
        'durationSeconds': round(duration_sec, 2),
        'withHelmetCount': with_helmet,
        'withoutHelmetCount': without_helmet,
        'singleRiderCount': int(class_counts[2]),
        'doubleRiderCount': int(class_counts[3]),
        'tripleRiderCount': int(class_counts[4]),
        'helmetCompliancePct': compliance_pct,
        'helmetViolationCount': helmet_viols,
        'tripleRidingCount': triple_viols,
        'totalViolations': len(violations),
        'totalDetections': sum(class_counts.values()),
    }


def analyze_helmet_riding_image(
    image_path: Path,
    confidence: float = 0.28,
    enable_helmet: bool = True,
    enable_triple: bool = True,
) -> dict[str, Any]:
    model, model_path = _get_model()
    raw = cv2.imread(str(image_path))
    if raw is None:
        raise ValueError('Could not read the uploaded image file.')

    frame = _resize_for_processing(raw, max_side=1280)
    fh, fw = frame.shape[:2]
    allowed_classes = _active_classes(enable_helmet, enable_triple)
    results = model.predict(
        source=frame,
        conf=max(0.1, min(0.95, float(confidence))),
        classes=allowed_classes,
        imgsz=640,
        verbose=False,
    )

    annotated = frame.copy()
    class_counts: Counter[int] = Counter()
    detections: list[dict[str, Any]] = []
    violations: list[dict[str, Any]] = []

    if results and results[0].boxes is not None:
        for idx, box in enumerate(results[0].boxes, start=1):
            cls_id = int(box.cls[0])
            if cls_id not in allowed_classes or cls_id not in CLASS_STYLE:
                continue
            conf_val = float(box.conf[0])
            x1, y1, x2, y2 = [int(round(v)) for v in box.xyxy[0].tolist()]
            label_name, color, is_viol = CLASS_STYLE[cls_id]
            class_counts[cls_id] += 1

            raw_class = HELMET_CLASSES.get(cls_id) or RIDING_CLASSES.get(cls_id, 'unknown')
            tag = f"{label_name} {int(conf_val * 100)}%"
            _draw_detection_box(annotated, [x1, y1, x2, y2], tag, color, is_viol)

            detections.append({
                'id': idx,
                'classId': cls_id,
                'className': raw_class,
                'label': label_name,
                'confidence': round(conf_val, 3),
                'box': [x1, y1, x2, y2],
                'isViolation': is_viol,
            })

            if is_viol:
                v_type = 'Helmet Violation' if cls_id == 1 else 'Triple Riding'
                severity = 'High' if cls_id == 1 else 'Critical'
                snap = annotated.copy()
                cv2.rectangle(snap, (max(0, x1 - 4), max(0, y1 - 4)), (min(fw - 1, x2 + 4), min(fh - 1, y2 + 4)), COLOR_WHITE, 2, cv2.LINE_AA)
                ev_path = _save_evidence_image(snap, prefix='hr')
                violations.append({
                    'type': v_type,
                    'classId': cls_id,
                    'className': raw_class,
                    'trackId': idx,
                    'vehicleLabel': f"Rider #{idx}" if cls_id == 1 else f"Motorcycle #{idx}",
                    'severity': severity,
                    'confidence': round(conf_val, 3),
                    'timestampSeconds': 0.0,
                    'detail': f"{label_name} detected with {round(conf_val * 100)}% confidence.",
                    'evidencePath': ev_path,
                    'previewDataUrl': _encode_jpeg_data_url(snap, quality=82),
                })

    _draw_hud(annotated, class_counts, len(violations), 'IMAGE')
    return {
        'modelPath': Path(model_path).name if model_path else 'unified_traffic.pt',
        'summary': _compute_summary(class_counts, violations, 1, 1, 0.0, 0.0, 'image', 'YOLO'),
        'classBreakdown': {
            'with_helmet': int(class_counts[0]),
            'without_helmet': int(class_counts[1]),
            'single_rider': int(class_counts[2]),
            'double_rider': int(class_counts[3]),
            'triple_rider': int(class_counts[4]),
        },
        'detections': detections,
        'violations': violations,
        'annotatedImageDataUrl': _encode_jpeg_data_url(annotated, quality=86),
        'annotatedVideoUrl': None,
    }


def analyze_helmet_riding_video(
    video_path: Path,
    confidence: float = 0.28,
    enable_helmet: bool = True,
    enable_triple: bool = True,
    export_video: bool = True,
    max_frames: int = 65,
) -> dict[str, Any]:
    model, model_path = _get_model()
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise ValueError('Could not open the uploaded video file.')

    source_fps = float(cap.get(cv2.CAP_PROP_FPS) or 25.0)
    if source_fps <= 0 or math.isnan(source_fps):
        source_fps = 25.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    duration_sec = total_frames / source_fps if total_frames > 0 else 0.0
    frame_step = max(1, math.ceil(total_frames / float(max_frames))) if total_frames > 0 else 1
    out_fps = max(4.0, min(15.0, round(source_fps / frame_step, 1)))
    allowed_classes = _active_classes(enable_helmet, enable_triple)
    conf_val = max(0.1, min(0.95, float(confidence)))

    writer = None
    raw_video_path = None
    final_video_name = None
    final_video_path = None

    unique_class_counts: Counter[int] = Counter()
    raw_detection_counts: Counter[int] = Counter()
    seen_track_class: set[tuple[int, int]] = set()
    # Spatial dedup fallback if tracking IDs are absent
    last_viol_centers: dict[int, list[tuple[float, float, int]]] = {1: [], 4: []}

    violations: list[dict[str, Any]] = []
    frames_processed = 0
    frame_idx = 0
    sample_preview_url = ''
    use_bytetrack = True

    try:
        while cap.isOpened() and frames_processed < max_frames:
            ok, raw_frame = cap.read()
            if not ok:
                break
            if frame_idx % frame_step != 0:
                frame_idx += 1
                continue

            frame = _resize_for_processing(raw_frame, max_side=960)
            fh, fw = frame.shape[:2]
            ts_sec = frame_idx / source_fps

            if export_video and writer is None:
                upload_dir = Path(Config.UPLOAD_FOLDER)
                upload_dir.mkdir(parents=True, exist_ok=True)
                final_video_name = f'helmet_riding_{uuid4().hex}.mp4'
                raw_video_path = upload_dir / f'hr_raw_{uuid4().hex}.mp4'
                final_video_path = upload_dir / final_video_name
                writer = cv2.VideoWriter(str(raw_video_path), cv2.VideoWriter_fourcc(*'mp4v'), out_fps, (fw, fh))

            detections = []
            if use_bytetrack:
                try:
                    results = model.track(
                        source=frame,
                        persist=True,
                        tracker='bytetrack.yaml',
                        conf=conf_val,
                        classes=allowed_classes,
                        imgsz=640,
                        verbose=False,
                    )
                except Exception:
                    use_bytetrack = False
                    results = model.predict(
                        source=frame,
                        conf=conf_val,
                        classes=allowed_classes,
                        imgsz=640,
                        verbose=False,
                    )
            else:
                results = model.predict(
                    source=frame,
                    conf=conf_val,
                    classes=allowed_classes,
                    imgsz=640,
                    verbose=False,
                )

            if results and results[0].boxes is not None:
                boxes = results[0].boxes
                ids = boxes.id.int().tolist() if boxes.id is not None else []
                for idx, box in enumerate(boxes):
                    cls_id = int(box.cls[0])
                    if cls_id not in allowed_classes or cls_id not in CLASS_STYLE:
                        continue
                    x1, y1, x2, y2 = [int(round(v)) for v in box.xyxy[0].tolist()]
                    tid = ids[idx] if idx < len(ids) else None
                    detections.append({
                        'box': [x1, y1, x2, y2],
                        'cls_id': cls_id,
                        'confidence': float(box.conf[0]),
                        'track_id': tid,
                    })

            annotated = frame.copy()
            pending_events: list[dict[str, Any]] = []
            for det in detections:
                cls_id = det['cls_id']
                x1, y1, x2, y2 = det['box']
                cx, cy = (x1 + x2) / 2.0, (y1 + y2) / 2.0
                tid = det['track_id']
                label_name, color, is_viol = CLASS_STYLE[cls_id]
                raw_detection_counts[cls_id] += 1

                if tid is not None:
                    key = (int(tid), cls_id)
                    is_new_entity = key not in seen_track_class
                    if is_new_entity:
                        seen_track_class.add(key)
                        unique_class_counts[cls_id] += 1
                    tag = f"#{tid} {label_name} {int(det['confidence'] * 100)}%"
                else:
                    is_new_entity = True
                    unique_class_counts[cls_id] += 1
                    tag = f"{label_name} {int(det['confidence'] * 100)}%"

                _draw_detection_box(annotated, [x1, y1, x2, y2], tag, color, is_viol)

                if is_viol and is_new_entity:
                    # Also suppress duplicate spatially identical snapshots within ~15 processed frames
                    if tid is None:
                        recent = last_viol_centers[cls_id]
                        if any(math.hypot(cx - rx, cy - ry) < 85 and frames_processed - rf < 15 for rx, ry, rf in recent):
                            continue
                        recent.append((cx, cy, frames_processed))

                    v_type = 'Helmet Violation' if cls_id == 1 else 'Triple Riding'
                    raw_class = HELMET_CLASSES.get(cls_id) or RIDING_CLASSES.get(cls_id, 'unknown')
                    entity_id = int(tid) if tid is not None else len(violations) + 1
                    vehicle_label = f"Rider #{entity_id}" if cls_id == 1 else f"Motorcycle #{entity_id}"
                    pending_events.append({
                        'type': v_type,
                        'classId': cls_id,
                        'className': raw_class,
                        'trackId': entity_id,
                        'vehicleLabel': vehicle_label,
                        'severity': 'High' if cls_id == 1 else 'Critical',
                        'confidence': round(det['confidence'], 3),
                        'timestampSeconds': round(ts_sec, 2),
                        'detail': f"{label_name} detected on {vehicle_label} at {ts_sec:.1f}s ({round(det['confidence'] * 100)}% conf).",
                        'focusBox': [x1, y1, x2, y2],
                    })

            _draw_hud(annotated, unique_class_counts, len(violations) + len(pending_events), f"{ts_sec:04.1f}s")

            for event in pending_events:
                snap = annotated.copy()
                fx1, fy1, fx2, fy2 = event.pop('focusBox')
                cv2.rectangle(snap, (max(0, fx1 - 4), max(0, fy1 - 4)), (min(fw - 1, fx2 + 4), min(fh - 1, fy2 + 4)), COLOR_WHITE, 2, cv2.LINE_AA)
                ev_path = _save_evidence_image(snap, prefix='hr')
                event['evidencePath'] = ev_path
                event['previewDataUrl'] = _encode_jpeg_data_url(snap, quality=80)
                violations.append(event)

            if writer is not None:
                writer.write(annotated)

            if not sample_preview_url and (detections or frames_processed == 0):
                sample_preview_url = _encode_jpeg_data_url(annotated, quality=80)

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

    return {
        'modelPath': Path(model_path).name if model_path else 'unified_traffic.pt',
        'summary': _compute_summary(
            unique_class_counts,
            violations,
            frames_processed,
            total_frames,
            source_fps,
            duration_sec,
            'video',
            'ByteTrack' if use_bytetrack else 'YOLO',
        ),
        'classBreakdown': {
            'with_helmet': int(unique_class_counts[0]),
            'without_helmet': int(unique_class_counts[1]),
            'single_rider': int(unique_class_counts[2]),
            'double_rider': int(unique_class_counts[3]),
            'triple_rider': int(unique_class_counts[4]),
        },
        'rawDetectionCounts': {
            'with_helmet': int(raw_detection_counts[0]),
            'without_helmet': int(raw_detection_counts[1]),
            'single_rider': int(raw_detection_counts[2]),
            'double_rider': int(raw_detection_counts[3]),
            'triple_rider': int(raw_detection_counts[4]),
        },
        'violations': violations,
        'annotatedVideoUrl': annotated_video_url,
        'annotatedImageDataUrl': sample_preview_url if not annotated_video_url else '',
        'samplePreviewUrl': sample_preview_url,
    }
