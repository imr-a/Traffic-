"""Privacy redaction (real face & plate blurring) and storage retention metrics."""
from __future__ import annotations

import base64
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from config import Config

BACKEND_ROOT = Path(__file__).resolve().parents[1]
PLATE_MODEL_CANDIDATES = (
    BACKEND_ROOT / 'models' / 'license_plate_detector.pt',
    BACKEND_ROOT / 'models' / 'anpr_demo' / 'yolo_best.pt',
)


def _encode_jpeg_data_url(image: np.ndarray, quality: int = 86) -> str:
    ok, buf = cv2.imencode('.jpg', image, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
    if not ok:
        return ''
    return f"data:image/jpeg;base64,{base64.b64encode(buf.tobytes()).decode('ascii')}"


def _apply_gaussian_blur(image: np.ndarray, x1: int, y1: int, x2: int, y2: int, strength: int) -> None:
    h, w = image.shape[:2]
    x1, y1 = max(0, int(x1)), max(0, int(y1))
    x2, y2 = min(w, int(x2)), min(h, int(y2))
    if x2 - x1 < 4 or y2 - y1 < 4:
        return
    roi = image[y1:y2, x1:x2]
    k = max(15, int(strength) | 1)
    # Keep kernel smaller than extreme thin edges while remaining strongly obscured.
    k = min(k, 99)
    image[y1:y2, x1:x2] = cv2.GaussianBlur(roi, (k, k), 30)


def _load_plate_model():
    from services.model_loader import _load_cached_yolo

    for candidate in PLATE_MODEL_CANDIDATES:
        if candidate.is_file():
            return _load_cached_yolo(str(candidate.resolve()))
    return None


def redact_image(
    image_path: Path,
    blur_faces: bool = True,
    blur_plates: bool = True,
    strength: int = 51,
) -> dict[str, Any]:
    """Blur human faces (OpenCV Haar Cascade) and number plates (local YOLO detector)."""
    raw = cv2.imread(str(image_path))
    if raw is None:
        raise ValueError('Could not read the uploaded image file.')

    h, w = raw.shape[:2]
    if max(h, w) > 1400:
        scale = 1400.0 / float(max(h, w))
        raw = cv2.resize(raw, (max(1, int(w * scale)), max(1, int(h * scale))), interpolation=cv2.INTER_AREA)

    original = raw.copy()
    redacted = raw.copy()
    faces_blurred = 0
    plates_blurred = 0
    regions: list[dict[str, Any]] = []
    strength = max(15, min(99, int(strength)))

    if blur_faces:
        gray = cv2.cvtColor(redacted, cv2.COLOR_BGR2GRAY)
        cascade_path = str(Path(cv2.data.haarcascades) / 'haarcascade_frontalface_default.xml')
        face_cascade = cv2.CascadeClassifier(cascade_path)
        if not face_cascade.empty():
            faces = face_cascade.detectMultiScale(gray, scaleFactor=1.12, minNeighbors=5, minSize=(24, 24))
            for (x, y, fw, fh) in faces:
                _apply_gaussian_blur(redacted, x, y, x + fw, y + fh, strength)
                cv2.rectangle(redacted, (int(x), int(y)), (int(x + fw), int(y + fh)), (56, 189, 248), 1, cv2.LINE_AA)
                regions.append({'kind': 'face', 'box': [int(x), int(y), int(x + fw), int(y + fh)]})
                faces_blurred += 1

    if blur_plates:
        plate_model = _load_plate_model()
        if plate_model is not None:
            results = plate_model.predict(source=original, imgsz=960, conf=0.25, verbose=False)
            rh, rw = redacted.shape[:2]
            if results and results[0].boxes is not None:
                for box in results[0].boxes:
                    x1, y1, x2, y2 = [int(round(v)) for v in box.xyxy[0].tolist()]
                    bw, bh = x2 - x1, y2 - y1
                    # Filter out overly giant false-positive boxes
                    if bw * bh > (rw * rh * 0.25):
                        continue
                    _apply_gaussian_blur(redacted, x1, y1, x2, y2, strength)
                    cv2.rectangle(redacted, (max(0, x1), max(0, y1)), (min(rw - 1, x2), min(rh - 1, y2)), (251, 191, 36), 1, cv2.LINE_AA)
                    regions.append({'kind': 'plate', 'box': [x1, y1, x2, y2]})
                    plates_blurred += 1

    return {
        'facesBlurred': faces_blurred,
        'platesBlurred': plates_blurred,
        'totalRedacted': faces_blurred + plates_blurred,
        'blurStrength': strength,
        'regions': regions,
        'originalDataUrl': _encode_jpeg_data_url(original, quality=80),
        'redactedDataUrl': _encode_jpeg_data_url(redacted, quality=86),
    }


def compute_storage_footprint() -> dict[str, Any]:
    """Measure real evidence & upload media disk footprint."""
    def _folder_stats(folder: Path) -> tuple[int, float]:
        if not folder.is_dir():
            return 0, 0.0
        count = 0
        total_bytes = 0
        for p in folder.rglob('*'):
            if p.is_file():
                count += 1
                try:
                    total_bytes += p.stat().st_size
                except OSError:
                    pass
        return count, round(total_bytes / (1024 * 1024), 2)

    ev_files, ev_mb = _folder_stats(Path(Config.VIOLATION_FOLDER))
    up_files, up_mb = _folder_stats(Path(Config.UPLOAD_FOLDER))
    return {
        'evidenceFiles': ev_files,
        'evidenceMb': ev_mb,
        'uploadFiles': up_files,
        'uploadMb': up_mb,
        'totalMb': round(ev_mb + up_mb, 2),
    }
