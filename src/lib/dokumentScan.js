// Dokument-Scanner (seit 2.41): Ecken des Blattes finden und das Foto entzerren – ohne Fremdbibliothek, läuft im Browser.
// Ecken sind immer in Bildkoordinaten des geladenen Bildes (Pixel), Reihenfolge: oben links, oben rechts, unten rechts, unten links.

// Bild laden (mit Drehung aus den Fotodaten) und für die Weiterverarbeitung auf höchstens `max` Pixel Kantenlänge verkleinern.
export async function bildLaden(file, max = 3000) {
  let bitmap;
  try { bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch (e) {
    bitmap = await new Promise((resolve, reject) => {
      const img = new Image(); const url = URL.createObjectURL(file);
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = (err) => { URL.revokeObjectURL(url); reject(err); };
      img.src = url;
    });
  }
  const w = bitmap.width, h = bitmap.height;
  const f = Math.min(1, max / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * f)); c.height = Math.max(1, Math.round(h * f));
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#FFFFFF"; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bitmap, 0, 0, c.width, c.height);
  return c;
}

export function standardEcken(w, h, rand = 0.06) {
  const x0 = w * rand, x1 = w * (1 - rand), y0 = h * rand, y1 = h * (1 - rand);
  return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
}

// Otsu-Schwelle über ein Graubild (0–255).
function otsu(grau) {
  const hist = new Array(256).fill(0);
  for (let i = 0; i < grau.length; i++) hist[grau[i]]++;
  const total = grau.length;
  let summe = 0;
  for (let i = 0; i < 256; i++) summe += i * hist[i];
  let sB = 0, wB = 0, best = 0, schwelle = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue;
    const wF = total - wB; if (!wF) break;
    sB += t * hist[t];
    const mB = sB / wB, mF = (summe - sB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > best) { best = v; schwelle = t; }
  }
  return schwelle;
}

// Sucht das Blatt: hellste große zusammenhängende Fläche, daraus die vier äußersten Eckpunkte.
// Liefert { ecken, sicher } – `sicher` false, wenn nichts Brauchbares gefunden wurde (dann Standard-Ecken).
export function eckenFinden(canvas) {
  const W = canvas.width, H = canvas.height;
  const f = Math.min(1, 360 / Math.max(W, H));
  const w = Math.max(8, Math.round(W * f)), h = Math.max(8, Math.round(H * f));
  const k = document.createElement("canvas"); k.width = w; k.height = h;
  const kctx = k.getContext("2d"); kctx.drawImage(canvas, 0, 0, w, h);
  const px = kctx.getImageData(0, 0, w, h).data;
  let grau = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) grau[i] = (px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114) | 0;
  // Leicht glätten (Textstriche und Rauschen schlucken), zwei Durchgänge Boxfilter 5×5
  for (let d = 0; d < 2; d++) {
    const neu = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0, n = 0;
      for (let dy = -2; dy <= 2; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue; for (let dx = -2; dx <= 2; dx++) { const xx = x + dx; if (xx < 0 || xx >= w) continue; s += grau[yy * w + xx]; n++; } }
      neu[y * w + x] = (s / n) | 0;
    }
    grau = neu;
  }
  const t = otsu(grau);
  let maske = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) maske[i] = grau[i] > t ? 1 : 0;
  // Papier ist meist heller als der Untergrund; berührt „hell“ fast den ganzen Rand, ist es der Untergrund → umdrehen
  let rand = 0, randHell = 0;
  for (let x = 0; x < w; x++) { rand += 2; randHell += maske[x] + maske[(h - 1) * w + x]; }
  for (let y = 1; y < h - 1; y++) { rand += 2; randHell += maske[y * w] + maske[y * w + w - 1]; }
  if (randHell / rand > 0.6) for (let i = 0; i < w * h; i++) maske[i] = maske[i] ? 0 : 1;
  // Größte zusammenhängende Fläche (4er-Nachbarschaft)
  const marke = new Int32Array(w * h);
  let besteId = 0, besteGroesse = 0, id = 0;
  const stapel = new Int32Array(w * h);
  for (let start = 0; start < w * h; start++) {
    if (!maske[start] || marke[start]) continue;
    id++; let sp = 0, n = 0; stapel[sp++] = start; marke[start] = id;
    while (sp) {
      const p = stapel[--sp]; n++;
      const x = p % w, y = (p / w) | 0;
      if (x > 0 && maske[p - 1] && !marke[p - 1]) { marke[p - 1] = id; stapel[sp++] = p - 1; }
      if (x < w - 1 && maske[p + 1] && !marke[p + 1]) { marke[p + 1] = id; stapel[sp++] = p + 1; }
      if (y > 0 && maske[p - w] && !marke[p - w]) { marke[p - w] = id; stapel[sp++] = p - w; }
      if (y < h - 1 && maske[p + w] && !marke[p + w]) { marke[p + w] = id; stapel[sp++] = p + w; }
    }
    if (n > besteGroesse) { besteGroesse = n; besteId = id; }
  }
  const anteil = besteGroesse / (w * h);
  if (!besteId || anteil < 0.12 || anteil > 0.97) return { ecken: standardEcken(W, H), sicher: false };
  // Äußerste Punkte in den vier Diagonalrichtungen
  let tl = null, tr = null, br = null, bl = null, tlV = Infinity, trV = -Infinity, brV = -Infinity, blV = Infinity;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (marke[y * w + x] !== besteId) continue;
    const s = x + y, d = x - y;
    if (s < tlV) { tlV = s; tl = { x, y }; }
    if (s > brV) { brV = s; br = { x, y }; }
    if (d > trV) { trV = d; tr = { x, y }; }
    if (d < blV) { blV = d; bl = { x, y }; }
  }
  const sx = W / w, sy = H / h;
  const ecken = [tl, tr, br, bl].map((p) => ({ x: Math.min(W, Math.max(0, p.x * sx + sx / 2)), y: Math.min(H, Math.max(0, p.y * sy + sy / 2)) }));
  // Plausibilität: Viereck mit sinnvoller Fläche
  const fl = flaeche(ecken);
  if (fl < W * H * 0.1) return { ecken: standardEcken(W, H), sicher: false };
  return { ecken, sicher: true };
}

function flaeche(e) {
  let a = 0;
  for (let i = 0; i < 4; i++) { const p = e[i], q = e[(i + 1) % 4]; a += p.x * q.y - q.x * p.y; }
  return Math.abs(a) / 2;
}

// Gleichungssystem (Gauß) für die Perspektiv-Abbildung
function loese(A, b) {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let max = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[max][i])) max = r;
    [A[i], A[max]] = [A[max], A[i]]; [b[i], b[max]] = [b[max], b[i]];
    const d = A[i][i] || 1e-12;
    for (let r = i + 1; r < n; r++) {
      const m = A[r][i] / d;
      for (let c = i; c < n; c++) A[r][c] -= m * A[i][c];
      b[r] -= m * b[i];
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c];
    x[i] = s / (A[i][i] || 1e-12);
  }
  return x;
}

// Abbildung vom Ausgaberechteck (0..bw, 0..bh) auf das Viereck im Quellbild
function homografie(ecken, bw, bh) {
  const ziel = [[0, 0], [bw, 0], [bw, bh], [0, bh]];
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = ziel[i]; const { x: u, y: v } = ecken[i];
    A.push([x, y, 1, 0, 0, 0, -x * u, -y * u]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -x * v, -y * v]); b.push(v);
  }
  return loese(A, b);
}

const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);

// Ausgabegröße aus den Kantenlängen des Vierecks, höchstens `max` Pixel.
export function zielGroesse(ecken, max = 2200) {
  let bw = Math.max(dist(ecken[0], ecken[1]), dist(ecken[3], ecken[2]));
  let bh = Math.max(dist(ecken[0], ecken[3]), dist(ecken[1], ecken[2]));
  const f = Math.min(1, max / Math.max(bw, bh, 1));
  return { bw: Math.max(16, Math.round(bw * f)), bh: Math.max(16, Math.round(bh * f)) };
}

// Entzerrt das Viereck zu einem geraden Rechteck (bilinear). Gibt ein Canvas zurück.
export function entzerren(quelle, ecken, max = 2200) {
  const { bw, bh } = zielGroesse(ecken, max);
  const H = homografie(ecken, bw, bh);
  const sw = quelle.width, sh = quelle.height;
  const sd = quelle.getContext("2d").getImageData(0, 0, sw, sh).data;
  const aus = document.createElement("canvas"); aus.width = bw; aus.height = bh;
  const actx = aus.getContext("2d");
  const od = actx.createImageData(bw, bh); const o = od.data;
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const z = H[6] * x + H[7] * y + 1;
      let u = (H[0] * x + H[1] * y + H[2]) / z, v = (H[3] * x + H[4] * y + H[5]) / z;
      if (u < 0) u = 0; else if (u > sw - 1.001) u = sw - 1.001;
      if (v < 0) v = 0; else if (v > sh - 1.001) v = sh - 1.001;
      const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0;
      const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      const oi = (y * bw + x) * 4;
      o[oi] = sd[i00] * w00 + sd[i10] * w10 + sd[i01] * w01 + sd[i11] * w11;
      o[oi + 1] = sd[i00 + 1] * w00 + sd[i10 + 1] * w10 + sd[i01 + 1] * w01 + sd[i11 + 1] * w11;
      o[oi + 2] = sd[i00 + 2] * w00 + sd[i10 + 2] * w10 + sd[i01 + 2] * w01 + sd[i11 + 2] * w11;
      o[oi + 3] = 255;
    }
  }
  actx.putImageData(od, 0, 0);
  return aus;
}

// Filter: "original" (nichts), "dokument" (Helligkeit/Kontrast strecken, Papier weißer), "sw" (Schwarz-Weiß-Graustufen, kontrastreich).
export function filterAnwenden(canvas, art) {
  const out = document.createElement("canvas"); out.width = canvas.width; out.height = canvas.height;
  const ctx = out.getContext("2d"); ctx.drawImage(canvas, 0, 0);
  if (art === "original") return out;
  const d = ctx.getImageData(0, 0, out.width, out.height); const p = d.data;
  const n = out.width * out.height;
  const hist = new Array(256).fill(0);
  for (let i = 0; i < n; i++) hist[(p[i * 4] * 0.299 + p[i * 4 + 1] * 0.587 + p[i * 4 + 2] * 0.114) | 0]++;
  let acc = 0, lo = 0, hi = 255;
  for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= n * 0.02) { lo = i; break; } }
  acc = 0;
  for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc >= n * 0.25) { hi = i; break; } }  // Papierweiß: oberes Viertel als Weiß
  if (hi - lo < 40) { lo = 0; hi = 255; }
  const sp = 255 / (hi - lo);
  const grau = art === "sw";
  for (let i = 0; i < n; i++) {
    let r = p[i * 4], g = p[i * 4 + 1], b = p[i * 4 + 2];
    if (grau) { r = g = b = r * 0.299 + g * 0.587 + b * 0.114; }
    r = (r - lo) * sp; g = (g - lo) * sp; b = (b - lo) * sp;
    p[i * 4] = r < 0 ? 0 : r > 255 ? 255 : r; p[i * 4 + 1] = g < 0 ? 0 : g > 255 ? 255 : g; p[i * 4 + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
  }
  ctx.putImageData(d, 0, 0);
  return out;
}

export async function alsJpegDatei(canvas, qualitaet = 0.86) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", qualitaet));
  if (!blob) throw new Error("Bild konnte nicht erstellt werden.");
  const f = new File([blob], `scan_${Date.now()}.jpg`, { type: "image/jpeg" });
  f.ffwScan = true; // compressImage lässt Scans in Ruhe (sonst würde die Schrift unnötig weicher)
  return f;
}
