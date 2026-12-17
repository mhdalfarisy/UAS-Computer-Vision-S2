# Deteksi APD: YOLO11s vs RT-DETR-L vs Faster R-CNN

Tugas UAS Computer Vision. Tiga model deteksi objek dibandingkan untuk mengenali alat pelindung diri (helm, kacamata, rompi, sarung tangan, sepatu) dan pelanggarannya, lalu dipakai di website **Deteksi APD**.

**Coba website:** https://mhdalfarisy.github.io/UAS-Computer-Vision-S2/

| Model | mAP@0.5 | Pelanggaran tertangkap | Alarm palsu | Latensi (T4) |
|---|---|---|---|---|
| RT-DETR-L | 0,845 | 164 dari 168 foto | 5 dari 32 | 43,9 ms |
| YOLO11s | 0,769 | 153 dari 168 foto | 2 dari 32 | 17,5 ms |
| Faster R-CNN | 0,735 | 151 dari 168 foto | 8 dari 32 | 82,5 ms |

## Isi

| Lokasi | Isi |
|---|---|
| `UAS_CV_Deteksi_APD.ipynb` | Notebook lengkap: data, training, evaluasi, pembahasan, dan website |
| `website/backend` | API FastAPI untuk ketiga model |
| `website/frontend` | Halaman Vue 3 dengan susunan seperti demo Gradio, tanpa proses build |
| `runs`, `results` | Bobot hasil training, grafik, dan tabel |
| `datasets/ppe_split` | Dataset yang sudah dibagi train, val, dan test |

Bobot model (`*.pt`) disimpan dengan Git LFS. Pasang [Git LFS](https://git-lfs.com) sebelum `git clone`, kalau tidak file bobot hanya berisi penunjuk.

## Menjalankan website

Windows: klik dua kali `website/jalankan.bat`. Sistem lain:

```
cd website
pip install -r requirements.txt
uvicorn backend.main:app --port 8000
```

Buka http://localhost:8000. Dokumentasi API ada di http://localhost:8000/docs.

## GitHub Pages

GitHub Pages hanya menyajikan file statis, jadi FastAPI tidak bisa berjalan di sana. Saat server tidak ditemukan, halaman otomatis menjalankan YOLO11s (ONNX) di browser pengunjung. Foto tidak dikirim ke mana pun. RT-DETR-L, Faster R-CNN, dan tab Bandingkan Model hanya tersedia lewat FastAPI.

Aktifkan sekali di **Settings > Pages > Source: GitHub Actions**. Untuk mencobanya di lokal, buka http://localhost:8000/?mesin=browser.

Dataset: [Construction-PPE](https://docs.ultralytics.com/datasets/detect/construction-ppe) dari Ultralytics.
