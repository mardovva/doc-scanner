# Aljabar linier di Document Scanner

Dokumen ini menjelaskan matematika di balik aplikasi, dari masalahnya sampai file yang
mengerjakannya. Urutan bacanya sama dengan urutan data mengalir di program.

## 1. Masalahnya

Foto dokumen yang diambil dari samping tampak berbentuk trapesium. Kita ingin mencari
fungsi yang memetakan **4 sudut dokumen di foto** ke **4 sudut persegi panjang**, lalu
memakai fungsi itu pada setiap piksel.

Fungsi itu adalah **transformasi proyektif (homografi)**. Kuncinya: perubahan sudut pandang
kamera ternyata bisa ditulis sebagai satu matriks 3 × 3.

## 2. Koordinat homogen

Titik `(x, y)` ditulis sebagai vektor `[x, y, 1]ᵀ`. Matriks `H` mengalikannya:

```
[x']   [h1 h2 h3] [x]
[y'] = [h4 h5 h6] [y]        titik hasil  (u, v) = (x'/w , y'/w)
[w ]   [h7 h8 h9] [1]
```

Mengapa harus 3 × 3 dan ada pembagian dengan `w`?

- Perkalian matriks 2 × 2 hanya bisa memutar, menskala, dan menggeser sudut. Perspektif
  (sisi yang jauh tampak lebih pendek) tidak bisa dibuat dengan itu.
- Dengan satu dimensi tambahan, perspektif menjadi **perkalian matriks biasa**. Efek
  "makin jauh makin kecil" datang dari pembagian dengan `w` pada akhir.

Matriks `H` dan `k·H` (k ≠ 0) memetakan titik yang sama, karena `k` habis dibagi oleh `w`.
Maka `h9` boleh dipatok `1`, dan tersisa **8 bilangan tak diketahui** (h1 … h8).

Kode: `homography.js` → `apply`.

## 3. Dari 4 titik ke sistem persamaan linier 8 × 8

Satu pasang titik `(x, y) → (u, v)` berarti

```
u = (h1·x + h2·y + h3) / (h7·x + h8·y + 1)
v = (h4·x + h5·y + h6) / (h7·x + h8·y + 1)
```

Persamaan ini belum linier terhadap `h` (ada pembagian). Kalikan kedua ruas dengan
penyebut lalu pindahkan suku `h7` dan `h8` ke kiri:

```
h1·x + h2·y + h3 − h7·x·u − h8·y·u = u
h4·x + h5·y + h6 − h7·x·v − h8·y·v = v
```

Sekarang `x, y, u, v` adalah bilangan yang diketahui, dan `h1 … h8` muncul hanya dikali
konstanta lalu dijumlahkan, jadi persamaannya **linier**.

Contoh: titik `(2, 3) → (10, 20)` menghasilkan dua baris

```
[2  3  1  0  0  0  −20  −30 | 10]
[0  0  0  2  3  1  −40  −60 | 20]
```

Empat pasang titik memberi 8 baris, yaitu sistem `A·h = b` dengan `A` berukuran 8 × 8,
`h = [h1 … h8]ᵀ`, dan `b = [u₁, v₁, u₂, v₂, …]ᵀ`.

Kode: `homography.js` → `buildSystem`. Panel "Detail matematika" menampilkan `[A | b]`
yang sebenarnya dipakai.

## 4. Menyelesaikan `A·h = b`: eliminasi Gauss

Ide: ubah sistem menjadi bentuk segitiga atas dengan **operasi baris elementer**
(menukar baris, mengalikan baris dengan konstanta, menambah kelipatan satu baris ke baris
lain). Operasi itu tidak mengubah solusi. Setelah berbentuk segitiga, selesaikan dari
baris paling bawah ke atas (**substitusi mundur**).

Contoh kecil (dari tes `gaussSolve`):

```
 x +  y +  z =  6        [1 1  1 |  6]
      2y + 5z = −4        [0 2  5 | −4]
2x + 5y −  z = 27        [2 5 −1 | 27]
```

1. `R3 ← R3 − 2·R1` memberi `[0 3 −3 | 15]`
2. `R3 ← R3 − 1,5·R2` memberi `[0 0 −10,5 | 21]`
3. Substitusi mundur: `z = −2`, lalu `2y + 5(−2) = −4` sehingga `y = 3`, lalu `x + 3 − 2 = 6` sehingga `x = 5`.

**Partial pivoting.** Sebelum menolkan sebuah kolom, program menukar baris agar elemen
pivot (diagonal) adalah yang terbesar nilai mutlaknya di kolom itu. Ini menghindari
pembagian dengan angka nol atau sangat kecil, yang membuat hasil hitungan kacau karena
pembulatan komputer. Pada SPL homografi ini penting karena nilai di `A` sangat bervariasi (dari 0 sampai jutaan).

Kode: `linalg.js` → `findPivotRow`, `eliminateBelow`, `backSubstitute`, `gaussSolve`.

## 5. Determinan: kapan solusi ada dan tunggal

`A·h = b` punya **tepat satu solusi** jika dan hanya jika `det(A) ≠ 0`.

Untuk homografi, `det(A) = 0` terjadi ketika tiga dari empat titik sudut segaris. Itu
masuk akal: kalau tiga sudut dokumen segaris, bentuknya bukan segi empat dan tidak ada
perspektif yang memetakannya ke persegi panjang. Aplikasi menolak kasus ini.

Determinan dihitung lewat eliminasi yang sama: setelah matriks menjadi segitiga atas,
determinannya adalah **hasil kali diagonal**, dengan tanda berganti setiap kali dua baris
ditukar.

Kode: `linalg.js` → `determinant`.

## 6. Invers matriks (Gauss-Jordan)

Untuk meluruskan foto, kita butuh arah sebaliknya (lihat bagian 7), yaitu `H⁻¹`.
Gauss-Jordan mengubah matriks augmented `[H | I]` menjadi `[I | H⁻¹]` dengan operasi baris
yang sama: tiap pivot dijadikan 1, lalu kolomnya dinolkan pada **semua** baris lain.

Pemeriksaan: `H · H⁻¹ = I`. Panel "Detail matematika" menampilkan hasil kalinya, dan
tes otomatis juga memeriksanya.

Kode: `linalg.js` → `inverse`, `matMul`.

## 7. Meluruskan foto: inverse mapping

Cara naif: untuk tiap piksel foto, hitung posisinya di hasil dengan `H`, lalu tulis warnanya
di sana. Hasilnya berlubang (ada piksel hasil yang tidak pernah terisi) dan bertumpuk.

Cara yang dipakai: berjalan pada **tiap piksel hasil** `(x, y)`, cari asalnya di foto dengan
`H⁻¹`:

```
[sx, sy, w]ᵀ = H⁻¹ · [x, y, 1]ᵀ        asal di foto = (sx / w, sy / w)
```

Titik asal ini biasanya berkoordinat pecahan, jadi warnanya dihitung dengan
**interpolasi bilinear**: rata-rata berbobot dari 4 piksel di sekelilingnya. Bobot setiap
piksel adalah luas persegi panjang di seberangnya, yaitu `(1 − fx)(1 − fy)`, `fx(1 − fy)`,
`(1 − fx)fy`, dan `fx·fy` dengan `fx, fy` adalah bagian pecahan koordinat.

Kode: `warp.js` → `remap`, `sampleBilinear`, `warpPerspective`.

## 8. Aljabar linier pada deteksi sudut

Deteksi sudut otomatis memakai tiga hal yang berasal dari aljabar linier:

| Konsep | Dipakai untuk | Kode |
|---|---|---|
| **Determinan 2 × 2** (hasil kali silang) `(a − o) × (b − o)` | Tandanya menunjukkan arah belokan, sehingga convex hull bisa dibangun. Besarnya adalah 2 × luas segitiga, dipakai untuk memilih 4 titik hull yang membentuk segi empat terbesar. | `geometry.js` → `cross`, `convexHull`, `largestInscribedQuad` |
| **Rumus shoelace** (jumlah determinan 2 × 2) | Luas poligon, untuk menilai apakah bentuk kertas mirip segi empat. | `geometry.js` → `polygonArea` |
| **Konvolusi dengan kernel** (operasi linier) | Gaussian blur sebelum segmentasi, supaya noise tidak mengganggu. Kernel Gauss bisa dipisah menjadi dua konvolusi 1D (horizontal lalu vertikal). | `imageproc.js` → `gaussianBlur` |

Langkah lain pada deteksi (ambang Otsu, isi lubang, komponen terhubung, erosi dan dilasi)
adalah pengolahan citra biasa, bukan aljabar linier. Kodenya dipisah di `imageproc.js`
supaya inti aljabar linier tetap mudah ditemukan.

## 9. Ringkasan: dari tombol Simpan ke hasil

```
4 sudut di foto ─┐
                 ├─▶ buildSystem ─▶ A·h = b ─▶ gaussSolve ─▶ H ─▶ inverse ─▶ H⁻¹
4 sudut hasil  ──┘     (bagian 3)                 (bagian 4)         (bagian 6)
(0,0) (W,0) (W,H) (0,H)                                                  │
                                                                          ▼
                      tiap piksel hasil ── H⁻¹ ──▶ posisi di foto ── bilinear ──▶ warna
                                                  (bagian 7)
```
