/*
 * imageproc.js — pengolahan citra dasar, ditulis sendiri (tanpa library).
 *
 * Tiga jenis data, semuanya { data, width, height }:
 *   RgbaImage  data = Uint8ClampedArray, 4 nilai per piksel (R, G, B, A) — format kanvas
 *   GrayImage  data = Float32Array,      1 nilai per piksel (0 … 255)
 *   Mask       data = Uint8Array,        1 = objek, 0 = latar
 *
 * Piksel (x, y) berada di indeks  y · width + x.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ImageProc = factory();
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  /** Bobot kecerahan (luma, ITU-R BT.601): mata paling peka pada hijau, paling lemah pada biru. */
  const LUMA_RED = 0.299, LUMA_GREEN = 0.587, LUMA_BLUE = 0.114;
  const GRAY_LEVELS = 256;
  const GAUSSIAN_RADIUS_IN_SIGMAS = 3;   // kernel Gauss dipotong pada ±3σ

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  /* ---------- konversi ---------- */

  /** RgbaImage → GrayImage. */
  function toGray(rgba) {
    const { data, width, height } = rgba;
    const gray = new Float32Array(width * height);
    for (let i = 0; i < gray.length; i++) {
      const p = i * 4;
      gray[i] = LUMA_RED * data[p] + LUMA_GREEN * data[p + 1] + LUMA_BLUE * data[p + 2];
    }
    return { data: gray, width, height };
  }

  /** GrayImage → RgbaImage (R = G = B, tidak transparan). Nilai di luar 0…255 dipotong otomatis. */
  function grayToRgba(gray) {
    const { data, width, height } = gray;
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < data.length; i++) {
      const p = i * 4;
      rgba[p] = rgba[p + 1] = rgba[p + 2] = data[i];
      rgba[p + 3] = 255;
    }
    return { data: rgba, width, height };
  }

  /** Perkecil dengan rata-rata area (box filter) agar tidak terjadi aliasing. */
  function resizeByAreaAverage(gray, newWidth, newHeight) {
    const { data, width, height } = gray;
    const out = new Float32Array(newWidth * newHeight);
    const stepX = width / newWidth;
    const stepY = height / newHeight;

    for (let oy = 0; oy < newHeight; oy++) {
      const y0 = Math.min(height - 1, Math.floor(oy * stepY));
      const y1 = Math.max(y0 + 1, Math.min(height, Math.floor((oy + 1) * stepY)));
      for (let ox = 0; ox < newWidth; ox++) {
        const x0 = Math.min(width - 1, Math.floor(ox * stepX));
        const x1 = Math.max(x0 + 1, Math.min(width, Math.floor((ox + 1) * stepX)));
        let sum = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) sum += data[y * width + x];
        }
        out[oy * newWidth + ox] = sum / ((y1 - y0) * (x1 - x0));
      }
    }
    return { data: out, width: newWidth, height: newHeight };
  }

  /* ---------- penghalusan ---------- */

  /** Kernel Gauss 1D yang dinormalkan (jumlahnya 1), panjang 2r + 1. */
  function gaussianKernel(sigma) {
    const radius = Math.max(1, Math.ceil(GAUSSIAN_RADIUS_IN_SIGMAS * sigma));
    const kernel = new Float32Array(2 * radius + 1);
    let sum = 0;
    for (let i = -radius; i <= radius; i++) {
      kernel[i + radius] = Math.exp(-(i * i) / (2 * sigma * sigma));
      sum += kernel[i + radius];
    }
    return kernel.map((weight) => weight / sum);
  }

  /** Konvolusi 1D sepanjang baris (horizontal) atau kolom (vertikal); tepi gambar di-clamp. */
  function convolve1D(gray, kernel, horizontal) {
    const { data, width, height } = gray;
    const radius = (kernel.length - 1) / 2;
    const out = new Float32Array(data.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let sum = 0;
        for (let k = -radius; k <= radius; k++) {
          const sx = horizontal ? clamp(x + k, 0, width - 1) : x;
          const sy = horizontal ? y : clamp(y + k, 0, height - 1);
          sum += kernel[k + radius] * data[sy * width + sx];
        }
        out[y * width + x] = sum;
      }
    }
    return { data: out, width, height };
  }

  /**
   * Gaussian blur. Kernel Gauss dapat dipisah, jadi cukup dua konvolusi 1D
   * (horizontal lalu vertikal) — konvolusi adalah operasi linier.
   */
  function gaussianBlur(gray, sigma) {
    const kernel = gaussianKernel(sigma);
    return convolve1D(convolve1D(gray, kernel, true), kernel, false);
  }

  /* ---------- binarisasi ---------- */

  /** Ambang Otsu: nilai yang memaksimalkan varians antar-kelas pada histogram 256 bin. */
  function otsuThreshold(gray) {
    const histogram = new Float64Array(GRAY_LEVELS);
    for (const value of gray.data) histogram[clamp(Math.round(value), 0, GRAY_LEVELS - 1)]++;

    const total = gray.data.length;
    let weightedSum = 0;
    for (let level = 0; level < GRAY_LEVELS; level++) weightedSum += level * histogram[level];

    let darkCount = 0, darkSum = 0;
    let bestVariance = -1, bestThreshold = GRAY_LEVELS / 2;
    for (let level = 0; level < GRAY_LEVELS; level++) {
      darkCount += histogram[level];
      if (darkCount === 0) continue;
      const brightCount = total - darkCount;
      if (brightCount === 0) break;
      darkSum += level * histogram[level];

      const darkMean = darkSum / darkCount;
      const brightMean = (weightedSum - darkSum) / brightCount;
      const betweenClassVariance = darkCount * brightCount * (darkMean - brightMean) ** 2;
      if (betweenClassVariance > bestVariance) {
        bestVariance = betweenClassVariance;
        bestThreshold = level;
      }
    }
    return bestThreshold;
  }

  /** GrayImage → Mask. Objek = piksel yang lebih terang (atau lebih gelap) dari `threshold`. */
  function thresholdToMask(gray, threshold, objectIsBrighter) {
    const mask = new Uint8Array(gray.data.length);
    for (let i = 0; i < mask.length; i++) {
      const isObject = objectIsBrighter ? gray.data[i] > threshold : gray.data[i] <= threshold;
      mask[i] = isObject ? 1 : 0;
    }
    return { data: mask, width: gray.width, height: gray.height };
  }

  /** Irisan dua mask: 1 hanya jika kedua mask bernilai 1. */
  function intersectMasks(a, b) {
    return { data: a.data.map((value, i) => value & b.data[i]), width: a.width, height: a.height };
  }

  /* ---------- komponen terhubung ---------- */

  /**
   * Pengisi (flood fill) 4-tetangga tanpa rekursi. Mulai dari tiap indeks di `seeds`,
   * menyebar ke tetangga atas/bawah/kiri/kanan yang `isFillable`, dan memanggil
   * `markFilled(indeks)` pada tiap piksel yang terisi. `markFilled` HARUS membuat
   * `isFillable` bernilai false untuk piksel itu, agar tiap piksel diproses sekali.
   */
  function createFloodFill(width, height) {
    const stack = new Int32Array(width * height);
    return function floodFill(seeds, isFillable, markFilled) {
      let top = 0;
      const tryPush = (index) => {
        if (isFillable(index)) {
          markFilled(index);
          stack[top++] = index;
        }
      };
      seeds.forEach(tryPush);
      while (top > 0) {
        const index = stack[--top];
        const x = index % width;
        const y = (index / width) | 0;
        if (x > 0) tryPush(index - 1);
        if (x < width - 1) tryPush(index + 1);
        if (y > 0) tryPush(index - width);
        if (y < height - 1) tryPush(index + width);
      }
    };
  }

  /**
   * Isi lubang: bagian latar (0) yang tidak terhubung ke tepi gambar dianggap bagian
   * dari objek. Contohnya teks gelap di atas kertas terang.
   */
  function fillHoles(mask) {
    const { data, width, height } = mask;
    const floodFill = createFloodFill(width, height);
    const reachesBorder = new Uint8Array(data.length);

    const borderIndices = [];
    for (let x = 0; x < width; x++) borderIndices.push(x, (height - 1) * width + x);
    for (let y = 0; y < height; y++) borderIndices.push(y * width, y * width + width - 1);

    floodFill(
      borderIndices,
      (i) => data[i] === 0 && !reachesBorder[i],
      (i) => { reachesBorder[i] = 1; }
    );
    return { data: reachesBorder.map((outside) => 1 - outside), width, height };
  }

  /** Komponen terhubung (4-tetangga) terbesar. Mengembalikan { mask, area } atau null. */
  function largestComponent(mask) {
    const { data, width, height } = mask;
    const floodFill = createFloodFill(width, height);
    const labels = new Int32Array(data.length);   // 0 = belum diberi label
    let nextLabel = 0, bestLabel = 0, bestArea = 0;

    for (let seed = 0; seed < data.length; seed++) {
      if (!data[seed] || labels[seed]) continue;
      nextLabel++;
      let area = 0;
      floodFill(
        [seed],
        (i) => data[i] === 1 && labels[i] === 0,
        (i) => { labels[i] = nextLabel; area++; }
      );
      if (area > bestArea) {
        bestArea = area;
        bestLabel = nextLabel;
      }
    }
    if (bestArea === 0) return null;

    const largest = new Uint8Array(data.length);
    for (let i = 0; i < largest.length; i++) largest[i] = labels[i] === bestLabel ? 1 : 0;
    return { mask: { data: largest, width, height }, area: bestArea };
  }

  /** Piksel tepi objek: yang bertetangga dengan latar, atau berada di tepi gambar. */
  function boundaryPoints(mask) {
    const { data, width, height } = mask;
    const points = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (!data[i]) continue;
        const onImageEdge = x === 0 || y === 0 || x === width - 1 || y === height - 1;
        if (onImageEdge || !data[i - 1] || !data[i + 1] || !data[i - width] || !data[i + width]) {
          points.push({ x, y });
        }
      }
    }
    return points;
  }

  /* ---------- morfologi ---------- */

  /**
   * Selisih posisi semua piksel dalam lingkaran berjari-jari `radius`, disimpan datar
   * sebagai [dx0, dy0, dx1, dy1, …] (lebih cepat dibaca daripada array of array).
   */
  function diskOffsets(radius) {
    const offsets = [];
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy <= radius * radius + 1) offsets.push(dx, dy);
      }
    }
    return offsets;
  }

  /**
   * Erosi (menyusutkan) atau dilasi (membesarkan) objek dengan elemen berbentuk lingkaran.
   * Lingkaran dipilih (bukan kotak) agar hasilnya tidak bergantung pada kemiringan
   * dokumen: elemen kotak memotong sudut dokumen yang miring. Piksel di luar gambar diabaikan.
   */
  function morph(mask, radius, isErosion) {
    const { data, width, height } = mask;
    const offsets = diskOffsets(radius);
    const out = new Uint8Array(data.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        // Erosi: piksel bertahan jika SEMUA tetangga adalah objek.
        // Dilasi: piksel menjadi objek jika ADA tetangga yang objek.
        let result = isErosion ? 1 : 0;
        for (let k = 0; k < offsets.length; k += 2) {
          const nx = x + offsets[k], ny = y + offsets[k + 1];
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const neighborIsObject = data[ny * width + nx] === 1;
          if (isErosion && !neighborIsObject) { result = 0; break; }
          if (!isErosion && neighborIsObject) { result = 1; break; }
        }
        out[y * width + x] = result;
      }
    }
    return { data: out, width, height };
  }

  const erode = (mask, radius) => morph(mask, radius, true);
  const dilate = (mask, radius) => morph(mask, radius, false);

  return {
    toGray, grayToRgba, resizeByAreaAverage, gaussianBlur, otsuThreshold, thresholdToMask,
    intersectMasks, fillHoles, largestComponent, boundaryPoints, erode, dilate,
  };
});
