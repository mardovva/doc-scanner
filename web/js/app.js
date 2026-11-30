/*
 * app.js — penghubung antarmuka. Menyimpan state, menerima aksi pengguna (pilih foto,
 * geser titik, ganti filter, …) dan memanggil modul lain:
 *
 *   DocDetect  mendeteksi sudut        Warp / Filters  meluruskan dan memfilter foto
 *   SourceView kanvas foto + titik     MathPanel       detail matematika
 */
(function () {
  'use strict';

  const MAX_LOADED_SIDE = 2000;      // foto lebih besar diperkecil ke sisi terpanjang ini
  const PREVIEW_MAX_SIDE = 520;      // hasil pratinjau saat titik sedang digeser

  const $ = (id) => document.getElementById(id);
  const outputCanvas = $('outCanvas');

  const state = {
    image: null,        // RgbaImage foto asli
    bitmap: null,       // <canvas> luar layar berisi foto (untuk menggambar cepat)
    corners: null,      // 4 titik { x, y } koordinat foto
    sensitivity: 0,     // pergeseran ambang deteksi (slider)
    filter: 'color',    // 'color' | 'gray' | 'bw'
    sizeMode: 'auto',   // 'auto' | 'a4'
    rotations: 0,       // jumlah putaran 90° searah jarum jam (0–3)
    output: null,       // RgbaImage hasil terakhir (resolusi penuh)
  };

  const sourceView = SourceView.create($('srcCanvas'), {
    onDrag: scheduleRender,
    onDragEnd() {
      renderResult(false);
      setStatus('Sudut diubah manual.', '');
    },
  });

  /* ---------- status dan tampilan ---------- */

  function setStatus(message, kind) {
    const element = $('status');
    element.textContent = message || '';
    element.className = 'status' + (kind ? ' ' + kind : '');
  }

  function showWorkspace(visible) {
    $('workspace').hidden = !visible;
    $('math').hidden = !visible;
    $('empty').hidden = visible;
  }

  /* ---------- memuat foto ---------- */

  /** <img> → ImageData, diperkecil bila terlalu besar. */
  function imageToImageData(img) {
    const shrink = Math.min(1, MAX_LOADED_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.round(img.naturalWidth * shrink);
    const height = Math.round(img.naturalHeight * shrink);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(img, 0, 0, width, height);
    return context.getImageData(0, 0, width, height);
  }

  function loadFile(file) {
    if (!file || !/^image\//.test(file.type)) {
      showWorkspace(false);
      setStatus('File harus berupa gambar.', 'warn');
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      setImage(imageToImageData(img));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setStatus('Gambar tidak dapat dibuka.', 'warn');
    };
    img.src = url;
  }

  /** Terima foto baru ({ data, width, height }), lalu langsung deteksi sudutnya. */
  function setImage(rgba) {
    state.image = { data: rgba.data, width: rgba.width, height: rgba.height };
    state.bitmap = document.createElement('canvas');
    state.bitmap.width = rgba.width;
    state.bitmap.height = rgba.height;
    state.bitmap.getContext('2d').putImageData(new ImageData(rgba.data, rgba.width, rgba.height), 0, 0);
    state.rotations = 0;
    showWorkspace(true);
    runDetection();
  }

  /* ---------- deteksi dan hasil ---------- */

  function runDetection() {
    if (!state.image) return;
    const startTime = performance.now();
    const detection = DocDetect.detectDocument(state.image, { thresholdOffset: state.sensitivity });
    state.corners = detection.corners;

    if (detection.ok) {
      const elapsed = Math.round(performance.now() - startTime);
      setStatus(`4 sudut terdeteksi otomatis (${elapsed} ms). Geser titik bila kurang pas.`, 'ok');
    } else {
      setStatus(detection.reason, 'warn');
    }
    sourceView.show({ bitmap: state.bitmap, width: state.image.width, height: state.image.height }, state.corners);
    renderResult(false);
  }

  let pendingFrame = 0;
  /** Gabungkan banyak peristiwa geser menjadi satu pratinjau per frame animasi. */
  function scheduleRender() {
    if (pendingFrame) return;
    pendingFrame = requestAnimationFrame(() => {
      pendingFrame = 0;
      renderResult(true);
    });
  }

  function applyFilterAndRotation(image) {
    let result = image;
    if (state.filter === 'gray') result = Filters.grayscaleContrast(result);
    else if (state.filter === 'bw') result = Filters.blackAndWhite(result);
    for (let i = 0; i < state.rotations; i++) result = Filters.rotate90Clockwise(result);
    return result;
  }

  function drawOutput(image) {
    outputCanvas.width = image.width;
    outputCanvas.height = image.height;
    outputCanvas.getContext('2d').putImageData(new ImageData(image.data, image.width, image.height), 0, 0);
  }

  /** Ukuran hasil; saat pratinjau diperkecil agar menggeser titik tetap mulus. */
  function resultSize(isPreview) {
    const size = Warp.outputSize(state.corners, state.sizeMode);
    if (!isPreview) return size;
    const shrink = Math.min(1, PREVIEW_MAX_SIDE / Math.max(size.width, size.height));
    return {
      width: Math.max(2, Math.round(size.width * shrink)),
      height: Math.max(2, Math.round(size.height * shrink)),
    };
  }

  /** Luruskan foto dengan sudut saat ini lalu tampilkan. isPreview = resolusi rendah. */
  function renderResult(isPreview) {
    if (!state.image || !state.corners) return;
    if (!Geometry.isConvexQuad(state.corners)) {
      $('outInfo').textContent = 'Keempat titik harus membentuk segi empat cembung (jangan menyilang).';
      return;
    }

    const { width, height } = resultSize(isPreview);
    let warped;
    try {
      warped = Warp.warpPerspective(state.image, state.corners, width, height);
    } catch (error) {
      $('outInfo').textContent = 'Sistem persamaan singular: ' + error.message + ' (tiga titik tidak boleh segaris).';
      return;
    }

    const finalImage = applyFilterAndRotation(warped.image);
    drawOutput(finalImage);
    if (isPreview) return;

    state.output = finalImage;
    $('outInfo').textContent = `Ukuran hasil: ${finalImage.width} × ${finalImage.height} px`;
    MathPanel.render($('mathBody'), warped);
  }

  /* ---------- kontrol ---------- */

  function downloadResult() {
    if (!state.output) return;
    outputCanvas.toBlob((blob) => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'hasil-scan.png';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }, 'image/png');
  }

  function useSamplePhoto() {
    setStatus('Membuat foto contoh…', '');
    $('empty').textContent = 'Membuat foto contoh…';
    setTimeout(() => setImage(Sample.makeDemo().image), 20);   // beri waktu browser menampilkan teks
  }

  $('file').addEventListener('change', (event) => {
    loadFile(event.target.files[0]);
    event.target.value = '';
  });
  $('btnSample').addEventListener('click', useSamplePhoto);
  $('btnDetect').addEventListener('click', runDetection);

  let sensitivityTimer = 0;
  $('sens').addEventListener('input', (event) => {
    state.sensitivity = Number(event.target.value);
    clearTimeout(sensitivityTimer);
    sensitivityTimer = setTimeout(runDetection, 120);   // tunggu slider berhenti digeser
  });
  $('filter').addEventListener('change', (event) => { state.filter = event.target.value; renderResult(false); });
  $('sizeMode').addEventListener('change', (event) => { state.sizeMode = event.target.value; renderResult(false); });
  $('btnRotate').addEventListener('click', () => { state.rotations = (state.rotations + 1) % 4; renderResult(false); });
  $('btnDownload').addEventListener('click', downloadResult);

  // Seret dan lepas foto ke mana saja di halaman.
  let dragDepth = 0;
  window.addEventListener('dragenter', (event) => {
    event.preventDefault();
    dragDepth++;
    document.body.classList.add('dragover');
  });
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) document.body.classList.remove('dragover');
  });
  window.addEventListener('dragover', (event) => event.preventDefault());
  window.addEventListener('drop', (event) => {
    event.preventDefault();
    dragDepth = 0;
    document.body.classList.remove('dragover');
    if (event.dataTransfer && event.dataTransfer.files[0]) loadFile(event.dataTransfer.files[0]);
  });
  window.addEventListener('resize', () => sourceView.draw());

  // Untuk pengujian otomatis di browser.
  window.__scanner = { state, sourceView, runDetection, renderResult, setImage };
})();
