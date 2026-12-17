"""Server Deteksi APD: API deteksi dan halaman Vue.

Jalankan dari folder website:
    uvicorn backend.main:app --port 8000
Dokumentasi API otomatis tersedia di /docs.
"""
import io
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageOps

from . import detector

FRONTEND = Path(__file__).resolve().parents[1] / "frontend"
MAX_BYTES = 20 * 1024 * 1024

app = FastAPI(title="Deteksi APD", description="Deteksi alat pelindung diri dengan YOLO11s.")


@app.get("/api/health")
def health():
    return {"status": "ok", "model": detector.MODEL if detector.WEIGHTS.exists() else None,
            "device": "GPU" if detector.DEVICE != "cpu" else "CPU", "min_conf": detector.MIN_CONF}


# Fungsi biasa (bukan async) supaya FastAPI menjalankannya di thread terpisah dan server tetap responsif.
@app.post("/api/detect")
def detect(file: UploadFile = File(...)):
    if not detector.WEIGHTS.exists():
        raise HTTPException(503, f"Bobot {detector.MODEL} belum ada di {detector.WEIGHTS}.")
    data = file.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Ukuran gambar melebihi 20 MB.")
    try:
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
    except Exception:      # Ultralytics mengganti Image.open, jadi jenis error untuk file rusak tidak menentu
        raise HTTPException(415, "File ini bukan gambar yang bisa dibaca.")
    dets, ms = detector.detect(img)
    return {"model": detector.MODEL, "ms": ms, "width": img.width, "height": img.height, "detections": dets}


# Dipasang paling akhir supaya tidak menutupi rute /api.
app.mount("/", StaticFiles(directory=FRONTEND, html=True), name="frontend")
