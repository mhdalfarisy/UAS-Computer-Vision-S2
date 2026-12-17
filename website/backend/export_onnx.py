"""Ekspor YOLO11s ke ONNX supaya bisa berjalan langsung di browser (GitHub Pages)."""
import shutil
from pathlib import Path

from ultralytics import YOLO

from .detector import IMGSZ, WEIGHTS

OUT = Path(__file__).resolve().parents[1] / "frontend/models/yolo11s.onnx"

if __name__ == "__main__":
    path = YOLO(str(WEIGHTS["YOLO11s"])).export(format="onnx", imgsz=IMGSZ, opset=17, simplify=True, dynamic=False)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    shutil.move(path, OUT)
    print(f"{OUT.name} ({OUT.stat().st_size / 1e6:.1f} MB)")
