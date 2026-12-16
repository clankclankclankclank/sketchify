// Shared by the interactive canvas and the batch worker.
self.drawSketch = function(img, S, out, q, cache) {
'use strict';
const ctx = out.getContext('2d');
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

// ---------- gaussian blur (3 box passes, edge-clamped) ----------
function boxes(sigma, n) {
  const wi = Math.sqrt(12 * sigma * sigma / n + 1); let wl = Math.floor(wi); if (wl % 2 === 0) wl--;
  const wu = wl + 2, m = Math.round((12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4));
  return Array.from({ length: n }, (_, i) => (i < m ? wl : wu));
}
function boxH(s, d, w, h, r) {
  const k = 1 / (r + r + 1);
  for (let i = 0; i < h; i++) {
    let ti = i * w, li = ti, ri = ti + r; const fv = s[ti], lv = s[ti + w - 1]; let v = (r + 1) * fv;
    for (let j = 0; j < r; j++) v += s[ti + j];
    for (let j = 0; j <= r; j++) { v += s[ri++] - fv; d[ti++] = v * k; }
    for (let j = r + 1; j < w - r; j++) { v += s[ri++] - s[li++]; d[ti++] = v * k; }
    for (let j = w - r; j < w; j++) { v += lv - s[li++]; d[ti++] = v * k; }
  }
}
function boxV(s, d, w, h, r) {
  const k = 1 / (r + r + 1);
  for (let i = 0; i < w; i++) {
    let ti = i, li = ti, ri = ti + r * w; const fv = s[ti], lv = s[ti + w * (h - 1)]; let v = (r + 1) * fv;
    for (let j = 0; j < r; j++) v += s[ti + j * w];
    for (let j = 0; j <= r; j++) { v += s[ri] - fv; ri += w; d[ti] = v * k; ti += w; }
    for (let j = r + 1; j < h - r; j++) { v += s[ri] - s[li]; ri += w; li += w; d[ti] = v * k; ti += w; }
    for (let j = h - r; j < h; j++) { v += lv - s[li]; li += w; d[ti] = v * k; ti += w; }
  }
}
function blur(src, w, h, sigma) {
  const a = Float32Array.from(src); if (sigma < .4 || w < 2 || h < 2) return a;
  const b = new Float32Array(a.length), lim = Math.floor(Math.min(w, h) / 2) - 1;
  for (const bw of boxes(sigma, 3)) { const r = Math.min(lim, (bw - 1) >> 1); boxH(a, b, w, h, r); boxV(b, a, w, h, r); }
  return a;
}
function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function prep(q) {
  const sc = Math.min(1, q / Math.max(img.width, img.height));
  const w = Math.max(2, Math.round(img.width * sc)), h = Math.max(2, Math.round(img.height * sc));
  const c = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w,h) : document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(img, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data, n = w * h, gray = new Float32Array(n), R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0; i < n; i++) { const r = px[i * 4] / 255, gg = px[i * 4 + 1] / 255, b = px[i * 4 + 2] / 255; R[i] = r; G[i] = gg; B[i] = b; gray[i] = .299 * r + .587 * gg + .114 * b; }
  const k = Math.max(w, h) / 1000, soft = 2.2 * k;
  const nr = rng(S.seed), fine = new Float32Array(n), wob = new Float32Array(n);
  for (let i = 0; i < n; i++) { fine[i] = nr(); wob[i] = nr(); }
  const fineB = blur(fine, w, h, .7), wobB = blur(wob, w, h, 26 * k);
  let lo = 1, hi = 0; for (let i = 0; i < n; i++) { lo = Math.min(lo, fineB[i]); hi = Math.max(hi, fineB[i]); }
  for (let i = 0; i < n; i++) fineB[i] = (fineB[i] - lo) / (hi - lo || 1);
  lo = 1; hi = 0; for (let i = 0; i < n; i++) { lo = Math.min(lo, wobB[i]); hi = Math.max(hi, wobB[i]); }
  for (let i = 0; i < n; i++) wobB[i] = (wobB[i] - lo) / (hi - lo || 1);
  cache = { q, w, h, n, k, gray, R: blur(R, w, h, soft), G: blur(G, w, h, soft), B: blur(B, w, h, soft), fine: fineB, wob: wobB };
}
function tone(c) {
  const g = new Float32Array(c.n), b = S.bright, ct = S.contrast;
  for (let i = 0; i < c.n; i++) g[i] = clamp((c.gray[i] - .5) * ct + .5 + b);
  return g;
}
function mPencil(c, g, charcoal) {
  const inv = new Float32Array(c.n); for (let i = 0; i < c.n; i++) inv[i] = 1 - g[i];
  const bl = blur(inv, c.w, c.h, S.detail * .55 * c.k + .5), v = new Float32Array(c.n), st = S.strength;
  for (let i = 0; i < c.n; i++) {
    let d = clamp(g[i] / (1.004 - bl[i]));
    d = Math.pow(d, 1 + (st - 1) * 1.2 + (charcoal ? .9 : 0));
    d *= 1 - (1 - g[i]) * (charcoal ? .25 : .55) * Math.min(st, 1.6);
    if (charcoal) d = d * .72 + g[i] * .28 * (1 - st * .3);
    v[i] = clamp(d);
  }
  if (charcoal) { const sm = blur(v, c.w, c.h, 1.4 * c.k); for (let i = 0; i < c.n; i++) v[i] = clamp(v[i] * .55 + sm[i] * .45); }
  return v;
}
function edges(c, g, s, thr, p) {
  const g1 = blur(g, c.w, c.h, s), g2 = blur(g, c.w, c.h, s * 1.6), v = new Float32Array(c.n), ph = 12 * p;
  for (let i = 0; i < c.n; i++) { const e = (1 + 22) * g1[i] - 22 * g2[i]; v[i] = e >= thr ? 1 : clamp(1 + Math.tanh(ph * (e - thr))); }
  return v;
}
function mInk(c, g) {
  const v = edges(c, g, (S.detail * .2 + .6) * c.k, S.thr, S.sharp), sm = blur(g, c.w, c.h, 3 * c.k);
  for (let i = 0; i < c.n; i++) { const d = Math.pow(1 - sm[i], 1.6) * S.shade * .65; v[i] = clamp(v[i] * (1 - d) ); }
  return v;
}
function mHatch(c, g) {
  const sm = blur(g, c.w, c.h, 1.5 * c.k), ed = edges(c, g, 1.1 * c.k, .5, 1), v = new Float32Array(c.n), sp = S.spacing * c.k, wt = S.weight * c.k * 1.5;
  const ang = [Math.PI / 4, -Math.PI / 4, 0, Math.PI / 2].map((a) => [Math.cos(a), Math.sin(a)]), th = [.26, .45, .63, .8].map((t) => t * (1.25 - S.shade * .5));
  const wa = S.wobble * 2.2 * c.k;
  for (let y = 0, i = 0; y < c.h; y++) for (let x = 0; x < c.w; x++, i++) {
    const d = 1 - sm[i]; let cov = 0;
    for (let l = 0; l < 4; l++) {
      if (d <= th[l]) break;
      const t = x * ang[l][0] + y * ang[l][1] + (c.wob[i] - .5) * wa * 6 + (c.fine[i] - .5) * wa * .5;
      let m = ((t % sp) + sp) % sp; m = Math.abs(m - sp / 2);
      const w = wt * (.55 + Math.min(1, (d - th[l]) * 2.4));
      cov = Math.max(cov, clamp(w / 2 - m + .5));
    }
    v[i] = clamp(1 - cov) * (1 - (1 - ed[i]) * .9 * (.4 + S.shade * .6));
  }
  return v;
}
function mHalf(c, g) {
  const cell = S.cell * c.k, bl = blur(g, c.w, c.h, cell * .45), a = S.angle * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), v = new Float32Array(c.n);
  for (let y = 0, i = 0; y < c.h; y++) for (let x = 0; x < c.w; x++, i++) {
    const u = x * ca + y * sa, w2 = -x * sa + y * ca, cu = (Math.floor(u / cell) + .5) * cell, cw = (Math.floor(w2 / cell) + .5) * cell;
    const sx = clamp(Math.round(cu * ca - cw * sa), 0, c.w - 1), sy = clamp(Math.round(cu * sa + cw * ca), 0, c.h - 1);
    const d = 1 - bl[sy * c.w + sx], r = cell * .74 * Math.sqrt(clamp(d)) * S.gain, dist = Math.hypot(u - cu, w2 - cw);
    v[i] = 1 - clamp(r - dist + .5);
  }
  return v;
}
function mStipple(c, g) {
  const sm = blur(g, c.w, c.h, 1.3 * c.k), v = new Float32Array(c.n).fill(1), cell = Math.max(2, 3.4 * c.k / Math.sqrt(S.dens)), R = S.dsize * c.k * .85, r = rng(S.seed + 101);
  for (let cy = 0; cy < c.h; cy += cell) for (let cx = 0; cx < c.w; cx += cell) {
    const px = Math.min(c.w - 1, cx + cell / 2 | 0), py = Math.min(c.h - 1, cy + cell / 2 | 0), d = 1 - sm[py * c.w + px];
    if (r() > clamp(Math.pow(d, 1.15) * 1.15)) continue;
    const x = cx + r() * cell, y = cy + r() * cell, x0 = Math.max(0, Math.floor(x - R - 1)), x1 = Math.min(c.w - 1, Math.ceil(x + R + 1)), y0 = Math.max(0, Math.floor(y - R - 1)), y1 = Math.min(c.h - 1, Math.ceil(y + R + 1));
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) { const cov = clamp(R - Math.hypot(xx + .5 - x, yy + .5 - y) + .5), i = yy * c.w + xx; if (1 - cov < v[i]) v[i] = 1 - cov; }
  }
  return v;
}
function mLino(c, g) {
  const t = blur(g, c.w, c.h, 2 * c.k), v = new Float32Array(c.n), sp = S.carve * c.k, cut = S.cut;
  for (let y = 0, i = 0; y < c.h; y++) for (let x = 0; x < c.w; x++, i++) {
    const tv = t[i]; let ink = clamp((cut - tv) / (.05 + .02 * c.k) + .5);
    if (tv < cut + .38 && ink < 1) {
      const wob = (c.wob[i] - .5) * sp * 3 + Math.sin(x * .021 / c.k + (c.wob[i]) * 6) * sp * .35;
      let m = ((y + wob) % sp + sp) % sp; m = Math.abs(m - sp / 2);
      const w = sp * .5 * clamp(1 - (tv - cut) / .38) * 1.05;
      ink = Math.max(ink, clamp(w / 2 - m + .5));
    }
    v[i] = 1 - ink;
  }
  return v;
}
function mComic(c, g) {
  const t = blur(g, c.w, c.h, 2.2 * c.k), ed = edges(c, g, 1.2 * c.k, S.thr, S.sharp), v = new Float32Array(c.n), L = Math.round(S.levels);
  for (let i = 0; i < c.n; i++) { const band = Math.min(L - 1, Math.floor(clamp(t[i]) * L)); v[i] = (.12 + .88 * band / (L - 1)) * (.35 + .65 * ed[i]); }
  return v;
}
function compose(c, v) {
  const P = hex(S.paper), K = hex(S.inkc), id = ctx.createImageData(c.w, c.h), d = id.data, gr = S.grain, col = S.colour;
  const dark = (P[0] + P[1] + P[2]) < (K[0] + K[1] + K[2]);
  for (let i = 0; i < c.n; i++) {
    const nz = c.fine[i];
    let ink = 1 - v[i]; ink = clamp(ink * (1 - gr * .65 + gr * 1.3 * nz));
    const j = i * 4;
    for (let ch = 0; ch < 3; ch++) {
      let kc = K[ch];
      if (col > 0) { const t = (ch === 0 ? c.R : ch === 1 ? c.G : c.B)[i]; const lum = (c.R[i] + c.G[i] + c.B[i]) / 3, sat = clamp(.5 + (t - lum) * 2.4 + (lum - .5) * .2); kc = kc + (clamp(dark ? .55 + t * .45 : sat * .85) - kc) * col; }
      let o = P[ch] + (kc - P[ch]) * ink;
      o *= 1 + (nz - .5) * gr * .12;
      d[j + ch] = clamp(o) * 255;
    }
    d[j + 3] = 255;
  }
  out.width = c.w; out.height = c.h; ctx.putImageData(id, 0, 0);

}
function renderFrame(q){
 if(!cache||cache.q!==q)prep(q);
 const c=cache,g=tone(c);
 const engines={pencil:()=>mPencil(c,g,false),charcoal:()=>mPencil(c,g,true),ink:()=>mInk(c,g),hatch:()=>mHatch(c,g),stipple:()=>mStipple(c,g),linocut:()=>mLino(c,g),comic:()=>mComic(c,g),halftone:()=>mHalf(c,g)};
 compose(c,(engines[S.mode]||engines.halftone)());return c;
}

return renderFrame(q);
};
