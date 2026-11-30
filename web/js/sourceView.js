/*
 * sourceView.js — kanvas "Foto asli": menggambar foto, segi empat sudut, dan 4 titik
 * sudut yang bisa digeser dengan mouse atau jari (Pointer Events).
 *
 * Titik sudut disimpan dalam koordinat FOTO ({ x, y } dalam piksel foto). Saat digambar
 * atau disentuh, koordinatnya diubah dari/ke koordinat LAYAR dengan faktor `scale`.
 */
(function (root) {
  'use strict';

  const HANDLE_RADIUS = 9;              // jari-jari lingkaran titik sudut (px layar)
  const HANDLE_RADIUS_ACTIVE = 11;      // saat disorot atau digeser
  const HIT_RADIUS = 28;                // sentuhan dalam jarak ini menangkap titik terdekat
  const STAGE_PADDING = 16;             // padding kiri + kanan area kanvas (lihat CSS .stage)
  const MIN_STAGE_WIDTH = 200;
  const MIN_MAX_HEIGHT = 320;
  const MAX_HEIGHT_FRACTION = 0.74;     // tinggi kanvas maksimal 74% tinggi jendela
  const ACCENT_COLOR = '#2b59c3';
  const QUAD_FILL_COLOR = 'rgba(43, 89, 195, .16)';

  /**
   * @param canvas     elemen <canvas>
   * @param callbacks  { onDrag(), onDragEnd() } dipanggil saat titik sedang / selesai digeser
   * @returns          { show(photo, corners), draw() }
   */
  function create(canvas, callbacks) {
    const context = canvas.getContext('2d');
    let photo = null;        // { bitmap: <canvas berisi foto>, width, height }
    let corners = [];        // 4 titik { x, y } koordinat foto; DIUBAH LANGSUNG saat digeser
    let scale = 1;           // piksel layar per piksel foto
    let displayWidth = 0, displayHeight = 0;
    let draggedIndex = -1;
    let hoveredIndex = -1;

    /* ---------- menggambar ---------- */

    /** Atur ukuran kanvas agar foto muat di area yang tersedia, tajam di layar beresolusi tinggi. */
    function fitCanvasToStage() {
      const availableWidth = Math.max(MIN_STAGE_WIDTH, canvas.parentElement.clientWidth - STAGE_PADDING);
      const availableHeight = Math.max(MIN_MAX_HEIGHT, window.innerHeight * MAX_HEIGHT_FRACTION);
      scale = Math.min(availableWidth / photo.width, availableHeight / photo.height);
      displayWidth = Math.round(photo.width * scale);
      displayHeight = Math.round(photo.height * scale);

      const pixelRatio = window.devicePixelRatio || 1;
      const bufferWidth = Math.round(displayWidth * pixelRatio);
      const bufferHeight = Math.round(displayHeight * pixelRatio);
      if (canvas.width !== bufferWidth || canvas.height !== bufferHeight) {
        canvas.width = bufferWidth;
        canvas.height = bufferHeight;
      }
      canvas.style.width = displayWidth + 'px';
      canvas.style.height = displayHeight + 'px';
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    }

    const toDisplay = (point) => ({ x: point.x * scale, y: point.y * scale });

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

    function drawHandle(point, number, isActive) {
      context.beginPath();
      context.arc(point.x, point.y, isActive ? HANDLE_RADIUS_ACTIVE : HANDLE_RADIUS, 0, Math.PI * 2);
      context.fillStyle = '#fff';
      context.fill();
      context.lineWidth = 3;
      context.strokeStyle = ACCENT_COLOR;
      context.stroke();
      context.fillStyle = ACCENT_COLOR;
      context.fillText(String(number), point.x, point.y + 0.5);
    }

    function draw() {
      if (!photo) return;
      fitCanvasToStage();
      context.drawImage(photo.bitmap, 0, 0, displayWidth, displayHeight);

      const displayPoints = corners.map(toDisplay);
      drawQuad(displayPoints);
      context.font = '600 11px system-ui, sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      displayPoints.forEach((point, i) => drawHandle(point, i + 1, i === draggedIndex || i === hoveredIndex));
    }

    /* ---------- menggeser titik ---------- */

    /** Posisi pointer pada kanvas dalam piksel layar (memperhitungkan skala CSS). */
    function eventToDisplayPoint(event) {
      const rect = canvas.getBoundingClientRect();
      return {
        x: (event.clientX - rect.left) * (displayWidth / rect.width),
        y: (event.clientY - rect.top) * (displayHeight / rect.height),
      };
    }

    /** Indeks titik sudut terdekat dalam jangkauan sentuhan, atau -1. */
    function findHandleNear(displayPoint) {
      let nearest = -1;
      let nearestDistance = HIT_RADIUS;
      corners.forEach((corner, i) => {
        const d = Math.hypot(corner.x * scale - displayPoint.x, corner.y * scale - displayPoint.y);
        if (d < nearestDistance) {
          nearestDistance = d;
          nearest = i;
        }
      });
      return nearest;
    }

    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

    function moveCornerTo(index, displayPoint) {
      corners[index].x = clamp(displayPoint.x / scale, 0, photo.width - 1);
      corners[index].y = clamp(displayPoint.y / scale, 0, photo.height - 1);
    }

    canvas.addEventListener('pointerdown', (event) => {
      if (!photo) return;
      const index = findHandleNear(eventToDisplayPoint(event));
      if (index < 0) return;
      draggedIndex = index;
      canvas.setPointerCapture(event.pointerId);
      event.preventDefault();
    });

    canvas.addEventListener('pointermove', (event) => {
      if (!photo) return;
      const point = eventToDisplayPoint(event);
      if (draggedIndex >= 0) {
        moveCornerTo(draggedIndex, point);
        draw();
        callbacks.onDrag();
        return;
      }
      const index = findHandleNear(point);
      if (index !== hoveredIndex) {
        hoveredIndex = index;
        canvas.style.cursor = index >= 0 ? 'grab' : 'default';
        draw();
      }
    });

    function endDrag() {
      if (draggedIndex < 0) return;
      draggedIndex = -1;
      draw();
      callbacks.onDragEnd();
    }
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);

    /* ---------- antarmuka publik ---------- */

    /** Tampilkan foto beserta 4 sudutnya. Array `newCorners` akan diubah langsung saat titik digeser. */
    function show(newPhoto, newCorners) {
      photo = newPhoto;
      corners = newCorners;
      draw();
    }

    return { show, draw };
  }

  root.SourceView = { create };
})(window);
