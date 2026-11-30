/*
 * sample.js — membuat "foto dokumen" sintetis untuk demo dan pengujian.
 *
 *   makePaper  lembar dokumen tegak (teks disimulasikan balok abu-abu) dengan penanda
 *              warna di 4 sudut agar orientasi hasil scan mudah dicek.
 *   makePhoto  "memotret" kertas dari sudut miring: kertas dipetakan ke segi empat
 *              `quad` dengan homografi yang sama dengan inti aplikasi (arah maju:
 *              kertas → foto), lalu ditambah latar kayu, pencahayaan, dan noise.
 *
 * Citra berbentuk RgbaImage { data, width, height }. Titik berbentuk { x, y }.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./linalg.js'), require('./homography.js'), require('./geometry.js'), require('./warp.js'));
  } else root.Sample = factory(root.LinAlg, root.Homography, root.Geometry, root.Warp);
})(typeof window !== 'undefined' ? window : this, function (LinAlg, Homography, Geometry, Warp) {
  'use strict';

  const PAPER_WIDTH = 620, PAPER_HEIGHT = 877;       // rasio mendekati kertas A4
  const PAPER_COLOR = [250, 248, 240];
  const INK_COLOR = [55, 55, 62];
  const DEMO_PHOTO_WIDTH = 960, DEMO_PHOTO_HEIGHT = 1280;   // seperti foto ponsel (portrait)
  const MARKER_COLORS = {                            // penanda sudut kertas
    topLeft: [210, 50, 50], topRight: [50, 160, 70],
    bottomRight: [50, 90, 210], bottomLeft: [240, 150, 30],
  };

  /** Generator angka acak berbenih (mulberry32): hasilnya sama di setiap pemanggilan. */
  function seededRandom(seed) {
    let state = seed >>> 0;
    return function nextRandom() {
      state = (state + 0x6D2B79F5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- kertas ---------- */

  function fillRect(image, left, top, right, bottom, color) {
    for (let y = Math.max(0, top); y < Math.min(image.height, bottom); y++) {
      for (let x = Math.max(0, left); x < Math.min(image.width, right); x++) {
        const p = (y * image.width + x) * 4;
        image.data[p] = color[0]; image.data[p + 1] = color[1]; image.data[p + 2] = color[2];
      }
    }
  }

  /** Baris-baris "teks" berupa balok tipis dengan panjang acak 72–100% lebar halaman. */
  function drawTextLines(image, firstY, count, lineSpacing, random) {
    const textWidth = image.width - 120;
    for (let i = 0; i < count; i++) {
      const y = firstY + i * lineSpacing;
      const lineWidth = Math.round(textWidth * (0.72 + 0.28 * random()));
      fillRect(image, 60, y, 60 + lineWidth, y + 8, INK_COLOR);
    }
  }

  /** Tabel 3 kolom × 4 baris dengan garis tebal 2 px. */
  function drawTable(image, left, top, right, bottom) {
    const rows = 4, columns = 3;
    fillRect(image, left, top, right, top + 2, INK_COLOR);
    fillRect(image, left, bottom, right, bottom + 2, INK_COLOR);
    fillRect(image, left, top, left + 2, bottom + 2, INK_COLOR);
    fillRect(image, right - 2, top, right, bottom + 2, INK_COLOR);
    for (let r = 1; r < rows; r++) {
      const y = top + Math.round(r * (bottom - top) / rows);
      fillRect(image, left, y, right, y + 2, INK_COLOR);
    }
    for (let c = 1; c < columns; c++) {
      const x = left + Math.round(c * (right - left) / columns);
      fillRect(image, x, top, x + 2, bottom, INK_COLOR);
    }
  }

  function drawCornerMarkers(image) {
    const margin = 18, size = 26;
    const { width, height } = image;
    fillRect(image, margin, margin, margin + size, margin + size, MARKER_COLORS.topLeft);
    fillRect(image, width - margin - size, margin, width - margin, margin + size, MARKER_COLORS.topRight);
    fillRect(image, width - margin - size, height - margin - size, width - margin, height - margin, MARKER_COLORS.bottomRight);
    fillRect(image, margin, height - margin - size, margin + size, height - margin, MARKER_COLORS.bottomLeft);
  }

  function makePaper(width, height) {
    const paperWidth = width || PAPER_WIDTH;
    const paperHeight = height || PAPER_HEIGHT;
    const paper = { data: new Uint8ClampedArray(paperWidth * paperHeight * 4), width: paperWidth, height: paperHeight };
    fillRect(paper, 0, 0, paperWidth, paperHeight, PAPER_COLOR);
    for (let p = 3; p < paper.data.length; p += 4) paper.data[p] = 255;

    const random = seededRandom(7);
    fillRect(paper, 60, 80, 380, 112, INK_COLOR);               // judul
    fillRect(paper, 60, 124, 260, 134, [110, 110, 118]);        // subjudul
    fillRect(paper, 50, 150, paperWidth - 50, 153, INK_COLOR);  // garis pemisah
    drawTextLines(paper, 180, 13, 22, random);                  // paragraf atas
    drawTable(paper, 60, 500, paperWidth - 60, 680);
    drawTextLines(paper, 715, 6, 22, random);                   // paragraf bawah
    drawCornerMarkers(paper);
    return paper;
  }

  /* ---------- foto ---------- */

  /** Warna latar bermotif seperti meja kayu. */
  function woodColor(x, y) {
    const grain = 14 * Math.sin(y * 0.09 + Math.sin(x * 0.01) * 3) + 6 * Math.sin(x * 0.03);
    return [104 + grain, 76 + grain * 0.8, 52 + grain * 0.6];
  }

  /** Pencahayaan tidak rata (lebih gelap ke kanan-bawah) dan noise sensor kamera. */
  function addLightingAndNoise(photo, random) {
    const { data, width, height } = photo;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const light = 0.84 + 0.16 * (1 - 0.6 * x / width - 0.2 * y / height);
        const noise = (random() - 0.5) * 8;
        const p = (y * width + x) * 4;
        for (let channel = 0; channel < 3; channel++) data[p + channel] = data[p + channel] * light + noise;
      }
    }
  }

  /** quad = 4 sudut kertas di foto: kiri-atas, kanan-atas, kanan-bawah, kiri-bawah. */
  function makePhoto(paper, quad, photoWidth, photoHeight, seed) {
    const paperToPhoto = Homography.compute(Geometry.rectangleCorners(paper.width, paper.height), quad);
    const photoToPaper = LinAlg.inverse(paperToPhoto);
    const photo = Warp.remap(paper, photoToPaper, photoWidth, photoHeight, woodColor);
    addLightingAndNoise(photo, seededRandom(seed || 1));
    return photo;
  }

  const defaultQuad = () => [
    { x: 180, y: 170 }, { x: 790, y: 140 }, { x: 850, y: 1100 }, { x: 120, y: 1070 },
  ];

  /** Foto contoh siap pakai: { paper, quad (sudut sebenarnya), image }. */
  function makeDemo() {
    const paper = makePaper();
    const quad = defaultQuad();
    return { paper, quad, image: makePhoto(paper, quad, DEMO_PHOTO_WIDTH, DEMO_PHOTO_HEIGHT, 3) };
  }

  return { makePaper, makePhoto, defaultQuad, makeDemo, seededRandom };
});
