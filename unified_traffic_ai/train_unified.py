"""Train one YOLO model for traffic vehicles, helmets and rider violations."""
from __future__ import annotations

import argparse
from pathlib import Path

from ultralytics import YOLO
import yaml

PROJECT_ROOT = Path(__file__).resolve().parent


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", default="data/traffic_unified.yaml")
    parser.add_argument("--base", default="models/AI-Traffic-Monitoring/ai-model/weights/yolo11l.pt")
    parser.add_argument("--epochs", type=int, default=80)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--batch", type=int, default=-1, help="-1 automatically chooses a safe batch size")
    parser.add_argument("--device", default=None, help="Use 0 for GPU 0, or cpu")
    args = parser.parse_args()

    data_path = (PROJECT_ROOT / args.data).resolve()
    base_path = (PROJECT_ROOT / args.base).resolve()
    if not base_path.is_file():
        raise SystemExit(f"Base weights not found: {base_path}")
    data_config = yaml.safe_load(data_path.read_text(encoding="utf-8"))
    data_config["path"] = str((PROJECT_ROOT / "data" / "unified").resolve())
    runtime_data = PROJECT_ROOT / "data" / "runtime_traffic_unified.yaml"
    runtime_data.write_text(yaml.safe_dump(data_config, sort_keys=False), encoding="utf-8")

    model = YOLO(base_path)
    model.train(
        data=runtime_data,
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        device=args.device,
        project=PROJECT_ROOT / "runs",
        name="unified_traffic",
        patience=20,
        pretrained=True,
        plots=True,
    )


if __name__ == "__main__":
    main()
