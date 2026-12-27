import os
import subprocess
import cv2
import numpy as np
from pathlib import Path

try:
    import imageio_ffmpeg
except ImportError:
    imageio_ffmpeg = None

try:
    from ultralytics import YOLO
    HAS_ULTRALYTICS = True
except ImportError:
    HAS_ULTRALYTICS = False

class Yolo11DetectionService:
    def __init__(self, model_path='yolo11l.pt'):
        self.model_path = model_path
        self.model = None
        if HAS_ULTRALYTICS:
            try:
                # Load YOLO11 model
                self.model = YOLO(model_path)
                print(f"YOLO11 model loaded from {model_path}")
            except Exception as e:
                print(f"Error loading YOLO11 model: {e}. Falling back to mock detection.")

    def detect_objects(self, frame):
        """
        Runs object detection on a frame using YOLO11.
        Returns: list of detections, each is dict with:
                 {'box': [x1, y1, x2, y2], 'class': 'car', 'confidence': 0.95}
        """
        if self.model is None:
            return self._mock_detect(frame)

        try:
            results = self.model(frame, conf=0.25, imgsz=416, verbose=False)
            detections = []
            
            for r in results:
                boxes = r.boxes
                for box in boxes:
                    # get coords
                    x1, y1, x2, y2 = box.xyxy[0].tolist()
                    conf = float(box.conf[0])
                    cls_id = int(box.cls[0])
                    cls_name = self.model.names[cls_id]
                    
                    detections.append({
                        'box': [int(x1), int(y1), int(x2), int(y2)],
                        'class': cls_name,
                        'confidence': conf,
                        'class_id': cls_id
                    })
            return detections
        except Exception as e:
            print(f"YOLO11 inference error: {e}")
            return self._mock_detect(frame)

    def detect_objects_with_visualization(self, frame):
        """
        Runs object detection and returns frame with bounding boxes drawn.
        Returns: (detections list, annotated frame)
        """
        if self.model is None:
            return self._mock_detect(frame), frame

        try:
            results = self.model(frame, conf=0.25, imgsz=416, verbose=False)
            detections = []
            annotated_frame = frame.copy()
            for result in results:
                for box in result.boxes:
                    x1, y1, x2, y2 = box.xyxy[0].tolist()
                    confidence = float(box.conf[0])
                    class_id = int(box.cls[0])
                    class_name = self.model.names[class_id]
                    detections.append({
                        'box': [int(x1), int(y1), int(x2), int(y2)],
                        'class': class_name,
                        'confidence': confidence,
                        'class_id': class_id,
                    })
                    cv2.rectangle(annotated_frame, (int(x1), int(y1)), (int(x2), int(y2)), (0, 255, 0), 2)
                    cv2.putText(annotated_frame, f'{class_name}: {confidence:.2f}', (int(x1), max(18, int(y1) - 8)), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 255, 0), 2)
            return detections, annotated_frame
        except Exception as error:
            print(f'YOLO11 visualization error: {error}')
            return self._mock_detect(frame), frame

    def track_objects_with_visualization(self, frame):
        """Run persistent ByteTrack IDs for accurate unique-vehicle totals."""
        if self.model is None:
            return self._mock_detect(frame), frame
        try:
            results = self.model.track(
                frame, persist=True, tracker='bytetrack.yaml', conf=0.25, imgsz=416, verbose=False
            )
            detections = []
            for result in results:
                track_ids = result.boxes.id.int().tolist() if result.boxes.id is not None else []
                for index, box in enumerate(result.boxes):
                    x1, y1, x2, y2 = box.xyxy[0].tolist()
                    detections.append({
                        'box': [int(x1), int(y1), int(x2), int(y2)],
                        'class': self.model.names[int(box.cls[0])],
                        'confidence': float(box.conf[0]),
                        'class_id': int(box.cls[0]),
                        'track_id': track_ids[index] if index < len(track_ids) else None,
                    })
            return detections, results[0].plot()
        except Exception as error:
            print(f"YOLO tracking error: {error}")
            return self.detect_objects_with_visualization(frame)

        try:
            results = self.model(frame, conf=0.25, imgsz=416, verbose=False)
            detections = []
            annotated_frame = frame.copy()
            
            for r in results:
                boxes = r.boxes
                for box in boxes:
                    x1, y1, x2, y2 = box.xyxy[0].tolist()
                    conf = float(box.conf[0])
                    cls_id = int(box.cls[0])
                    cls_name = self.model.names[cls_id]
                    
                    det_dict = {
                        'box': [int(x1), int(y1), int(x2), int(y2)],
                        'class': cls_name,
                        'confidence': conf,
                        'class_id': cls_id
                    }
                    detections.append(det_dict)
                    
                    # Draw bounding box
                    cv2.rectangle(annotated_frame, (int(x1), int(y1)), (int(x2), int(y2)), (0, 255, 0), 2)
                    # Draw label
                    label = f"{cls_name}: {conf:.2f}"
                    cv2.putText(annotated_frame, label, (int(x1), int(y1) - 10),
                              cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 255, 0), 2)
            
            return detections, annotated_frame
        except Exception as e:
            print(f"YOLO11 visualization error: {e}")
            return self._mock_detect(frame), frame

    def analyze_video(self, input_video_path, output_video_path=None, confidence=0.25):
        """
        Analyzes a video file and returns detections with optional output video.
        Returns: (detections_by_frame, output_video_path, metadata)
        """
        if not os.path.exists(input_video_path):
            raise FileNotFoundError(f"Video file not found: {input_video_path}")

        cap = cv2.VideoCapture(input_video_path)
        if not cap.isOpened():
            raise ValueError(f"Could not open video file: {input_video_path}")

        # Video properties
        fps = int(cap.get(cv2.CAP_PROP_FPS)) or 30
        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

        # Setup output video if requested
        out = None
        raw_output_path = None
        if output_video_path:
            root, extension = os.path.splitext(output_video_path)
            raw_output_path = f"{root}_raw{extension or '.mp4'}"
            fourcc = cv2.VideoWriter_fourcc(*'mp4v')
            out = cv2.VideoWriter(raw_output_path, fourcc, fps, (width, height))

        all_detections = []
        frame_count = 0
        class_counts = {}
        vehicle_classes = {
            'car', 'motorcycle', 'bus', 'truck', 'person',
            'with_helmet', 'without_helmet', 'single_rider', 'double_rider', 'triple_rider'
        }
        tracks = {}
        next_track_id = 1

        def center(box):
            return ((box[0] + box[2]) / 2, (box[1] + box[3]) / 2)

        def track_vehicles(detections, current_frame):
            """Assign a stable ID to nearby same-class vehicle detections."""
            nonlocal next_track_id
            used_track_ids = set()
            for detection in detections:
                if detection['class'] not in vehicle_classes:
                    continue
                if detection.get('track_id') is not None:
                    track_id = detection['track_id']
                    tracks[track_id] = {
                        'class': detection['class'],
                        'center': center(detection['box']),
                        'last_frame': current_frame,
                    }
                    used_track_ids.add(track_id)
                    continue
                cx, cy = center(detection['box'])
                width = detection['box'][2] - detection['box'][0]
                height = detection['box'][3] - detection['box'][1]
                max_distance = max(80, max(width, height) * 0.8)
                candidates = []
                for track_id, track in tracks.items():
                    if track_id in used_track_ids or track['class'] != detection['class']:
                        continue
                    if current_frame - track['last_frame'] > 30:
                        continue
                    distance = ((cx - track['center'][0]) ** 2 + (cy - track['center'][1]) ** 2) ** 0.5
                    if distance <= max_distance:
                        candidates.append((distance, track_id))
                if candidates:
                    _, track_id = min(candidates)
                else:
                    track_id = next_track_id
                    next_track_id += 1
                tracks[track_id] = {
                    'class': detection['class'],
                    'center': (cx, cy),
                    'last_frame': current_frame,
                }
                used_track_ids.add(track_id)
                detection['track_id'] = track_id

        try:
            while cap.isOpened():
                ret, frame = cap.read()
                if not ret:
                    break

                detections, annotated_frame = self.track_objects_with_visualization(frame)
                track_vehicles(detections, frame_count)
                all_detections.append({
                    'frame': frame_count,
                    'detections': detections
                })

                # Count class occurrences
                for det in detections:
                    cls_name = det['class']
                    class_counts[cls_name] = class_counts.get(cls_name, 0) + 1

                # Write annotated frame to output video
                if out:
                    out.write(annotated_frame)

                frame_count += 1
                if frame_count % 30 == 0:
                    print(f"Processed {frame_count}/{total_frames} frames")

        finally:
            cap.release()
            if out:
                out.release()

        # OpenCV's mp4v output is often not playable in Chromium. Convert it
        # to H.264 so the result opens directly in the React video player.
        if output_video_path and raw_output_path and os.path.isfile(raw_output_path):
            ffmpeg_executable = 'ffmpeg'
            if imageio_ffmpeg is not None:
                try:
                    ffmpeg_executable = imageio_ffmpeg.get_ffmpeg_exe()
                except Exception as error:
                    print(f'Bundled FFmpeg is unavailable: {error}')
            command = [
                ffmpeg_executable, '-y', '-i', raw_output_path,
                '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
                '-movflags', '+faststart', f'{output_video_path}.pending.mp4',
            ]
            try:
                conversion = subprocess.run(command, capture_output=True, timeout=180, check=False)
                pending_output_path = f'{output_video_path}.pending.mp4'
                if conversion.returncode == 0 and os.path.isfile(pending_output_path) and os.path.getsize(pending_output_path) > 0:
                    # Publish only the finished MP4. This prevents the browser from
                    # loading a zero-byte file while FFmpeg is still encoding.
                    os.replace(pending_output_path, output_video_path)
                    os.remove(raw_output_path)
                else:
                    if os.path.isfile(pending_output_path):
                        os.remove(pending_output_path)
                    details = conversion.stderr.decode('utf-8', errors='replace')[-500:]
                    raise RuntimeError(f'Could not create browser-compatible MP4 output. {details}')
            except subprocess.TimeoutExpired as error:
                raise RuntimeError('Video conversion timed out after 3 minutes.') from error
            except OSError as error:
                raise RuntimeError(f'FFmpeg video conversion could not start: {error}') from error

        metadata = {
            'total_frames': total_frames,
            'fps': fps,
            'width': width,
            'height': height,
            'duration_seconds': total_frames / fps if fps > 0 else 0,
            'total_detections': sum(len(d['detections']) for d in all_detections),
            'class_counts': class_counts,
            'unique_vehicle_count': len(tracks),
            'unique_vehicle_classes': {
                vehicle_class: sum(1 for track in tracks.values() if track['class'] == vehicle_class)
                for vehicle_class in vehicle_classes
            },
        }

        return all_detections, output_video_path, metadata

    def _mock_detect(self, frame):
        """
        Mock object detection coordinates for fallback.
        """
        h, w = frame.shape[:2]
        # Simulate detecting 1-2 vehicles
        detections = [
            {
                'box': [int(w * 0.1), int(h * 0.2), int(w * 0.4), int(h * 0.6)],
                'class': 'car',
                'confidence': 0.85,
                'class_id': 2
            },
        ]
        if np.random.random() > 0.5:
            detections.append({
                'box': [int(w * 0.5), int(h * 0.3), int(w * 0.8), int(h * 0.7)],
                'class': 'truck',
                'confidence': 0.78,
                'class_id': 7
            })
        return detections
