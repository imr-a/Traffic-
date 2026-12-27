import os

from services.model_loader import UNIFIED_MODEL_RELATIVE, load_yolo_model

MODEL_PATH = UNIFIED_MODEL_RELATIVE

HELMET_CLASSES = {
    0: "with_helmet",
    1: "without_helmet",
}


class HelmetDetectionService:
    def __init__(self, classifier_path=None, confidence_threshold=0.25):
        self.confidence_threshold = confidence_threshold
        self.model, self.model_path, self.load_error = load_yolo_model(
            classifier_path or os.getenv('HELMET_MODEL_PATH') or MODEL_PATH,
            ('unified_traffic.pt', 'best_helmet.pt', 'best.pt', 'helmet.pt'),
        )

    @property
    def model_available(self):
        return self.model is not None

    def check_helmet(self, rider_crop):
        if rider_crop is None or rider_crop.size == 0 or self.model is None:
            return True, 0.0

        try:
            # Restrict inference strictly to helmet classes (0: with_helmet, 1: without_helmet)
            is_unified = self.model_path and os.path.basename(self.model_path) == 'unified_traffic.pt'
            predict_kwargs = {
                'source': rider_crop,
                'conf': self.confidence_threshold,
                'verbose': False,
            }
            if is_unified:
                predict_kwargs['classes'] = list(HELMET_CLASSES.keys())

            results = self.model.predict(**predict_kwargs)
            detections = []
            for result in results:
                for box in result.boxes:
                    class_id = int(box.cls[0])
                    confidence = float(box.conf[0])
                    if is_unified and class_id not in HELMET_CLASSES:
                        continue
                    class_name = HELMET_CLASSES.get(class_id, str(self.model.names[class_id]))
                    normalized = class_name.lower().replace('_', ' ')
                    detections.append((class_id, normalized, confidence))

            if not detections:
                return True, 0.0
            class_id, class_name, confidence = max(detections, key=lambda item: item[2])
            if is_unified:
                return class_id == 0, confidence
            is_compliant = 'without helmet' not in class_name and 'no helmet' not in class_name
            return is_compliant, confidence
        except Exception:
            return True, 0.0
