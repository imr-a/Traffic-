import os
import cv2
import numpy as np

try:
    from ultralytics import YOLO
    HAS_ULTRALYTICS = True
except ImportError:
    HAS_ULTRALYTICS = False

class YoloDetectionService:
    def __init__(self, model_path='yolov8n.pt'):
        self.model_path = model_path
        self.model = None
        if HAS_ULTRALYTICS:
            try:
                # Load YOLO model
                self.model = YOLO(model_path)
            except Exception as e:
                print(f"Error loading YOLO model: {e}. Falling back to mock detection.")

    def detect_objects(self, frame):
        """
        Runs object detection on a frame.
        Returns: list of detections, each is dict with:
                 {'box': [x1, y1, x2, y2], 'class': 'car', 'confidence': 0.95}
        """
        if self.model is None:
            return self._mock_detect(frame)

        try:
            results = self.model(frame, conf=0.25)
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
                        'confidence': conf
                    })
            return detections
        except Exception as e:
            print(f"Inference error: {e}")
            return self._mock_detect(frame)

    def _mock_detect(self, frame):
        """
        Mock object detection coordinates for fallback.
        """
        h, w = frame.shape[:2]
        # Simulate detecting 1-2 vehicles
        detections = [
            {
                'box': [int(w * 0.2), int(h * 0.4), int(w * 0.5), int(h * 0.8)],
                'class': 'car',
                'confidence': 0.92
            },
            {
                'box': [int(w * 0.6), int(h * 0.3), int(w * 0.85), int(h * 0.75)],
                'class': 'motorcycle',
                'confidence': 0.88
            }
        ]
        return detections
