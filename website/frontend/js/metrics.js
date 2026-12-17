// Hasil uji pada 200 gambar test, dari bagian 11 sampai 15 di notebook.
// Latensi diukur di GPU Tesla T4 (Tabel 4.3).
export const MODELS = [
  { name: 'RT-DETR-L', caught: 164, falseAlarm: 5, map50: 0.845, map: 0.613, small: 0.275,
    precision: 0.762, recall: 0.872, f1: 0.813, ms: 43.9, fps: 22.8, params: 32.8, size: 66.3 },
  { name: 'YOLO11s', caught: 153, falseAlarm: 2, map50: 0.769, map: 0.564, small: 0.213,
    precision: 0.851, recall: 0.800, f1: 0.825, ms: 17.5, fps: 57.1, params: 9.4, size: 19.2 },
  { name: 'Faster R-CNN', caught: 151, falseAlarm: 8, map50: 0.735, map: 0.522, small: 0.131,
    precision: 0.874, recall: 0.747, f1: 0.805, ms: 82.5, fps: 12.1, params: 43.3, size: 173.6 },
]
export const VIOLATING = 168
export const COMPLIANT = 32

// AP@0.5:0.95 per kelas, urutan kolom sama dengan MODELS.
export const AP = [
  ['Person', 0.841, 0.806, 0.771],
  ['vest', 0.783, 0.734, 0.660],
  ['helmet', 0.733, 0.666, 0.566],
  ['goggles', 0.715, 0.663, 0.613],
  ['gloves', 0.697, 0.675, 0.608],
  ['forklift', 0.652, 0.572, 0.577],
  ['boots', 0.642, 0.612, 0.538],
  ['no_boots', 0.597, 0.554, 0.548],
  ['no_vest', 0.555, 0.481, 0.468],
  ['no_helmet', 0.485, 0.411, 0.364],
  ['no_gloves', 0.467, 0.450, 0.403],
  ['no_goggle', 0.187, 0.146, 0.150],
]

export const METRICS = [
  { key: 'map50', label: 'mAP@0.5', best: 'max', digits: 3 },
  { key: 'map', label: 'mAP@0.5:0.95', best: 'max', digits: 3 },
  { key: 'small', label: 'mAP objek kecil', best: 'max', digits: 3 },
  { key: 'precision', label: 'Precision', best: 'max', digits: 3 },
  { key: 'recall', label: 'Recall', best: 'max', digits: 3 },
  { key: 'f1', label: 'F1', best: 'max', digits: 3 },
  { key: 'ms', label: 'Latensi di T4 (ms)', best: 'min', digits: 1 },
  { key: 'fps', label: 'FPS di T4', best: 'max', digits: 1 },
  { key: 'params', label: 'Parameter (juta)', best: 'min', digits: 1 },
  { key: 'size', label: 'Ukuran file (MB)', best: 'min', digits: 1 },
]
