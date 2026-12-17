// Hasil uji YOLO11s pada 200 gambar test, dari bagian 9 sampai 13 di notebook.
// Latensi diukur di GPU Tesla T4 (Tabel 4.4).
export const YOLO = { caught: 153, falseAlarm: 2 }
export const VIOLATING = 168
export const COMPLIANT = 32

// AP@0.5:0.95 per kelas
export const AP = [
  ['Person', 0.806], ['vest', 0.734], ['gloves', 0.675], ['helmet', 0.666], ['goggles', 0.663], ['boots', 0.612],
  ['forklift', 0.572], ['no_boots', 0.554], ['no_vest', 0.481], ['no_gloves', 0.450], ['no_helmet', 0.411], ['no_goggle', 0.146],
]

export const METRICS = [
  ['mAP@0.5', '0.769', 'Akurasi rata-rata 12 kelas, kotak dianggap benar jika tumpang tindihnya minimal 50%'],
  ['mAP@0.5:0.95', '0.564', 'Sama, dengan syarat letak kotak yang makin ketat'],
  ['mAP objek kecil', '0.213', 'Akurasi untuk objek di bawah 32 × 32 piksel, bagian yang paling lemah'],
  ['Precision', '0.851', 'Bagian deteksi yang benar'],
  ['Recall', '0.800', 'Bagian objek yang ditemukan'],
  ['F1', '0.825', 'Keseimbangan Precision dan Recall'],
  ['Latensi di T4 (ms)', '17.5', 'Waktu untuk satu foto'],
  ['FPS di T4', '57.1', 'Jumlah foto per detik'],
  ['Parameter (juta)', '9.4', 'Jumlah bobot yang dipelajari model'],
  ['Ukuran file (MB)', '19.2', 'Ukuran file bobot hasil training'],
]
