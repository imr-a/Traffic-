"""Unified Traffic AI — Multi-Feature Video Processing Runner.

Integrates 5 AI Models/Modules:
1. License Plate Recognition (ANPR + EasyOCR)
2. Real-Time Vehicle Speed Estimation & Overspeeding Alert
3. Red Light Signal Stop-Line Violation Detector
4. Wrong-Way Driving Vector Tracker
5. Traffic Density & Congestion Dashboard
"""
from __future__ import annotations

import argparse
import json
import time
from collections import Counter
from pathlib import Path

import cv2
import numpy as np
from ultralytics import YOLO

from traffic_analyzer import (
    ANPRModule,
    SignalViolationDetector,
    SpeedEstimator,
    TrafficDensityCounter,
    WrongWayDetector,
)

PROJECT_ROOT = Path(__file__).resolve().parent


def draw_hud_dashboard(
    frame: np.ndarray,
    density_info: dict,
    stop_line_y: int,
    signal_state: str,
    recent_violations: list[dict],
) -> np.ndarray:
    """Draw a futuristic glassmorphic overlay for traffic status & violations."""
    h, w = frame.shape[:2]

    # Top Dashboard Banner
    banner_h = 70
    overlay = frame.copy()
    cv2.rectangle(overlay, (0, 0), (w, banner_h), (15, 15, 25), -1)
    cv2.addWeighted(overlay, 0.75, frame, 0.25, 0, frame)

    # Title
    cv2.putText(frame, "AI TRAFFIC ENFORCEMENT & MONITORING HUD", (20, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.75, (255, 255, 255), 2, cv2.LINE_AA)

    # Density Badge
    density_text = f"Density: {density_info['density_status']}"
    cv2.putText(frame, density_text, (20, 58), cv2.FONT_HERSHEY_SIMPLEX, 0.6, density_info["density_color"], 2, cv2.LINE_AA)

    # Vehicle Counters
    counts_str = f"Active: {density_info['current_count']} | Total Tracked: {density_info['total_unique']}"
    cv2.putText(frame, counts_str, (w - 360, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (200, 240, 255), 2, cv2.LINE_AA)

    # Signal Indicator Badge
    sig_color = (0, 0, 255) if signal_state == "RED" else (0, 255, 0)
    cv2.rectangle(frame, (w - 360, 42), (w - 200, 62), sig_color, -1)
    cv2.putText(frame, f"SIGNAL: {signal_state}", (w - 350, 57), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 2, cv2.LINE_AA)

    # Virtual Stop Line
    cv2.line(frame, (0, stop_line_y), (w, stop_line_y), sig_color, 2, cv2.LINE_AA)
    cv2.putText(frame, "VIRTUAL STOP LINE", (20, stop_line_y - 8), cv2.FONT_HERSHEY_SIMPLEX, 0.5, sig_color, 2, cv2.LINE_AA)

    # Right Side Violation Feed Panel
    panel_w = 280
    panel_h = 200
    px1, py1 = w - panel_w - 15, banner_h + 15
    px2, py2 = w - 15, py1 + panel_h

    overlay_panel = frame.copy()
    cv2.rectangle(overlay_panel, (px1, py1), (px2, py2), (20, 20, 35), -1)
    cv2.addWeighted(overlay_panel, 0.8, frame, 0.2, 0, frame)
    cv2.rectangle(frame, (px1, py1), (px2, py2), (0, 165, 255), 1)

    cv2.putText(frame, "LIVE VIOLATIONS / ANPR", (px1 + 10, py1 + 25), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (0, 165, 255), 2, cv2.LINE_AA)

    y_offset = py1 + 50
    for viol in recent_violations[-3:]:
        text = f"#{viol['track_id']} {viol['type']}"
        plate_str = f"Plate: {viol.get('plate', 'N/A')}"
        cv2.putText(frame, text, (px1 + 10, y_offset), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 100, 255), 2, cv2.LINE_AA)
        cv2.putText(frame, plate_str, (px1 + 10, y_offset + 18), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 255), 1, cv2.LINE_AA)
        y_offset += 45

    return frame


def resolve_weights_path(specified: str) -> Path:
    """Find valid model weights path with fallbacks."""
    target = (PROJECT_ROOT / specified).resolve()
    if target.is_file():
        return target

    fallbacks = [
        PROJECT_ROOT / "runs/unified_traffic-3/weights/best.pt",
        PROJECT_ROOT / "runs/unified_traffic/weights/best.pt",
        PROJECT_ROOT / "models/AI-Traffic-Monitoring/ai-model/weights/yolo11l.pt",
    ]
    for fb in fallbacks:
        if fb.is_file():
            print(f"[Info] Specified weights '{specified}' not found. Using fallback: {fb}")
            return fb

    raise SystemExit(f"No valid YOLO model weights found! Checked: {target} and fallbacks.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Multi-Feature Traffic AI Inference System")
    parser.add_argument("--weights", default="runs/unified_traffic-3/weights/best.pt")
    parser.add_argument("--source", required=True, help="Video file, webcam index, image, or RTSP stream")
    parser.add_argument("--output", default="outputs/annotated_traffic.mp4")
    parser.add_argument("--confidence", type=float, default=0.35)
    parser.add_argument("--speed-limit", type=float, default=60.0, help="Speed limit threshold in km/h")
    parser.add_argument("--ppm", type=float, default=12.0, help="Pixels per meter calibration")
    parser.add_argument("--stop-line", type=float, default=0.65, help="Stop line position as fraction of frame height (0.0 to 1.0)")
    parser.add_argument("--signal", default="RED", choices=["RED", "GREEN"], help="Traffic signal state")
    parser.add_argument("--enable-anpr", action="store_true", default=True, help="Enable EasyOCR License Plate Recognition")
    parser.add_argument("--log-json", default="outputs/violations_log.json", help="Path to save JSON violation records")
    args = parser.parse_args()

    weights_path = resolve_weights_path(args.weights)
    print(f"Loading YOLO Model from: {weights_path}")
    model = YOLO(str(weights_path))

    # Initialize 5 Analyzer Modules
    anpr = ANPRModule(gpu=True) if args.enable_anpr else None
    speed_estimator = SpeedEstimator(fps=30.0, pixels_per_meter=args.ppm, speed_limit=args.speed_limit)
    signal_detector = SignalViolationDetector(stop_line_y=400, signal_state=args.signal)
    wrong_way_detector = WrongWayDetector(expected_direction="DOWN")
    density_counter = TrafficDensityCounter()

    output_path = (PROJECT_ROOT / args.output).resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    log_path = (PROJECT_ROOT / args.log_json).resolve()

    writer = None
    counts: Counter[str] = Counter()
    recent_violations: list[dict] = []
    logged_violations: list[dict] = []
    processed_violation_ids: set[tuple[int, str]] = set()

    fps = 30
    frame_idx = 0

    print(f"Starting video processing from source: {args.source}")

    for result in model.track(source=args.source, stream=True, persist=True, conf=args.confidence, verbose=False):
        frame = result.orig_img.copy() if result.orig_img is not None else result.plot()
        h, w = frame.shape[:2]
        stop_line_y = int(h * args.stop_line) if args.stop_line <= 1.0 else int(args.stop_line)
        signal_detector.stop_line_y = stop_line_y

        active_tracks: dict[int, str] = {}

        if result.boxes is not None and result.boxes.id is not None:
            boxes = result.boxes.xyxy.cpu().numpy()
            clss = result.boxes.cls.int().cpu().numpy()
            track_ids = result.boxes.id.int().cpu().numpy()

            for bbox, cls_id, track_id in zip(boxes, clss, track_ids):
                cls_name = result.names.get(cls_id, str(cls_id))
                active_tracks[track_id] = cls_name
                counts[cls_name] += 1

                x1, y1, x2, y2 = [int(v) for v in bbox]
                cx, cy = (x1 + x2) / 2.0, (y1 + y2) / 2.0

                # 1. Speed Estimation
                speed_kmh, is_overspeed = speed_estimator.update(track_id, (cx, cy))

                # 2. Signal Violation Check
                is_signal_violation = signal_detector.check_violation(track_id, cy)

                # 3. Wrong-Way Check
                is_wrong_way = wrong_way_detector.check_wrong_way(track_id, (cx, cy))

                # 4. Helmet / Rider Violation Check
                is_helmet_violation = cls_name in ["without_helmet", "triple_rider"]

                is_any_violation = is_helmet_violation or is_overspeed or is_signal_violation or is_wrong_way

                # Set colors based on compliance
                box_color = (0, 255, 0) if not is_any_violation else (0, 0, 255)

                # Run ANPR for violations
                plate_text = ""
                if is_any_violation:
                    viol_key = (track_id, cls_name if is_helmet_violation else "OVERSPEED")
                    if viol_key not in processed_violation_ids:
                        if anpr:
                            plate_text, _ = anpr.extract_plate_text(frame, bbox)

                        viol_type = []
                        if is_helmet_violation:
                            viol_type.append(cls_name.upper())
                        if is_overspeed:
                            viol_type.append("OVERSPEED")
                        if is_signal_violation:
                            viol_type.append("SIGNAL JUMP")
                        if is_wrong_way:
                            viol_type.append("WRONG WAY")

                        viol_record = {
                            "frame": frame_idx,
                            "timestamp_sec": round(frame_idx / fps, 2),
                            "track_id": int(track_id),
                            "class": cls_name,
                            "type": ", ".join(viol_type),
                            "speed_kmh": speed_kmh,
                            "plate": plate_text or "UNREADABLE",
                        }
                        recent_violations.append(viol_record)
                        logged_violations.append(viol_record)
                        processed_violation_ids.add(viol_key)

                # Draw Bounding Box & Label
                cv2.rectangle(frame, (x1, y1), (x2, y2), box_color, 2)

                # Label text
                label = f"#{track_id} {cls_name} | {speed_kmh:.0f}km/h"
                if is_overspeed:
                    label += " [OVERSPEED!]"
                if is_wrong_way:
                    label += " [WRONG WAY]"

                # Label badge background
                (lw, lh), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.5, 1)
                cv2.rectangle(frame, (x1, max(0, y1 - 22)), (x1 + lw + 6, max(0, y1)), box_color, -1)
                cv2.putText(frame, label, (x1 + 3, max(14, y1 - 6)), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1, cv2.LINE_AA)

        # 5. Process Density Counter & Draw HUD
        density_info = density_counter.process_frame(active_tracks)
        frame = draw_hud_dashboard(frame, density_info, stop_line_y, args.signal, recent_violations)

        # Initialize Video Writer
        if writer is None:
            writer = cv2.VideoWriter(str(output_path), cv2.VideoWriter_fourcc(*"mp4v"), fps, (w, h))

        writer.write(frame)
        frame_idx += 1

    if writer:
        writer.release()

    print(f"\nProcessing Complete!")
    print(f"Annotated Video Saved: {output_path}")

    # Write JSON log
    log_path.parent.mkdir(parents=True, exist_ok=True)
    with log_path.open("w", encoding="utf-8") as f:
        json.dump({"total_frames": frame_idx, "violations_count": len(logged_violations), "violations": logged_violations}, f, indent=2)
    print(f"Violations JSON Log Saved: {log_path}")
    print("Class Detection Breakdown:", dict(counts))


if __name__ == "__main__":
    main()
