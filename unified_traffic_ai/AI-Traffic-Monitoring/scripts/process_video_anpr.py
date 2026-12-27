"""Create review-only plate detection/OCR drafts from a local video.

Example:
    python scripts/process_video_anpr.py --video C:\\video.mp4
"""
from __future__ import annotations

import argparse
import json
import re
from collections import defaultdict
from pathlib import Path

import cv2
import easyocr
from ultralytics import YOLO

PROJECT_ROOT = Path(__file__).resolve().parents[1]
DETECTOR = PROJECT_ROOT / 'backend' / 'models' / 'license_plate_detector.pt'
DEFAULT_OUTPUT = PROJECT_ROOT / 'backend' / 'violations' / 'plate_crops'


def normalize(value: str) -> str:
    return re.sub(r'[^A-Z0-9]', '', value.upper())


def read_plate_text(ocr, crop):
    """Try scale/contrast variants; video plates are usually small and blurred."""
    enlarged = cv2.resize(crop, None, fx=4, fy=4, interpolation=cv2.INTER_CUBIC)
    gray = cv2.cvtColor(enlarged, cv2.COLOR_BGR2GRAY)
    contrast = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(gray)
    threshold = cv2.threshold(contrast, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1]
    reads = []
    for variant in (crop, enlarged, contrast, threshold):
        reads.extend(ocr.readtext(variant, detail=1, allowlist='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'))
    if not reads:
        return '', 0.0
    _, raw_text, text_confidence = max(reads, key=lambda item: float(item[2]))
    return normalize(raw_text), float(text_confidence)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description='Generate review-only ANPR candidates from a video.')
    parser.add_argument('--video', required=True, type=Path)
    parser.add_argument('--output-dir', type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument('--frame-step', type=int, default=15, help='Analyse every Nth frame; default is 15.')
    parser.add_argument('--confidence', type=float, default=0.10, help='Minimum plate-detection confidence.')
    parser.add_argument('--imgsz', type=int, default=1920, help='Inference size; larger values preserve distant plates.')
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    if not args.video.is_file():
        raise SystemExit(f'Video was not found: {args.video}')
    if not DETECTOR.is_file():
        raise SystemExit(f'Plate detector weights were not found: {DETECTOR}')

    output_dir = args.output_dir.resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    cap = cv2.VideoCapture(str(args.video))
    if not cap.isOpened():
        raise SystemExit('OpenCV could not read this video.')
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    detector = YOLO(str(DETECTOR))
    ocr = easyocr.Reader(['en'], gpu=False, verbose=False)
    rows: list[dict] = []
    frame_number = 0
    saved = 0

    while True:
        ok, frame = cap.read()
        if not ok:
            break
        if frame_number % args.frame_step:
            frame_number += 1
            continue

        prediction = detector.predict(frame, conf=args.confidence, imgsz=args.imgsz, verbose=False)[0]
        if prediction.boxes is not None:
            for box, score in zip(prediction.boxes.xyxy.cpu().tolist(), prediction.boxes.conf.cpu().tolist()):
                x1, y1, x2, y2 = (int(value) for value in box)
                height, width = frame.shape[:2]
                pad_x, pad_y = max(4, int((x2 - x1) * .08)), max(4, int((y2 - y1) * .15))
                x1, y1 = max(0, x1 - pad_x), max(0, y1 - pad_y)
                x2, y2 = min(width, x2 + pad_x), min(height, y2 + pad_y)
                crop = frame[y1:y2, x1:x2]
                if crop.size == 0:
                    continue
                crop_path = output_dir / f'{args.video.stem}_frame{frame_number:05d}_plate{saved:02d}.jpg'
                cv2.imwrite(str(crop_path), crop)
                text, text_confidence = read_plate_text(ocr, crop)
                rows.append({
                    'frame': frame_number,
                    'timestampSeconds': round(frame_number / fps, 3),
                    'detectionConfidence': round(float(score), 4),
                    'ocrCandidate': text,
                    'ocrConfidence': round(float(text_confidence), 4),
                    'cropPath': str(crop_path),
                    'verificationRequired': True,
                })
                saved += 1
        frame_number += 1
    cap.release()

    report = output_dir / f'{args.video.stem}_anpr_drafts.json'
    report.write_text(json.dumps({
        'sourceVideo': str(args.video), 'fps': fps, 'frameStep': args.frame_step, 'imageSize': args.imgsz,
        'reviewOnly': True, 'candidates': rows,
    }, indent=2), encoding='utf-8')
    grouped: dict[str, int] = defaultdict(int)
    for row in rows:
        if row['ocrCandidate']:
            grouped[row['ocrCandidate']] += 1
    print(json.dumps({
        'detections': len(rows),
        'ocrCandidates': sorted(grouped.items(), key=lambda item: item[1], reverse=True),
        'report': str(report),
    }, indent=2))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
