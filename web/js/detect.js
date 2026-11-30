/*
 * detect.js — mendeteksi 4 sudut dokumen pada sebuah foto secara otomatis.
 *
 * Alur (tiap langkah adalah satu fungsi di bawah):
 *   1. makeWorkingGray      foto → grayscale, diperkecil, di-blur
 *   2. ambang Otsu          memisahkan kertas dari latar
 *   3. findPaperCandidate   (dicoba untuk kertas terang dan kertas gelap)
 *        a. thresholdToMask + fillHoles   mask kertas, lubang (teks) terisi
 *        b. extractPaperRegion            komponen terhubung terbesar = kertas
 *        c. convexHull + largestInscribedQuad   4 sudut kertas
 *   4. pilih kandidat yang paling mirip segi empat, urutkan sudutnya,
 *      lalu kembalikan ke ukuran foto asli
 *
 * Masukan: RgbaImage { data, width, height }. Titik berbentuk { x, y }.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./imageproc.js'), require('./geometry.js'));
  } else root.DocDetect = factory(root.ImageProc, root.Geometry);
})(typeof window !== 'undefined' ? window : this, function (ImageProc, Geometry) {
  'use strict';

  /** Sisi terpanjang gambar kerja (px). Lebih besar = lebih teliti tetapi lebih lambat. */
  const DEFAULT_WORKING_SIZE = 640;
  const MIN_WORKING_SIDE = 8;
  const BLUR_SIGMA = 1.5;

  /** Luas kertas harus antara 8% dan 97% dari foto; di luar itu bukan kertas. */
  const MIN_PAPER_AREA_FRACTION = 0.08;
  const MAX_PAPER_AREA_FRACTION = 0.97;

  /** Luas kertas / luas segi empat sudutnya. Di bawah ini, bentuknya bukan segi empat. */
  const MIN_FILL_RATIO = 0.8;

  /** Jari-jari opening = 0,8% sisi terpendek gambar kerja, minimal 2 px. */
  const OPENING_RADIUS_FRACTION = 0.008;
  const MIN_OPENING_RADIUS = 2;

  /** Cadangan bila deteksi gagal: persegi panjang yang masuk 8% dari tiap tepi foto. */
  const FALLBACK_MARGIN_FRACTION = 0.08;

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  /* ---------- langkah 1: gambar kerja ---------- */

  /**
   * Foto → grayscale yang diperkecil dan di-blur.
   * Mengembalikan { gray, scale } dengan scale = ukuran gambar kerja / ukuran foto asli.
   */
  function makeWorkingGray(image, workingSize) {
    const fullGray = ImageProc.toGray(image);
    const scale = Math.min(1, workingSize / Math.max(image.width, image.height));
    const gray = scale < 1
      ? ImageProc.resizeByAreaAverage(
          fullGray,
          Math.max(MIN_WORKING_SIDE, Math.round(image.width * scale)),
          Math.max(MIN_WORKING_SIDE, Math.round(image.height * scale)))
      : fullGray;
    return { gray: ImageProc.gaussianBlur(gray, BLUR_SIGMA), scale };
  }

  /* ---------- langkah 3: mencari kertas ---------- */

  /**
   * Dari mask (kertas + lubang sudah terisi), ambil wilayah kertas yang bersih.
   *
   * Opening (erosi lalu dilasi) memutus sambungan tipis ke objek lain, tetapi juga
   * sedikit memotong sudut. Karena itu opening hanya dipakai untuk MEMILIH komponen
   * terbesar; tepi aslinya lalu dipulihkan dengan dilasi yang dibatasi mask semula.
   */
  function extractPaperRegion(mask) {
    const radius = Math.max(
      MIN_OPENING_RADIUS,
      Math.round(Math.min(mask.width, mask.height) * OPENING_RADIUS_FRACTION));

    const opened = ImageProc.dilate(ImageProc.erode(mask, radius), radius);
    const core = ImageProc.largestComponent(opened);
    if (!core) return null;

    const restored = ImageProc.intersectMasks(ImageProc.dilate(core.mask, radius + 1), mask);
    return ImageProc.largestComponent(restored);
  }

  /**
   * Cari kandidat segi empat kertas untuk satu polaritas (kertas lebih terang / lebih gelap
   * dari latar). Mengembalikan { quad, fillRatio, paperIsBrighter } atau null bila tidak masuk akal.
   */
  function findPaperCandidate(gray, threshold, paperIsBrighter) {
    const rawMask = ImageProc.thresholdToMask(gray, threshold, paperIsBrighter);
    const paper = extractPaperRegion(ImageProc.fillHoles(rawMask));
    if (!paper) return null;

    const areaFraction = paper.area / (gray.width * gray.height);
    if (areaFraction < MIN_PAPER_AREA_FRACTION || areaFraction > MAX_PAPER_AREA_FRACTION) return null;

    const hull = Geometry.convexHull(ImageProc.boundaryPoints(paper.mask));
    if (hull.length < 4) return null;

    const quad = Geometry.largestInscribedQuad(hull);
    if (!quad || !Geometry.isConvexQuad(quad)) return null;

    const fillRatio = Math.min(1, paper.area / Geometry.polygonArea(quad));
    return { quad, fillRatio, paperIsBrighter };
  }

  /* ---------- langkah 4: hasil ---------- */

  /** Titik pada gambar kerja → titik pada foto asli (pusat piksel = +0,5), dijaga tetap di dalam foto. */
  function toImageCoordinates(point, scale, image) {
    return {
      x: clamp((point.x + 0.5) / scale - 0.5, 0, image.width - 1),
      y: clamp((point.y + 0.5) / scale - 0.5, 0, image.height - 1),
    };
  }

  /** Persegi panjang cadangan, urutan: kiri-atas, kanan-atas, kanan-bawah, kiri-bawah. */
  function fallbackCorners(width, height) {
    const marginX = width * FALLBACK_MARGIN_FRACTION;
    const marginY = height * FALLBACK_MARGIN_FRACTION;
    return [
      { x: marginX, y: marginY },
      { x: width - 1 - marginX, y: marginY },
      { x: width - 1 - marginX, y: height - 1 - marginY },
      { x: marginX, y: height - 1 - marginY },
    ];
  }

  /**
   * Deteksi 4 sudut dokumen.
   *
   * @param image    RgbaImage
   * @param options  { workingSize, thresholdOffset }  thresholdOffset menggeser ambang
   *                 Otsu (sensitivitas): nilai positif = hanya piksel yang lebih terang dianggap kertas.
   * @returns        { ok: true,  corners, fillRatio, threshold, paperIsBrighter }
   *              atau { ok: false, corners (cadangan), reason, threshold }
   *              corners berurutan: kiri-atas, kanan-atas, kanan-bawah, kiri-bawah.
   */
  function detectDocument(image, options) {
    const { workingSize = DEFAULT_WORKING_SIZE, thresholdOffset = 0 } = options || {};

    const { gray, scale } = makeWorkingGray(image, workingSize);
    const threshold = ImageProc.otsuThreshold(gray) + thresholdOffset;

    // Dua polaritas: kertas lebih terang dari latar (umum) atau lebih gelap.
    const candidates = [true, false]
      .map((paperIsBrighter) => findPaperCandidate(gray, threshold, paperIsBrighter))
      .filter(Boolean);
    const best = candidates.reduce(
      (winner, candidate) => (!winner || candidate.fillRatio > winner.fillRatio ? candidate : winner),
      null);

    if (!best || best.fillRatio < MIN_FILL_RATIO) {
      return {
        ok: false,
        corners: fallbackCorners(image.width, image.height),
        reason: 'Dokumen tidak terpisah jelas dari latar (coba ubah sensitivitas atau geser titik manual).',
        threshold,
      };
    }

    const corners = Geometry.orderCorners(best.quad)
      .map((point) => toImageCoordinates(point, scale, image));
    return {
      ok: true,
      corners,
      fillRatio: best.fillRatio,
      threshold,
      paperIsBrighter: best.paperIsBrighter,
    };
  }

  return { detectDocument, fallbackCorners };
});
