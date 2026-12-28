(() => {
  'use strict';

  if (window.pdfjsLib) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.mjs';
  }

  // ---------- Utilities ----------
  const $ = (id) => document.getElementById(id);
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const formatKb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
  function sanitizeName(s, fallback = 'file') {
    const clean = (s || '').trim().replace(/\.[^/.]+$/, '');
    return clean || fallback;
  }
  const hasRiskyChars = (name) => /[^a-zA-Z0-9._-]/.test(name);

  function enhanceNumberInput(input, extraClass = '') {
    if (!input || input.dataset.enhanced) return input;
    input.dataset.enhanced = '1';
    const allowDecimal = input.getAttribute('step') === 'any';
    const minAttr = input.getAttribute('min');
    const maxAttr = input.getAttribute('max');
    const getMin = () => (minAttr !== null && minAttr !== '' ? Number(minAttr) : -Infinity);
    const getMax = () => (maxAttr !== null && maxAttr !== '' ? Number(maxAttr) : Infinity);

    input.type = 'text';
    input.inputMode = allowDecimal ? 'decimal' : 'numeric';
    input.autocomplete = 'off';

    let selectOnMouseUp = false;
    input.addEventListener('mousedown', () => {
      selectOnMouseUp = document.activeElement !== input;
    });
    input.addEventListener('focus', () => {
      input.select();
    });
    input.addEventListener('mouseup', (e) => {
      if (selectOnMouseUp) {
        e.preventDefault();
        selectOnMouseUp = false;
      }
    });

    const stepValue = (delta) => {
      const cur = parseFloat(input.value);
      const base = Number.isFinite(cur) ? cur : (Number.isFinite(getMin()) && getMin() > 0 ? getMin() : 0);
      const next = clamp(Math.round((base + delta) * 1000) / 1000, getMin(), getMax());
      input.value = String(next);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };

    input.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const navKeys = ['Backspace', 'Delete', 'Tab', 'Enter', 'Escape', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
      if (navKeys.includes(e.key)) return;
      if (e.key === 'ArrowUp') { e.preventDefault(); stepValue(1); return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); stepValue(-1); return; }
      if (/^[0-9]$/.test(e.key)) return;
      if (allowDecimal && e.key === '.') {
        const hasSelection = input.selectionStart !== input.selectionEnd;
        if (!input.value.includes('.') || hasSelection) return;
      }
      e.preventDefault();
    });

    input.addEventListener('input', () => {
      const raw = input.value;
      let clean;
      if (allowDecimal) {
        clean = raw.replace(/[^0-9.]/g, '');
        const parts = clean.split('.');
        if (parts.length > 2) clean = `${parts[0]}.${parts.slice(1).join('')}`;
      } else {
        clean = raw.replace(/\D+/g, '');
      }
      if (clean !== raw) input.value = clean;
    });

    const wrap = document.createElement('div');
    wrap.className = `num-wrap${extraClass ? ` ${extraClass}` : ''}`;
    if (input.parentNode) {
      input.parentNode.insertBefore(wrap, input);
    }
    wrap.appendChild(input);

    const arrows = document.createElement('div');
    arrows.className = 'num-arrows';
    const up = document.createElement('button');
    up.type = 'button';
    up.className = 'num-step';
    up.tabIndex = -1;
    up.textContent = '▲';
    up.title = 'Increase';
    up.addEventListener('click', () => stepValue(1));

    const down = document.createElement('button');
    down.type = 'button';
    down.className = 'num-step';
    down.tabIndex = -1;
    down.textContent = '▼';
    down.title = 'Decrease';
    down.addEventListener('click', () => stepValue(-1));

    arrows.append(up, down);
    wrap.appendChild(arrows);
    return wrap;
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function unitToPx(val, unit, dpi) {
    const n = Number(val) || 0;
    if (n <= 0) return 1;
    if (unit === 'px') return Math.round(n);
    if (unit === 'in') return Math.round(n * dpi);
    if (unit === 'cm') return Math.round((n / 2.54) * dpi);
    if (unit === 'mm') return Math.round((n / 25.4) * dpi);
    return Math.round(n);
  }

  async function decodeImageFile(file) {
    let blob = file;
    const isHeic = /\.(heic|heif)$/i.test(file.name) || /image\/(heic|heif)/i.test(file.type);
    if (isHeic && window.heic2any) {
      const converted = await window.heic2any({ blob: file, toType: 'image/png' });
      blob = Array.isArray(converted) ? converted[0] : converted;
    }
    let bitmap;
    if ('createImageBitmap' in window) {
      try {
        bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      } catch {
        bitmap = await createImageBitmap(blob);
      }
    } else {
      bitmap = await new Promise((resolve, reject) => {
        const img = new Image();
        const url = URL.createObjectURL(blob);
        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
        img.src = url;
      });
    }
    const c = document.createElement('canvas');
    c.width = bitmap.width;
    c.height = bitmap.height;
    c.getContext('2d').drawImage(bitmap, 0, 0);
    if (bitmap.close) bitmap.close();
    return c;
  }

  function rotateCanvas(srcCanvas, deg) {
    const norm = ((deg % 360) + 360) % 360;
    if (norm === 0) return srcCanvas;
    const out = document.createElement('canvas');
    const swap = norm === 90 || norm === 270;
    out.width = swap ? srcCanvas.height : srcCanvas.width;
    out.height = swap ? srcCanvas.width : srcCanvas.height;
    const ctx = out.getContext('2d');
    ctx.translate(out.width / 2, out.height / 2);
    ctx.rotate((norm * Math.PI) / 180);
    ctx.drawImage(srcCanvas, -srcCanvas.width / 2, -srcCanvas.height / 2);
    return out;
  }

  // ---------- DPI Header Injection & JPEG Padding ----------
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function injectPngDpi(u8, dpi) {
    if (u8.length < 33 || u8[0] !== 0x89 || u8[1] !== 0x50) return u8;
    const ppu = Math.round(dpi / 0.0254);
    const chunk = new Uint8Array(21);
    const dv = new DataView(chunk.buffer);
    dv.setUint32(0, 9);
    chunk[4] = 0x70; chunk[5] = 0x48; chunk[6] = 0x59; chunk[7] = 0x73; // pHYs
    dv.setUint32(8, ppu);
    dv.setUint32(12, ppu);
    chunk[16] = 1; // meters
    dv.setUint32(17, crc32(chunk.subarray(4, 17)));
    const out = new Uint8Array(u8.length + chunk.length);
    out.set(u8.subarray(0, 33), 0);
    out.set(chunk, 33);
    out.set(u8.subarray(33), 33 + chunk.length);
    return out;
  }

  function injectJpegDpi(u8, dpi) {
    if (u8.length < 20 || u8[0] !== 0xff || u8[1] !== 0xd8) return u8;
    if (u8[2] === 0xff && u8[3] === 0xe0 && u8[6] === 0x4a && u8[7] === 0x46) {
      const copy = new Uint8Array(u8);
      copy[13] = 1; // DPI
      copy[14] = (dpi >> 8) & 0xff;
      copy[15] = dpi & 0xff;
      copy[16] = (dpi >> 8) & 0xff;
      copy[17] = dpi & 0xff;
      return copy;
    }
    const app0 = new Uint8Array([
      0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01,
      0x01, (dpi >> 8) & 0xff, dpi & 0xff, (dpi >> 8) & 0xff, dpi & 0xff, 0x00, 0x00
    ]);
    const out = new Uint8Array(u8.length + app0.length);
    out.set(u8.subarray(0, 2), 0);
    out.set(app0, 2);
    out.set(u8.subarray(2), 2 + app0.length);
    return out;
  }

  function padJpegToMinBytes(u8, minBytes) {
    if (u8.length >= minBytes || u8.length < 4) return u8;
    let remaining = minBytes - u8.length;
    const segments = [];
    while (remaining > 0) {
      const payloadLen = Math.min(65530, Math.max(1, remaining - 4));
      const seg = new Uint8Array(4 + payloadLen);
      seg[0] = 0xff;
      seg[1] = 0xfe; // COM marker
      const totalLen = payloadLen + 2;
      seg[2] = (totalLen >> 8) & 0xff;
      seg[3] = totalLen & 0xff;
      seg.fill(0x20, 4);
      segments.push(seg);
      remaining -= seg.length;
    }
    const extraLen = segments.reduce((a, s) => a + s.length, 0);
    const out = new Uint8Array(u8.length + extraLen);
    out.set(u8.subarray(0, 2), 0);
    let offset = 2;
    for (const seg of segments) {
      out.set(seg, offset);
      offset += seg.length;
    }
    out.set(u8.subarray(2), offset);
    return out;
  }

  function canvasToBlob(canvas, mime, quality) {
    return new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
  }

  async function encodeCanvasWithTarget(canvas, fmt, dpi, minKb, maxKb) {
    const mime = fmt === 'png' ? 'image/png' : fmt === 'webp' ? 'image/webp' : 'image/jpeg';
    const minBytes = minKb > 0 ? minKb * 1024 : 0;
    const maxBytes = maxKb > 0 ? maxKb * 1024 : 0;

    async function encodeAt(q) {
      const raw = await canvasToBlob(canvas, mime, mime === 'image/png' ? undefined : q);
      let u8 = new Uint8Array(await raw.arrayBuffer());
      if (mime === 'image/png') u8 = injectPngDpi(u8, dpi);
      else if (mime === 'image/jpeg') u8 = injectJpegDpi(u8, dpi);
      return u8;
    }

    let best = await encodeAt(0.95);
    if (maxBytes > 0 && best.length > maxBytes && mime !== 'image/png') {
      let lo = 0.10, hi = 0.94, candidate = await encodeAt(lo);
      best = candidate;
      for (let i = 0; i < 8; i++) {
        const mid = (lo + hi) / 2;
        const probe = await encodeAt(mid);
        if (probe.length <= maxBytes) {
          best = probe;
          lo = mid;
        } else {
          hi = mid;
        }
      }
    }

    if (minBytes > 0 && best.length < minBytes && mime === 'image/jpeg') {
      const high = await encodeAt(0.99);
      best = (maxBytes === 0 || high.length <= maxBytes) ? high : best;
      if (best.length < minBytes && (maxBytes === 0 || minBytes <= maxBytes)) {
        best = padJpegToMinBytes(best, minBytes);
      }
    }

    return new Blob([best], { type: mime });
  }

  // ---------- Password Modal Helper ----------
  function askPdfPassword(filename, isRetry) {
    return new Promise((resolve) => {
      const modal = $('pwdModal');
      const input = $('pwdInput');
      const err = $('pwdError');
      $('pwdModalFile').textContent = `Enter password to unlock "${filename}" locally:`;
      err.hidden = !isRetry;
      input.value = '';
      modal.hidden = false;
      input.focus();

      const cleanup = (val) => {
        modal.hidden = true;
        $('pwdSubmitBtn').onclick = null;
        $('pwdCancelBtn').onclick = null;
        input.onkeydown = null;
        resolve(val);
      };

      $('pwdSubmitBtn').onclick = () => cleanup(input.value);
      $('pwdCancelBtn').onclick = () => cleanup(null);
      input.onkeydown = (e) => {
        if (e.key === 'Enter') cleanup(input.value);
        if (e.key === 'Escape') cleanup(null);
      };
    });
  }

  async function openPdfWithPassword(uint8Array, filename) {
    let password;
    let retry = false;
    while (true) {
      try {
        const task = window.pdfjsLib.getDocument({ data: uint8Array.slice(), password, isEvalSupported: false });
        const doc = await task.promise;
        return { doc, password };
      } catch (e) {
        if (e && e.name === 'PasswordException') {
          password = await askPdfPassword(filename, retry);
          if (password === null) return null;
          retry = true;
        } else {
          throw e;
        }
      }
    }
  }

  // ---------- Theme & Tabs ----------
  const themeBtn = $('themeToggleBtn');
  themeBtn.addEventListener('click', () => {
    const isLight = document.body.classList.toggle('light');
    $('themeIconSun').style.display = isLight ? 'none' : 'block';
    $('themeIconMoon').style.display = isLight ? 'block' : 'none';
    themeBtn.title = isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode';
  });

  let activeTab = 'image';
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      activeTab = btn.dataset.tab;
      $(`tab-${activeTab}`).classList.add('active');
      if (activeTab === 'image') drawCropStage();
    });
  });

  function wireDropzone(el, onFiles) {
    el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('dragover'); });
    el.addEventListener('dragleave', () => el.classList.remove('dragover'));
    el.addEventListener('drop', (e) => {
      e.preventDefault();
      el.classList.remove('dragover');
      if (e.dataTransfer.files && e.dataTransfer.files.length) onFiles(Array.from(e.dataTransfer.files));
    });
  }

  function routeDroppedFiles(files) {
    if (!files || !files.length) return;
    if (activeTab === 'image') loadImageIntoPrep(files[0]);
    else if (activeTab === 'pdf-build') addFilesToPdfQueue(files);
    else if (activeTab === 'pdf-img') loadPdfForExtract(files[0]);
  }

  const workspaceOverlays = Array.from(document.querySelectorAll('.workspace-drop-overlay'));
  const setWorkspaceOverlays = (show) => workspaceOverlays.forEach((o) => { o.hidden = !show; });
  let windowDragDepth = 0;

  window.addEventListener('dragenter', (e) => {
    if (e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) {
      e.preventDefault();
      windowDragDepth++;
      setWorkspaceOverlays(true);
    }
  });
  window.addEventListener('dragover', (e) => {
    if (e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) {
      e.preventDefault();
    }
  });
  window.addEventListener('dragleave', () => {
    windowDragDepth = Math.max(0, windowDragDepth - 1);
    if (windowDragDepth === 0) setWorkspaceOverlays(false);
  });
  window.addEventListener('drop', (e) => {
    if (!e.dataTransfer || !Array.from(e.dataTransfer.types).includes('Files')) return;
    const targetDropzone = e.target && e.target.closest ? e.target.closest('.dropzone') : null;
    windowDragDepth = 0;
    setWorkspaceOverlays(false);
    if (targetDropzone) return;
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files.length) {
      routeDroppedFiles(Array.from(e.dataTransfer.files));
    }
  });
  window.addEventListener('paste', (e) => {
    if (!e.clipboardData) return;
    const files = [];
    for (const item of e.clipboardData.items) {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length) {
      e.preventDefault();
      routeDroppedFiles(files);
    }
  });

  // ==========================================================
  // TAB 1: IMAGE PREP
  // ==========================================================
  const imgState = {
    sourceCanvas: null,
    rotDeg: 0,
    zoom: 1,
    panX: 0,
    panY: 0,
    freeRect: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
    outBlob: null,
    outUrl: null,
    origName: 'form_image',
    renderTimer: null,
  };

  function getRotatedSource() {
    if (!imgState.sourceCanvas) return null;
    return rotateCanvas(imgState.sourceCanvas, imgState.rotDeg);
  }

  function getTargetImagePx() {
    const dpi = clamp(Number($('imgDpi').value) || 300, 72, 1200);
    const unit = $('imgUnit').value;
    const w = unitToPx($('imgWidth').value, unit, dpi);
    const h = unitToPx($('imgHeight').value, unit, dpi);
    return { w: Math.max(1, w), h: Math.max(1, h), dpi };
  }

  function updateTargetMeta() {
    const { w, h, dpi } = getTargetImagePx();
    $('imgTargetPxMeta').textContent = `Target output: ${w} × ${h} px @ ${dpi} DPI`;
  }

  function applySignatureCleanup(ctx, w, h, thresh) {
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (lum >= thresh) {
        d[i] = 255; d[i + 1] = 255; d[i + 2] = 255;
      } else {
        const dark = Math.max(0, Math.round((lum / thresh) * 90));
        d[i] = dark; d[i + 1] = dark; d[i + 2] = dark;
      }
      d[i + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  function getCropViewport(stageW, stageH, targetW, targetH) {
    const pad = 22;
    const availW = Math.max(40, stageW - pad * 2);
    const availH = Math.max(40, stageH - pad * 2);
    const ratio = targetW / targetH;
    let vw = availW;
    let vh = vw / ratio;
    if (vh > availH) {
      vh = availH;
      vw = vh * ratio;
    }
    return { x: (stageW - vw) / 2, y: (stageH - vh) / 2, w: vw, h: vh };
  }

  function drawCropStage() {
    const stage = $('cropStage');
    const canvas = $('cropCanvas');
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, rect.width, rect.height);

    const src = getRotatedSource();
    $('cropEmptyHint').style.display = src ? 'none' : 'flex';
    if (!src) return;

    const fitMode = $('imgFitMode').value;
    const { w: tw, h: th } = getTargetImagePx();

    if (fitMode === 'crop') {
      const vp = getCropViewport(rect.width, rect.height, tw, th);
      const baseScale = Math.max(vp.w / src.width, vp.h / src.height);
      const scale = baseScale * imgState.zoom;
      const drawW = src.width * scale;
      const drawH = src.height * scale;
      const maxPanX = Math.max(0, (drawW - vp.w) / 2);
      const maxPanY = Math.max(0, (drawH - vp.h) / 2);
      imgState.panX = clamp(imgState.panX, -maxPanX, maxPanX);
      imgState.panY = clamp(imgState.panY, -maxPanY, maxPanY);

      const dx = vp.x + (vp.w - drawW) / 2 + imgState.panX;
      const dy = vp.y + (vp.h - drawH) / 2 + imgState.panY;

      ctx.save();
      ctx.globalAlpha = 0.3;
      ctx.drawImage(src, dx, dy, drawW, drawH);
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.rect(vp.x, vp.y, vp.w, vp.h);
      ctx.clip();
      ctx.drawImage(src, dx, dy, drawW, drawH);
      ctx.restore();

      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.strokeRect(vp.x, vp.y, vp.w, vp.h);
    } else if (fitMode === 'free') {
      const pad = 16;
      const scale = Math.min((rect.width - pad * 2) / src.width, (rect.height - pad * 2) / src.height);
      const drawW = src.width * scale;
      const drawH = src.height * scale;
      const ox = (rect.width - drawW) / 2;
      const oy = (rect.height - drawH) / 2;

      ctx.save();
      ctx.globalAlpha = 0.3;
      ctx.drawImage(src, ox, oy, drawW, drawH);
      ctx.restore();

      const fr = imgState.freeRect;
      const rx = ox + fr.x * drawW;
      const ry = oy + fr.y * drawH;
      const rw = fr.w * drawW;
      const rh = fr.h * drawH;

      ctx.save();
      ctx.beginPath();
      ctx.rect(rx, ry, rw, rh);
      ctx.clip();
      ctx.drawImage(src, ox, oy, drawW, drawH);
      ctx.restore();

      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.fillStyle = '#f59e0b';
      const hs = 9;
      [[rx, ry], [rx + rw, ry], [rx, ry + rh], [rx + rw, ry + rh]].forEach(([hx, hy]) => {
        ctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
      });
    } else {
      const vp = getCropViewport(rect.width, rect.height, tw, th);
      ctx.fillStyle = $('imgPadColor').value;
      ctx.fillRect(vp.x, vp.y, vp.w, vp.h);
      const scale = Math.min(vp.w / src.width, vp.h / src.height);
      const dw = src.width * scale;
      const dh = src.height * scale;
      ctx.drawImage(src, vp.x + (vp.w - dw) / 2, vp.y + (vp.h - dh) / 2, dw, dh);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(vp.x, vp.y, vp.w, vp.h);
    }
  }

  function scheduleImageRender() {
    clearTimeout(imgState.renderTimer);
    imgState.renderTimer = setTimeout(renderProcessedImage, 90);
  }

  async function renderProcessedImage() {
    const src = getRotatedSource();
    if (!src) return;
    const fitMode = $('imgFitMode').value;
    let { w: tw, h: th, dpi } = getTargetImagePx();

    const outCanvas = document.createElement('canvas');
    if (fitMode === 'free') {
      const fr = imgState.freeRect;
      const sx = Math.round(fr.x * src.width);
      const sy = Math.round(fr.y * src.height);
      const sw = Math.max(1, Math.round(fr.w * src.width));
      const sh = Math.max(1, Math.round(fr.h * src.height));
      outCanvas.width = sw;
      outCanvas.height = sh;
      outCanvas.getContext('2d').drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
      tw = sw;
      th = sh;
    } else if (fitMode === 'crop') {
      outCanvas.width = tw;
      outCanvas.height = th;
      const ctx = outCanvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, tw, th);

      const stageRect = $('cropStage').getBoundingClientRect();
      const vp = getCropViewport(stageRect.width || 400, stageRect.height || 360, tw, th);
      const baseScale = Math.max(vp.w / src.width, vp.h / src.height);
      const scale = baseScale * imgState.zoom;
      const ratioToOut = tw / vp.w;
      const drawW = src.width * scale * ratioToOut;
      const drawH = src.height * scale * ratioToOut;
      const dx = (tw - drawW) / 2 + imgState.panX * ratioToOut;
      const dy = (th - drawH) / 2 + imgState.panY * ratioToOut;
      ctx.drawImage(src, dx, dy, drawW, drawH);
    } else {
      outCanvas.width = tw;
      outCanvas.height = th;
      const ctx = outCanvas.getContext('2d');
      ctx.fillStyle = $('imgPadColor').value;
      ctx.fillRect(0, 0, tw, th);
      const scale = Math.min(tw / src.width, th / src.height);
      const dw = src.width * scale;
      const dh = src.height * scale;
      ctx.drawImage(src, (tw - dw) / 2, (th - dh) / 2, dw, dh);
    }

    if ($('imgSigClean').checked) {
      applySignatureCleanup(outCanvas.getContext('2d'), tw, th, Number($('imgSigThresh').value) || 175);
    }

    const fmt = $('imgFormat').value;
    const minKb = Number($('imgMinKb').value) || 0;
    const maxKb = Number($('imgMaxKb').value) || 0;
    const blob = await encodeCanvasWithTarget(outCanvas, fmt, dpi, minKb, maxKb);

    if (imgState.outUrl) URL.revokeObjectURL(imgState.outUrl);
    imgState.outBlob = blob;
    imgState.outUrl = URL.createObjectURL(blob);

    const prev = $('imgOutputPreview');
    prev.src = imgState.outUrl;
    prev.hidden = false;
    $('imgPreviewHint').style.display = 'none';

    const kb = blob.size / 1024;
    $('specFmt').textContent = fmt.toUpperCase();
    $('specDim').textContent = `${tw} × ${th} px`;
    $('specDpi').textContent = `${dpi}`;
    $('specSize').textContent = formatKb(blob.size);
    $('imgExtTag').textContent = `.${fmt}`;
    $('imgDownloadBtn').disabled = false;

    const pill = $('imgStatusPill');
    pill.classList.remove('pass', 'fail');
    const overMax = maxKb > 0 && kb > maxKb + 0.05;
    const underMin = minKb > 0 && kb < minKb - 0.05;
    if (overMax || underMin) {
      pill.classList.add('fail');
      pill.textContent = overMax ? `Over ${maxKb} KB` : `Under ${minKb} KB`;
    } else {
      pill.classList.add('pass');
      pill.textContent = (minKb || maxKb) ? 'Within target KB' : 'Ready';
    }
  }

  async function loadImageIntoPrep(file) {
    $('imgSourceMeta').textContent = `Loading ${file.name}...`;
    try {
      const c = await decodeImageFile(file);
      imgState.sourceCanvas = c;
      imgState.rotDeg = 0;
      imgState.zoom = 1;
      imgState.panX = 0;
      imgState.panY = 0;
      imgState.freeRect = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
      imgState.origName = sanitizeName(file.name, 'form_image');
      $('imgFileName').value = imgState.origName;
      $('imgZoom').value = '1';
      $('imgZoomVal').textContent = '100%';
      $('imgSourceMeta').textContent = `${file.name} · ${c.width} × ${c.height} px · ${formatKb(file.size)}`;
      if ($('imgLockAspect').checked) {
        const w = Number($('imgWidth').value) || c.width;
        $('imgHeight').value = Math.max(1, Math.round((w * c.height) / c.width));
        updateTargetMeta();
      }
      drawCropStage();
      renderProcessedImage();
    } catch (e) {
      $('imgSourceMeta').textContent = `Failed to load image: ${e.message}`;
    }
  }

  // Pointer & wheel interaction for Crop Stage
  (() => {
    const canvas = $('cropCanvas');
    let dragMode = null;
    let startX = 0, startY = 0, startPanX = 0, startPanY = 0;
    let startRect = null;

    canvas.addEventListener('pointerdown', (e) => {
      if (!imgState.sourceCanvas) return;
      canvas.setPointerCapture(e.pointerId);
      startX = e.clientX;
      startY = e.clientY;
      const mode = $('imgFitMode').value;
      if (mode === 'crop') {
        dragMode = 'pan';
        startPanX = imgState.panX;
        startPanY = imgState.panY;
      } else if (mode === 'free') {
        const r = canvas.getBoundingClientRect();
        const src = getRotatedSource();
        const pad = 16;
        const scale = Math.min((r.width - pad * 2) / src.width, (r.height - pad * 2) / src.height);
        const drawW = src.width * scale;
        const drawH = src.height * scale;
        const ox = (r.width - drawW) / 2;
        const oy = (r.height - drawH) / 2;
        const px = e.clientX - r.left;
        const py = e.clientY - r.top;
        const fr = imgState.freeRect;
        const rx = ox + fr.x * drawW, ry = oy + fr.y * drawH, rw = fr.w * drawW, rh = fr.h * drawH;
        const near = (ax, ay) => Math.hypot(px - ax, py - ay) < 16;
        startRect = { ...fr, ox, oy, drawW, drawH };
        if (near(rx, ry)) dragMode = 'tl';
        else if (near(rx + rw, ry)) dragMode = 'tr';
        else if (near(rx, ry + rh)) dragMode = 'bl';
        else if (near(rx + rw, ry + rh)) dragMode = 'br';
        else dragMode = 'move';
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!dragMode) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (dragMode === 'pan') {
        imgState.panX = startPanX + dx;
        imgState.panY = startPanY + dy;
      } else if (startRect) {
        const ndx = dx / startRect.drawW;
        const ndy = dy / startRect.drawH;
        const fr = imgState.freeRect;
        if (dragMode === 'move') {
          fr.x = clamp(startRect.x + ndx, 0, 1 - fr.w);
          fr.y = clamp(startRect.y + ndy, 0, 1 - fr.h);
        } else if (dragMode === 'br') {
          fr.w = clamp(startRect.w + ndx, 0.08, 1 - startRect.x);
          fr.h = clamp(startRect.h + ndy, 0.08, 1 - startRect.y);
        } else if (dragMode === 'tl') {
          const nx = clamp(startRect.x + ndx, 0, startRect.x + startRect.w - 0.08);
          const ny = clamp(startRect.y + ndy, 0, startRect.y + startRect.h - 0.08);
          fr.w = startRect.w - (nx - startRect.x);
          fr.h = startRect.h - (ny - startRect.y);
          fr.x = nx; fr.y = ny;
        } else if (dragMode === 'tr') {
          const ny = clamp(startRect.y + ndy, 0, startRect.y + startRect.h - 0.08);
          fr.w = clamp(startRect.w + ndx, 0.08, 1 - startRect.x);
          fr.h = startRect.h - (ny - startRect.y);
          fr.y = ny;
        } else if (dragMode === 'bl') {
          const nx = clamp(startRect.x + ndx, 0, startRect.x + startRect.w - 0.08);
          fr.w = startRect.w - (nx - startRect.x);
          fr.h = clamp(startRect.h + ndy, 0.08, 1 - startRect.y);
          fr.x = nx;
        }
      }
      drawCropStage();
      scheduleImageRender();
    });

    const endDrag = () => { dragMode = null; };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);

    canvas.addEventListener('wheel', (e) => {
      if (!imgState.sourceCanvas || $('imgFitMode').value !== 'crop') return;
      e.preventDefault();
      imgState.zoom = clamp(imgState.zoom + (e.deltaY < 0 ? 0.1 : -0.1), 1, 4);
      $('imgZoom').value = imgState.zoom.toFixed(2);
      $('imgZoomVal').textContent = `${Math.round(imgState.zoom * 100)}%`;
      drawCropStage();
      scheduleImageRender();
    }, { passive: false });
  })();

  wireDropzone($('imgDropzone'), (files) => loadImageIntoPrep(files[0]));
  $('imgFileInput').addEventListener('change', (e) => {
    if (e.target.files[0]) loadImageIntoPrep(e.target.files[0]);
    e.target.value = '';
  });

  $('imgClearBtn').addEventListener('click', () => {
    imgState.sourceCanvas = null;
    imgState.outBlob = null;
    if (imgState.outUrl) URL.revokeObjectURL(imgState.outUrl);
    imgState.outUrl = null;
    $('imgSourceMeta').textContent = 'No file loaded';
    $('imgOutputPreview').hidden = true;
    $('imgPreviewHint').style.display = 'flex';
    $('imgDownloadBtn').disabled = true;
    $('imgStatusPill').className = 'status-pill';
    $('imgStatusPill').textContent = 'Waiting for image';
    ['specFmt', 'specDim', 'specDpi', 'specSize'].forEach((id) => { $(id).textContent = '-'; });
    drawCropStage();
  });

  $('imgZoom').addEventListener('input', (e) => {
    imgState.zoom = Number(e.target.value);
    $('imgZoomVal').textContent = `${Math.round(imgState.zoom * 100)}%`;
    drawCropStage();
    scheduleImageRender();
  });

  $('imgRotateBtn').addEventListener('click', () => {
    if (!imgState.sourceCanvas) return;
    imgState.rotDeg = (imgState.rotDeg + 90) % 360;
    imgState.panX = 0;
    imgState.panY = 0;
    drawCropStage();
    scheduleImageRender();
  });

  $('imgResetCropBtn').addEventListener('click', () => {
    imgState.zoom = 1;
    imgState.panX = 0;
    imgState.panY = 0;
    imgState.freeRect = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
    $('imgZoom').value = '1';
    $('imgZoomVal').textContent = '100%';
    drawCropStage();
    scheduleImageRender();
  });

  $('imgSwapBtn').addEventListener('click', () => {
    const w = $('imgWidth').value;
    $('imgWidth').value = $('imgHeight').value;
    $('imgHeight').value = w;
    updateTargetMeta();
    drawCropStage();
    scheduleImageRender();
  });

  $('imgWidth').addEventListener('input', () => {
    if ($('imgLockAspect').checked && imgState.sourceCanvas) {
      const src = getRotatedSource();
      const w = Number($('imgWidth').value) || 1;
      $('imgHeight').value = Math.max(1, Math.round((w * src.height) / src.width));
    }
    updateTargetMeta();
    drawCropStage();
    scheduleImageRender();
  });

  $('imgHeight').addEventListener('input', () => {
    if ($('imgLockAspect').checked && imgState.sourceCanvas) {
      const src = getRotatedSource();
      const h = Number($('imgHeight').value) || 1;
      $('imgWidth').value = Math.max(1, Math.round((h * src.width) / src.height));
    }
    updateTargetMeta();
    drawCropStage();
    scheduleImageRender();
  });

  ['imgUnit', 'imgDpi', 'imgPadColor', 'imgFormat', 'imgMinKb', 'imgMaxKb'].forEach((id) => {
    $(id).addEventListener('input', () => {
      updateTargetMeta();
      drawCropStage();
      scheduleImageRender();
    });
  });

  $('imgFitMode').addEventListener('change', () => {
    const mode = $('imgFitMode').value;
    $('padColorWrap').hidden = mode !== 'pad';
    $('cropZoomWrap').style.display = mode === 'crop' ? 'flex' : 'none';
    $('cropInstruction').textContent = mode === 'crop'
      ? 'Drag to pan · Scroll or slide to zoom'
      : mode === 'free'
      ? 'Drag box or corners to crop freely'
      : 'Full image fitted inside padding';
    drawCropStage();
    scheduleImageRender();
  });

  $('imgSigClean').addEventListener('change', () => {
    $('sigThreshWrap').hidden = !$('imgSigClean').checked;
    scheduleImageRender();
  });

  $('imgSigThresh').addEventListener('input', () => {
    $('sigThreshVal').textContent = $('imgSigThresh').value;
    scheduleImageRender();
  });

  $('imgFileName').addEventListener('input', () => {
    $('imgNameWarn').hidden = !hasRiskyChars($('imgFileName').value);
  });

  $('imgDownloadBtn').addEventListener('click', () => {
    if (!imgState.outBlob) return;
    const fmt = $('imgFormat').value;
    const base = sanitizeName($('imgFileName').value, 'form_image');
    triggerDownload(imgState.outBlob, `${base}.${fmt}`);
  });

  window.addEventListener('resize', () => {
    if (activeTab === 'image') drawCropStage();
  });

  // ---------- Full-Page Preview Lightbox ----------
  const previewState = { mode: null, index: 0, objectUrl: null };

  function closePreviewModal() {
    $('previewModal').hidden = true;
    if (previewState.objectUrl) {
      URL.revokeObjectURL(previewState.objectUrl);
      previewState.objectUrl = null;
    }
    previewState.mode = null;
  }

  async function renderPreviewModal() {
    const { mode, index } = previewState;
    if (!mode) return;
    if (previewState.objectUrl) {
      URL.revokeObjectURL(previewState.objectUrl);
      previewState.objectUrl = null;
    }

    const actionBtn = $('previewActionBtn');
    if (mode === 'pdf-build') {
      const item = pdfQueue[index];
      if (!item) return closePreviewModal();
      $('previewModalTitle').textContent = item.name;
      $('previewModalMeta').textContent = `Page ${index + 1} of ${pdfQueue.length} · Rotation: ${item.rot}°`;
      $('previewPrevBtn').disabled = index <= 0;
      $('previewNextBtn').disabled = index >= pdfQueue.length - 1;
      actionBtn.hidden = false;
      actionBtn.textContent = 'Rotate 90°';
      actionBtn.onclick = async () => {
        item.rot = (item.rot + 90) % 360;
        renderPdfQueueGrid();
        await renderPreviewModal();
      };

      const baseC = item.type === 'image'
        ? item.canvas
        : await renderPdfPageToCanvas(item.pdfJsDoc, item.pageIndex + 1, 150);
      const rotC = rotateCanvas(baseC, item.rot);
      const blob = await canvasToBlob(rotC, 'image/jpeg', 0.9);
      previewState.objectUrl = URL.createObjectURL(blob);
      $('previewModalImg').src = previewState.objectUrl;
    } else if (mode === 'pdf-img') {
      const item = p2iOutputs[index];
      if (!item) return closePreviewModal();
      $('previewModalTitle').textContent = item.name;
      $('previewModalMeta').textContent = `Page ${item.pageNum} (${index + 1} of ${p2iOutputs.length}) · ${item.width} × ${item.height} px · ${formatKb(item.blob.size)}`;
      $('previewPrevBtn').disabled = index <= 0;
      $('previewNextBtn').disabled = index >= p2iOutputs.length - 1;
      actionBtn.hidden = false;
      actionBtn.textContent = 'Download';
      actionBtn.onclick = () => triggerDownload(item.blob, item.name);
      $('previewModalImg').src = item.url;
    } else if (mode === 'pdf-img-src') {
      if (!p2iDoc) return closePreviewModal();
      const pageNum = index + 1;
      $('previewModalTitle').textContent = `${p2iFileName} (Page ${pageNum})`;
      $('previewModalMeta').textContent = `Source PDF Preview · Page ${pageNum} of ${p2iDoc.numPages}`;
      $('previewPrevBtn').disabled = index <= 0;
      $('previewNextBtn').disabled = index >= p2iDoc.numPages - 1;
      actionBtn.hidden = true;
      const c = await renderPdfPageToCanvas(p2iDoc, pageNum, 150);
      const blob = await canvasToBlob(c, 'image/jpeg', 0.9);
      previewState.objectUrl = URL.createObjectURL(blob);
      $('previewModalImg').src = previewState.objectUrl;
    }
  }

  function openPreviewModal(mode, index) {
    previewState.mode = mode;
    previewState.index = index;
    $('previewModal').hidden = false;
    renderPreviewModal();
  }

  $('previewCloseBtn').addEventListener('click', closePreviewModal);
  $('previewModal').addEventListener('click', (e) => {
    if (e.target === $('previewModal')) closePreviewModal();
  });
  $('previewPrevBtn').addEventListener('click', () => {
    if (previewState.index > 0) {
      previewState.index -= 1;
      renderPreviewModal();
    }
  });
  $('previewNextBtn').addEventListener('click', () => {
    const max = previewState.mode === 'pdf-build'
      ? pdfQueue.length - 1
      : previewState.mode === 'pdf-img-src'
      ? (p2iDoc ? p2iDoc.numPages - 1 : 0)
      : p2iOutputs.length - 1;
    if (previewState.index < max) {
      previewState.index += 1;
      renderPreviewModal();
    }
  });
  document.addEventListener('keydown', (e) => {
    if ($('previewModal').hidden) return;
    if (e.key === 'Escape') closePreviewModal();
    else if (e.key === 'ArrowLeft' && !$('previewPrevBtn').disabled) $('previewPrevBtn').click();
    else if (e.key === 'ArrowRight' && !$('previewNextBtn').disabled) $('previewNextBtn').click();
  });

  // ==========================================================
  // TAB 2: PDF BUILDER & COMPRESSOR
  // ==========================================================
  const pdfQueue = []; // { id, type:'image'|'pdf', name, thumbUrl, rot, canvas?, pdfBytes?, pageIndex?, pdfJsDoc? }
  let builtPdfBlob = null;
  let dragPageIdx = null;

  async function renderPdfPageToCanvas(pdfJsDoc, pageNum, dpi = 144) {
    const page = await pdfJsDoc.getPage(pageNum);
    const vp = page.getViewport({ scale: dpi / 72 });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width);
    c.height = Math.round(vp.height);
    await page.render({ canvasContext: c.getContext('2d'), canvas: c, viewport: vp }).promise;
    return c;
  }

  async function addFilesToPdfQueue(files) {
    for (const file of files) {
      const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      if (isPdf) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const opened = await openPdfWithPassword(bytes, file.name);
        if (!opened) continue;
        const { doc, password } = opened;
        for (let p = 1; p <= doc.numPages; p++) {
          const thumbC = await renderPdfPageToCanvas(doc, p, 60);
          pdfQueue.push({
            id: crypto.randomUUID(),
            type: 'pdf',
            name: `${file.name} (p.${p})`,
            thumbUrl: thumbC.toDataURL('image/jpeg', 0.7),
            rot: 0,
            pdfBytes: password ? null : bytes,
            pdfJsDoc: doc,
            pageIndex: p - 1,
          });
        }
      } else {
        const c = await decodeImageFile(file);
        pdfQueue.push({
          id: crypto.randomUUID(),
          type: 'image',
          name: file.name,
          thumbUrl: c.toDataURL('image/jpeg', 0.7),
          rot: 0,
          canvas: c,
        });
      }
    }
    renderPdfQueueGrid();
  }

  function renderPdfQueueGrid() {
    const grid = $('pdfPageGrid');
    grid.innerHTML = '';
    $('pdfQueueMeta').textContent = `${pdfQueue.length} page${pdfQueue.length === 1 ? '' : 's'} in queue`;
    $('pdfBuildBtn').disabled = pdfQueue.length === 0;
    $('pdfReverseBtn').disabled = pdfQueue.length < 2;
    $('pdfSortNameBtn').disabled = pdfQueue.length < 2;
    if (pdfQueue.length === 0) {
      grid.innerHTML = '<div class="empty-hint">No pages added yet</div>';
      return;
    }

    pdfQueue.forEach((item, idx) => {
      const card = document.createElement('div');
      card.className = 'page-card';
      card.draggable = true;
      card.addEventListener('dragstart', (e) => {
        dragPageIdx = idx;
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', String(idx));
        }
        card.classList.add('dragging');
      });
      card.addEventListener('dragend', () => {
        dragPageIdx = null;
        card.classList.remove('dragging');
        grid.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
      });
      card.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        if (dragPageIdx !== null && dragPageIdx !== idx) card.classList.add('drag-over');
      });
      card.addEventListener('dragleave', () => card.classList.remove('drag-over'));
      card.addEventListener('drop', (e) => {
        e.preventDefault();
        card.classList.remove('drag-over');
        if (dragPageIdx === null || dragPageIdx === idx) return;
        const [moved] = pdfQueue.splice(dragPageIdx, 1);
        pdfQueue.splice(idx, 0, moved);
        renderPdfQueueGrid();
      });

      const thumbWrap = document.createElement('div');
      thumbWrap.className = 'page-thumb-wrap';
      thumbWrap.title = 'Click to preview · Drag card to reorder';
      thumbWrap.onclick = () => openPreviewModal('pdf-build', idx);
      const img = document.createElement('img');
      img.src = item.thumbUrl;
      img.draggable = false;
      img.style.transform = `rotate(${item.rot}deg)`;
      thumbWrap.appendChild(img);

      const posRow = document.createElement('div');
      posRow.className = 'page-pos-row';
      const posInput = document.createElement('input');
      posInput.type = 'number';
      posInput.className = 'page-pos-input';
      posInput.min = '1';
      posInput.max = String(pdfQueue.length);
      posInput.value = String(idx + 1);
      posInput.title = 'Type new page position and press Enter';
      const jumpToPos = () => {
        const target = clamp(parseInt(posInput.value, 10) || idx + 1, 1, pdfQueue.length) - 1;
        if (target !== idx) {
          const [moved] = pdfQueue.splice(idx, 1);
          pdfQueue.splice(target, 0, moved);
          renderPdfQueueGrid();
        } else {
          posInput.value = String(idx + 1);
        }
      };
      posInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); jumpToPos(); }
      });
      posInput.addEventListener('change', jumpToPos);
      const posWrap = enhanceNumberInput(posInput, 'pos-wrap');

      const title = document.createElement('div');
      title.className = 'page-title';
      title.textContent = item.name;
      title.title = item.name;
      posRow.append(posWrap, title);

      const actions = document.createElement('div');
      actions.className = 'page-actions';
      const mkBtn = (txt, fn, dis = false, tip = '') => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = txt;
        b.disabled = dis;
        if (tip) b.title = tip;
        b.onclick = fn;
        return b;
      };
      actions.append(
        mkBtn('◀', () => { const [m] = pdfQueue.splice(idx, 1); pdfQueue.splice(idx - 1, 0, m); renderPdfQueueGrid(); }, idx === 0, 'Move left'),
        mkBtn('▶', () => { const [m] = pdfQueue.splice(idx, 1); pdfQueue.splice(idx + 1, 0, m); renderPdfQueueGrid(); }, idx === pdfQueue.length - 1, 'Move right'),
        mkBtn('↻', () => { item.rot = (item.rot + 90) % 360; renderPdfQueueGrid(); }, false, 'Rotate 90°'),
        mkBtn('✕', () => { pdfQueue.splice(idx, 1); renderPdfQueueGrid(); }, false, 'Remove')
      );

      card.append(thumbWrap, posRow, actions);
      grid.appendChild(card);
    });
  }

  async function buildPdfDocument() {
    if (pdfQueue.length === 0) return;
    const { PDFDocument, degrees } = window.PDFLib;
    const pageFit = $('pdfPageFit').value;
    const maxVal = Number($('pdfMaxSize').value) || 0;
    const maxBytes = maxVal > 0 ? ($('pdfSizeUnit').value === 'mb' ? maxVal * 1024 * 1024 : maxVal * 1024) : 0;
    const lockPwd = ($('pdfLockPassword').value || '').trim();

    $('pdfStatusPill').className = 'status-pill';
    $('pdfStatusPill').textContent = 'Building...';
    $('pdfBuildBtn').disabled = true;

    const targetSizeFor = (fit) => fit === 'a4' ? [595.28, 841.89] : fit === 'letter' ? [612, 792] : null;

    async function assembleLossless() {
      const outDoc = await PDFDocument.create();
      const loadedSrcCache = new WeakMap();

      for (const item of pdfQueue) {
        if (item.type === 'pdf' && item.pdfBytes) {
          let srcDoc = loadedSrcCache.get(item.pdfBytes);
          if (!srcDoc) {
            srcDoc = await PDFDocument.load(item.pdfBytes, { ignoreEncryption: true });
            loadedSrcCache.set(item.pdfBytes, srcDoc);
          }
          const [copied] = await outDoc.copyPages(srcDoc, [item.pageIndex]);
          const box = targetSizeFor(pageFit);
          if (box) {
            const embedded = await outDoc.embedPage(copied);
            const [pw, ph] = box;
            const page = outDoc.addPage([pw, ph]);
            const scale = Math.min((pw - 24) / embedded.width, (ph - 24) / embedded.height);
            const dw = embedded.width * scale;
            const dh = embedded.height * scale;
            page.drawPage(embedded, { x: (pw - dw) / 2, y: (ph - dh) / 2, width: dw, height: dh });
            if (item.rot) page.setRotation(degrees(item.rot));
          } else {
            if (item.rot) copied.setRotation(degrees((copied.getRotation().angle + item.rot) % 360));
            outDoc.addPage(copied);
          }
        } else {
          const baseCanvas = item.type === 'image'
            ? item.canvas
            : await renderPdfPageToCanvas(item.pdfJsDoc, item.pageIndex + 1, 150);
          const rotC = rotateCanvas(baseCanvas, item.rot);
          const jpgBlob = await canvasToBlob(rotC, 'image/jpeg', 0.92);
          const jpgImg = await outDoc.embedJpg(await jpgBlob.arrayBuffer());
          const box = targetSizeFor(pageFit);
          if (box) {
            const [pw, ph] = box;
            const page = outDoc.addPage([pw, ph]);
            const scale = Math.min((pw - 24) / jpgImg.width, (ph - 24) / jpgImg.height);
            const dw = jpgImg.width * scale;
            const dh = jpgImg.height * scale;
            page.drawImage(jpgImg, { x: (pw - dw) / 2, y: (ph - dh) / 2, width: dw, height: dh });
          } else {
            const page = outDoc.addPage([jpgImg.width, jpgImg.height]);
            page.drawImage(jpgImg, { x: 0, y: 0, width: jpgImg.width, height: jpgImg.height });
          }
        }
      }
      return await outDoc.save({ useObjectStreams: true });
    }

    let pdfBytes = await assembleLossless();
    let modeLabel = 'Lossless / Native';

    if (maxBytes > 0 && pdfBytes.length > maxBytes) {
      modeLabel = 'Compressed (Raster)';
      const pdfJsDoc = await window.pdfjsLib.getDocument({ data: pdfBytes.slice(), isEvalSupported: false }).promise;
      const dpis = [144, 110, 85, 72];
      let bestBytes = pdfBytes;

      outer:
      for (const dpi of dpis) {
        const renderedPages = [];
        for (let p = 1; p <= pdfJsDoc.numPages; p++) {
          renderedPages.push(await renderPdfPageToCanvas(pdfJsDoc, p, dpi));
        }
        let lo = 0.25, hi = 0.85;
        for (let step = 0; step < 5; step++) {
          const q = (lo + hi) / 2;
          const cDoc = await PDFDocument.create();
          for (const rc of renderedPages) {
            const jb = await canvasToBlob(rc, 'image/jpeg', q);
            const ji = await cDoc.embedJpg(await jb.arrayBuffer());
            const page = cDoc.addPage([ji.width * (72 / dpi), ji.height * (72 / dpi)]);
            page.drawImage(ji, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
          }
          const candidate = await cDoc.save({ useObjectStreams: true });
          bestBytes = candidate;
          if (candidate.length <= maxBytes) {
            lo = q;
            if (step === 4) break outer;
          } else {
            hi = q;
          }
        }
      }
      pdfBytes = bestBytes;
    }

    if (lockPwd) {
      const encDoc = await PDFDocument.load(pdfBytes);
      encDoc.encrypt({ userPassword: lockPwd, ownerPassword: lockPwd });
      pdfBytes = await encDoc.save({ useObjectStreams: false });
      modeLabel += ' · Locked';
    }

    builtPdfBlob = new Blob([pdfBytes], { type: 'application/pdf' });
    $('pdfOutPages').textContent = `${pdfQueue.length}`;
    $('pdfOutSize').textContent = formatKb(builtPdfBlob.size);
    $('pdfOutMode').textContent = modeLabel;
    $('pdfDownloadBtn').disabled = false;
    $('pdfBuildBtn').disabled = false;

    const pill = $('pdfStatusPill');
    pill.classList.remove('pass', 'fail');
    if (maxBytes > 0 && builtPdfBlob.size > maxBytes) {
      pill.classList.add('fail');
      pill.textContent = 'Over target size';
    } else {
      pill.classList.add('pass');
      pill.textContent = maxBytes > 0 ? 'Within target size' : 'Ready';
    }
  }

  wireDropzone($('pdfDropzone'), addFilesToPdfQueue);
  $('pdfBuildInput').addEventListener('change', (e) => {
    if (e.target.files.length) addFilesToPdfQueue(Array.from(e.target.files));
    e.target.value = '';
  });
  $('pdfBuildBtn').addEventListener('click', buildPdfDocument);
  $('pdfReverseBtn').addEventListener('click', () => {
    if (pdfQueue.length < 2) return;
    pdfQueue.reverse();
    renderPdfQueueGrid();
  });
  $('pdfSortNameBtn').addEventListener('click', () => {
    if (pdfQueue.length < 2) return;
    pdfQueue.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    renderPdfQueueGrid();
  });
  $('pdfCompactBtn').addEventListener('click', () => {
    const compact = $('pdfPageGrid').classList.toggle('compact');
    $('pdfCompactBtn').classList.toggle('active', compact);
  });
  $('pdfClearBtn').addEventListener('click', () => {
    pdfQueue.length = 0;
    builtPdfBlob = null;
    renderPdfQueueGrid();
    $('pdfDownloadBtn').disabled = true;
    $('pdfStatusPill').className = 'status-pill';
    $('pdfStatusPill').textContent = 'No pages';
    ['pdfOutPages', 'pdfOutSize', 'pdfOutMode'].forEach((id) => { $(id).textContent = '-'; });
  });
  $('pdfFileName').addEventListener('input', () => {
    $('pdfNameWarn').hidden = !hasRiskyChars($('pdfFileName').value);
  });
  $('pdfDownloadBtn').addEventListener('click', () => {
    if (!builtPdfBlob) return;
    const base = sanitizeName($('pdfFileName').value, 'merged_document');
    triggerDownload(builtPdfBlob, `${base}.pdf`);
  });

  // ==========================================================
  // TAB 3: PDF TO IMAGE
  // ==========================================================
  let p2iDoc = null;
  let p2iFileName = '';
  let p2iOutputs = []; // { pageNum, blob, url, name }

  function parsePageRange(str, total) {
    if (!str.trim()) return Array.from({ length: total }, (_, i) => i + 1);
    const set = new Set();
    str.split(',').forEach((part) => {
      const m = part.trim().match(/^(\d+)(?:-(\d+))?$/);
      if (!m) return;
      const a = clamp(Number(m[1]), 1, total);
      const b = m[2] ? clamp(Number(m[2]), 1, total) : a;
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) set.add(i);
    });
    return Array.from(set).sort((a, b) => a - b);
  }

  async function loadPdfForExtract(file) {
    $('p2iSourceMeta').textContent = `Loading ${file.name}...`;
    $('p2iStatusPill').className = 'status-pill';
    $('p2iStatusPill').textContent = 'Loading PDF...';
    const bytes = new Uint8Array(await file.arrayBuffer());
    const opened = await openPdfWithPassword(bytes, file.name);
    if (!opened) {
      $('p2iSourceMeta').textContent = 'Cancelled';
      $('p2iStatusPill').textContent = 'Waiting for PDF';
      return;
    }
    p2iDoc = opened.doc;
    p2iFileName = file.name;
    p2iOutputs.forEach((o) => URL.revokeObjectURL(o.url));
    p2iOutputs = [];
    $('p2iZipBtn').disabled = true;
    $('p2iPrefix').value = sanitizeName(file.name, 'page');
    $('p2iSourceMeta').textContent = `${file.name} · ${p2iDoc.numPages} page(s) · ${formatKb(file.size)}`;
    $('p2iConvertBtn').disabled = false;
    $('p2iStatusPill').className = 'status-pill pass';
    $('p2iStatusPill').textContent = `Loaded ${p2iDoc.numPages} page(s)`;

    const grid = $('p2iGrid');
    grid.innerHTML = '';
    const banner = document.createElement('div');
    banner.className = 'p2i-banner';
    const bText = document.createElement('span');
    const bName = document.createElement('strong');
    bName.textContent = file.name;
    bText.append(
      bName,
      ` loaded (${p2iDoc.numPages} page${p2iDoc.numPages === 1 ? '' : 's'}). Click any page to preview, or click Convert Pages on the left to export images.`
    );
    banner.appendChild(bText);
    grid.appendChild(banner);

    for (let p = 1; p <= p2iDoc.numPages; p++) {
      const thumbC = await renderPdfPageToCanvas(p2iDoc, p, 60);
      const card = document.createElement('div');
      card.className = 'page-card';
      const tw = document.createElement('div');
      tw.className = 'page-thumb-wrap';
      tw.title = 'Click to preview full page';
      tw.onclick = () => openPreviewModal('pdf-img-src', p - 1);
      const img = document.createElement('img');
      img.src = thumbC.toDataURL('image/jpeg', 0.72);
      tw.appendChild(img);

      const title = document.createElement('div');
      title.className = 'page-title';
      title.textContent = `Source Page ${p}`;

      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'mini-btn';
      prevBtn.textContent = 'Preview';
      prevBtn.onclick = () => openPreviewModal('pdf-img-src', p - 1);

      card.append(tw, title, prevBtn);
      grid.appendChild(card);
    }
  }

  async function convertPdfToImages() {
    if (!p2iDoc) return;
    p2iOutputs.forEach((o) => URL.revokeObjectURL(o.url));
    p2iOutputs = [];

    const pages = parsePageRange($('p2iPages').value, p2iDoc.numPages);
    const fmt = $('p2iFormat').value;
    const dpi = clamp(Number($('p2iDpi').value) || 200, 72, 600);
    const maxW = Number($('p2iMaxW').value) || 0;
    const maxKb = Number($('p2iMaxKb').value) || 0;
    const prefix = sanitizeName($('p2iPrefix').value, 'page');

    if (!pages.length) {
      $('p2iStatusPill').textContent = 'No valid pages in range';
      return;
    }

    $('p2iStatusPill').textContent = `Converting ${pages.length} page(s)...`;
    $('p2iZipBtn').disabled = true;
    const grid = $('p2iGrid');
    grid.innerHTML = '';

    for (const pNum of pages) {
      let c = await renderPdfPageToCanvas(p2iDoc, pNum, dpi);
      if (maxW > 0 && c.width > maxW) {
        const sc = maxW / c.width;
        const resized = document.createElement('canvas');
        resized.width = maxW;
        resized.height = Math.round(c.height * sc);
        resized.getContext('2d').drawImage(c, 0, 0, resized.width, resized.height);
        c = resized;
      }
      const blob = await encodeCanvasWithTarget(c, fmt, dpi, 0, maxKb);
      const url = URL.createObjectURL(blob);
      const filename = `${prefix}_p${pNum}.${fmt}`;
      const outIdx = p2iOutputs.length;
      p2iOutputs.push({ pageNum: pNum, blob, url, name: filename, width: c.width, height: c.height });

      const card = document.createElement('div');
      card.className = 'page-card';
      const tw = document.createElement('div');
      tw.className = 'page-thumb-wrap';
      tw.title = 'Click to preview full image';
      tw.onclick = () => openPreviewModal('pdf-img', outIdx);
      const img = document.createElement('img');
      img.src = url;
      img.alt = `Preview of PDF page ${pNum}`;
      tw.appendChild(img);

      const title = document.createElement('div');
      title.className = 'page-title';
      title.textContent = `Page ${pNum} · ${c.width}×${c.height}`;

      const meta = document.createElement('div');
      meta.className = 'muted';
      meta.textContent = `${formatKb(blob.size)} · .${fmt}`;

      const rowBtns = document.createElement('div');
      rowBtns.className = 'page-actions';
      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.textContent = 'Preview';
      prevBtn.onclick = () => openPreviewModal('pdf-img', outIdx);

      const dl = document.createElement('button');
      dl.type = 'button';
      dl.className = 'primary';
      dl.textContent = 'Download';
      dl.onclick = () => triggerDownload(blob, filename);

      rowBtns.append(prevBtn, dl);
      card.append(tw, title, meta, rowBtns);
      grid.appendChild(card);
    }

    $('p2iStatusPill').className = 'status-pill pass';
    $('p2iStatusPill').textContent = `${p2iOutputs.length} image(s) ready`;
    $('p2iZipBtn').disabled = p2iOutputs.length === 0;
  }

  wireDropzone($('p2iDropzone'), (files) => loadPdfForExtract(files[0]));
  $('p2iInput').addEventListener('change', (e) => {
    if (e.target.files[0]) loadPdfForExtract(e.target.files[0]);
    e.target.value = '';
  });
  $('p2iConvertBtn').addEventListener('click', convertPdfToImages);
  $('p2iClearBtn').addEventListener('click', () => {
    p2iDoc = null;
    p2iOutputs.forEach((o) => URL.revokeObjectURL(o.url));
    p2iOutputs = [];
    $('p2iSourceMeta').textContent = 'No PDF loaded';
    $('p2iConvertBtn').disabled = true;
    $('p2iZipBtn').disabled = true;
    $('p2iStatusPill').className = 'status-pill';
    $('p2iStatusPill').textContent = 'Waiting for PDF';
    $('p2iGrid').innerHTML = '<div class="empty-hint">Load a PDF and click Convert Pages</div>';
  });
  $('p2iZipBtn').addEventListener('click', async () => {
    if (!p2iOutputs.length || !window.JSZip) return;
    const zip = new window.JSZip();
    p2iOutputs.forEach((o) => zip.file(o.name, o.blob));
    const blob = await zip.generateAsync({ type: 'blob' });
    const prefix = sanitizeName($('p2iPrefix').value, 'pages');
    triggerDownload(blob, `${prefix}_images.zip`);
  });

  document.querySelectorAll('input[type="number"]').forEach((el) => enhanceNumberInput(el));
  updateTargetMeta();
})();

(() => {
  const btn = document.getElementById("smokeBtn");
  const pop = document.getElementById("smokePopover");
  const closeBtn = document.getElementById("smokeCloseBtn");
  const qrTrigger = document.getElementById("smokeQrTrigger");
  const lb = document.getElementById("smokeLightbox");
  const lbClose = document.getElementById("smokeLightboxCloseBtn");
  if (!btn || !pop) return;
  const setOpen = (o) => { pop.hidden = !o; btn.setAttribute("aria-expanded", String(o)); };
  btn.addEventListener("click", (e) => { e.stopPropagation(); setOpen(pop.hidden); });
  closeBtn?.addEventListener("click", () => setOpen(false));
  qrTrigger?.addEventListener("click", () => { setOpen(false); if (lb) lb.hidden = false; });
  lbClose?.addEventListener("click", () => { if (lb) lb.hidden = true; });
  lb?.addEventListener("click", (e) => { if (e.target === lb) lb.hidden = true; });
  document.addEventListener("click", (e) => { if (!pop.hidden && !e.target.closest(".smoke-wrap")) setOpen(false); });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape") { if (lb && !lb.hidden) lb.hidden = true; else if (!pop.hidden) setOpen(false); } });
})();
