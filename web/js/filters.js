/*
 * filters.js — filter untuk hasil scan: abu-abu, hitam-putih, dan rotasi.
 * Semuanya menerima RgbaImage { data, width, height } dan mengembalikan RgbaImage baru.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./imageproc.js'));
  else root.Filters = factory(root.ImageProc);
})(typeof window !== 'undefined' ? window : this, function (ImageProc) {
  'use strict';

  /** Peregangan kontras: 1% piksel tergelap menjadi hitam, 1% tercerah menjadi putih. */
  const CONTRAST_LOW_PERCENTILE = 0.01;
  const CONTRAST_HIGH_PERCENTILE = 0.99;

  /** Hitam-putih: piksel putih bila lebih terang dari (rata-rata lokal − 12). */
  const BLACK_WHITE_OFFSET = 12;
  /** Jendela rata-rata lokal = 1/32 sisi terpendek gambar, minimal 7 px. */
  const WINDOW_RADIUS_DIVISOR = 32;
  const MIN_WINDOW_RADIUS = 7;

  /** Nilai piksel (0…255) pada persentil `fraction` dari semua piksel. */
  function percentile(gray, fraction) {
    const histogram = new Uint32Array(256);
    for (const value of gray.data) histogram[Math.min(255, Math.max(0, Math.round(value)))]++;
    const target = fraction * gray.data.length;
    let cumulative = 0;
    for (let level = 0; level < 256; level++) {
      cumulative += histogram[level];
      if (cumulative >= target) return level;
    }
    return 255;
  }

  /** Grayscale + peregangan kontras: nilai [low, high] dipetakan linier ke [0, 255]. */
  function grayscaleContrast(image) {
    const gray = ImageProc.toGray(image);
    const low = percentile(gray, CONTRAST_LOW_PERCENTILE);
    const high = Math.max(low + 1, percentile(gray, CONTRAST_HIGH_PERCENTILE));
    const stretched = gray.data.map((value) => ((value - low) / (high - low)) * 255);
    return ImageProc.grayToRgba({ data: stretched, width: gray.width, height: gray.height });
  }

  /**
   * Integral image: S(x, y) = jumlah semua piksel di persegi panjang (0,0)–(x−1,y−1).
   * Dengan ini jumlah piksel pada persegi panjang mana pun dihitung dari 4 nilai saja.
   * Disimpan dengan baris/kolom tambahan (ukuran (width+1) × (height+1)) berisi 0.
   */
  function integralImage(gray) {
    const { data, width, height } = gray;
    const stride = width + 1;
    const sums = new Float64Array(stride * (height + 1));
    for (let y = 0; y < height; y++) {
      let rowSum = 0;
      for (let x = 0; x < width; x++) {
        rowSum += data[y * width + x];
        sums[(y + 1) * stride + (x + 1)] = sums[y * stride + (x + 1)] + rowSum;
      }
    }
    return { sums, stride };
  }

  /** Rata-rata piksel pada persegi panjang [x0, x1) × [y0, y1) memakai integral image. */
  function windowMean(integral, x0, y0, x1, y1) {
    const { sums, stride } = integral;
    const total = sums[y1 * stride + x1] - sums[y0 * stride + x1] - sums[y1 * stride + x0] + sums[y0 * stride + x0];
    return total / ((x1 - x0) * (y1 - y0));
  }

  /** Hitam-putih adaptif: tiap piksel dibandingkan dengan rata-rata lingkungannya (tahan bayangan). */
  function blackAndWhite(image, offset) {
    const darkening = offset === undefined ? BLACK_WHITE_OFFSET : offset;
    const gray = ImageProc.toGray(image);
    const { width, height } = gray;
    const integral = integralImage(gray);
    const radius = Math.max(MIN_WINDOW_RADIUS, Math.round(Math.min(width, height) / WINDOW_RADIUS_DIVISOR));

    const result = new Float32Array(width * height);
    for (let y = 0; y < height; y++) {
      const top = Math.max(0, y - radius), bottom = Math.min(height, y + radius + 1);
      for (let x = 0; x < width; x++) {
        const left = Math.max(0, x - radius), right = Math.min(width, x + radius + 1);
        const localMean = windowMean(integral, left, top, right, bottom);
        result[y * width + x] = gray.data[y * width + x] > localMean - darkening ? 255 : 0;
      }
    }
    return ImageProc.grayToRgba({ data: result, width, height });
  }

  /** Putar 90° searah jarum jam: piksel (x, y) pindah ke (height − 1 − y, x). */
  function rotate90Clockwise(image) {
    const { data, width, height } = image;
    const out = new Uint8ClampedArray(data.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const from = (y * width + x) * 4;
        const to = (x * height + (height - 1 - y)) * 4;
        for (let channel = 0; channel < 4; channel++) out[to + channel] = data[from + channel];
      }
    }
    return { data: out, width: height, height: width };
  }

  return { grayscaleContrast, blackAndWhite, rotate90Clockwise };
});
