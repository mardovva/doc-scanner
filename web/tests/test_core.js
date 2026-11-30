/*
 * Tes otomatis untuk inti aplikasi (tanpa browser dan tanpa library).
 * Jalankan dari folder project:
 *     node web/tests/test_core.js
 */
const assert = require('assert');
const LinAlg = require('../js/linalg.js');
const Homography = require('../js/homography.js');
const Geometry = require('../js/geometry.js');
const ImageProc = require('../js/imageproc.js');
const DocDetect = require('../js/detect.js');
const Warp = require('../js/warp.js');
const Filters = require('../js/filters.js');
const Sample = require('../js/sample.js');

/* ---------- alat bantu ---------- */

let passed = 0;
function test(name, body) {
  const startTime = Date.now();
  body();
  passed++;
  console.log(`OK  ${name}  (${Date.now() - startTime} ms)`);
}

const isClose = (a, b, tolerance = 1e-6) => Math.abs(a - b) < tolerance;
const point = (x, y) => ({ x, y });
const pointsFrom = (pairs) => pairs.map(([x, y]) => point(x, y));

/** Korelasi Pearson antara kecerahan dua citra berukuran sama (1 = identik). */
function correlation(imageA, imageB) {
  const a = ImageProc.toGray(imageA).data;
  const b = ImageProc.toGray(imageB).data;
  const meanA = a.reduce((sum, v) => sum + v, 0) / a.length;
  const meanB = b.reduce((sum, v) => sum + v, 0) / b.length;
  let covariance = 0, varianceA = 0, varianceB = 0;
  for (let i = 0; i < a.length; i++) {
    covariance += (a[i] - meanA) * (b[i] - meanB);
    varianceA += (a[i] - meanA) ** 2;
    varianceB += (b[i] - meanB) ** 2;
  }
  return covariance / Math.sqrt(varianceA * varianceB);
}

/** Jarak terdekat dari `corner` ke salah satu titik sebenarnya, beserta indeks titik itu. */
function nearestTruePoint(corner, truePoints) {
  let best = { index: -1, distance: Infinity };
  truePoints.forEach((truth, index) => {
    const distance = Geometry.distance(corner, truth);
    if (distance < best.distance) best = { index, distance };
  });
  return best;
}

/* ---------- aljabar linier ---------- */

test('gaussSolve: SPL 3x3', () => {
  const x = LinAlg.gaussSolve([[1, 1, 1], [0, 2, 5], [2, 5, -1]], [6, -4, 27]);
  [5, 3, -2].forEach((expected, i) => assert(isClose(x[i], expected), `x[${i}] = ${x[i]}`));
});

test('determinan, invers, dan matriks singular', () => {
  assert(isClose(LinAlg.determinant([[2, 0], [0, 3]]), 6));
  assert(isClose(LinAlg.determinant([[1, 2], [2, 4]]), 0));

  const A = [[4, 7], [2, 6]];
  const product = LinAlg.matMul(A, LinAlg.inverse(A));
  assert(isClose(product[0][0], 1) && isClose(product[1][1], 1));
  assert(isClose(product[0][1], 0) && isClose(product[1][0], 0));

  assert.throws(() => LinAlg.gaussSolve([[1, 2], [2, 4]], [1, 2]));
  assert.throws(() => LinAlg.inverse([[1, 2], [2, 4]]));
});

test('homografi: 4 titik terpetakan tepat (sama dengan tes Python)', () => {
  const src = pointsFrom([[50, 80], [350, 40], [380, 300], [20, 280]]);
  const dst = pointsFrom([[0, 0], [400, 0], [400, 300], [0, 300]]);
  const H = Homography.compute(src, dst);
  src.forEach((from, i) => {
    const mapped = Homography.apply(H, from);
    assert(isClose(mapped.x, dst[i].x, 1e-4) && isClose(mapped.y, dst[i].y, 1e-4), `${from.x},${from.y} -> ${mapped.x},${mapped.y}`);
  });
  const center = Homography.apply(H, point(200, 170));   // titik tengah harus ada di dalam persegi panjang tujuan
  assert(center.x > 0 && center.x < 400 && center.y > 0 && center.y < 300);
});

test('homografi: 3 titik segaris -> singular', () => {
  const src = pointsFrom([[0, 0], [1, 1], [2, 2], [5, 0]]);
  const dst = pointsFrom([[0, 0], [1, 0], [1, 1], [0, 1]]);
  assert.throws(() => Homography.compute(src, dst));
});

/* ---------- geometri dan pengolahan citra ---------- */

test('geometri: convex hull, luas, segi empat terbesar, urutan sudut', () => {
  const grid = pointsFrom([[0, 0], [4, 0], [4, 3], [0, 3], [2, 1], [1, 2], [3, 1]]);   // 4 sudut + 3 titik di dalam
  const hull = Geometry.convexHull(grid);
  assert.strictEqual(hull.length, 4);
  assert(isClose(Geometry.polygonArea(hull), 12));

  const quad = Geometry.largestInscribedQuad(hull);
  assert(isClose(Geometry.polygonArea(quad), 12));
  assert(Geometry.isConvexQuad(quad));

  // Urutan masukan diacak; hasilnya harus kiri-atas, kanan-atas, kanan-bawah, kiri-bawah.
  const ordered = Geometry.orderCorners(pointsFrom([[4, 3], [0, 0], [0, 3], [4, 0]]));
  assert.deepStrictEqual(ordered, pointsFrom([[0, 0], [4, 0], [4, 3], [0, 3]]));

  const bowTie = pointsFrom([[0, 0], [4, 3], [4, 0], [0, 3]]);   // sisi menyilang
  assert.strictEqual(Geometry.isConvexQuad(bowTie), false);
});

test('pengolahan citra: Otsu, isi lubang, komponen terbesar', () => {
  // Gambar 20x10: separuh kiri gelap (30), separuh kanan terang (220).
  const gray = { data: new Float32Array(200), width: 20, height: 10 };
  for (let y = 0; y < 10; y++) for (let x = 0; x < 20; x++) gray.data[y * 20 + x] = x < 10 ? 30 : 220;
  const threshold = ImageProc.otsuThreshold(gray);
  assert(threshold >= 30 && threshold < 220, `ambang Otsu ${threshold}`);

  // Persegi 6x6 dengan lubang 2x2 di tengah, dan satu piksel terpisah.
  const mask = { data: new Uint8Array(15 * 15), width: 15, height: 15 };
  for (let y = 3; y < 9; y++) for (let x = 3; x < 9; x++) mask.data[y * 15 + x] = 1;
  for (let y = 5; y < 7; y++) for (let x = 5; x < 7; x++) mask.data[y * 15 + x] = 0;   // lubang
  mask.data[13 * 15 + 13] = 1;                                                          // noise terpisah

  const filled = ImageProc.fillHoles(mask);
  assert.strictEqual(filled.data[5 * 15 + 5], 1, 'lubang harus terisi');
  assert.strictEqual(filled.data[0], 0, 'latar di luar tetap kosong');

  const largest = ImageProc.largestComponent(filled);
  assert.strictEqual(largest.area, 36);
  assert.strictEqual(largest.mask.data[13 * 15 + 13], 0, 'noise terpisah tidak ikut');
});

/* ---------- deteksi otomatis ---------- */

const demo = Sample.makeDemo();

test('deteksi otomatis: foto contoh (sudut sebenarnya diketahui)', () => {
  const detection = DocDetect.detectDocument(demo.image);
  assert(detection.ok, detection.reason);
  detection.corners.forEach((corner, i) => {
    const error = Geometry.distance(corner, demo.quad[i]);
    assert(error < 8, `sudut ${i}: galat ${error.toFixed(2)} px`);
  });
});

test('deteksi otomatis: dokumen berputar ~45 derajat', () => {
  const quad = pointsFrom([[640, 70], [1160, 470], [690, 900], [110, 520]]);
  const photo = Sample.makePhoto(demo.paper, quad, 1280, 960, 5);
  const detection = DocDetect.detectDocument(photo);
  assert(detection.ok, detection.reason);
  assert.strictEqual(detection.corners.length, 4);

  const matched = new Set();
  detection.corners.forEach((corner) => {
    const { index, distance } = nearestTruePoint(corner, quad);
    assert(distance < 8, `galat ${distance.toFixed(2)} px`);
    matched.add(index);
  });
  assert.strictEqual(matched.size, 4, 'tiap sudut sebenarnya harus terdeteksi tepat satu kali');
});

test('deteksi otomatis: 25 posisi, rotasi, dan perspektif acak (galat < 10 px)', () => {
  const random = Sample.seededRandom(42);
  const photoWidth = 960, photoHeight = 1280;
  let worstError = 0;

  for (let trial = 0; trial < 25; trial++) {
    const centerX = photoWidth / 2 + (random() - 0.5) * 80;
    const centerY = photoHeight / 2 + (random() - 0.5) * 80;
    const angle = (random() - 0.5) * 1.2;
    const halfWidth = 300 + random() * 120, halfHeight = 420 + random() * 120;
    const jitter = () => (random() - 0.5) * 90;
    const quad = [[-halfWidth, -halfHeight], [halfWidth, -halfHeight], [halfWidth, halfHeight], [-halfWidth, halfHeight]]
      .map(([x, y]) => point(
        centerX + x * Math.cos(angle) - y * Math.sin(angle) + jitter(),
        centerY + x * Math.sin(angle) + y * Math.cos(angle) + jitter()));

    const isInsidePhoto = quad.every((p) => p.x >= 5 && p.x <= photoWidth - 5 && p.y >= 5 && p.y <= photoHeight - 5);
    if (!isInsidePhoto) { trial--; continue; }   // ulangi dengan posisi lain

    const detection = DocDetect.detectDocument(Sample.makePhoto(demo.paper, quad, photoWidth, photoHeight, trial + 1));
    assert(detection.ok, `kasus ${trial}: ${detection.reason}`);

    const matched = new Set();
    detection.corners.forEach((corner) => {
      const { index, distance } = nearestTruePoint(corner, quad);
      matched.add(index);
      worstError = Math.max(worstError, distance);
      assert(distance < 10, `kasus ${trial}: galat ${distance.toFixed(1)} px`);
    });
    assert.strictEqual(matched.size, 4, `kasus ${trial}: sudut ganda`);
  }
  console.log(`    galat sudut terburuk: ${worstError.toFixed(1)} px`);
});

test('deteksi otomatis: gambar polos -> gagal, ada sudut cadangan', () => {
  const plain = { data: new Uint8ClampedArray(300 * 200 * 4).fill(128), width: 300, height: 200 };
  const detection = DocDetect.detectDocument(plain);
  assert.strictEqual(detection.ok, false);
  assert.strictEqual(detection.corners.length, 4);
});

/* ---------- warping dan filter ---------- */

test('warp: kertas terekonstruksi dari sudut sebenarnya (korelasi tinggi)', () => {
  const { paper, quad, image } = demo;
  const warped = Warp.warpPerspective(image, quad, paper.width, paper.height);
  const corr = correlation(warped.image, paper);
  assert(corr > 0.95, `korelasi ${corr.toFixed(4)}`);

  quad.forEach((corner, i) => {   // H memetakan sudut foto tepat ke sudut tujuan
    const mapped = Homography.apply(warped.H, corner);
    assert(isClose(mapped.x, warped.dst[i].x) && isClose(mapped.y, warped.dst[i].y));
  });
  const identity = LinAlg.matMul(warped.H, warped.Hinv);   // H · H⁻¹ = I
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) assert(isClose(identity[i][j], i === j ? 1 : 0, 1e-9));
});

test('warp: ukuran hasil otomatis dan rasio A4', () => {
  const corners = pointsFrom([[0, 0], [300, 0], [300, 400], [0, 400]]);
  assert.deepStrictEqual(Warp.outputSize(corners, 'auto'), { width: 300, height: 400 });

  const a4 = Warp.outputSize(corners, 'a4');                       // sisi panjang tetap 400
  assert.strictEqual(a4.height, 400);
  assert(isClose(a4.height / a4.width, Math.SQRT2, 0.01));
});

test('end-to-end: deteksi otomatis -> warp -> orientasi benar', () => {
  const detection = DocDetect.detectDocument(demo.image);
  const { width, height } = Warp.outputSize(detection.corners, 'auto');
  const warped = Warp.warpPerspective(demo.image, detection.corners, width, height);

  const colorAt = (fractionX, fractionY) => {
    const x = Math.round(fractionX * (width - 1)), y = Math.round(fractionY * (height - 1));
    const p = (y * width + x) * 4;
    return [warped.image.data[p], warped.image.data[p + 1], warped.image.data[p + 2]];
  };
  const marginX = 31 / 620, marginY = 31 / 877;   // pusat penanda sudut pada kertas asli
  const topLeft = colorAt(marginX, marginY), topRight = colorAt(1 - marginX, marginY);
  const bottomRight = colorAt(1 - marginX, 1 - marginY), bottomLeft = colorAt(marginX, 1 - marginY);
  assert(topLeft[0] > 150 && topLeft[1] < 120 && topLeft[2] < 120, `kiri-atas harus merah: ${topLeft}`);
  assert(topRight[1] > 110 && topRight[0] < 110, `kanan-atas harus hijau: ${topRight}`);
  assert(bottomRight[2] > 150 && bottomRight[0] < 110, `kanan-bawah harus biru: ${bottomRight}`);
  assert(bottomLeft[0] > 170 && bottomLeft[2] < 90, `kiri-bawah harus oranye: ${bottomLeft}`);
  assert(Math.abs(width / height - 620 / 877) < 0.08, `rasio ${width}x${height}`);
});

test('filter: hitam-putih biner dan rotate90 benar', () => {
  const flat = { data: new Uint8ClampedArray(40 * 30 * 4).fill(200), width: 40, height: 30 };
  const bw = Filters.blackAndWhite(flat);
  for (let i = 0; i < bw.data.length; i += 4) assert(bw.data[i] === 0 || bw.data[i] === 255);

  // [[1,2,3],[4,5,6]] diputar 90° searah jarum jam -> [[4,1],[5,2],[6,3]]
  const values = [1, 2, 3, 4, 5, 6];
  const image = { data: Uint8ClampedArray.from(values.flatMap((v) => [v, 0, 0, 255])), width: 3, height: 2 };
  const rotated = Filters.rotate90Clockwise(image);
  assert.strictEqual(rotated.width, 2);
  assert.strictEqual(rotated.height, 3);
  assert.deepStrictEqual(Array.from({ length: 6 }, (_, i) => rotated.data[i * 4]), [4, 1, 5, 2, 6, 3]);
});

console.log(`\nSemua ${passed} tes lulus.`);
