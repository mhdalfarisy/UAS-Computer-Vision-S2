# Deteksi APD dengan YOLO11s

Tugas UAS Computer Vision. YOLO11s dilatih untuk mengenali alat pelindung diri (helm, kacamata, rompi, sarung tangan, sepatu) dan pelanggarannya, lalu dipakai di website **Deteksi APD**.

**Coba website:** https://mhdalfarisy.github.io/UAS-Computer-Vision-S2/

| Hasil pada 200 foto uji | Nilai |
|---|---|
| mAP@0.5 | 0,769 |
| mAP@0.5:0.95 | 0,564 |
| Precision / Recall | 0,851 / 0,800 |
| Foto pelanggaran tertangkap | 153 dari 168 |
| Alarm palsu | 2 dari 32 |
| Latensi (GPU Tesla T4) | 17,5 ms per foto |

Model masih lemah pada objek kecil atau jauh dari kamera. Hasilnya alat bantu, keputusan tetap pada petugas K3.

## Isi

| Lokasi | Isi |
|---|---|
| `UAS_CV_Deteksi_APD.ipynb` | Notebook lengkap: data, training, evaluasi, pembahasan, dan website |
| `Laporan_UAS_CV_Deteksi_APD (1).docx` | Laporan Bab I sampai V |
| `flow_arsitektur_sistem.jpg` | Gambar arsitektur sistem |
| `jurnal` | Matriks jurnal dan novelty |
| `website/backend` | API FastAPI untuk YOLO11s |
| `website/frontend` | Halaman Vue 3, tanpa proses build |
| `runs`, `weights` | Bobot dan log training YOLO11s |
| `results` | Tabel dan grafik hasil |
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

GitHub Pages hanya menyajikan file statis, jadi FastAPI tidak bisa berjalan di sana. Saat server tidak ditemukan, halaman otomatis menjalankan YOLO11s (ONNX) di browser pengunjung. Foto tidak dikirim ke mana pun.

Aktifkan sekali di **Settings > Pages > Source: GitHub Actions**. Untuk mencobanya di lokal, buka http://localhost:8000/?mesin=browser.

Dataset: [Construction-PPE](https://docs.ultralytics.com/datasets/detect/construction-ppe) dari Ultralytics.
