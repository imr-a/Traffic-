import os

from services.model_loader import UNIFIED_MODEL_RELATIVE, load_yolo_model

MODEL_PATH = UNIFIED_MODEL_RELATIVE

RIDING_CLASSES = {
    2: "single_rider",
    3: "double_rider",
    4: "triple_rider",
}


class TripleRidingService:
    def __init__(self, model_path=None, confidence_threshold=0.25):
        self.confidence_threshold = confidence_threshold
        self.model, self.model_path, self.load_error = load_yolo_model(
            model_path or os.getenv('TRIPLE_RIDING_MODEL_PATH') or MODEL_PATH,
            ('unified_traffic.pt', 'best_triple.pt', 'triple.pt'),
        )

    @property
    def model_available(self):
        return self.model is not None

    def check_triple_riding(self, motorcycle_crop):
        if motorcycle_crop is None or motorcycle_crop.size == 0 or self.model is None:
            return 1, False, 0.0

        try:
            # Restrict inference strictly to riding classes (2: single, 3: double, 4: triple)
            is_unified = self.model_path and os.path.basename(self.model_path) == 'unified_traffic.pt'
            predict_kwargs = {
                'source': motorcycle_crop,
                'conf': self.confidence_threshold,
                'verbose': False,
            }
            if is_unified:
                predict_kwargs['classes'] = list(RIDING_CLASSES.keys())

            results = self.model.predict(**predict_kwargs)
            detections = []
            for result in results:
                for box in result.boxes:
                    class_id = int(box.cls[0])
                    confidence = float(box.conf[0])
                    if is_unified and class_id not in RIDING_CLASSES:
                        continue
                    class_name = RIDING_CLASSES.get(class_id, str(self.model.names[class_id]))
                    normalized = class_name.lower().replace('_', ' ')
                    detections.append((class_id, normalized, confidence))

            if not detections:
                return 1, False, 0.0
            class_id, class_name, confidence = max(detections, key=lambda item: item[2])
            if is_unified:
                if class_id == 4:
                    return 3, True, confidence
                if class_id == 3:
                    return 2, False, confidence
                return 1, False, confidence
            if 'triple' in class_name:
                return 3, True, confidence
            if 'double' in class_name:
                return 2, False, confidence
            return 1, False, confidence
        except Exception:
            return 1, False, 0.0
