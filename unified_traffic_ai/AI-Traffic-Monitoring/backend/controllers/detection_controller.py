import math
import os
import time
import cv2
from config import Config
from database.db import db
from database.models import Violation
from services.yolo_detection import YoloDetectionService
from services.helmet_detection import HelmetDetectionService
from services.triple_riding import TripleRidingService
from services.speed_detection import SpeedDetectionService
from services.vehicle_tracking import VehicleTrackingService
from services.notification import NotificationService

MOTORCYCLE_CLASSES = {'motorcycle', 'motorbike'}
VEHICLE_SPEED_CLASSES = {'car', 'truck', 'bus'}


class DetectionController:
    # Initialize singleton detection services
    yolo_service = YoloDetectionService()
    helmet_service = HelmetDetectionService()
    triple_service = TripleRidingService()
    speed_service = SpeedDetectionService()
    tracker_service = VehicleTrackingService()

    @staticmethod
    def _match_detections_to_tracks(detections, tracked_objects, disappeared):
        """Match active tracked centroids to their closest 2D detection uniquely."""
        matches = []
        used_indices = set()

        for obj_id, centroid in tracked_objects.items():
            if disappeared.get(obj_id, 0) > 0:
                continue

            best_idx = None
            best_dist = 50.0
            for idx, det in enumerate(detections):
                if idx in used_indices:
                    continue
                box = det['box']
                det_cx = (box[0] + box[2]) / 2.0
                det_cy = (box[1] + box[3]) / 2.0
                dist = math.hypot(centroid[0] - det_cx, centroid[1] - det_cy)
                if dist < best_dist:
                    best_dist = dist
                    best_idx = idx

            if best_idx is not None:
                used_indices.add(best_idx)
                matches.append((obj_id, centroid, detections[best_idx]))

        return matches

    @classmethod
    def process_video_upload(cls, file_path, speed_limit=60, job_id=None, output_path=None, progress_callback=None, cancel_callback=None):
        """
        Processes an uploaded video file frame-by-frame and records traffic violations.
        """
        try:
            speed_limit = float(speed_limit)
        except (TypeError, ValueError):
            return {'error': 'speedLimit must be a positive number'}, 400
        if speed_limit <= 0:
            return {'error': 'speedLimit must be a positive number'}, 400

        if not file_path or not os.path.exists(file_path):
            return {'error': 'File not found'}, 404

        cap = cv2.VideoCapture(file_path)
        if not cap.isOpened():
            return {'error': 'Could not open video file'}, 400

        raw_total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        total_frames = raw_total_frames if raw_total_frames > 0 else 0
        raw_fps = float(cap.get(cv2.CAP_PROP_FPS) or 0)
        fps = raw_fps if raw_fps > 0 else 30.0
        frame_width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        frame_height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)

        frame_interval = max(1, int(round(fps / 2.0))) # process ~2 frames per second
        current_frame = 0
        violations_found = []
        seen_violations = {}
        tracker_service = VehicleTrackingService()
        speed_service = SpeedDetectionService()
        evidence_dir = os.path.join(Config.VIOLATION_FOLDER, 'images')
        os.makedirs(evidence_dir, exist_ok=True)

        writer = None
        if output_path and frame_width > 0 and frame_height > 0:
            output_parent = os.path.dirname(output_path)
            if output_parent:
                os.makedirs(output_parent, exist_ok=True)
            writer = cv2.VideoWriter(
                output_path,
                cv2.VideoWriter_fourcc(*'mp4v'),
                fps,
                (frame_width, frame_height),
            )
            if not writer.isOpened():
                writer.release()
                writer = None

        try:
            while cap.isOpened():
                ret, frame = cap.read()
                if not ret or frame is None:
                    break

                if cancel_callback and cancel_callback():
                    return {'cancelled': True, 'totalFrames': max(total_frames, current_frame), 'violationsCount': len(violations_found)}, 200

                output_frame = frame.copy() if writer is not None else None
                h, w = frame.shape[:2]

                if current_frame % frame_interval == 0:
                    detections = cls.yolo_service.detect_objects(frame)
                    rects = [d['box'] for d in detections]

                    tracked_objects = tracker_service.update(rects)
                    matched = cls._match_detections_to_tracks(
                        detections, tracked_objects, tracker_service.disappeared
                    )
                    frame_timestamp = current_frame / fps

                    for obj_id, centroid, det in matched:
                        cls_name = str(det.get('class', '')).lower()
                        box = det['box']

                        x1 = max(0, min(w, int(box[0])))
                        y1 = max(0, min(h, int(box[1])))
                        x2 = max(0, min(w, int(box[2])))
                        y2 = max(0, min(h, int(box[3])))
                        if x2 <= x1 or y2 <= y1:
                            continue
                        crop = frame[y1:y2, x1:x2]

                        if output_frame is not None:
                            cv2.rectangle(output_frame, (x1, y1), (x2, y2), (0, 255, 0), 2)
                            cv2.putText(
                                output_frame,
                                f'{cls_name} #{obj_id}',
                                (x1, max(18, y1 - 8)),
                                cv2.FONT_HERSHEY_SIMPLEX,
                                0.5,
                                (0, 255, 0),
                                2,
                            )

                        def add_violation(violation_type, vehicle, speed, severity):
                            dedup_key = (vehicle, violation_type)
                            last_frame = seen_violations.get(dedup_key, -10**9)
                            if current_frame - last_frame < max(int(round(fps * 2)), 1):
                                return
                            slug = violation_type.lower().replace(' ', '_')
                            evidence_path = os.path.join(
                                evidence_dir,
                                f'{job_id or "sync"}_{current_frame}_{obj_id}_{slug}.jpg',
                            )
                            cv2.imwrite(evidence_path, frame)
                            violation = cls._log_violation(
                                vehicle=vehicle,
                                violation_type=violation_type,
                                location="Upload Video Processor",
                                speed=speed,
                                severity=severity,
                                evidence_path=evidence_path,
                                source_job_id=job_id,
                            )
                            seen_violations[dedup_key] = current_frame
                            violations_found.append(violation.to_dict())

                        # 1. Check Helmet Compliance & Triple Riding for Motorcycles
                        if cls_name in MOTORCYCLE_CLASSES:
                            has_helmet, _conf = cls.helmet_service.check_helmet(crop)
                            if not has_helmet:
                                add_violation("Helmet Violation", f"Motorcycle #{obj_id}", "N/A", "High")

                            _occupants, is_triple, _triple_conf = cls.triple_service.check_triple_riding(crop)
                            if is_triple:
                                add_violation("Triple Riding", f"Motorcycle #{obj_id}", "N/A", "Critical")

                        # 2. Check Speed Compliance for Vehicles using video timestamp
                        if cls_name in VEHICLE_SPEED_CLASSES:
                            speed, is_speeding, _speed_conf = speed_service.calculate_speed(
                                vehicle_id=obj_id,
                                current_center_y=centroid[1],
                                speed_limit=speed_limit,
                                timestamp=frame_timestamp,
                            )
                            if is_speeding:
                                add_violation(
                                    "Speed Violation",
                                    f"{cls_name.title()} #{obj_id}",
                                    f"{speed} km/h",
                                    "Critical" if speed > (speed_limit + 25) else "High",
                                )

                if writer is not None and output_frame is not None:
                    writer.write(output_frame)

                current_frame += 1
                if progress_callback:
                    progress_callback(current_frame, max(total_frames, current_frame))
        finally:
            cap.release()
            if writer is not None:
                writer.release()

        return {
            'processed': True,
            'totalFrames': max(total_frames, current_frame),
            'violationsCount': len(violations_found),
            'detections': violations_found
        }, 200

    @classmethod
    def _log_violation(cls, vehicle, violation_type, location, speed="N/A", severity="High", evidence_path=None, source_job_id=None):
        # Helper to write to database
        timestamp = time.strftime("%Y-%m-%d %H:%M:%S")
        date_str = timestamp[:10]

        icon_map = {
            'Helmet Violation': '🛵',
            'Speed Violation': '🚗',
            'Triple Riding': '🛵',
            'Lane Violation': '🚗',
            'Wrong Way': '🛑'
        }
        image_val = icon_map.get(violation_type, '🚗')

        violation = Violation(
            timestamp=timestamp,
            date=date_str,
            vehicle=vehicle,
            type=violation_type,
            location=location,
            speed=speed,
            image=image_val,
            severity=severity,
            evidence_path=evidence_path,
            source_job_id=source_job_id,
        )
        try:
            db.session.add(violation)
            db.session.commit()
        except Exception:
            db.session.rollback()
            raise

        # Send alert
        NotificationService.send_alert(
            alert_type=violation_type.lower().replace(' ', '_'),
            title=violation_type,
            message=f"{violation_type} clocked for vehicle {vehicle} at {location}",
            severity=severity,
            icon=image_val
        )
        return violation
