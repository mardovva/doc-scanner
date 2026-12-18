/*
 * app.js — penghubung antarmuka. Mengatur perpindahan antar layar:
 *
 *   home ─ file ───────────────┐
 *     └─ camera ─ ambil foto ──┴─▶ edit (atur sudut) ─ OK ─▶ result ─ Simpan ─▶ unduh PNG
 *
 * Semua perhitungan ada di modul lain: DocDetect (deteksi sudut), Warp (meluruskan),
 * MathPanel (detail matematika). File ini hanya memanggil mereka.
 */
(function () {
  'use strict';

  const MAX_PHOTO_SIDE = 2000;           // foto lebih besar diperkecil ke sisi terpanjang ini
  const OUTPUT_FILE_NAME = 'hasil-scan.png';
  const SCREEN_NAMES = ['home', 'camera', 'edit', 'result'];

  const $ = (id) => document.getElementById(id);

  const state = {
    photo: null,     // RgbaImage { data, width, height } yang sedang diatur sudutnya
    corners: null,   // 4 titik { x, y } koordinat foto
  };

  const editor = CornerEditor.create($('editCanvas'));
  const camera = Camera.create({
    area: $('cameraArea'),
    stage: $('cameraStage'),
    video: $('video'),
    overlay: $('overlay'),
    status: $('cameraStatus'),
  });

  /* ---------- layar ---------- */

  function showScreen(name) {
    SCREEN_NAMES.forEach((screen) => { $('screen-' + screen).hidden = screen !== name; });
  }

  function setHint(message, isWarning) {
    const hint = $('editHint');
    hint.textContent = message;
    hint.className = 'status' + (isWarning ? ' warn' : '');
  }

  /* ---------- dari file ---------- */

  /** <img> → ImageData, diperkecil bila terlalu besar. */
  function imageToImageData(img) {
    const shrink = Math.min(1, MAX_PHOTO_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * shrink);
    canvas.height = Math.round(img.naturalHeight * shrink);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(img, 0, 0, canvas.width, canvas.height);
    return context.getImageData(0, 0, canvas.width, canvas.height);
  }

  function loadFile(file) {
    if (!file || !file.type.startsWith('image/')) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      openEditor(imageToImageData(img));
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  }

  /* ---------- dari kamera ---------- */

  async function openCamera() {
    showScreen('camera');
    $('cameraStatus').textContent = 'Membuka kamera…';
    try {
      await camera.start();
      $('btnShutter').disabled = false;
    } catch (error) {
      $('cameraStatus').textContent = error.message;
    }
  }

  function closeCamera() {
    camera.stop();
    $('btnShutter').disabled = true;
  }

  function takePhoto() {
    const photo = camera.capture(MAX_PHOTO_SIDE);
    closeCamera();
    openEditor(photo);
  }

  /* ---------- atur sudut ---------- */

  /** Deteksi sudut otomatis, lalu tampilkan editornya. */
  function openEditor(photo) {
    const detection = DocDetect.detectDocument(photo);
    state.photo = photo;
    state.corners = detection.corners;

    showScreen('edit');   // layar harus terlihat dulu agar editor bisa mengukur ruangnya
    editor.show(toDrawable(photo), state.corners);
    if (detection.ok) setHint('Sudut terdeteksi otomatis. Geser titik bila kurang pas.', false);
    else setHint('Dokumen tidak terdeteksi. Geser keempat titik ke sudut dokumen.', true);
  }

  /** RgbaImage → <canvas> agar bisa digambar ke kanvas lain. */
  function toDrawable(image) {
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext('2d').putImageData(new ImageData(image.data, image.width, image.height), 0, 0);
    return { source: canvas, width: image.width, height: image.height };
  }

  /* ---------- hasil ---------- */

  /** Luruskan foto lalu tampilkan hasil dan detail matematikanya. */
  function confirmCorners() {
    if (!Geometry.isConvexQuad(state.corners)) {
      setHint('Keempat titik harus membentuk segi empat (sisinya tidak boleh menyilang).', true);
      return;
    }

    // Titik bisa tertukar setelah digeser, jadi urutkan lagi: kiri-atas, kanan-atas, kanan-bawah, kiri-bawah.
    const corners = Geometry.orderCorners(state.corners);
    const { width, height } = Warp.outputSize(corners);
    let result;
    try {
      result = Warp.warpPerspective(state.photo, corners, width, height);
    } catch (error) {
      setHint('Tiga titik tidak boleh segaris.', true);
      return;
    }

    const canvas = $('resultCanvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').putImageData(new ImageData(result.image.data, width, height), 0, 0);
    MathPanel.render($('mathBody'), result);

    showScreen('result');
    window.scrollTo(0, 0);
  }

  /** Unduh hasil sebagai PNG. */
  function save() {
    $('resultCanvas').toBlob((blob) => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = OUTPUT_FILE_NAME;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }, 'image/png');
  }

  /* ---------- tombol ---------- */

  $('fileInput').addEventListener('change', (event) => {
    loadFile(event.target.files[0]);
    event.target.value = '';   // pilih file yang sama dua kali tetap memicu change
  });
  $('btnCamera').addEventListener('click', openCamera);
  $('btnCameraBack').addEventListener('click', () => { closeCamera(); showScreen('home'); });
  $('btnShutter').addEventListener('click', takePhoto);
  $('btnEditCancel').addEventListener('click', () => showScreen('home'));
  $('btnConfirm').addEventListener('click', confirmCorners);
  $('btnSave').addEventListener('click', save);
  $('btnAgain').addEventListener('click', () => showScreen('home'));

  window.addEventListener('resize', () => { editor.refit(); camera.fit(); });
})();
