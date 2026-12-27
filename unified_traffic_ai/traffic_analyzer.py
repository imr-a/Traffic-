"""Comprehensive Traffic AI Analyzer Module.

Provides:
1. ANPRModule: License Plate Recognition with EasyOCR & Preprocessing
2. SpeedEstimator: Vehicle speed estimation (km/h) & overspeeding detection
3. SignalViolationDetector: Red-light stop line violation tracker
4. WrongWayDetector: Traffic direction flow & wrong-way driving detection
5. TrafficDensityCounter: Vehicle density calculator & traffic congestion index
"""
from __future__ import annotations

import math
import re
import time
from collections import deque
from typing import Any

import cv2
import numpy as np


class ANPRModule:
    """Automatic License Plate Recognition using OpenCV & EasyOCR."""

    def __init__(self, languages: list[str] | None = None, gpu: bool = True) -> None:
        if languages is None:
            languages = ["en"]
        self.reader = None
        self.gpu = gpu
        self.languages = languages
        self._init_ocr()

    def _init_ocr(self) -> None:
        try:
            import easyocr

            # Try initializing with requested GPU setting, fallback to CPU if CUDA fails
            try:
                self.reader = easyocr.Reader(self.languages, gpu=self.gpu, verbose=False)
            except Exception:
                self.reader = easyocr.Reader(self.languages, gpu=False, verbose=False)
        except Exception as err:
            print(f"[ANPR Warning] EasyOCR could not be loaded: {err}. OCR will return simulated/blank results.")
            self.reader = None

    def preprocess_plate(self, crop: np.ndarray) -> np.ndarray:
        """Sharpen, grayscale, and threshold plate ROI for high OCR accuracy."""
        if crop is None or crop.size == 0:
            return crop

        # Resize if crop is too small
        h, w = crop.shape[:2]
        if h < 50 or w < 100:
            scale = max(100 / max(w, 1), 50 / max(h, 1))
            crop = cv2.resize(crop, (0, 0), fx=scale * 1.5, fy=scale * 1.5, interpolation=cv2.INTER_CUBIC)

        gray = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
        # Contrast adjustment (CLAHE)
        clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
        enhanced = clahe.apply(gray)
        # Bilateral filter to remove noise while keeping edges sharp
        filtered = cv2.bilateralFilter(enhanced, 11, 17, 17)
        return filtered

    def extract_plate_text(self, frame: np.ndarray, bbox: list[int] | tuple[int, int, int, int]) -> tuple[str, np.ndarray | None]:
        """Extract license plate text from lower portion of bounding box or specified ROI."""
        x1, y1, x2, y2 = [int(v) for v in bbox]
        h_frame, w_frame = frame.shape[:2]

        x1 = max(0, min(w_frame - 1, x1))
        y1 = max(0, min(h_frame - 1, y1))
        x2 = max(0, min(w_frame, x2))
        y2 = max(0, min(h_frame, y2))

        if x2 - x1 < 10 or y2 - y1 < 10:
            return "", None

        # Vehicle crop: target bottom 45% where bike/car number plates are located
        box_h = y2 - y1
        plate_y1 = y1 + int(box_h * 0.55)
        crop = frame[plate_y1:y2, x1:x2]

        if crop.size == 0:
            crop = frame[y1:y2, x1:x2]

        processed = self.preprocess_plate(crop)

        if self.reader is None:
            return "NO-OCR", crop

        try:
            results = self.reader.readtext(processed)
            candidates = []
            for _, text, prob in results:
                cleaned = re.sub(r"[^A-Z0-9]", "", text.upper())
                if len(cleaned) >= 4 and prob > 0.2:
                    candidates.append((cleaned, prob))

            if candidates:
                # Pick candidate with highest probability or best length
                candidates.sort(key=lambda item: item[1], reverse=True)
                best_text = candidates[0][0]
                return best_text, crop
        except Exception as e:
            print(f"[ANPR Exception] {e}")

        return "", crop


class SpeedEstimator:
    """Estimates real-time vehicle speed in km/h based on pixel movement."""

    def __init__(self, fps: float = 30.0, pixels_per_meter: float = 12.0, speed_limit: float = 60.0) -> None:
        self.fps = fps
        self.ppm = pixels_per_meter
        self.speed_limit = speed_limit
        self.track_history: dict[int, deque[tuple[float, float, float]]] = {}
        self.speeds: dict[int, float] = {}

    def update(self, track_id: int, centroid: tuple[float, float], timestamp: float | None = None) -> tuple[float, bool]:
        """Update tracker position and return (speed_kmh, is_overspeed)."""
        if timestamp is None:
            timestamp = time.time()

        if track_id not in self.track_history:
            self.track_history[track_id] = deque(maxlen=10)

        history = self.track_history[track_id]
        history.append((centroid[0], centroid[1], timestamp))

        if len(history) < 3:
            return 0.0, False

        # Calculate distance over past N positions
        x_first, y_first, t_first = history[0]
        x_last, y_last, t_last = history[-1]

        pixel_dist = math.hypot(x_last - x_first, y_last - y_first)
        time_diff = t_last - t_first

        if time_diff <= 0:
            return self.speeds.get(track_id, 0.0), False

        meters = pixel_dist / self.ppm
        speed_m_s = meters / time_diff
        raw_speed_kmh = speed_m_s * 3.6

        # Smooth using exponential moving average
        prev_speed = self.speeds.get(track_id, raw_speed_kmh)
        smoothed_speed = round(0.7 * raw_speed_kmh + 0.3 * prev_speed, 1)
        self.speeds[track_id] = smoothed_speed

        is_overspeed = smoothed_speed > self.speed_limit
        return smoothed_speed, is_overspeed


class SignalViolationDetector:
    """Detects vehicles crossing a stop line during RED signal state."""

    def __init__(self, stop_line_y: int = 400, signal_state: str = "RED") -> None:
        self.stop_line_y = stop_line_y
        self.signal_state = signal_state.upper()
        self.violators: set[int] = set()
        self.previous_y: dict[int, float] = {}

    def set_signal(self, state: str) -> None:
        self.signal_state = state.upper()

    def check_violation(self, track_id: int, centroid_y: float) -> bool:
        """Check if vehicle crossed stop line while signal is RED."""
        prev_y = self.previous_y.get(track_id, centroid_y)
        self.previous_y[track_id] = centroid_y

        if self.signal_state == "RED":
            # Vehicle moving downwards and crossed stop line
            if prev_y < self.stop_line_y <= centroid_y:
                self.violators.add(track_id)
                return True

        return track_id in self.violators


class WrongWayDetector:
    """Detects vehicles driving against expected lane direction vector."""

    def __init__(self, expected_direction: str = "DOWN") -> None:
        self.expected_direction = expected_direction.upper()
        self.track_vectors: dict[int, deque[tuple[float, float]]] = {}
        self.wrong_way_ids: set[int] = set()

    def check_wrong_way(self, track_id: int, centroid: tuple[float, float]) -> bool:
        """Check if vehicle trajectory vectors oppose expected direction flow."""
        if track_id not in self.track_vectors:
            self.track_vectors[track_id] = deque(maxlen=8)

        vec_history = self.track_vectors[track_id]
        vec_history.append(centroid)

        if len(vec_history) < 5:
            return False

        dy = vec_history[-1][1] - vec_history[0][1]

        # If expected direction is DOWN (increasing Y), moving UP (negative dy) is Wrong Way
        if self.expected_direction == "DOWN" and dy < -25:
            self.wrong_way_ids.add(track_id)
            return True
        elif self.expected_direction == "UP" and dy > 25:
            self.wrong_way_ids.add(track_id)
            return True

        return track_id in self.wrong_way_ids


class TrafficDensityCounter:
    """Counts active vehicles and categorizes traffic congestion levels."""

    def __init__(self) -> None:
        self.cumulative_vehicles: set[int] = set()

    def process_frame(self, active_tracks: dict[int, str]) -> dict[str, Any]:
        """Classify traffic density and return stats."""
        for tid in active_tracks:
            self.cumulative_vehicles.add(tid)

        current_count = len(active_tracks)

        if current_count < 5:
            density_status = "LOW (Smooth)"
            density_color = (0, 255, 0)  # Green
        elif current_count <= 12:
            density_status = "MEDIUM (Moderate)"
            density_color = (0, 255, 255)  # Yellow
        else:
            density_status = "HIGH (Congestion)"
            density_color = (0, 0, 255)  # Red

        class_counts: dict[str, int] = {}
        for cls_name in active_tracks.values():
            class_counts[cls_name] = class_counts.get(cls_name, 0) + 1

        return {
            "current_count": current_count,
            "total_unique": len(self.cumulative_vehicles),
            "density_status": density_status,
            "density_color": density_color,
            "class_counts": class_counts,
        }
