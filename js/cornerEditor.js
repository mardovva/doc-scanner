/*
 * cornerEditor.js — kanvas foto dengan 4 titik sudut yang bisa digeser (mouse atau jari).
 *
 * Titik disimpan dalam koordinat FOTO ({ x, y } dalam piksel foto). Untuk digambar atau
 * disentuh, koordinatnya diubah dari/ke koordinat LAYAR:  layar = foto · scale + PADDING.
 */
(function (root) {
  'use strict';

  const HANDLE_RADIUS = 11;   // jari-jari lingkaran titik sudut (px layar)
  const HIT_RADIUS = 32;      // sentuhan dalam jarak ini menangkap titik terdekat
  const PADDING = HANDLE_RADIUS + 4;   // ruang di tepi kanvas agar titik di tepi foto tidak terpotong
  const ACCENT_COLOR = '#2b59c3';
  const QUAD_FILL_COLOR = 'rgba(43, 89, 195, .16)';

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  /**
   * @param canvas  elemen <canvas>; induknya (stage) menentukan ruang yang tersedia
   * @returns       { show(photo, corners), refit() }
   */
  function create(canvas) {
    const context = canvas.getContext('2d');
    const stage = canvas.parentElement;

    let photo = null;     // { source: gambar yang bisa digambar, width, height }
    let corners = [];     // 4 titik koordinat foto; DIUBAH LANGSUNG saat digeser
    let scale = 1;        // piksel layar per piksel foto
    let draggedIndex = -1;

    /* ---------- menggambar ---------- */

    /** Ukuran kanvas disesuaikan ke stage, tajam di layar beresolusi tinggi. */
    function fitCanvasToStage() {
      const availableWidth = stage.clientWidth - 2 * PADDING;
      const availableHeight = stage.clientHeight - 2 * PADDING;
      scale = Math.min(availableWidth / photo.width, availableHeight / photo.height);

      const cssWidth = Math.round(photo.width * scale) + 2 * PADDING;
      const cssHeight = Math.round(photo.height * scale) + 2 * PADDING;
      const pixelRatio = window.devicePixelRatio || 1;
      canvas.width = Math.round(cssWidth * pixelRatio);
      canvas.height = Math.round(cssHeight * pixelRatio);
      canvas.style.width = cssWidth + 'px';
      canvas.style.height = cssHeight + 'px';
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    }

    const toScreen = (point) => ({ x: point.x * scale + PADDING, y: point.y * scale + PADDING });

    function drawQuad(points) {
      context.beginPath();
      points.forEach((p, i) => (i === 0 ? context.moveTo(p.x, p.y) : context.lineTo(p.x, p.y)));
      context.closePath();
      context.fillStyle = QUAD_FILL_COLOR;
      context.fill();
      context.lineWidth = 2.5;
      context.lineJoin = 'round';
      context.strokeStyle = ACCENT_COLOR;
      context.stroke();
    }

    function drawHandle(point) {
      context.beginPath();
      context.arc(point.x, point.y, HANDLE_RADIUS, 0, Math.PI * 2);
      context.fillStyle = '#fff';
      context.fill();
      context.lineWidth = 3;
      context.strokeStyle = ACCENT_COLOR;
      context.stroke();
    }

    function draw() {
      fitCanvasToStage();
      context.drawImage(photo.source, PADDING, PADDING, photo.width * scale, photo.height * scale);
      const screenPoints = corners.map(toScreen);
      drawQuad(screenPoints);
      screenPoints.forEach(drawHandle);
    }

    /* ---------- menggeser titik ---------- */

    /** Posisi pointer pada kanvas dalam piksel layar. */
    function eventToScreenPoint(event) {
      const rect = canvas.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    }

    /** Indeks titik sudut terdekat dalam jangkauan sentuhan, atau -1. */
    function findHandleNear(screenPoint) {
      let nearest = -1;
      let nearestDistance = HIT_RADIUS;
      corners.forEach((corner, i) => {
        const handle = toScreen(corner);
        const distance = Math.hypot(handle.x - screenPoint.x, handle.y - screenPoint.y);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearest = i;
        }
      });
      return nearest;
    }

    function moveCorner(index, screenPoint) {
      corners[index].x = clamp((screenPoint.x - PADDING) / scale, 0, photo.width - 1);
      corners[index].y = clamp((screenPoint.y - PADDING) / scale, 0, photo.height - 1);
    }

    canvas.addEventListener('pointerdown', (event) => {
      if (!photo) return;
      draggedIndex = findHandleNear(eventToScreenPoint(event));
      if (draggedIndex < 0) return;
      canvas.setPointerCapture(event.pointerId);
      event.preventDefault();
    });

    canvas.addEventListener('pointermove', (event) => {
      if (draggedIndex < 0) return;
      moveCorner(draggedIndex, eventToScreenPoint(event));
      draw();
    });

    function endDrag() { draggedIndex = -1; }
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);

    /* ---------- antarmuka publik ---------- */

    /** Tampilkan foto beserta 4 sudutnya (layar harus sudah terlihat agar ukurannya terbaca). */
    function show(newPhoto, newCorners) {
      photo = newPhoto;
      corners = newCorners;
      draw();
    }

    /** Gambar ulang saat ukuran jendela berubah. */
    function refit() {
      if (photo) draw();
    }

    return { show, refit };
  }

  root.CornerEditor = { create };
})(window);
