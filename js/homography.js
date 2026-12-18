/*
 * homography.js — transformasi proyektif (homografi) dari 4 pasang titik.
 *
 * Homografi dinyatakan matriks H berukuran 3 × 3 yang bekerja pada koordinat homogen:
 *
 *     [x']   [h1 h2 h3] [x]
 *     [y'] = [h4 h5 h6] [y]        titik hasil = (x'/w, y'/w)
 *     [w ]   [h7 h8 1 ] [1]
 *
 * H dan k·H memetakan titik yang sama, jadi h9 boleh dipatok = 1 dan tersisa 8
 * bilangan tak diketahui (h1 … h8). Satu pasang titik (x, y) → (u, v) memberi
 * dua persamaan LINIER terhadap h1 … h8:
 *
 *     h1·x + h2·y + h3 − h7·x·u − h8·y·u = u
 *     h4·x + h5·y + h6 − h7·x·v − h8·y·v = v
 *
 * Empat pasang titik → 8 persamaan → sistem 8 × 8  A·h = b, diselesaikan dengan
 * eliminasi Gauss (linalg.js).
 *
 * Titik berbentuk { x, y }.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./linalg.js'));
  else root.Homography = factory(root.LinAlg);
})(typeof window !== 'undefined' ? window : this, function (LinAlg) {
  'use strict';

  const POINT_COUNT = 4;

  /** Susun A (8 × 8) dan b (8) dari empat titik asal `src` dan empat titik tujuan `dst`. */
  function buildSystem(src, dst) {
    if (src.length !== POINT_COUNT || dst.length !== POINT_COUNT) {
      throw new Error('Dibutuhkan tepat 4 pasang titik');
    }
    const A = [];
    const b = [];
    src.forEach((from, i) => {
      const to = dst[i];
      A.push([from.x, from.y, 1, 0, 0, 0, -from.x * to.x, -from.y * to.x]);
      b.push(to.x);
      A.push([0, 0, 0, from.x, from.y, 1, -from.x * to.y, -from.y * to.y]);
      b.push(to.y);
    });
    return { A, b };
  }

  /**
   * Hitung matriks H (3 × 3) yang memetakan `src` ke `dst`.
   * Melempar Error bila ada tiga titik yang segaris (A singular).
   */
  function compute(src, dst) {
    const { A, b } = buildSystem(src, dst);
    const h = LinAlg.gaussSolve(A, b);
    return [
      [h[0], h[1], h[2]],
      [h[3], h[4], h[5]],
      [h[6], h[7], 1],
    ];
  }

  /** Petakan satu titik dengan H lewat koordinat homogen, lalu bagi dengan w. */
  function apply(H, point) {
    const [xPrime, yPrime, w] = LinAlg.matVec(H, [point.x, point.y, 1]);
    return { x: xPrime / w, y: yPrime / w };
  }

  return { buildSystem, compute, apply };
});
