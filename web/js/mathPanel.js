/*
 * mathPanel.js — panel "Detail matematika": menampilkan langkah-langkah di balik hasil scan
 * (4 pasang titik → sistem A·h = b → matriks H dan H⁻¹ → verifikasi).
 */
(function (root) {
  'use strict';

  const CORNER_NAMES = ['kiri-atas', 'kanan-atas', 'kanan-bawah', 'kiri-bawah'];
  const SYSTEM_COLUMNS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7', 'h8', 'b'];
  const EXPONENT_ABOVE = 1e5;    // di atas ini ditulis dalam notasi eksponen
  const EXPONENT_BELOW = 1e-3;   // di bawah ini juga

  /** Angka ringkas: 3 desimal, atau notasi eksponen untuk angka sangat besar / kecil. */
  function formatNumber(value) {
    if (value === 0) return '0';
    const magnitude = Math.abs(value);
    if (magnitude >= EXPONENT_ABOVE || magnitude < EXPONENT_BELOW) return value.toExponential(2);
    return String(Math.round(value * 1000) / 1000);
  }

  const formatPoint = (p) => `(${formatNumber(p.x)}, ${formatNumber(p.y)})`;

  /** Matriks dengan kurung siku di kiri dan kanan. */
  function matrixHtml(matrix) {
    const rows = matrix
      .map((row) => '<tr>' + row.map((value) => `<td>${formatNumber(value)}</td>`).join('') + '</tr>')
      .join('');
    return `<table class="mat">${rows}</table>`;
  }

  function pointPairsHtml(src, dst) {
    const rows = src
      .map((from, i) =>
        `<tr><th>${i + 1} · ${CORNER_NAMES[i]}</th><td>${formatPoint(from)}</td><td>${formatPoint(dst[i])}</td></tr>`)
      .join('');
    return `<table class="data"><tr><th>Sudut</th><th>Di foto (x, y)</th><th>Tujuan (u, v)</th></tr>${rows}</table>`;
  }

  /** Sistem A·h = b ditampilkan sebagai satu tabel [A | b]. */
  function systemHtml(A, b) {
    const header = '<tr><th></th>' + SYSTEM_COLUMNS.map((name) => `<th>${name}</th>`).join('') + '</tr>';
    const rows = A
      .map((row, i) => {
        const cells = row.concat([b[i]]).map((value) => `<td>${formatNumber(value)}</td>`).join('');
        return `<tr><th>pers. ${i + 1}</th>${cells}</tr>`;
      })
      .join('');
    return `<table class="data">${header}${rows}</table>`;
  }

  /** Galat terbesar saat H memetakan 4 sudut foto ke sudut tujuan (seharusnya ≈ 0). */
  function maxReprojectionError(result) {
    return Math.max(...result.src.map((from, i) => {
      const mapped = Homography.apply(result.H, from);
      return Math.hypot(mapped.x - result.dst[i].x, mapped.y - result.dst[i].y);
    }));
  }

  /**
   * @param container  elemen tujuan
   * @param result     hasil Warp.warpPerspective: { H, Hinv, src, dst }
   */
  function render(container, result) {
    const { A, b } = Homography.buildSystem(result.src, result.dst);
    const det = LinAlg.determinant(A);
    const error = maxReprojectionError(result);

    container.innerHTML = `
      <div>
        <h3>1 · Empat pasang titik</h3>
        <p>Tiap sudut dokumen di foto (x, y) harus dipetakan ke sudut persegi panjang hasil (u, v).</p>
        <div class="scroll">${pointPairsHtml(result.src, result.dst)}</div>
      </div>
      <div>
        <h3>2 · Sistem persamaan linier 8 × 8 &nbsp; A·h = b</h3>
        <p>Tiap pasang titik memberi 2 persamaan: h1·x + h2·y + h3 − h7·x·u − h8·y·u = u &nbsp;dan&nbsp; h4·x + h5·y + h6 − h7·x·v − h8·y·v = v. Diselesaikan dengan eliminasi Gauss (partial pivoting).</p>
        <div class="scroll">${systemHtml(A, b)}</div>
        <p>det(A) = ${det.toExponential(3)} ≠ 0, jadi solusi h tunggal (tidak ada tiga titik segaris).</p>
      </div>
      <div class="row">
        <div><h3>3 · Matriks homografi H</h3>${matrixHtml(result.H)}<p>[x′, y′, w]ᵀ = H·[x, y, 1]ᵀ, titik hasil = (x′/w, y′/w)</p></div>
        <div><h3>4 · Invers H⁻¹ (Gauss-Jordan)</h3>${matrixHtml(result.Hinv)}<p>Dipakai untuk inverse mapping: piksel hasil → piksel foto.</p></div>
      </div>
      <div>
        <h3>5 · Verifikasi</h3>
        <p>Galat terbesar saat H memetakan 4 sudut foto ke sudut tujuan: ${error.toExponential(2)} px (≈ 0, artinya SPL terselesaikan dengan benar).</p>
      </div>`;
  }

  root.MathPanel = { render };
})(window);
