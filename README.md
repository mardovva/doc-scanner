# Document Scanner — Implementasi Aljabar Linier

Project akhir mata kuliah **Aljabar Linier** (Teknik Informatika, Universitas Padjadjaran).

Aplikasi web yang meluruskan foto dokumen yang miring menjadi tampilan dari atas, seperti
CamScanner. Empat sudut dokumen **dideteksi otomatis**, lalu foto diluruskan dengan
**transformasi proyektif (homografi)** yang dihitung lewat aljabar linier.
Semua algoritma inti ditulis sendiri, **tanpa OpenCV/NumPy atau library pengolah citra**.

## Latar belakang
Foto dokumen yang diambil dari samping tampak berbentuk trapesium. Perubahan sudut pandang
kamera seperti ini dapat dimodelkan dengan matriks 3×3 pada koordinat homogen. Matriks itu
dicari dari 4 pasang titik (sudut dokumen di foto → sudut persegi panjang hasil) dengan
menyelesaikan sistem persamaan linier 8×8.

## Fitur
- Deteksi otomatis 4 sudut dokumen (dengan pengatur sensitivitas)
- Titik sudut dapat digeser manual dengan mouse atau jari; hasil diperbarui langsung
- Hasil scan berwarna, abu-abu, atau hitam-putih; ukuran otomatis atau rasio A4; putar 90°; unduh PNG
- Panel **Detail matematika**: pasangan titik, sistem A·h = b, det(A), matriks H dan H⁻¹, galat verifikasi
- Foto contoh bawaan, dan semua pemrosesan terjadi di browser (foto tidak diunggah)

## Cara menjalankan
**Web (aplikasi utama)** — tanpa instalasi dan tanpa server:
1. Buka folder `web/`, lalu klik dua kali `index.html` (atau jalankan `open web/index.html` di Mac).
2. Klik **Pakai foto contoh**, atau **Pilih foto dokumen…** untuk memakai fotomu sendiri.

Untuk hosting online (mis. GitHub Pages atau Netlify Drop), cukup unggah folder `web/` apa adanya.

**Tes otomatis**
```bash
node web/tests/test_core.js        # 14 tes inti aplikasi web (butuh Node.js)
python3 -m tests.test_linalg       # tes prototipe Python
```

## Struktur
Satu file punya satu tanggung jawab. Urutan di bawah mengikuti urutan pemuatan di `index.html`;
tiap file hanya memakai file di atasnya.

```
web/
  index.html            tampilan (HTML + CSS)
  js/
    -- inti aljabar linier --
    linalg.js           eliminasi Gauss, determinan, invers matriks, perkalian matriks
    homography.js       susun SPL 8x8 dari 4 titik, hitung matriks homografi H
    -- geometri dan pengolahan citra --
    geometry.js         titik, hasil kali silang, convex hull, luas, segi empat terbesar
    imageproc.js        grayscale, blur, Otsu, isi lubang, komponen terhubung, morfologi
    detect.js           alur deteksi otomatis 4 sudut (memakai dua file di atas)
    warp.js             inverse mapping + interpolasi bilinear, ukuran hasil
    filters.js          filter abu-abu, hitam-putih, rotasi
    sample.js           pembuat foto contoh sintetis (demo dan tes)
    -- antarmuka --
    sourceView.js       kanvas foto asli + titik sudut yang bisa digeser
    mathPanel.js        panel "Detail matematika"
    app.js              penghubung: state, tombol, alur kerja
  tests/test_core.js    tes otomatis
src/, tests/            prototipe awal di Python (matematika yang sama; tahap 1)
```

## Konsep aljabar linier dan lokasi kodenya
| Konsep | Kegunaan di aplikasi | Kode |
|---|---|---|
| Sistem persamaan linier, eliminasi Gauss + partial pivoting | Mencari 8 parameter homografi dari SPL 8×8 | `linalg.js` → `gaussSolve`, `homography.js` → `buildSystem`, `compute` |
| Matriks transformasi dan koordinat homogen | H memetakan titik foto ke titik hasil (efek perspektif) | `homography.js` → `apply` |
| Invers matriks (Gauss-Jordan) | H⁻¹ untuk inverse mapping: piksel hasil → piksel foto | `linalg.js` → `inverse`, `warp.js` → `warpPerspective` |
| Determinan | det(A) ≠ 0 menjamin solusi tunggal; mendeteksi 3 titik segaris | `linalg.js` → `determinant` |
| Perkalian matriks-vektor | Menerapkan H pada tiap titik dan piksel | `linalg.js` → `matVec`, `matMul`; `warp.js` → `remap` |
| Determinan 2×2 (hasil kali silang) | Orientasi belokan pada convex hull, luas segitiga/poligon | `geometry.js` → `cross`, `convexHull`, `polygonArea` |
| Konvolusi dengan kernel (operasi linier) | Gaussian blur sebelum segmentasi | `imageproc.js` → `gaussianBlur` |

## Cara kerja
**1. Homografi.** Titik (x, y) dipetakan ke (u, v) oleh

```
[x']   [h1 h2 h3] [x]
[y'] = [h4 h5 h6] [y]      u = x'/w ,  v = y'/w
[w ]   [h7 h8  1] [1]
```

Dengan mengalikan silang penyebut w = h7·x + h8·y + 1, setiap pasang titik memberi dua persamaan
**linier** terhadap h1…h8:

```
h1·x + h2·y + h3 − h7·x·u − h8·y·u = u
h4·x + h5·y + h6 − h7·x·v − h8·y·v = v
```

Empat pasang titik menghasilkan 8 persamaan untuk 8 bilangan tak diketahui, yaitu sistem **A·h = b**
berukuran 8×8 yang diselesaikan dengan eliminasi Gauss.

**2. Warping.** Memetakan tiap piksel foto ke hasil akan meninggalkan lubang. Karena itu dipakai
*inverse mapping*: untuk tiap piksel hasil dihitung asalnya di foto dengan H⁻¹, lalu warna diambil
dengan interpolasi bilinear dari 4 piksel tetangga.

**3. Deteksi otomatis 4 sudut** (`detect.js`, dibantu `imageproc.js` dan `geometry.js`):
1. Gambar diubah ke grayscale, diperkecil, lalu di-blur.
2. Ambang Otsu memisahkan kertas dari latar, dicoba dua polaritas (kertas terang atau gelap).
3. Lubang (teks di atas kertas) diisi dengan flood fill dari tepi gambar.
4. Opening (erosi lalu dilasi berbentuk lingkaran) memutus sambungan tipis; komponen terhubung terbesar dianggap kertas, tepinya lalu dipulihkan.
5. Convex hull dari titik tepi, disederhanakan, lalu dipilih 4 titik hull yang membentuk segi empat berluas terbesar.
6. Sudut diurutkan menjadi kiri-atas, kanan-atas, kanan-bawah, kiri-bawah, lalu koordinatnya dikembalikan ke ukuran foto asli.

## Konvensi kode
Kode ditulis agar mudah dibaca dan dijelaskan:
- **Satu file satu tanggung jawab**, dan nama file menyebut isinya (`geometry.js`, `filters.js`, …).
- **Fungsi pendek dengan satu tugas**, bernama sesuai pekerjaannya (`findPivotRow`, `eliminateBelow`, `backSubstitute`), sehingga `gaussSolve` terbaca seperti langkah-langkah algoritmanya.
- **Tidak ada angka ajaib**: nilai seperti ambang luas kertas atau jari-jari opening diberi nama konstanta berkomentar di bagian atas file (`MIN_PAPER_AREA_FRACTION`, `BLUR_SIGMA`, …).
- **Satu bentuk data**: titik selalu `{ x, y }`; citra selalu `{ data, width, height }` (`RgbaImage`, `GrayImage`, `Mask`).
- **Komentar menjelaskan alasan** (mengapa inverse mapping, mengapa partial pivoting), bukan mengulang kode.
- **Tanpa duplikasi**: pencarian pivot, flood fill, dan konvolusi 1D ditulis sekali lalu dipakai ulang.
- Nama fungsi dan variabel memakai bahasa Inggris, komentar dan teks tampilan memakai bahasa Indonesia.
- Tiap file js dibungkus pola kecil (`(function (root, factory) { … })`) agar file yang sama bisa dipakai
  di browser lewat `<script>` biasa (tanpa server) dan di Node untuk tes.

## Hasil pengujian
`node web/tests/test_core.js` menjalankan 14 tes, antara lain:
- solver SPL, determinan, invers, dan matriks singular;
- homografi memetakan 4 titik tepat, dan 3 titik segaris ditolak;
- geometri (convex hull, luas, urutan sudut) dan pengolahan citra (Otsu, isi lubang, komponen terbesar);
- deteksi sudut pada foto sintetis (sudut sebenarnya diketahui) dengan galat < 8 px, juga untuk dokumen yang berputar ~45°;
- uji acak 25 posisi, rotasi, dan perspektif berbeda pada foto 960×1280: semua terdeteksi dengan galat sudut < 10 px (terburuk ≈ 6 px);
- gambar polos menghasilkan status gagal beserta sudut cadangan;
- foto yang diluruskan berkorelasi > 0,95 dengan kertas asli, dan orientasi hasil benar (penanda warna di keempat sudut).

## Batasan
- Rasio hasil ditentukan dari panjang sisi dokumen di foto. Pada perspektif yang sangat kuat rasio ini hanya perkiraan; pilih **Rasio A4** bila dokumennya A4.
- Ketelitian sudut hasil deteksi sekitar beberapa piksel pada foto 960×1280 (cukup untuk scan; titik bisa digeser untuk koreksi).
- Deteksi otomatis butuh kontras antara kertas dan latar. Kertas putih di atas meja putih mungkin gagal, jadi geser titiknya secara manual.
- Foto yang sangat besar diperkecil ke 2000 px pada sisi terpanjang sebelum diproses.

## Status progres
- [x] Solver SPL (eliminasi Gauss), determinan, invers matriks
- [x] Matriks homografi dari 4 titik
- [x] Warping gambar (inverse mapping + interpolasi bilinear)
- [x] Deteksi otomatis 4 sudut
- [x] Antarmuka web: upload, titik yang bisa digeser, filter, unduh, panel matematika
- [x] Tes otomatis dan dokumentasi
- [ ] Video atau slide dokumentasi
