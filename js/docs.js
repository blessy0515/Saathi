// docs.js — camera capture, image clean-up, OCR (Tesseract.js) and PDF making (jsPDF). All in the browser.

export const camera = {
  stream: null,
  async start(video) {
    this.stop();
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false,
    });
    video.srcObject = this.stream;
    await video.play();
  },
  stop() { this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; },
};

// Crop the centre card-shaped area (matches the on-screen outline, ratio 1.586 like an ID card).
export function captureFrame(video) {
  const vw = video.videoWidth, vh = video.videoHeight;
  let w = vw * 0.9, h = w / 1.586;
  if (h > vh * 0.9) { h = vh * 0.9; w = h * 1.586; }
  const c = document.createElement('canvas');
  c.width = Math.round(w); c.height = Math.round(h);
  c.getContext('2d').drawImage(video, (vw - w) / 2, (vh - h) / 2, w, h, 0, 0, c.width, c.height);
  return c;
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext('2d').drawImage(img, 0, 0);
      resolve(c);
    };
    img.onerror = reject;
    img.src = src;
  });
}

// Quick quality check on a small copy of the frame: average brightness and edge sharpness.
export function frameQuality(video) {
  if (!video.videoWidth) return null;
  const c = document.createElement('canvas'); c.width = 160; c.height = 100;
  const ctx = c.getContext('2d'); ctx.drawImage(video, 0, 0, 160, 100);
  const d = ctx.getImageData(0, 0, 160, 100).data;
  const g = new Float32Array(160 * 100);
  let sum = 0;
  for (let i = 0; i < g.length; i++) { g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]; sum += g[i]; }
  let edge = 0;
  for (let y = 1; y < 99; y++) for (let x = 1; x < 159; x++) {
    const i = y * 160 + x;
    edge += Math.abs(4 * g[i] - g[i - 1] - g[i + 1] - g[i - 160] - g[i + 160]);
  }
  return { brightness: sum / g.length, sharpness: edge / (158 * 98) };
}

// "Scanned copy" look: grayscale + contrast stretch.
export function scanLook(src) {
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const ctx = c.getContext('2d'); ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, c.width, c.height); const d = img.data;
  let lo = 255, hi = 0;
  const gray = new Uint8ClampedArray(d.length / 4);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    if (gray[i] < lo) lo = gray[i]; if (gray[i] > hi) hi = gray[i];
  }
  const span = Math.max(1, hi - lo);
  for (let i = 0; i < gray.length; i++) {
    const v = Math.min(255, Math.max(0, ((gray[i] - lo) / span) * 255 * 1.1 - 10));
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// Black out the first 8 digits of any 12-digit Aadhaar number OCR found, using word boxes.
export function maskAadhaar(canvas, words) {
  const ctx = canvas.getContext('2d');
  const groups = (words || []).filter((w) => /^\d{4}$/.test(w.text.replace(/[^\d]/g, '')) && w.text.replace(/[^\d]/g, '').length === 4);
  let masked = 0;
  for (let i = 0; i + 2 < groups.length; i++) {
    const [a, b, c] = groups.slice(i, i + 3);
    const sameLine = Math.abs(a.bbox.y0 - b.bbox.y0) < (a.bbox.y1 - a.bbox.y0) && Math.abs(b.bbox.y0 - c.bbox.y0) < (a.bbox.y1 - a.bbox.y0);
    if (!sameLine) continue;
    ctx.fillStyle = '#000';
    for (const w of [a, b]) ctx.fillRect(w.bbox.x0 - 4, w.bbox.y0 - 4, w.bbox.x1 - w.bbox.x0 + 8, w.bbox.y1 - w.bbox.y0 + 8);
    masked++; i += 2;
  }
  return masked;
}

let workerPromise = null;
function getWorker() {
  if (!workerPromise) workerPromise = Tesseract.createWorker('eng');
  return workerPromise;
}
// Start downloading the OCR model early so the first card reads faster.
export function warmUpOcr() { if (window.Tesseract) getWorker().catch(() => { workerPromise = null; }); }

export async function ocr(canvas) {
  const worker = await getWorker();
  // Upscale small photos: Tesseract reads better at ~1600px wide.
  let src = canvas;
  if (canvas.width < 1400) {
    const s = 1600 / canvas.width; src = document.createElement('canvas');
    src.width = 1600; src.height = Math.round(canvas.height * s);
    src.getContext('2d').drawImage(canvas, 0, 0, src.width, src.height);
  }
  const { data } = await worker.recognize(src, {}, { text: true, blocks: true });
  const scale = canvas.width / src.width;
  // Tesseract.js v5 gives data.words directly; newer versions nest them under blocks.
  let raw = data.words || [];
  if (!raw.length) for (const b of data.blocks || []) for (const p of b.paragraphs) for (const l of p.lines) raw.push(...l.words);
  const words = raw.map((w) => ({ text: w.text, bbox: { x0: w.bbox.x0 * scale, y0: w.bbox.y0 * scale, x1: w.bbox.x1 * scale, y1: w.bbox.y1 * scale } }));
  return { text: data.text || '', words };
}

// One A4 page with all three cards, like a photocopy you would take to the bank.
export function makePdf(cards, labels) {
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  pdf.setFontSize(16); pdf.text('KYC Documents', 105, 16, { align: 'center' });
  pdf.setFontSize(9); pdf.text(`Prepared with Saathi on ${new Date().toLocaleDateString('en-IN')}. Aadhaar number masked.`, 105, 22, { align: 'center' });
  const w = 120, h = w / 1.586; let y = 30;
  for (const key of ['aadhaarFront', 'aadhaarBack', 'pan']) {
    if (!cards[key]) continue;
    pdf.setFontSize(10); pdf.text(labels[key], 45, y - 1.5);
    pdf.addImage(cards[key].toDataURL('image/jpeg', 0.85), 'JPEG', 45, y, w, h);
    pdf.setDrawColor(150); pdf.rect(45, y, w, h);
    y += h + 12;
  }
  return pdf;
}
