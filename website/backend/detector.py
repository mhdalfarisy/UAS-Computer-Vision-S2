"""Pemuatan YOLO11s hasil training dan fungsi prediksinya."""
import os
import threading
import time
from pathlib import Path

import torch
from PIL import Image
from ultralytics import YOLO

MODEL = "YOLO11s"
IMGSZ = 640
# Deteksi dikirim mulai dari confidence rendah. Penyaringan dilakukan di browser,
# sehingga slider ambang batas bekerja seketika tanpa memanggil model lagi.
MIN_CONF = 0.05
DEVICE = 0 if torch.cuda.is_available() else "cpu"

# Folder yang berisi runs/. Bisa diganti lewat environment variable UAS_BASE.
BASE = Path(os.environ.get("UAS_BASE", Path(__file__).resolve().parents[2]))
WEIGHTS = BASE / "runs/yolo11s/weights/best.pt"
CLASS_NAMES = ["helmet", "gloves", "vest", "boots", "goggles", "Person",
               "no_helmet", "no_goggle", "no_gloves", "no_boots", "forklift", "no_vest"]

_model = None
_lock = threading.Lock()      # satu prediksi pada satu waktu supaya latensi yang diukur tidak saling mengganggu


def _predict(img):
    return _model.predict(img, imgsz=IMGSZ, conf=MIN_CONF, device=DEVICE, verbose=False)[0].boxes


def _load():
    """Model dimuat saat pertama kali dipakai, lalu disimpan di memori."""
    global _model
    if _model is not None:
        return
    model = YOLO(str(WEIGHTS))
    names = [model.names[i] for i in range(len(model.names))]
    if names != CLASS_NAMES:
        raise ValueError(f"Urutan kelas {WEIGHTS} berbeda: {names}")
    _model = model
    _predict(Image.new("RGB", (IMGSZ, IMGSZ)))     # pemanasan, supaya latensi pertama tidak bias


def detect(img):
    """Kembalikan daftar deteksi dan latensi dalam milidetik untuk satu gambar PIL (RGB)."""
    with _lock:
        _load()
        start = time.perf_counter()
        b = _predict(img)
        cls, conf, boxes = b.cls.tolist(), b.conf.tolist(), b.xyxy.tolist()
        ms = (time.perf_counter() - start) * 1000
    dets = [{"kelas": CLASS_NAMES[int(c)], "conf": round(s, 4), "box": [round(v, 1) for v in b]}
            for c, s, b in zip(cls, conf, boxes)]
    dets.sort(key=lambda d: -d["conf"])
    return dets, round(ms, 1)
