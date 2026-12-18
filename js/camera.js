/*
 * camera.js — pratinjau kamera dengan deteksi sudut kertas secara langsung.
 *
 * Selama kamera menyala, satu frame diambil tiap beberapa ratus milidetik, diperkecil,
 * lalu dicari 4 sudut kertasnya dengan DocDetect (algoritma yang sama dengan untuk foto).
 * Hasilnya digambar sebagai segi empat di atas video. Saat tombol ambil foto ditekan,
 * frame beresolusi penuh dikembalikan untuk diatur sudutnya.
 */
(function (root) {
  'use strict';

  const LIVE_DETECT_SIZE = 320;       // sisi terpanjang frame untuk deteksi langsung (px): kecil = cepat
  const LIVE_DETECT_PAUSE_MS = 120;   // jeda antar deteksi
  const OVERLAY_COLOR = '#35d07f';
  const OVERLAY_FILL = 'rgba(53, 208, 127, .22)';
  const VIDEO_CONSTRAINTS = {
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    audio: false,
  };

  /** Pesan galat yang bisa dibaca pengguna. */
  function describeError(error) {
    if (error.name === 'NotAllowedError') return 'Izin kamera ditolak. Izinkan akses kamera di pengaturan browser.';
    if (error.name === 'NotFoundError') return 'Kamera tidak ditemukan.';
    return 'Kamera tidak bisa dibuka.';
  }

  /**
   * @param elements  { area, stage, video, overlay, status }  elemen HTML pembentuk layar kamera
   * @returns         { start(), stop(), capture(maxSide), fit() }
   */
  function create(elements) {
    const { area, stage, video, overlay, status } = elements;
    const overlayContext = overlay.getContext('2d');
    const frameCanvas = document.createElement('canvas');   // tempat menyalin frame video

    let stream = null;
    let running = false;

    /* ---------- tampilan ---------- */

    /** Stage dibuat seukuran video (contain) agar titik di overlay tepat di atas gambar. */
    function fit() {
      if (!video.videoWidth) return;
      const scale = Math.min(area.clientWidth / video.videoWidth, area.clientHeight / video.videoHeight);
      stage.style.width = Math.round(video.videoWidth * scale) + 'px';
      stage.style.height = Math.round(video.videoHeight * scale) + 'px';
      overlay.width = stage.clientWidth;
      overlay.height = stage.clientHeight;
    }

    /** `corners` dalam koordinat frame berukuran frameWidth × frameHeight; null = hapus gambar. */
    function drawOverlay(corners, frameWidth) {
      overlayContext.clearRect(0, 0, overlay.width, overlay.height);
      if (!corners) return;
      const scale = overlay.width / frameWidth;
      overlayContext.beginPath();
      corners.forEach((p, i) => (i === 0 ? overlayContext.moveTo(p.x * scale, p.y * scale) : overlayContext.lineTo(p.x * scale, p.y * scale)));
      overlayContext.closePath();
      overlayContext.fillStyle = OVERLAY_FILL;
      overlayContext.fill();
      overlayContext.lineWidth = 3;
      overlayContext.lineJoin = 'round';
      overlayContext.strokeStyle = OVERLAY_COLOR;
      overlayContext.stroke();
    }

    /* ---------- frame dan deteksi ---------- */

    /** Salin frame video saat ini ke RgbaImage, diperkecil bila sisi terpanjangnya melebihi maxSide. */
    function grabFrame(maxSide) {
      const shrink = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
      frameCanvas.width = Math.round(video.videoWidth * shrink);
      frameCanvas.height = Math.round(video.videoHeight * shrink);
      const context = frameCanvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(video, 0, 0, frameCanvas.width, frameCanvas.height);
      return context.getImageData(0, 0, frameCanvas.width, frameCanvas.height);
    }

    function detectLoop() {
      if (!running) return;
      const frame = grabFrame(LIVE_DETECT_SIZE);
      const detection = DocDetect.detectDocument(frame, { workingSize: LIVE_DETECT_SIZE });
      drawOverlay(detection.ok ? detection.corners : null, frame.width);
      status.textContent = detection.ok ? 'Dokumen terdeteksi. Ambil foto.' : 'Arahkan kamera ke dokumen.';
      setTimeout(detectLoop, LIVE_DETECT_PAUSE_MS);
    }

    /* ---------- antarmuka publik ---------- */

    /** Nyalakan kamera. Melempar Error berpesan bahasa Indonesia bila gagal. */
    async function start() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Kamera butuh koneksi aman (https atau localhost).');
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia(VIDEO_CONSTRAINTS);
        video.srcObject = stream;
        await video.play();
      } catch (error) {
        throw new Error(describeError(error));
      }
      fit();
      running = true;
      detectLoop();
    }

    function stop() {
      running = false;
      if (stream) stream.getTracks().forEach((track) => track.stop());
      stream = null;
      video.srcObject = null;
      drawOverlay(null);
    }

    /** Foto beresolusi penuh (sisi terpanjang dibatasi maxSide) sebagai RgbaImage. */
    function capture(maxSide) {
      return grabFrame(maxSide);
    }

    return { start, stop, capture, fit };
  }

  root.Camera = { create };
})(window);
