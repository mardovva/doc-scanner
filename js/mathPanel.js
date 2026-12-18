/*
 * mathPanel.js — panel "Detail matematika": langkah-langkah di balik hasil scan
 * (4 pasang titik → sistem A·h = b → matriks H dan H⁻¹ → verifikasi).
 * Penjelasan lengkapnya ada di docs/aljabar-linier.md.
 */
(function (root) {
  'use strict';

  const CORNER_NAMES = ['kiri-atas', 'kanan-atas', 'kanan-bawah', 'kiri-bawah'];
  const SYSTEM_COLUMNS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7', 'h8', 'b'];
  const EXPONENT_ABOVE = 1e5;    // angka di atas ini ditulis dalam notasi eksponen
  const EXPONENT_BELOW = 1e-3;   // angka di bawah ini juga
  const NEGLIGIBLE = 1e-9;       // angka sekecil ini adalah sisa pembulatan komputer, ditulis 0

  /** Angka ringkas: 3 desimal, atau notasi eksponen untuk angka sangat besar / kecil. */
  function formatNumber(value) {
    const magnitude = Math.abs(value);
    if (magnitude < NEGLIGIBLE) return '0';
    if (magnitude >= EXPONENT_ABOVE || magnitude < EXPONENT_BELOW) return value.toExponential(2);
    return String(Math.round(value * 1000) / 1000);
  }

  const formatPoint = (p) => `(${formatNumber(p.x)}, ${formatNumber(p.y)})`;

  function matrixHtml(matrix) {
    const rows = matrix
      .map((row) => '<tr>' + row.map((value) => `<td>${formatNumber(value)}</td>`).join('') + '</tr>')
      .join('');
    return `<table class="matrix">${rows}</table>`;
  }

  function pointPairsHtml(src, dst) {
    const rows = src
      .map((from, i) => `<tr><th>${CORNER_NAMES[i]}</th><td>${formatPoint(from)}</td><td>${formatPoint(dst[i])}</td></tr>`)
      .join('');
    return `<table class="data"><tr><th>Sudut</th><th>Di foto (x, y)</th><th>Di hasil (u, v)</th></tr>${rows}</table>`;
  }

  /** Sistem A·h = b ditampilkan sebagai satu tabel [A | b]. */
  function systemHtml(A, b) {
    const header = '<tr><th></th>' + SYSTEM_COLUMNS.map((name) => `<th>${name}</th>`).join('') + '</tr>';
    const rows = A
      .map((row, i) => {
        const cells = row.concat([b[i]]).map((value) => `<td>${formatNumber(value)}</td>`).join('');
        return `<tr><th>persamaan ${i + 1}</th>${cells}</tr>`;
      })
      .join('');
    return `<table class="data">${header}${rows}</table>`;
  }

  /** Jarak terbesar antara H·(sudut foto) dan sudut tujuannya; seharusnya ≈ 0. */
  function maxReprojectionError({ H, src, dst }) {
    return Math.max(...src.map((from, i) => {
      const mapped = Homography.apply(H, from);
      return Math.hypot(mapped.x - dst[i].x, mapped.y - dst[i].y);
    }));
  }

  /**
   * @param container  elemen tujuan
   * @param result     hasil Warp.warpPerspective: { H, Hinv, src, dst }
   */
  function render(container, result) {
    const { H, Hinv, src, dst } = result;
    const { A, b } = Homography.buildSystem(src, dst);

    container.innerHTML = `
      <div>
        <h3>1. Empat pasang titik</h3>
        <p>Setiap sudut dokumen di foto harus jatuh di sudut persegi panjang hasil.</p>
        <div class="table-scroll">${pointPairsHtml(src, dst)}</div>
      </div>
      <div>
        <h3>2. Sistem persamaan linier A·h = b (8 × 8)</h3>
        <p>Tiap pasang titik memberi dua persamaan:</p>
        <p>h1·x + h2·y + h3 − h7·x·u − h8·y·u = u<br>h4·x + h5·y + h6 − h7·x·v − h8·y·v = v</p>
        <div class="table-scroll">${systemHtml(A, b)}</div>
        <p>det(A) = ${LinAlg.determinant(A).toExponential(3)}. Karena tidak nol, solusi h tunggal.
           Diselesaikan dengan eliminasi Gauss.</p>
      </div>
      <div class="row">
        <div>
          <h3>3. Matriks homografi H</h3>
          ${matrixHtml(H)}
          <p>[x′, y′, w]ᵀ = H · [x, y, 1]ᵀ, titik hasil = (x′/w, y′/w)</p>
        </div>
        <div>
          <h3>4. Invers H⁻¹ (Gauss-Jordan)</h3>
          ${matrixHtml(Hinv)}
          <p>Dipakai untuk mencari piksel foto asal dari tiap piksel hasil.</p>
        </div>
      </div>
      <div class="row">
        <div>
          <h3>5. Verifikasi</h3>
          <p>Galat terbesar H pada keempat sudut: ${maxReprojectionError(result).toExponential(2)} px</p>
        </div>
        <div>
          <h3>H · H⁻¹</h3>
          ${matrixHtml(LinAlg.matMul(H, Hinv))}
          <p>Harus matriks identitas.</p>
        </div>
      </div>`;
  }

  root.MathPanel = { render };
})(window);
