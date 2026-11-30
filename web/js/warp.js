/*
 * warp.js — meluruskan foto dengan transformasi perspektif.
 *
 * Mengapa inverse mapping? Jika tiap piksel foto dipetakan MAJU ke gambar hasil,
 * sebagian piksel hasil tidak pernah terisi (berlubang) dan sebagian terisi berkali-kali.
 * Karena itu kita berjalan pada tiap piksel HASIL, menghitung asalnya di foto dengan
 * H⁻¹ (invers matriks, linalg.js), lalu mengambil warnanya dengan interpolasi bilinear.
 *
 * Citra berbentuk RgbaImage { data, width, height }. Titik berbentuk { x, y }.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./linalg.js'), require('./homography.js'), require('./geometry.js'));
  } else root.Warp = factory(root.LinAlg, root.Homography, root.Geometry);
})(typeof window !== 'undefined' ? window : this, function (LinAlg, Homography, Geometry) {
  'use strict';

  /** Sisi terpanjang hasil scan (px); lebih besar dari ini diperkecil agar tetap cepat. */
  const MAX_OUTPUT_SIDE = 2400;
  const A4_ASPECT_RATIO = Math.SQRT2;   // sisi panjang / sisi pendek kertas A4

  /**
   * Interpolasi bilinear: warna di titik (x, y) berkoordinat pecahan, dihitung dari
   * rata-rata berbobot 4 piksel di sekelilingnya. Bobot tiap piksel = luas persegi
   * panjang di seberangnya. Hasil ditulis ke out[outIndex … outIndex + 2].
   */
  function sampleBilinear(image, x, y, out, outIndex) {
    const { data, width, height } = image;
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const x1 = Math.min(x0 + 1, width - 1), y1 = Math.min(y0 + 1, height - 1);
    const fracX = x - x0, fracY = y - y0;

    const topLeft = (y0 * width + x0) * 4, topRight = (y0 * width + x1) * 4;
    const bottomLeft = (y1 * width + x0) * 4, bottomRight = (y1 * width + x1) * 4;
    const wTopLeft = (1 - fracX) * (1 - fracY), wTopRight = fracX * (1 - fracY);
    const wBottomLeft = (1 - fracX) * fracY, wBottomRight = fracX * fracY;

    for (let channel = 0; channel < 3; channel++) {
      out[outIndex + channel] =
        data[topLeft + channel] * wTopLeft + data[topRight + channel] * wTopRight +
        data[bottomLeft + channel] * wBottomLeft + data[bottomRight + channel] * wBottomRight;
    }
  }

  /**
   * Bentuk gambar baru berukuran outWidth × outHeight. Untuk tiap piksel hasil (x, y):
   *     [sx, sy, w]ᵀ = Hinv · [x, y, 1]ᵀ     →  titik sumber = (sx / w, sy / w)
   *
   * Jika titik sumber di luar foto: pakai warna fillOutside(x, y) bila fungsi itu diberikan,
   * atau jika tidak, tepi foto diperpanjang (koordinat di-clamp).
   */
  function remap(source, Hinv, outWidth, outHeight, fillOutside) {
    const out = new Uint8ClampedArray(outWidth * outHeight * 4);
    const [[a, b, c], [d, e, f], [g, h, i]] = Hinv;

    for (let y = 0; y < outHeight; y++) {
      for (let x = 0; x < outWidth; x++) {
        const w = g * x + h * y + i;
        let sourceX = (a * x + b * y + c) / w;
        let sourceY = (d * x + e * y + f) / w;
        const outIndex = (y * outWidth + x) * 4;
        out[outIndex + 3] = 255;

        const isInside = sourceX >= 0 && sourceY >= 0 &&
          sourceX <= source.width - 1 && sourceY <= source.height - 1;
        if (!isInside && fillOutside) {
          const [r, green, blue] = fillOutside(x, y);
          out[outIndex] = r; out[outIndex + 1] = green; out[outIndex + 2] = blue;
          continue;
        }
        // Dijaga di dalam foto; juga menangani NaN (kondisi `>= 0` salah untuk NaN).
        sourceX = sourceX >= 0 ? Math.min(sourceX, source.width - 1) : 0;
        sourceY = sourceY >= 0 ? Math.min(sourceY, source.height - 1) : 0;
        sampleBilinear(source, sourceX, sourceY, out, outIndex);
      }
    }
    return { data: out, width: outWidth, height: outHeight };
  }

  /**
   * Luruskan foto. `corners` = 4 sudut dokumen di foto (kiri-atas, kanan-atas, kanan-bawah,
   * kiri-bawah), dipetakan ke sudut persegi panjang outWidth × outHeight.
   * Mengembalikan { image, H, Hinv, src, dst } (H dan Hinv ikut dikembalikan untuk panel matematika).
   */
  function warpPerspective(photo, corners, outWidth, outHeight) {
    const src = corners;
    const dst = Geometry.rectangleCorners(outWidth, outHeight);
    const H = Homography.compute(src, dst);   // SPL 8 × 8 (eliminasi Gauss)
    const Hinv = LinAlg.inverse(H);           // invers 3 × 3 (Gauss-Jordan)
    return { image: remap(photo, Hinv, outWidth, outHeight, null), H, Hinv, src, dst };
  }

  /**
   * Ukuran hasil dari panjang sisi dokumen di foto (sisi terpanjang dari tiap pasang sisi
   * berhadapan, agar resolusi tidak turun). mode: 'auto', atau 'a4' untuk memaksa rasio A4.
   */
  function outputSize(corners, mode) {
    const [topLeft, topRight, bottomRight, bottomLeft] = corners;
    let width = Math.max(Geometry.distance(topLeft, topRight), Geometry.distance(bottomLeft, bottomRight));
    let height = Math.max(Geometry.distance(topLeft, bottomLeft), Geometry.distance(topRight, bottomRight));

    if (mode === 'a4') {
      const longSide = Math.max(width, height);
      const shortSide = longSide / A4_ASPECT_RATIO;
      if (width >= height) { width = longSide; height = shortSide; }
      else { height = longSide; width = shortSide; }
    }

    const shrink = Math.min(1, MAX_OUTPUT_SIDE / Math.max(width, height, 1));
    return {
      width: Math.max(2, Math.round(width * shrink)),
      height: Math.max(2, Math.round(height * shrink)),
    };
  }

  return { remap, warpPerspective, outputSize };
});
