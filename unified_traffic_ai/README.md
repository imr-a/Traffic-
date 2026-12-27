# Unified AI Traffic Monitoring & Enforcement System

An advanced, multi-feature AI Traffic Monitoring System powered by **YOLO11**, **EasyOCR**, and OpenCV.

## 🌟 5-in-1 Key Features

1. **🪪 Automatic License Plate Recognition (ALPR / ANPR)**:
   - Automatically crops motorcycle / vehicle number plates during compliance violations (`without_helmet`, `triple_rider`, `overspeed`) and extracts text using EasyOCR (e.g. `TN 01 AB 1234`).
2. **⚡ Speed Estimation & Overspeeding Alert**:
   - Calculates real-time vehicle speed in `km/h` using spatial frame-to-frame displacement vectors and alerts on overspeeding vehicles.
3. **🚦 Signal & Stop-Line Violation Tracker**:
   - Configurable virtual stop-line (ROI) tracking to detect vehicles crossing during RED signal state.
4. **🚨 Wrong-Way Driving Detection**:
   - Tracks motion vectors to detect vehicles traveling opposite to the designated lane flow direction.
5. **📊 Traffic Density & Congestion Dashboard**:
   - Counts active & total unique vehicles, categorizes traffic congestion levels (`LOW`, `MEDIUM`, `HIGH`), and overlays a futuristic glassmorphic HUD.

---

## 🚀 Installation & Quick Start

### 1. Install Dependencies
```powershell
pip install -r requirements.txt
```

### 2. Prepare Dataset & Train Model (Optional)
```powershell
python prepare_dataset.py
python train_unified.py --epochs 80 --device 0
```

### 3. Run Inference with 5-in-1 Features on Video
```powershell
python run_video.py --source "path/to/traffic_video.mp4" --speed-limit 60 --signal RED
```

### Command Line Flags:
- `--weights`: Path to trained YOLO model (default: `runs/unified_traffic-3/weights/best.pt`)
- `--source`: Path to input video file, webcam (`0`), or RTSP stream URL
- `--output`: Output annotated MP4 file (default: `outputs/annotated_traffic.mp4`)
- `--confidence`: Detection confidence threshold (default: `0.35`)
- `--speed-limit`: Speed limit threshold in km/h (default: `60.0`)
- `--ppm`: Pixels per meter calibration factor (default: `12.0`)
- `--stop-line`: Stop line position as fraction of frame height (default: `0.65`)
- `--signal`: Signal status (`RED` or `GREEN`)
- `--enable-anpr`: Enable EasyOCR license plate reader
- `--log-json`: Path to save JSON violation reports (default: `outputs/violations_log.json`)

---

## 📁 Output Artifacts
- **Annotated Video**: Saved at `outputs/annotated_traffic.mp4`
- **Violation Records Log**: Saved as JSON at `outputs/violations_log.json` containing timestamps, vehicle IDs, violation types, speeds, and read license plate numbers.
