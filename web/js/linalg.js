/*
 * linalg.js — aljabar linier dasar, ditulis sendiri (tanpa library).
 *
 *   gaussSolve   menyelesaikan sistem persamaan linier  A·x = b
 *   determinant  determinan matriks persegi
 *   inverse      invers matriks persegi (Gauss-Jordan)
 *   matMul       perkalian matriks      matVec  perkalian matriks-vektor
 *
 * Matriks = array of array (baris demi baris). Tidak ada fungsi di sini yang
 * mengubah matriks masukan.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LinAlg = factory();
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  /** Pivot yang nilai mutlaknya lebih kecil dari ini dianggap nol: matriks singular. */
  const SINGULAR_EPSILON = 1e-12;

  const isNearZero = (value) => Math.abs(value) < SINGULAR_EPSILON;

  /** Salinan matriks (berisi Number) supaya matriks milik pemanggil tidak berubah. */
  const copyMatrix = (A) => A.map((row) => row.map(Number));

  function swapRows(M, i, j) {
    const temp = M[i];
    M[i] = M[j];
    M[j] = temp;
  }

  /**
   * Partial pivoting: dari baris `col` ke bawah, pilih baris yang elemen kolom `col`-nya
   * paling besar (nilai mutlak). Pivot besar menghindari pembagian dengan bilangan nol
   * atau sangat kecil, sehingga hasil hitungan lebih stabil.
   */
  function findPivotRow(M, col) {
    let pivotRow = col;
    for (let row = col + 1; row < M.length; row++) {
      if (Math.abs(M[row][col]) > Math.abs(M[pivotRow][col])) pivotRow = row;
    }
    return pivotRow;
  }

  /**
   * Operasi baris elementer:  baris_r ← baris_r − faktor · baris_pivot
   * untuk setiap baris di bawah pivot, sehingga kolom `col` di bawah pivot menjadi 0.
   * `lastColumn` adalah indeks kolom terakhir yang ikut diproses.
   */
  function eliminateBelow(M, col, lastColumn) {
    for (let row = col + 1; row < M.length; row++) {
      const factor = M[row][col] / M[col][col];
      for (let c = col; c <= lastColumn; c++) M[row][c] -= factor * M[col][c];
    }
  }

  /** Substitusi mundur pada matriks augmented [U | c] yang sudah berbentuk segitiga atas. */
  function backSubstitute(M) {
    const n = M.length;
    const x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let knownSum = 0;
      for (let j = i + 1; j < n; j++) knownSum += M[i][j] * x[j];
      x[i] = (M[i][n] - knownSum) / M[i][i];
    }
    return x;
  }

  /**
   * Selesaikan A·x = b (A berukuran n × n) dengan eliminasi Gauss + partial pivoting.
   * Melempar Error bila A singular (tidak ada solusi tunggal).
   */
  function gaussSolve(A, b) {
    const n = A.length;
    const augmented = copyMatrix(A).map((row, i) => row.concat([Number(b[i])])); // [A | b]

    for (let col = 0; col < n; col++) {
      const pivotRow = findPivotRow(augmented, col);
      if (isNearZero(augmented[pivotRow][col])) {
        throw new Error('Matriks singular: SPL tidak punya solusi tunggal');
      }
      swapRows(augmented, col, pivotRow);
      eliminateBelow(augmented, col, n);
    }
    return backSubstitute(augmented);
  }

  /**
   * Determinan lewat eliminasi: setelah matriks menjadi segitiga atas, determinannya
   * adalah hasil kali diagonal. Setiap pertukaran baris membalik tanda determinan.
   */
  function determinant(A) {
    const n = A.length;
    const M = copyMatrix(A);
    let det = 1;
    for (let col = 0; col < n; col++) {
      const pivotRow = findPivotRow(M, col);
      if (isNearZero(M[pivotRow][col])) return 0;
      if (pivotRow !== col) {
        swapRows(M, col, pivotRow);
        det = -det;
      }
      det *= M[col][col];
      eliminateBelow(M, col, n - 1);
    }
    return det;
  }

  /** Baris ke-`index` dari matriks identitas berukuran n × n. */
  const identityRow = (n, index) => Array.from({ length: n }, (_, j) => (j === index ? 1 : 0));

  /** Bagi seluruh elemen sebuah baris dengan `divisor` (membuat pivot menjadi 1). */
  function divideRow(row, divisor) {
    for (let c = 0; c < row.length; c++) row[c] /= divisor;
  }

  /** Jadikan kolom `col` bernilai 0 pada semua baris selain baris pivot. */
  function eliminateOtherRows(M, col) {
    for (let row = 0; row < M.length; row++) {
      if (row === col) continue;
      const factor = M[row][col];
      if (factor === 0) continue;
      for (let c = 0; c < M[row].length; c++) M[row][c] -= factor * M[col][c];
    }
  }

  /**
   * Invers matriks n × n dengan Gauss-Jordan: ubah [A | I] menjadi [I | A⁻¹]
   * lewat operasi baris. Melempar Error bila A singular.
   */
  function inverse(A) {
    const n = A.length;
    const augmented = copyMatrix(A).map((row, i) => row.concat(identityRow(n, i))); // [A | I]

    for (let col = 0; col < n; col++) {
      const pivotRow = findPivotRow(augmented, col);
      if (isNearZero(augmented[pivotRow][col])) {
        throw new Error('Matriks singular: tidak punya invers');
      }
      swapRows(augmented, col, pivotRow);
      divideRow(augmented[col], augmented[col][col]);
      eliminateOtherRows(augmented, col);
    }
    return augmented.map((row) => row.slice(n));
  }

  /** Perkalian matriks A (m × p) dengan B (p × n) menghasilkan C (m × n). */
  function matMul(A, B) {
    const m = A.length, p = B.length, n = B[0].length;
    const C = Array.from({ length: m }, () => new Array(n).fill(0));
    for (let i = 0; i < m; i++) {
      for (let k = 0; k < p; k++) {
        for (let j = 0; j < n; j++) C[i][j] += A[i][k] * B[k][j];
      }
    }
    return C;
  }

  /** Perkalian matriks A dengan vektor v. */
  function matVec(A, v) {
    return A.map((row) => row.reduce((sum, a, j) => sum + a * v[j], 0));
  }

  return { gaussSolve, determinant, inverse, matMul, matVec };
});
