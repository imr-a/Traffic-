FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    TORCH_FORCE_NO_WEIGHTS_ONLY_LOAD=1 \
    HF_HOME=/tmp/huggingface \
    EASYOCR_MODULE_PATH=/tmp/easyocr \
    YOLO_CONFIG_DIR=/tmp/ultralytics

# Minimal runtime system deps for OpenCV, EasyOCR, FFmpeg, and model downloads
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    libgl1 \
    libglib2.0-0 \
    libgomp1 \
    libsm6 \
    libxext6 \
    libxrender1 \
    curl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Mirror repository layout so PROJECT_ROOT relative paths match local dev
WORKDIR /app/AI-Traffic-Monitoring/backend

# Install CPU-only PyTorch first to avoid ~2.5 GB CUDA wheels on Railway
RUN pip install --upgrade pip \
    && pip install --index-url https://download.pytorch.org/whl/cpu \
       torch torchvision

# Install Python dependencies (reusing CPU PyTorch wheels)
COPY requirements-railway.txt ./
RUN pip install --extra-index-url https://download.pytorch.org/whl/cpu \
    -r requirements-railway.txt

# Copy backend source
COPY . .

# Ensure startup script is executable (handle Windows CRLF line endings)
RUN sed -i 's/\r$//' start.sh && chmod +x start.sh

# Default runtime folders (override with Railway Volume path e.g. /data/*)
RUN mkdir -p uploads violations/images violations/videos violations/json violations/csv reports models/ocr/trocr_plate instance

EXPOSE 5001

CMD ["./start.sh"]
