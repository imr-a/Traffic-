"""ANPR helpers for plate detection, research OCR and operator review."""
import base64
import importlib.util
import math
import re
from functools import lru_cache
from pathlib import Path
from uuid import uuid4

import cv2

INDIAN_PLATE = re.compile(r'^[A-Z]{2}\d{1,2}[A-Z]{1,3}\d{4}$')
DIGIT_FIXES = str.maketrans({'O': '0', 'Q': '0', 'D': '0', 'I': '1', 'L': '1', 'Z': '2', 'S': '5', 'G': '6', 'T': '7', 'B': '8'})
LETTER_FIXES = str.maketrans({'0': 'O', '1': 'I', '2': 'Z', '5': 'S', '6': 'G', '8': 'B'})
PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEMO_ROOT = PROJECT_ROOT / 'anpr_reference'
DEMO_WEIGHTS = PROJECT_ROOT / 'backend' / 'models' / 'anpr_demo'
RESEARCH_DETECTOR = DEMO_WEIGHTS / 'yolo_best.pt'
LICENSED_DETECTOR = PROJECT_ROOT / 'backend' / 'models' / 'license_plate_detector.pt'
OCR_MODEL_DIR = PROJECT_ROOT / 'backend' / 'models' / 'ocr' / 'trocr_plate'
PLATE_CROP_DIR = PROJECT_ROOT / 'backend' / 'violations' / 'plate_crops'
EVIDENCE_IMAGE_DIR = PROJECT_ROOT / 'backend' / 'violations' / 'images'


def normalize_plate(value):
    if not isinstance(value, str):
        return ''
    return re.sub(r'[^A-Z0-9]', '', value.upper())[:24]


def plate_status():
    demo_script = DEMO_ROOT / 'anpr.py'
    demo_weights_ready = RESEARCH_DETECTOR.is_file() and OCR_MODEL_DIR.is_dir()
    return {
        'demo': {
            'available': demo_script.is_file(),
            'weightsReady': demo_weights_ready,
            'mode': 'Research / education only',
            'licenseNotice': 'AGPL-3.0 code; OCR weights are non-commercial research/education only.',
        },
        'production': {
            'available': True,
            'detectorReady': LICENSED_DETECTOR.is_file(),
            'mode': 'MIT plate detector + operator verification',
            'licenseNotice': 'MIT-licensed plate detector is installed. Use a separately licensed OCR provider/model before enabling automated production reads.',
        },
        'dependenciesReady': all(
            importlib.util.find_spec(name) is not None
            for name in ('cv2', 'torch', 'ultralytics', 'transformers', 'PIL', 'easyocr')
        ),
    }


def validate_plate(value):
    normalized = normalize_plate(value)
    return normalized, bool(INDIAN_PLATE.match(normalized))


def _recognize_crop(processor, reader, crop):
    """Decode several TrOCR candidates and prefer an Indian-format plate."""
    import torch
    from PIL import Image

    rgb_crop = cv2.cvtColor(crop, cv2.COLOR_BGR2RGB)
    pixel_values = processor(Image.fromarray(rgb_crop), return_tensors='pt').pixel_values
    with torch.no_grad():
        generated = reader.generate(
            pixel_values,
            max_length=20,
            num_beams=8,
            num_return_sequences=5,
            output_scores=True,
            return_dict_in_generate=True,
        )
    candidates = processor.batch_decode(generated.sequences, skip_special_tokens=True)
    normalized = [normalize_plate(candidate) for candidate in candidates]
    for candidate in normalized:
        if INDIAN_PLATE.match(candidate):
            return candidate, candidate
    if normalized and normalized[0]:
        return normalized[0], candidates[0]

    # The downloaded research checkpoint can occasionally emit only special
    # tokens. EasyOCR is a local fallback, never an auto-approved plate read.
    fallback = _easyocr_reader().readtext(
        crop,
        detail=1,
        allowlist='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
    )
    if not fallback:
        return '', ''
    _, text, _confidence = max(fallback, key=lambda entry: float(entry[2]))
    normalized_text = normalize_plate(text)
    return normalized_text, text


@lru_cache(maxsize=1)
def _easyocr_reader():
    try:
        import easyocr
    except ImportError as error:
        raise RuntimeError('EasyOCR fallback is not installed.') from error
    return easyocr.Reader(['en'], gpu=False, verbose=False)


def _read_plate_with_easyocr(image):
    """Read an uncropped plate photo when the YOLO detector finds no box."""
    reads = _easyocr_reader().readtext(
        image,
        detail=1,
        allowlist='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
    )
    entries = []
    for bounds, text, confidence in reads:
        normalized = normalize_plate(text)
        if normalized and normalized not in {'IND', 'INDIA'}:
            center_y = sum(int(point[1]) for point in bounds) / len(bounds)
            center_x = sum(int(point[0]) for point in bounds) / len(bounds)
            entries.append((center_y, center_x, bounds, normalized, float(confidence)))

    entries.sort(key=lambda entry: (entry[0], entry[1]))
    if not entries:
        return None

    candidates = []
    for start in range(len(entries)):
        for end in range(start + 1, len(entries) + 1):
            selected = entries[start:end]
            plate, valid_format = validate_plate(''.join(entry[3] for entry in selected))
            if valid_format:
                score = sum(entry[4] for entry in selected) / len(selected)
                candidates.append((score, plate, selected))

    if candidates:
        confidence, plate, selected = max(
            candidates,
            key=lambda candidate: (candidate[0], len(candidate[1])),
        )
    else:
        selected = entries
        plate, _valid_format = validate_plate(''.join(entry[3] for entry in selected))
        confidence = sum(entry[4] for entry in selected) / len(selected)

    points = [point for entry in selected for point in entry[2]]
    height, width = image.shape[:2]
    x1 = max(0, min(int(point[0]) for point in points) - 6)
    y1 = max(0, min(int(point[1]) for point in points) - 6)
    x2 = min(width, max(int(point[0]) for point in points) + 7)
    y2 = min(height, max(int(point[1]) for point in points) + 7)
    return {
        'plate': plate,
        'rawText': ' '.join(entry[3] for entry in selected),
        'confidence': round(confidence, 4),
        'crop': image[y1:y2, x1:x2],
    }


def _correct_indian_plate(text):
    """Apply conservative positional OCR fixes for common Indian plate layouts."""
    cleaned = normalize_plate(text)
    if INDIAN_PLATE.match(cleaned):
        return cleaned, True

    # Common Indian formats:
    # 10 chars: AA 00 AA 0000 (standard car/bike)
    # 9 chars:  AA 00 A 0000  (single-letter series) or AA 0 AA 0000
    # 11 chars: AA 00 AAA 0000 (3-letter series, e.g. DL7SBV6626 = 10 chars)
    # Try fixing known position classes for 2-letter state + 2-digit RTO + series + 4-digit number.
    if len(cleaned) >= 8:
        prefix = cleaned[:2].translate(LETTER_FIXES)
        suffix = cleaned[-4:].translate(DIGIT_FIXES)
        for rto_len in (2, 1):
            mid_end = len(cleaned) - 4
            if mid_end <= 2 + rto_len:
                continue
            rto = cleaned[2:2 + rto_len].translate(DIGIT_FIXES)
            series = cleaned[2 + rto_len:mid_end].translate(LETTER_FIXES)
            candidate = f'{prefix}{rto}{series}{suffix}'
            if INDIAN_PLATE.match(candidate):
                return candidate, True
    return cleaned, False


def _resize_max_side(image, max_side=1280):
    height, width = image.shape[:2]
    largest = max(height, width)
    if largest <= max_side:
        return image
    scale = max_side / float(largest)
    return cv2.resize(image, (max(1, int(width * scale)), max(1, int(height * scale))), interpolation=cv2.INTER_AREA)


def _prepare_plate_crop(crop, target_height=120, max_width=640):
    """Scale small plate crops up for OCR while preventing oversized inputs."""
    height, width = crop.shape[:2]
    if height <= 0 or width <= 0:
        return crop
    scale = target_height / float(height)
    if width * scale > max_width:
        scale = max_width / float(width)
    scale = max(0.5, min(3.5, scale))
    new_w = max(1, int(round(width * scale)))
    new_h = max(1, int(round(height * scale)))
    interpolation = cv2.INTER_CUBIC if scale > 1.0 else cv2.INTER_AREA
    return cv2.resize(crop, (new_w, new_h), interpolation=interpolation)


def _is_valid_plate_box(x1, y1, x2, y2, frame_w, frame_h):
    box_w = x2 - x1
    box_h = y2 - y1
    if box_w < 32 or box_h < 14:
        return False
    # Reject giant false-positive boxes covering large portions of the frame.
    if box_w > frame_w * 0.45 or box_h > frame_h * 0.30:
        return False
    if (box_w * box_h) > (frame_w * frame_h * 0.12):
        return False
    aspect = box_w / float(box_h)
    return 0.7 <= aspect <= 7.0


def _encode_image_data_url(image, quality=85):
    """Encode an OpenCV BGR image as a base64 JPEG data URL for immediate UI display."""
    ok, buffer = cv2.imencode('.jpg', image, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
    if not ok:
        return ''
    encoded = base64.b64encode(buffer.tobytes()).decode('ascii')
    return f'data:image/jpeg;base64,{encoded}'


def _annotate_plate_frame(frame, box, label):
    """Draw a bounding box and label around a detected plate on a resized preview frame."""
    height, width = frame.shape[:2]
    preview = _resize_max_side(frame, max_side=960)
    scale_x = preview.shape[1] / float(width)
    scale_y = preview.shape[0] / float(height)
    x1 = max(0, int(round(box[0] * scale_x)))
    y1 = max(0, int(round(box[1] * scale_y)))
    x2 = min(preview.shape[1] - 1, int(round(box[2] * scale_x)))
    y2 = min(preview.shape[0] - 1, int(round(box[3] * scale_y)))
    cv2.rectangle(preview, (x1, y1), (x2, y2), (235, 206, 56), 3)
    if label:
        font = cv2.FONT_HERSHEY_SIMPLEX
        font_scale = 0.65
        thickness = 2
        (text_w, text_h), baseline = cv2.getTextSize(label, font, font_scale, thickness)
        text_y = max(text_h + 8, y1 - 8)
        cv2.rectangle(
            preview,
            (x1, text_y - text_h - 6),
            (min(preview.shape[1] - 1, x1 + text_w + 10), text_y + baseline + 2),
            (18, 24, 38),
            -1,
        )
        cv2.putText(preview, label, (x1 + 5, text_y - 2), font, font_scale, (255, 240, 120), thickness, cv2.LINE_AA)
    return preview


def _pick_plate_boxes(image, detector, conf=0.22, max_boxes=3):
    height, width = image.shape[:2]
    imgsz = 1280 if max(height, width) >= 1280 else 640
    results = detector.predict(source=image, conf=conf, imgsz=imgsz, verbose=False)
    boxes = results[0].boxes
    if boxes is None or len(boxes) == 0:
        return []

    scored = []
    for box, score in zip(boxes.xyxy.cpu().tolist(), boxes.conf.cpu().tolist()):
        x1, y1, x2, y2 = [int(value) for value in box]
        if not _is_valid_plate_box(x1, y1, x2, y2, width, height):
            continue
        pad_x = max(4, int((x2 - x1) * 0.08))
        pad_y = max(4, int((y2 - y1) * 0.16))
        cx1, cy1 = max(0, x1 - pad_x), max(0, y1 - pad_y)
        cx2, cy2 = min(width, x2 + pad_x), min(height, y2 + pad_y)
        crop = image[cy1:cy2, cx1:cx2]
        if crop.size == 0:
            continue
        scored.append((float(score), crop, (cx1, cy1, cx2, cy2)))

    scored.sort(key=lambda item: item[0], reverse=True)
    return scored[:max_boxes]


def _order_ocr_lines(reads):
    """Sort OCR tokens into reading order (top-to-bottom line, left-to-right)."""
    entries = []
    for bounds, text, confidence in reads:
        normalized = normalize_plate(text)
        if not normalized or normalized in {'IND', 'INDIA'}:
            continue
        ys = [float(point[1]) for point in bounds]
        xs = [float(point[0]) for point in bounds]
        box_h = max(1.0, max(ys) - min(ys))
        center_y = sum(ys) / len(ys)
        center_x = sum(xs) / len(xs)
        entries.append((center_y, center_x, box_h, normalized, float(confidence)))

    if not entries:
        return []

    # Group tokens sharing roughly the same vertical band into one line.
    entries.sort(key=lambda item: item[0])
    median_h = sorted(item[2] for item in entries)[len(entries) // 2]
    row_threshold = max(10.0, median_h * 0.6)
    lines = []
    for item in entries:
        if not lines or abs(item[0] - lines[-1][0][0]) > row_threshold:
            lines.append([item])
        else:
            lines[-1].append(item)

    ordered = []
    for line in lines:
        line.sort(key=lambda item: item[1])
        ordered.extend(line)
    return ordered


def _read_crop_with_easyocr(crop):
    """Fast CPU-friendly OCR for 1-line and 2-line license plate crops."""
    prepared = _prepare_plate_crop(crop)
    gray = cv2.cvtColor(prepared, cv2.COLOR_BGR2GRAY)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(gray)
    reader = _easyocr_reader()

    best = None
    for variant in (prepared, clahe):
        reads = reader.readtext(
            variant,
            detail=1,
            allowlist='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
        )
        ordered = _order_ocr_lines(reads)
        if not ordered:
            continue
        raw_text = ' '.join(item[3] for item in ordered)
        joined = ''.join(item[3] for item in ordered)
        plate, valid_format = _correct_indian_plate(joined)
        if not plate:
            continue
        avg_conf = sum(item[4] for item in ordered) / len(ordered)
        # Prefer valid Indian-format candidates of realistic length, then confidence.
        score_key = (valid_format, 8 <= len(plate) <= 11, avg_conf, len(plate))
        if best is None or score_key > best[0]:
            best = (score_key, {
                'plate': plate,
                'rawText': raw_text,
                'validFormat': valid_format,
                'ocrConfidence': round(avg_conf, 4),
            })

    return best[1] if best else None


@lru_cache(maxsize=1)
def _load_plate_detectors():
    """Load available YOLO plate detector weights once (MIT primary, research fallback)."""
    from ultralytics import YOLO

    detectors = []
    if LICENSED_DETECTOR.is_file():
        detectors.append(YOLO(str(LICENSED_DETECTOR)))
    if RESEARCH_DETECTOR.is_file():
        detectors.append(YOLO(str(RESEARCH_DETECTOR)))
    if not detectors:
        raise RuntimeError('No license-plate detector weights are installed.')
    return tuple(detectors)


@lru_cache(maxsize=1)
def _load_plate_models():
    """Load local model weights once; imports remain optional for normal API use."""
    if not RESEARCH_DETECTOR.is_file():
        raise RuntimeError('The local research license-plate detector weights are not installed.')
    if not OCR_MODEL_DIR.is_dir():
        raise RuntimeError('The local TrOCR research weights are not installed.')

    from ultralytics import YOLO
    from transformers import TrOCRProcessor, VisionEncoderDecoderModel

    detector = YOLO(str(RESEARCH_DETECTOR))
    processor = TrOCRProcessor.from_pretrained(str(OCR_MODEL_DIR))
    reader = VisionEncoderDecoderModel.from_pretrained(str(OCR_MODEL_DIR)).eval()
    return detector, processor, reader


def _detect_all_plates_in_frame(image, detectors, allow_full_frame_fallback=False):
    """Return every valid plate OCR candidate found in a single frame."""
    candidates = []
    for detector in detectors:
        boxes = _pick_plate_boxes(image, detector)
        for det_conf, crop, bbox in boxes:
            read = _read_crop_with_easyocr(crop)
            if not read or len(read['plate']) < 4:
                continue
            combined_conf = round(0.4 * det_conf + 0.6 * read['ocrConfidence'], 4)
            candidates.append({
                'plate': read['plate'],
                'rawText': read['rawText'],
                'validFormat': read['validFormat'],
                'confidence': combined_conf,
                'crop': crop,
                'bbox': bbox,
            })
        if candidates and any(item['validFormat'] for item in candidates):
            break

    if candidates:
        return candidates

    if allow_full_frame_fallback:
        scaled = _resize_max_side(image, max_side=1280)
        fallback = _read_plate_with_easyocr(scaled)
        if fallback is not None:
            plate, valid_format = _correct_indian_plate(fallback['plate'])
            return [{
                'plate': plate,
                'rawText': fallback['rawText'],
                'validFormat': valid_format,
                'confidence': fallback['confidence'],
                'crop': fallback['crop'],
                'bbox': None,
            }]
    return []


def _detect_and_read_frame(image, detectors, allow_full_frame_fallback=False):
    candidates = _detect_all_plates_in_frame(image, detectors, allow_full_frame_fallback=allow_full_frame_fallback)
    if not candidates:
        return None
    return max(
        candidates,
        key=lambda item: (item['validFormat'], 8 <= len(item['plate']) <= 11, item['confidence'], len(item['plate'])),
    )


def _read_plate_from_frame(image, detector, processor, reader):
    boxes = _pick_plate_boxes(image, detector)
    if not boxes:
        scaled = _resize_max_side(image, max_side=1280)
        candidate = _read_plate_with_easyocr(scaled)
        if candidate is None:
            return None
        plate, valid_format = _correct_indian_plate(candidate['plate'])
        return {
            'plate': plate,
            'rawText': candidate['rawText'],
            'validFormat': valid_format,
            'confidence': candidate['confidence'],
            'crop': candidate['crop'],
        }

    score, crop, _bbox = boxes[0]
    read = _read_crop_with_easyocr(crop)
    if read and read['plate']:
        return {
            'plate': read['plate'],
            'rawText': read['rawText'],
            'validFormat': read['validFormat'],
            'confidence': round(0.4 * score + 0.6 * read['ocrConfidence'], 4),
            'crop': crop,
        }

    plate, raw_text = _recognize_crop(processor, reader, crop)
    plate, valid_format = _correct_indian_plate(plate)
    return {
        'plate': plate,
        'rawText': raw_text,
        'validFormat': valid_format,
        'confidence': round(float(score), 4),
        'crop': crop,
    }


def _save_plate_crop(crop):
    PLATE_CROP_DIR.mkdir(parents=True, exist_ok=True)
    crop_name = f'plate_{uuid4().hex}.jpg'
    if not cv2.imwrite(str(PLATE_CROP_DIR / crop_name), crop):
        raise RuntimeError('Could not save the recognized plate crop.')
    return f'plate_crops/{crop_name}'


def _save_evidence_frame(frame):
    EVIDENCE_IMAGE_DIR.mkdir(parents=True, exist_ok=True)
    frame_name = f'anpr_frame_{uuid4().hex}.jpg'
    if not cv2.imwrite(str(EVIDENCE_IMAGE_DIR / frame_name), frame):
        raise RuntimeError('Could not save the annotated evidence frame.')
    return f'images/{frame_name}'


def read_plate_from_image(image_path):
    """Create an unverified ANPR candidate from a JPG or PNG evidence image."""
    image_path = Path(image_path)
    if not image_path.is_file():
        raise ValueError('Evidence image was not found.')
    image = cv2.imread(str(image_path))
    if image is None:
        raise ValueError('The selected file is not a readable image.')

    detectors = _load_plate_detectors()
    candidate = _detect_and_read_frame(image, detectors, allow_full_frame_fallback=True)
    if candidate is None:
        return {'found': False, 'message': 'No readable license plate text was found in this image.'}
    crop = candidate.pop('crop')
    candidate.pop('bbox', None)
    candidate['cropPath'] = _save_plate_crop(crop)
    candidate['cropDataUrl'] = _encode_image_data_url(_prepare_plate_crop(crop, target_height=140, max_width=480))
    candidate['found'] = True
    candidate['message'] = 'Research OCR candidate created. Operator verification is required.'
    return candidate


def read_plates_from_video(video_path, max_samples=25):
    """Read sampled frames from a video and return the strongest plate vote."""
    video_path = Path(video_path)
    if not video_path.is_file():
        raise ValueError('Evidence video was not found.')

    capture = cv2.VideoCapture(str(video_path))
    if not capture.isOpened():
        capture.release()
        raise ValueError('The selected file is not a readable video.')

    frame_count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT))
    fps = capture.get(cv2.CAP_PROP_FPS) or 30.0
    frame_step = max(1, math.ceil(frame_count / max_samples)) if frame_count > 0 else 15
    candidates = {}
    frames_scanned = 0
    frame_number = 0
    try:
        detectors = _load_plate_detectors()
        while True:
            ok, frame = capture.read()
            if not ok:
                break
            if frame_number % frame_step == 0:
                if frames_scanned >= max_samples:
                    break
                frames_scanned += 1
                candidate = _detect_and_read_frame(frame, detectors, allow_full_frame_fallback=False)
                if candidate and candidate['plate']:
                    candidate['timestampSeconds'] = round(frame_number / fps, 3)
                    vote = candidates.setdefault(candidate['plate'], {
                        'count': 0,
                        'confidenceTotal': 0.0,
                        'best': None,
                    })
                    vote['count'] += 1
                    vote['confidenceTotal'] += candidate['confidence']
                    if vote['best'] is None or candidate['confidence'] > vote['best']['confidence']:
                        vote['best'] = candidate
            frame_number += 1
    finally:
        capture.release()

    if not candidates:
        return {
            'found': False,
            'framesScanned': frames_scanned,
            'message': f'No readable license plate text was found in {frames_scanned} sampled video frames.',
        }

    plate, vote = max(
        candidates.items(),
        key=lambda item: (
            validate_plate(item[0])[1],
            item[1]['count'],
            item[1]['confidenceTotal'] / item[1]['count'],
        ),
    )
    best = vote['best']
    candidate = {
        'found': True,
        'plate': plate,
        'rawText': best['rawText'],
        'validFormat': validate_plate(plate)[1],
        'confidence': round(vote['confidenceTotal'] / vote['count'], 4),
        'votes': vote['count'],
        'framesScanned': frames_scanned,
        'timestampSeconds': best['timestampSeconds'],
        'cropPath': _save_plate_crop(best['crop']),
        'cropDataUrl': _encode_image_data_url(_prepare_plate_crop(best['crop'], target_height=140, max_width=480)),
        'message': 'Video OCR candidate created. Operator verification is required.',
    }
    return candidate


def _format_plate_result(plate, vote):
    best = vote['best']
    crop_image = best['crop']
    preview_frame = best['previewFrame']
    return {
        'plate': plate,
        'rawText': best['rawText'],
        'validFormat': validate_plate(plate)[1],
        'confidence': round(vote['confidenceTotal'] / vote['count'], 4),
        'bestConfidence': round(best['confidence'], 4),
        'votes': vote['count'],
        'frameNumber': best['frameNumber'],
        'timestampSeconds': best['timestampSeconds'],
        'cropPath': _save_plate_crop(crop_image),
        'evidencePath': _save_evidence_frame(preview_frame),
        'cropDataUrl': _encode_image_data_url(_prepare_plate_crop(crop_image, target_height=160, max_width=520)),
        'framePreviewDataUrl': _encode_image_data_url(preview_frame, quality=80),
    }


def scan_all_plates_from_image(image_path):
    """Detect all license plates in an uploaded image and return crops + annotated preview."""
    image_path = Path(image_path)
    if not image_path.is_file():
        raise ValueError('Image file was not found.')
    image = cv2.imread(str(image_path))
    if image is None:
        raise ValueError('The selected file is not a readable image.')

    detectors = _load_plate_detectors()
    found = _detect_all_plates_in_frame(image, detectors, allow_full_frame_fallback=True)
    grouped = {}
    for item in found:
        plate = item['plate']
        if not plate:
            continue
        preview = (
            _annotate_plate_frame(image, item['bbox'], plate)
            if item['bbox'] is not None
            else _resize_max_side(image, max_side=960)
        )
        vote = grouped.setdefault(plate, {'count': 0, 'confidenceTotal': 0.0, 'best': None})
        vote['count'] += 1
        vote['confidenceTotal'] += item['confidence']
        if vote['best'] is None or item['confidence'] > vote['best']['confidence']:
            vote['best'] = {
                'rawText': item['rawText'],
                'confidence': item['confidence'],
                'frameNumber': 0,
                'timestampSeconds': 0.0,
                'crop': item['crop'],
                'previewFrame': preview,
            }

    plates = [
        _format_plate_result(plate, vote)
        for plate, vote in sorted(
            grouped.items(),
            key=lambda entry: (validate_plate(entry[0])[1], entry[1]['count'], entry[1]['confidenceTotal'] / entry[1]['count']),
            reverse=True,
        )
    ]
    return {
        'found': bool(plates),
        'sourceType': 'image',
        'totalFrames': 1,
        'fps': None,
        'durationSeconds': 0,
        'framesScanned': 1,
        'platesDetected': len(plates),
        'plates': plates,
        'message': (
            f'Detected {len(plates)} license plate(s) in this image.'
            if plates
            else 'No readable license plate text was found in this image.'
        ),
    }


def scan_all_plates_from_video(video_path, max_samples=25):
    """Scan any video and return every unique detected plate with crop and annotated frame."""
    video_path = Path(video_path)
    if not video_path.is_file():
        raise ValueError('Video file was not found.')

    capture = cv2.VideoCapture(str(video_path))
    if not capture.isOpened():
        capture.release()
        raise ValueError('The selected file is not a readable video.')

    frame_count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT))
    fps = float(capture.get(cv2.CAP_PROP_FPS) or 30.0)
    duration_seconds = round(frame_count / fps, 2) if frame_count > 0 and fps > 0 else 0.0
    frame_step = max(1, math.ceil(frame_count / max_samples)) if frame_count > 0 else 15
    grouped = {}
    frames_scanned = 0
    frame_number = 0
    try:
        detectors = _load_plate_detectors()
        while True:
            ok, frame = capture.read()
            if not ok:
                break
            if frame_number % frame_step == 0:
                if frames_scanned >= max_samples:
                    break
                frames_scanned += 1
                found = _detect_all_plates_in_frame(frame, detectors, allow_full_frame_fallback=False)
                for item in found:
                    plate = item['plate']
                    if not plate:
                        continue
                    vote = grouped.setdefault(plate, {'count': 0, 'confidenceTotal': 0.0, 'best': None})
                    vote['count'] += 1
                    vote['confidenceTotal'] += item['confidence']
                    if vote['best'] is None or item['confidence'] > vote['best']['confidence']:
                        preview = _annotate_plate_frame(frame, item['bbox'], plate)
                        vote['best'] = {
                            'rawText': item['rawText'],
                            'confidence': item['confidence'],
                            'frameNumber': frame_number,
                            'timestampSeconds': round(frame_number / fps, 2),
                            'crop': item['crop'],
                            'previewFrame': preview,
                        }
            frame_number += 1
    finally:
        capture.release()

    plates = [
        _format_plate_result(plate, vote)
        for plate, vote in sorted(
            grouped.items(),
            key=lambda entry: (validate_plate(entry[0])[1], entry[1]['count'], entry[1]['confidenceTotal'] / entry[1]['count']),
            reverse=True,
        )
    ]
    return {
        'found': bool(plates),
        'sourceType': 'video',
        'totalFrames': frame_count,
        'fps': round(fps, 2),
        'durationSeconds': duration_seconds,
        'framesScanned': frames_scanned,
        'platesDetected': len(plates),
        'plates': plates,
        'message': (
            f'Detected {len(plates)} unique license plate(s) across {frames_scanned} sampled frames.'
            if plates
            else f'No readable license plate text was found in {frames_scanned} sampled video frames.'
        ),
    }
