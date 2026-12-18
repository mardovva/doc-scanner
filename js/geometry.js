/*
 * geometry.js — geometri 2D untuk titik dan poligon. Tidak ada kaitan dengan citra.
 *
 * Titik berbentuk { x, y }. Sumbu y menghadap ke BAWAH (seperti koordinat layar).
 *
 * Alat utama: hasil kali silang (determinan 2 × 2). Besarnya sama dengan dua kali
 * luas segitiga, dan tandanya menunjukkan arah belokan. Dengan itu kita membuat
 * convex hull, menghitung luas, dan memilih segi empat terbesar.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Geometry = factory();
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  /** Hull dengan titik lebih banyak dari ini disederhanakan dulu agar pencarian tetap cepat. */
  const MAX_HULL_POINTS_FOR_SEARCH = 240;

  const distance = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);

  /**
   * Hasil kali silang (a − origin) × (b − origin), yaitu determinan matriks 2 × 2
   * dengan kolom (a − origin) dan (b − origin).
   *   |hasil| / 2 = luas segitiga origin–a–b
   *   tanda       = arah belokan origin → a → b (0 berarti ketiganya segaris)
   */
  function cross(origin, a, b) {
    return (a.x - origin.x) * (b.y - origin.y) - (a.y - origin.y) * (b.x - origin.x);
  }

  const triangleArea = (a, b, c) => Math.abs(cross(a, b, c)) / 2;

  /** Luas poligon dengan rumus shoelace: ½ |Σ (xᵢ·yᵢ₊₁ − xᵢ₊₁·yᵢ)|. */
  function polygonArea(polygon) {
    let doubleArea = 0;
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i];
      const b = polygon[(i + 1) % polygon.length];
      doubleArea += a.x * b.y - b.x * a.y;
    }
    return Math.abs(doubleArea) / 2;
  }

  /**
   * Convex hull dengan algoritma monotone chain, O(n log n).
   * Urutkan titik, bangun rantai bawah lalu rantai atas, dan buang titik yang
   * membuat belokan ke arah yang salah (hasil kali silang ≤ 0).
   */
  function convexHull(points) {
    const sorted = points.slice().sort((p, q) => p.x - q.x || p.y - q.y);
    if (sorted.length < 3) return sorted;

    const buildChain = (orderedPoints) => {
      const chain = [];
      for (const point of orderedPoints) {
        while (chain.length >= 2 && cross(chain[chain.length - 2], chain[chain.length - 1], point) <= 0) {
          chain.pop();
        }
        chain.push(point);
      }
      chain.pop(); // titik terakhir sama dengan titik awal rantai berikutnya
      return chain;
    };

    const lower = buildChain(sorted);
    const upper = buildChain(sorted.slice().reverse());
    return lower.concat(upper);
  }

  /** Sederhanakan poligon: berulang kali buang titik yang kehilangan luas paling kecil. */
  function simplifyPolygon(polygon, targetCount) {
    const points = polygon.slice();
    while (points.length > targetCount) {
      const n = points.length;
      let weakestIndex = 0;
      let smallestArea = Infinity;
      for (let i = 0; i < n; i++) {
        const area = triangleArea(points[(i - 1 + n) % n], points[i], points[(i + 1) % n]);
        if (area < smallestArea) {
          smallestArea = area;
          weakestIndex = i;
        }
      }
      points.splice(weakestIndex, 1);
    }
    return points;
  }

  /**
   * Dari hull cembung, pilih 4 titik hull yang membentuk segi empat berluas TERBESAR (eksak).
   *
   * Tetapkan satu diagonal (a, c). Segi empat terbelah menjadi segitiga a-b-c dan a-c-d,
   * dan keduanya bisa dimaksimalkan sendiri-sendiri: b dipilih di satu sisi diagonal
   * dan d di sisi lainnya. Kompleksitas O(n³), cukup cepat untuk hull ratusan titik.
   */
  function largestInscribedQuad(hull) {
    const points = hull.length > MAX_HULL_POINTS_FOR_SEARCH
      ? simplifyPolygon(hull, MAX_HULL_POINTS_FOR_SEARCH)
      : hull;
    const n = points.length;
    if (n < 4) return null;

    let bestQuad = null;
    let bestDoubleArea = -1;
    for (let a = 0; a < n; a++) {
      for (let c = a + 2; c < n; c++) {
        const sideOne = farthestFromDiagonal(points, a, c, a + 1, c - 1);
        const sideTwo = farthestFromDiagonal(points, a, c, c + 1, n + a - 1);
        if (!sideOne || !sideTwo) continue;
        const doubleArea = sideOne.doubleArea + sideTwo.doubleArea;
        if (doubleArea > bestDoubleArea) {
          bestDoubleArea = doubleArea;
          bestQuad = [points[a], points[sideOne.index], points[c], points[sideTwo.index]];
        }
      }
    }
    return bestQuad;
  }

  /**
   * Di antara titik berindeks `from … to` (melingkar), cari yang paling jauh dari
   * diagonal a–c, yaitu yang membentuk segitiga terbesar bersama a dan c.
   */
  function farthestFromDiagonal(points, a, c, from, to) {
    const n = points.length;
    let best = null;
    for (let i = from; i <= to; i++) {
      const index = i % n;
      const doubleArea = Math.abs(cross(points[a], points[index], points[c]));
      if (!best || doubleArea > best.doubleArea) best = { index, doubleArea };
    }
    return best;
  }

  /** Segi empat cembung: semua belokan berarah sama dan tidak ada tiga titik segaris. */
  function isConvexQuad(quad) {
    let turnDirection = 0;
    for (let i = 0; i < 4; i++) {
      const turn = cross(quad[i], quad[(i + 1) % 4], quad[(i + 2) % 4]);
      if (turn === 0) return false;
      const direction = turn > 0 ? 1 : -1;
      if (turnDirection === 0) turnDirection = direction;
      else if (direction !== turnDirection) return false;
    }
    return true;
  }

  /**
   * Urutkan 4 sudut menjadi [kiri-atas, kanan-atas, kanan-bawah, kiri-bawah].
   * Urutkan berdasarkan sudut terhadap titik pusat (searah jarum jam di layar, karena
   * sumbu y ke bawah), lalu mulai dari titik dengan x + y terkecil (kiri-atas).
   */
  function orderCorners(quad) {
    const centerX = quad.reduce((sum, p) => sum + p.x, 0) / 4;
    const centerY = quad.reduce((sum, p) => sum + p.y, 0) / 4;
    const angleOf = (p) => Math.atan2(p.y - centerY, p.x - centerX);
    const clockwise = quad.slice().sort((p, q) => angleOf(p) - angleOf(q));

    let topLeft = 0;
    for (let i = 1; i < 4; i++) {
      if (clockwise[i].x + clockwise[i].y < clockwise[topLeft].x + clockwise[topLeft].y) topLeft = i;
    }
    return [0, 1, 2, 3].map((offset) => clockwise[(topLeft + offset) % 4]);
  }

  /** Sudut sebuah gambar berukuran width × height: kiri-atas, kanan-atas, kanan-bawah, kiri-bawah. */
  function rectangleCorners(width, height) {
    return [
      { x: 0, y: 0 },
      { x: width - 1, y: 0 },
      { x: width - 1, y: height - 1 },
      { x: 0, y: height - 1 },
    ];
  }

  return {
    distance, cross, polygonArea, convexHull, simplifyPolygon,
    largestInscribedQuad, isConvexQuad, orderCorners, rectangleCorners,
  };
});
