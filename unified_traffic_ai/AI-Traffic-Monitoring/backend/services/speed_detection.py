import math
import os
import time


class SpeedDetectionService:
    def __init__(self, pixels_per_meter=None, fps=30, history_size=10):
        self.pixels_per_meter = float(pixels_per_meter or os.getenv('PIXELS_PER_METER', 12))
        self.fps = float(os.getenv('CAMERA_FPS', fps))
        self.history_size = history_size
        self.track_history = {}

    def calculate_speed(self, vehicle_id, current_center_y, speed_limit=60, timestamp=None, current_center_x=None):
        now = timestamp if timestamp is not None else time.monotonic()
        cx = float(current_center_x) if current_center_x is not None else 0.0
        cy = float(current_center_y)
        history = self.track_history.setdefault(vehicle_id, [])
        history.append((now, cx, cy))
        if len(history) > self.history_size:
            del history[:-self.history_size]
        if len(history) < 2:
            return 0.0, False, 0.0

        first_time, first_x, first_y = history[0]
        last_time, last_x, last_y = history[-1]
        time_diff = last_time - first_time
        if time_diff <= 0 or self.pixels_per_meter <= 0:
            return 0.0, False, 0.0

        pixel_dist = math.hypot(last_x - first_x, last_y - first_y)
        speed_kmh = round(pixel_dist / time_diff / self.pixels_per_meter * 3.6, 1)
        confidence = min(0.99, round(len(history) / self.history_size, 2))
        return speed_kmh, speed_kmh > speed_limit, confidence

    def reset(self, vehicle_id=None):
        if vehicle_id is None:
            self.track_history.clear()
        else:
            self.track_history.pop(vehicle_id, None)
