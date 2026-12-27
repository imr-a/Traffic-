"""Build one YOLO dataset from the vehicle, helmet and riding datasets in a ZIP.

The original data sets use different class numbers.  This script copies their
images into one data set and rewrites every YOLO label to a shared class map.
"""
from __future__ import annotations

import argparse
import shutil
import zipfile
from collections import Counter
from pathlib import Path


# target class id -> class name. Keep this order unchanged after training.
CLASSES = [
    "with_helmet", "without_helmet",
    "single_rider", "double_rider", "triple_rider",
]

# source directory name: source class id -> target class id
SOURCES = {
    "helmet_dataset": {0: 0, 1: 1},
    "triple_riding_dataset": {0: 2, 1: 3, 2: 4},
}
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}


def split_name(name: str) -> str | None:
    name = name.lower()
    if "/train/" in name:
        return "train"
    if "/val/" in name or "/valid/" in name:
        return "val"
    if "/test/" in name:
        return "test"
    return None


def rewrite_label(content: str, mapping: dict[int, int]) -> str:
    rows = []
    for line in content.splitlines():
        fields = line.split()
        if len(fields) != 5:
            continue
        source_id = int(fields[0])
        if source_id in mapping:
            rows.append(" ".join([str(mapping[source_id]), *fields[1:]]))
    return "\n".join(rows) + ("\n" if rows else "")


def build(zip_path: Path, output: Path) -> Counter:
    counts: Counter = Counter()
    with zipfile.ZipFile(zip_path) as archive:
        entries = {entry.filename: entry for entry in archive.infolist()}
        for source, mapping in SOURCES.items():
            marker = f"/datasets/{source}/"
            for name, entry in entries.items():
                if marker not in name or Path(name).suffix.lower() not in IMAGE_EXTENSIONS:
                    continue
                split = split_name(name)
                if not split:
                    continue
                image_name = f"{source}_{Path(name).name}"
                image_target = output / "images" / split / image_name
                label_target = output / "labels" / split / f"{Path(image_name).stem}.txt"
                image_target.parent.mkdir(parents=True, exist_ok=True)
                label_target.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(entry) as source_image, image_target.open("wb") as target_image:
                    shutil.copyfileobj(source_image, target_image)

                # Keep ZIP paths POSIX-formatted; pathlib would turn them into
                # Windows separators before the archive lookup.
                label_name = name.rsplit(".", 1)[0].replace("/images/", "/labels/") + ".txt"
                label_entry = entries.get(label_name)
                raw_label = ""
                if label_entry:
                    raw_label = archive.read(label_entry).decode("utf-8", errors="ignore")
                converted = rewrite_label(raw_label, mapping)
                label_target.write_text(converted, encoding="utf-8")
                for line in converted.splitlines():
                    counts[CLASSES[int(line.split()[0])]] += 1
    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description="Create the unified traffic YOLO data set")
    parser.add_argument("--source-zip", type=Path, default=Path("../AI-Traffic-Monitoring.zip"))
    parser.add_argument("--output", type=Path, default=Path("data/unified"))
    args = parser.parse_args()
    if not args.source_zip.is_file():
        raise SystemExit(f"Missing source archive: {args.source_zip.resolve()}")
    if args.output.exists():
        shutil.rmtree(args.output)
    counts = build(args.source_zip, args.output)
    print(f"Unified data set created in {args.output.resolve()}")
    print("Annotations:", dict(counts))


if __name__ == "__main__":
    main()
