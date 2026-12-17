"""Pemuatan tiga model deteksi APD dan fungsi prediksi dengan format keluaran yang sama."""
import os
import threading
import time
from pathlib import Path

import torch
import torchvision.transforms.functional as TF
from PIL import Image
from torchvision.models.detection import fasterrcnn_resnet50_fpn_v2
from torchvision.models.detection.faster_rcnn import FastRCNNPredictor
from ultralytics import RTDETR, YOLO

IMGSZ = 640
# Deteksi dikirim mulai dari confidence rendah. Penyaringan dilakukan di browser,
# sehingga slider ambang batas bekerja seketika tanpa memanggil model lagi.
MIN_CONF = 0.05
DEVICE = 0 if torch.cuda.is_available() else "cpu"

# Folder yang berisi runs/. Bisa diganti lewat environment variable UAS_BASE.
BASE = Path(os.environ.get("UAS_BASE", Path(__file__).resolve().parents[2]))
WEIGHTS = {
    "RT-DETR-L": BASE / "runs/rtdetr-l/weights/best.pt",
    "YOLO11s": BASE / "runs/yolo11s/weights/best.pt",
    "Faster R-CNN": BASE / "runs/faster_rcnn/best.pt",
}
CLASS_NAMES = ["helmet", "gloves", "vest", "boots", "goggles", "Person",
               "no_helmet", "no_goggle", "no_gloves", "no_boots", "forklift", "no_vest"]


class UltralyticsModel:
    def __init__(self, cls, path):
        self.model = cls(str(path))
        names = [self.model.names[i] for i in range(len(self.model.names))]
        if names != CLASS_NAMES:
            raise ValueError(f"Urutan kelas {path} berbeda: {names}")

    def __call__(self, img):
        b = self.model.predict(img, imgsz=IMGSZ, conf=MIN_CONF, device=DEVICE, verbose=False)[0].boxes
        return b.cls.tolist(), b.conf.tolist(), b.xyxy.tolist()


class FasterRCNNModel:
    """Setup sama dengan notebook: ResNet50-FPN v2, sisi terpanjang 640 px, label digeser 1 (0 = latar)."""

    def __init__(self, path):
        state = torch.load(path, map_location="cpu", weights_only=True)
        state = state.get("model", state)
        net = fasterrcnn_resnet50_fpn_v2(weights=None, weights_backbone=None, min_size=IMGSZ, max_size=IMGSZ,
                                         box_score_thresh=MIN_CONF, box_detections_per_img=300)
        net.roi_heads.box_predictor = FastRCNNPredictor(
            net.roi_heads.box_predictor.cls_score.in_features, len(CLASS_NAMES) + 1)
        net.load_state_dict(state)
        self.device = torch.device(f"cuda:{DEVICE}" if isinstance(DEVICE, int) else DEVICE)
        self.net = net.eval().to(self.device)

    @torch.no_grad()
    def __call__(self, img):
        out = self.net([TF.to_tensor(img).to(self.device)])[0]
        return (out["labels"] - 1).tolist(), out["scores"].tolist(), out["boxes"].tolist()


_loaded = {}
_lock = threading.Lock()      # satu prediksi pada satu waktu supaya latensi yang diukur tidak saling mengganggu


def available():
    return [name for name, path in WEIGHTS.items() if path.exists()]


def _get(name):
    if name not in _loaded:
        path = WEIGHTS[name]
        if name == "Faster R-CNN":
            model = FasterRCNNModel(path)
        else:
            model = UltralyticsModel(YOLO if name == "YOLO11s" else RTDETR, path)
        model(Image.new("RGB", (IMGSZ, IMGSZ)))     # pemanasan, supaya latensi pertama tidak bias
        _loaded[name] = model
    return _loaded[name]


def detect(img, name):
    """Kembalikan daftar deteksi dan latensi dalam milidetik untuk satu gambar PIL (RGB)."""
    with _lock:
        model = _get(name)
        start = time.perf_counter()
        cls, conf, boxes = model(img)
        ms = (time.perf_counter() - start) * 1000
    dets = [{"kelas": CLASS_NAMES[int(c)], "conf": round(s, 4), "box": [round(v, 1) for v in b]}
            for c, s, b in zip(cls, conf, boxes)]
    dets.sort(key=lambda d: -d["conf"])
    return dets, round(ms, 1)
