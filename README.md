# Document Scanner

Proyek akhir Aljabar Linier (Teknik Informatika, Universitas Padjadjaran).
Aplikasi web yang meluruskan foto dokumen yang miring. Empat sudut dokumen dideteksi
otomatis, lalu foto diluruskan dengan transformasi proyektif (homografi) yang dihitung
lewat aljabar linier. Semua algoritma ditulis sendiri, tanpa OpenCV, NumPy, atau library
pengolah citra. Foto diproses di browser dan tidak diunggah.

## Cara pakai

Buka `index.html` di browser (klik dua kali, tanpa server dan tanpa instalasi).

1. **Pilih dokumen dari file**: pilih foto, sudut terdeteksi otomatis, geser titik bila perlu, lalu **OK**.
2. **Foto dokumen dengan kamera**: arahkan ke kertas (sudutnya terdeteksi langsung), ambil foto, atur sudut, lalu **OK**.

**OK** menampilkan hasil scan beserta **Detail matematika**. Tombol **Simpan** di layar itu mengunduh `hasil-scan.png`.
Kamera butuh `https` atau `localhost`, dan izin dari browser.

## Struktur

```
index.html            empat layar: beranda, kamera, atur sudut, hasil
css/style.css
js/
  linalg.js           eliminasi Gauss, determinan, invers, perkalian matriks
  homography.js       susun SPL 8x8 dari 4 titik, hitung matriks H
  warp.js             inverse mapping + interpolasi bilinear
  geometry.js         hasil kali silang, convex hull, luas, segi empat terbesar
  imageproc.js        grayscale, blur, Otsu, morfologi, komponen terhubung
  detect.js           alur deteksi 4 sudut dokumen
  cornerEditor.js     kanvas foto dengan 4 titik yang bisa digeser
  camera.js           pratinjau kamera dengan deteksi sudut langsung
  mathPanel.js        panel "Detail matematika"
  app.js              perpindahan layar dan tombol
tests/
  test_core.js        tes otomatis
  samplePhoto.js      pembuat foto sintetis untuk tes
docs/aljabar-linier.md   penjelasan aljabar linier
```

Urutan membaca yang disarankan: `docs/aljabar-linier.md`, lalu `linalg.js`,
`homography.js`, `warp.js`. Sisanya (`geometry`, `imageproc`, `detect`) adalah deteksi
sudut, dan file antarmuka hanya menghubungkan semuanya.

Tiap file di `js/` hanya memakai file yang dimuat sebelumnya di `index.html`. File inti
dibungkus `(function (root, factory) { … })` agar bisa dimuat lewat `<script>` biasa dan
juga lewat `require` di Node untuk tes.

## Tes

```bash
node tests/test_core.js
```

Memeriksa solver SPL, determinan, invers, homografi (termasuk kasus singular), geometri,
deteksi sudut pada foto sintetis (termasuk 25 kasus acak dan dokumen berputar), serta
orientasi hasil luruskan.

## Batasan

- Deteksi butuh kontras antara kertas dan latar. Kertas putih di atas meja putih bisa gagal, dan titik digeser manual.
- Rasio hasil dihitung dari panjang sisi dokumen di foto, jadi hanya perkiraan pada perspektif yang sangat kuat.
- Foto lebih besar dari 2000 px (sisi terpanjang) diperkecil sebelum diproses.
