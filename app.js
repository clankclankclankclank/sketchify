/* Sketchify — photo -> pencil / charcoal / ink / crosshatch / halftone. Pure canvas, no build, no uploads. */
(() => {
'use strict';
const $ = (s) => document.querySelector(s);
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

// ---------- state ----------
const PAPERS = { 'Warm paper': ['#f6f0e3', '#2a2622'], 'White': ['#fbfbfa', '#1d1f24'], 'Sketchbook': ['#efe6d2', '#3b3631'], 'Kraft': ['#c9a57a', '#2b1d12'], 'Blueprint': ['#1d4e89', '#e8f1ff'], 'Chalkboard': ['#27332e', '#f1f3ee'], 'Newsprint': ['#d9d6cc', '#202020'] };
const D = { mode: 'pencil', detail: 9, strength: 1, bright: 0, contrast: 1.15, thr: .5, sharp: 1, spacing: 7, weight: 1, wobble: 1, cell: 9, angle: 45, gain: 1, colour: 0, grain: .45, shade: .5, dens: 1, dsize: 1.2, cut: .35, carve: 7, levels: 3, paper: '#f6f0e3', inkc: '#2a2622', quality: 1400, seed: 11 };
let S = Object.assign({}, D);
try { Object.assign(S, JSON.parse(localStorage.getItem('sketchify.v1') || '{}')); } catch (e) {}
const persist = () => { try { localStorage.setItem('sketchify.v1', JSON.stringify(S)); } catch (e) {} };
const MODES = [
  ['pencil', 'Pencil', '<path d="M4 20l1-5L16 4l4 4L9 19z"/><path d="M14 6l4 4"/>'],
  ['charcoal', 'Charcoal', '<path d="M5 18c3-8 7-12 14-13-1 7-5 11-12 14z"/>'],
  ['ink', 'Ink', '<path d="M12 3c4 5 6 8 6 11a6 6 0 01-12 0c0-3 2-6 6-11z"/>'],
  ['hatch', 'Crosshatch', '<path d="M4 8l8-4M4 14l12-6M4 20l16-8M10 20l10-5M16 20l4-2"/>'],
  ['stipple', 'Stipple', '<circle cx="6" cy="7" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="18" cy="8" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="13" r="1"/><circle cx="6" cy="17" r="1"/><circle cx="12" cy="19" r="1"/><circle cx="18" cy="18" r="1"/>'],
  ['linocut', 'Linocut', '<path d="M4 6c5-3 11 3 16 0M4 12c5-3 11 3 16 0M4 18c5-3 11 3 16 0"/>'],
  ['comic', 'Comic', '<path d="M4 4h16v16H4zM4 12h16M12 4v16"/>'],
  ['halftone', 'Halftone', '<circle cx="6" cy="6" r="2"/><circle cx="14" cy="6" r="1.2"/><circle cx="6" cy="14" r="1.2"/><circle cx="14" cy="14" r="2.6"/><circle cx="19" cy="19" r="1.6"/>'],
];
const ALL = ['pencil', 'charcoal', 'ink', 'hatch', 'stipple', 'linocut', 'comic', 'halftone'];
const CTRL = [
  { sec: 'Tone', items: [
    { id: 'bright', l: 'Brightness', min: -.4, max: .4, step: .01 },
    { id: 'contrast', l: 'Contrast', min: .5, max: 2.5, step: .01 },
  ]},
  { sec: 'Line work', items: [
    { id: 'detail', l: 'Softness / detail', min: 1, max: 40, step: .5, m: ['pencil', 'charcoal', 'ink'] },
    { id: 'strength', l: 'Strength', min: .3, max: 2, step: .01, m: ['pencil', 'charcoal'] },
    { id: 'thr', l: 'Line threshold', min: .2, max: .9, step: .01, m: ['ink', 'comic'] },
    { id: 'sharp', l: 'Edge sharpness', min: .3, max: 3, step: .05, m: ['ink', 'comic'] },
    { id: 'dens', l: 'Dot density', min: .4, max: 2.5, step: .05, m: ['stipple'] },
    { id: 'dsize', l: 'Dot size', min: .6, max: 3, step: .05, m: ['stipple'] },
    { id: 'cut', l: 'Black level', min: .15, max: .7, step: .01, m: ['linocut'] },
    { id: 'carve', l: 'Carve spacing', min: 3, max: 16, step: .5, m: ['linocut'] },
    { id: 'levels', l: 'Tone levels', min: 2, max: 6, step: 1, m: ['comic'] },
    { id: 'shade', l: 'Shading', min: 0, max: 1, step: .02, m: ['ink', 'hatch'] },
    { id: 'spacing', l: 'Line spacing', min: 3, max: 22, step: .5, m: ['hatch'] },
    { id: 'weight', l: 'Line weight', min: .4, max: 2.5, step: .05, m: ['hatch'] },
    { id: 'wobble', l: 'Hand wobble', min: 0, max: 3, step: .05, m: ['hatch'] },
    { id: 'cell', l: 'Dot size', min: 4, max: 30, step: .5, m: ['halftone'] },
    { id: 'angle', l: 'Screen angle (°)', min: 0, max: 90, step: 1, m: ['halftone'] },
    { id: 'gain', l: 'Dot gain', min: .5, max: 1.6, step: .02, m: ['halftone'] },
  ]},
  { sec: 'Colour & texture', items: [
    { id: 'colour', l: 'Colour from photo', min: 0, max: 1, step: .02 },
    { id: 'grain', l: 'Paper / pencil grain', min: 0, max: 1, step: .02 },
  ]},
];

// ---------- DOM ----------
const out = $('#out'), orig = $('#orig'), ctx = out.getContext('2d', { willReadFrequently: true }), octx = orig.getContext('2d');
let img = null, cache = null, pending = 0, busy = false;

function buildPanel() {
  const p = $('#panel');
  let h = '<div class="sec"><h3>Style</h3><div class="modes" id="modes"></div></div>';
  for (const g of CTRL) {
    h += `<div class="sec"><h3>${g.sec}</h3>` + g.items.map((c) => `<div class="f" data-m="${(c.m || ALL).join(' ')}"><label for="c_${c.id}">${c.l}<span class="val" id="v_${c.id}"></span></label><input type="range" id="c_${c.id}" min="${c.min}" max="${c.max}" step="${c.step}"></div>`).join('') + '</div>';
  }
  h += `<div class="sec"><h3>Paper &amp; ink</h3><div class="f"><label>Paper preset</label><select id="paperSel">${Object.keys(PAPERS).map((k) => `<option>${k}</option>`).join('')}<option>Custom</option></select></div>
  <div class="cols"><div class="f"><label>Paper</label><input type="color" id="paperC"></div><div class="f"><label>Ink</label><input type="color" id="inkC"></div></div></div>
  <div class="sec"><h3>Output</h3><div class="f"><label>Resolution</label><select id="qual"><option value="900">Fast · 900 px</option><option value="1400">Standard · 1400 px</option><option value="2200">High · 2200 px</option><option value="3200">Ultra · 3200 px</option></select></div>
  <div class="cols"><button class="mini" id="reseed">↻ New texture</button><button class="mini" id="reset">Reset</button></div></div>`;
  p.innerHTML = h;
  $('#modes').innerHTML = MODES.map(([k, l, svg]) => `<button class="mode" data-k="${k}"><svg viewBox="0 0 24 24">${svg}</svg>${l}</button>`).join('');
  for (const g of CTRL) for (const c of g.items) {
    const el = $('#c_' + c.id);
    el.oninput = () => { S[c.id] = +el.value; $('#v_' + c.id).textContent = (+el.value).toFixed(c.step < 1 ? 2 : 0).replace(/\.00$/, ''); render(true); };
  }
  $('#modes').onclick = (e) => { const b = e.target.closest('.mode'); if (b) { S.mode = b.dataset.k; sync(); render(); } };
  $('#paperSel').onchange = (e) => { const v = PAPERS[e.target.value]; if (v) { S.paper = v[0]; S.inkc = v[1]; sync(); render(); } };
  $('#paperC').oninput = (e) => { S.paper = e.target.value; $('#paperSel').value = 'Custom'; render(); };
  $('#inkC').oninput = (e) => { S.inkc = e.target.value; $('#paperSel').value = 'Custom'; render(); };
  $('#qual').onchange = (e) => { S.quality = +e.target.value; cache = null; render(); };
  $('#reseed').onclick = () => { S.seed = Math.floor(Math.random() * 99999); cache = null; render(); };
  $('#reset').onclick = () => { S = Object.assign({}, D); sync(); cache = null; render(); };
}
function sync() {
  for (const g of CTRL) for (const c of g.items) { const el = $('#c_' + c.id); el.value = S[c.id]; $('#v_' + c.id).textContent = (+S[c.id]).toFixed(c.step < 1 ? 2 : 0).replace(/\.00$/, ''); }
  document.querySelectorAll('.mode').forEach((b) => b.classList.toggle('on', b.dataset.k === S.mode));
  document.querySelectorAll('.f[data-m]').forEach((f) => f.classList.toggle('hide', !f.dataset.m.split(' ').includes(S.mode)));
  $('#paperC').value = S.paper; $('#inkC').value = S.inkc; $('#qual').value = S.quality;
  const m = Object.entries(PAPERS).find(([, v]) => v[0] === S.paper && v[1] === S.inkc); $('#paperSel').value = m ? m[0] : 'Custom';
}

const PRESETS = {
  'Graphite': { mode: 'pencil', detail: 9, strength: 1, contrast: 1.15, colour: 0, grain: .5, paper: '#f6f0e3', inkc: '#2a2622' },
  'Charcoal': { mode: 'charcoal', detail: 12, strength: 1.2, contrast: 1.3, colour: 0, grain: .8, paper: '#efe6d2', inkc: '#1a1816' },
  'Ink wash': { mode: 'ink', thr: .5, sharp: 1.2, shade: .5, colour: 0, grain: .25, paper: '#fbfbfa', inkc: '#1d1f24' },
  'Etching': { mode: 'hatch', spacing: 6, weight: 1, wobble: 1.2, shade: .5, colour: 0, grain: .35, paper: '#efe6d2', inkc: '#3b3631' },
  'Blueprint': { mode: 'ink', thr: .55, sharp: 1.4, shade: .35, colour: 0, grain: .2, paper: '#1d4e89', inkc: '#e8f1ff' },
  'Chalk': { mode: 'charcoal', detail: 10, strength: 1.1, contrast: 1.3, colour: 0, grain: .9, paper: '#27332e', inkc: '#f1f3ee' },
  'Stipple': { mode: 'stipple', dens: 1.6, dsize: 1.5, contrast: 1.35, colour: 0, grain: .3, paper: '#fbfbfa', inkc: '#1d1f24' },
  'Linocut': { mode: 'linocut', cut: .34, carve: 7, contrast: 1.3, colour: 0, grain: .5, paper: '#efe6d2', inkc: '#17120f' },
  'Comic': { mode: 'comic', levels: 4, thr: .5, sharp: 1.5, colour: .9, grain: .25, paper: '#fbfbfa', inkc: '#1d1f24' },
  'Pop print': { mode: 'halftone', cell: 10, angle: 45, gain: 1.1, colour: 1, grain: .3, paper: '#f6f0e3', inkc: '#1d1f24' },
  'Colour pencil': { mode: 'pencil', detail: 7, strength: .9, colour: .85, grain: .6, paper: '#fbfbfa', inkc: '#2a2622' },
};
for (const [n, p] of Object.entries(PRESETS)) { const b = document.createElement('button'); b.textContent = n; b.onclick = () => { S = Object.assign({}, D, { quality: S.quality, seed: S.seed }, p); sync(); render(); }; $('#presets').appendChild(b); }


function validatePreset(box) {
  if(!box || box.format!=='sketchify-preset' || box.version!==1 || !box.settings || typeof box.settings!=='object') throw Error('Invalid Sketchify preset');
  const p=box.settings, next={...D};
  if(!ALL.includes(p.mode))throw Error('Unknown drawing mode');
  next.mode=p.mode;
  for(const g of CTRL)for(const c of g.items){
    const v=p[c.id];if(typeof v!=='number'||!Number.isFinite(v)||v<c.min||v>c.max||(c.id==='levels'&&!Number.isInteger(v)))throw Error('Invalid setting: '+c.id);
    next[c.id]=v;
  }
  for(const k of ['paper','inkc']){if(typeof p[k]!=='string'||!/^#[a-f0-9]{6}$/i.test(p[k]))throw Error('Invalid color');next[k]=p[k];}
  if(![900,1400,2200,3200].includes(p.quality)||!Number.isInteger(p.seed)||p.seed<0||p.seed>4294967295)throw Error('Invalid quality or seed');
  next.quality=p.quality;next.seed=p.seed;return next;
}
$('#presetExport').onclick=()=>{
  const file=new Blob([JSON.stringify({format:'sketchify-preset',version:1,settings:S},null,2)],{type:'application/json'});
  const url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download='sketchify-'+S.mode+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
$('#presetImport').onchange=async e=>{
  const file=e.target.files?.[0],status=$('#presetStatus');if(!file)return;
  try{if(file.size>16384)throw Error('Preset is too large');const next=validatePreset(JSON.parse(await file.text()));S=next;cache=null;sync();persist();render();status.textContent='Preset loaded.';}
  catch(err){status.textContent=err.message;}finally{e.target.value='';}
};

// ---------- image loading ----------
function setImage(im) {
  if(batchBusy)return;
  img = im; cache = null; strokes=[]; activeStroke=null;
  octx.canvas.width = im.width; octx.canvas.height = im.height;
  render();
}
let loadGeneration = 0;
function loadFile(f) {
  if (batchBusy || !f || !/^image\//.test(f.type)) return;
  const generation = ++loadGeneration;
  const u = URL.createObjectURL(f), im = new Image();
  im.onload = () => { try { if (generation === loadGeneration) setImage(im); } finally { URL.revokeObjectURL(u); } }; im.onerror = () => { URL.revokeObjectURL(u); if (generation === loadGeneration && !batchBusy) $('#status').textContent = 'Could not decode this image.'; }; im.src = u;
}
function sample() {
  const W = 1400, H = 940, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), r = rng(5);
  let gr = g.createLinearGradient(0, 0, 0, H * .62); gr.addColorStop(0, '#6aa3d6'); gr.addColorStop(1, '#fbe3b8'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  gr = g.createRadialGradient(W * .72, H * .3, 5, W * .72, H * .3, 220); gr.addColorStop(0, '#fffbe8'); gr.addColorStop(.25, '#ffe9a8'); gr.addColorStop(1, 'rgba(255,225,150,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fffdf2'; g.beginPath(); g.arc(W * .72, H * .3, 46, 0, 7); g.fill();
  const ridge = (base, amp, col1, col2, seed, rough) => {
    const rr = rng(seed), ph = [rr() * 9, rr() * 9, rr() * 9]; g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W; x += 6) { const y = base - amp * (Math.sin(x * .0042 + ph[0]) * .55 + Math.sin(x * .011 + ph[1]) * .3 + Math.sin(x * .031 + ph[2]) * rough); g.lineTo(x, y); }
    g.lineTo(W, H); g.closePath(); const gg = g.createLinearGradient(0, base - amp, 0, base + 60); gg.addColorStop(0, col1); gg.addColorStop(1, col2); g.fillStyle = gg; g.fill();
  };
  ridge(H * .46, 150, '#e7eef7', '#8fa6c4', 2, .12); ridge(H * .55, 120, '#9bb0a0', '#52705f', 3, .15); ridge(H * .62, 80, '#4d7a58', '#2f5a41', 4, .2);
  gr = g.createLinearGradient(0, H * .64, 0, H); gr.addColorStop(0, '#9ec4d8'); gr.addColorStop(1, '#27506b'); g.fillStyle = gr; g.fillRect(0, H * .64, W, H);
  g.globalAlpha = .35; g.fillStyle = '#fff'; for (let i = 0; i < 90; i++) g.fillRect(r() * W, H * .66 + r() * H * .3, 40 + r() * 120, 2); g.globalAlpha = 1;
  g.fillStyle = '#8a6a48'; g.beginPath(); g.moveTo(0, H); g.lineTo(0, H * .82); g.quadraticCurveTo(W * .3, H * .74, W * .52, H * .86); g.lineTo(W * .6, H); g.fill();
  const pine = (x, y, s) => { g.fillStyle = '#1f3d2b'; g.fillRect(x - s * .04, y, s * .08, s * .3); for (let i = 0; i < 5; i++) { const w = s * (.16 + i * .07), yy = y - s * (.9 - i * .17); g.beginPath(); g.moveTo(x, yy - s * .3); g.lineTo(x + w, yy + s * .12); g.lineTo(x - w, yy + s * .12); g.fill(); } };
  pine(W * .12, H * .9, 330); pine(W * .24, H * .93, 250); pine(W * .88, H * .88, 300); pine(W * .78, H * .93, 200); pine(W * .05, H * .97, 200);
  const generation = ++loadGeneration;
  const im = new Image(); im.onload = () => { if (generation === loadGeneration) setImage(im); }; im.src = c.toDataURL();
}

// ---------- engine ----------
function prep(q) {
  const sc = Math.min(1, q / Math.max(img.width, img.height));
  const w = Math.max(2, Math.round(img.width * sc)), h = Math.max(2, Math.round(img.height * sc));
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(img, 0, 0, w, h);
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
let batchBusy=false, strokes=[], activeStroke=null;
const drawingLayer=document.createElement('canvas');
function applyMask(){
 if(!drawingLayer.width||drawingLayer.width!==out.width||drawingLayer.height!==out.height)return;
 ctx.clearRect(0,0,out.width,out.height);ctx.drawImage(drawingLayer,0,0);
 if(!strokes.length)return;
 const mask=document.createElement('canvas');mask.width=out.width;mask.height=out.height;
 const g=mask.getContext('2d');g.lineCap='round';g.lineJoin='round';
 for(const s of strokes){
   g.globalCompositeOperation=s.erase?'destination-out':'source-over';g.strokeStyle='white';g.fillStyle='white';g.lineWidth=s.size*Math.min(mask.width,mask.height);g.globalAlpha=s.opacity;
   const points=s.points;if(!points.length)continue;
   g.beginPath();g.moveTo(points[0][0]*mask.width,points[0][1]*mask.height);
   for(const p of points.slice(1))g.lineTo(p[0]*mask.width,p[1]*mask.height);
   if(points.length===1){g.arc(points[0][0]*mask.width,points[0][1]*mask.height,g.lineWidth/2,0,Math.PI*2);g.fill();}else g.stroke();
 }
 const layer=document.createElement('canvas');layer.width=out.width;layer.height=out.height;const l=layer.getContext('2d');
 l.drawImage(orig,0,0);l.globalCompositeOperation='destination-in';l.drawImage(mask,0,0);ctx.drawImage(layer,0,0);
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
  orig.width = c.w; orig.height = c.h; octx.drawImage(img, 0, 0, c.w, c.h);
  drawingLayer.width=c.w;drawingLayer.height=c.h;drawingLayer.getContext('2d').putImageData(id,0,0);applyMask();
}

// ---------- render loop ----------
function renderFrame(q){
 if(!cache||cache.q!==q)prep(q);
 const c=cache,g=tone(c);
 const engines={pencil:()=>mPencil(c,g,false),charcoal:()=>mPencil(c,g,true),ink:()=>mInk(c,g),hatch:()=>mHatch(c,g),stipple:()=>mStipple(c,g),linocut:()=>mLino(c,g),comic:()=>mComic(c,g),halftone:()=>mHalf(c,g)};
 compose(c,(engines[S.mode]||engines.halftone)());return c;
}
let fast = false, settle = 0, renderTimer = 0;
function render(drag) {
  if (!img || batchBusy) return;
  fast = !!drag; clearTimeout(settle); if (drag) settle = setTimeout(() => render(false), 380);
  cancelAnimationFrame(pending); clearTimeout(renderTimer); $('#status').classList.add('busy'); $('#status').textContent = 'Drawing…';
  pending = requestAnimationFrame(() => { renderTimer = setTimeout(() => {
    if (batchBusy || !img) return;
    const t0 = performance.now();
    const q = fast ? Math.min(S.quality, 760) : S.quality;
    if (!cache || cache.q !== q) prep(q);
    const c = cache; renderFrame(q);
    persist();
    $('#status').classList.remove('busy'); $('#status').textContent = `${c.w} × ${c.h} · ${Math.round(performance.now() - t0)} ms`;
  }, 16); });
}

// ---------- IO ----------
$('#btnSvg').onclick=()=>{try{if(!img||$('#status').classList.contains('busy'))throw Error('Wait for the drawing to finish.');const scale=Math.min(1,1024/Math.max(out.width,out.height)),cv=document.createElement('canvas');cv.width=Math.max(1,Math.round(out.width*scale));cv.height=Math.max(1,Math.round(out.height*scale));const g=cv.getContext('2d');g.drawImage(out,0,0,cv.width,cv.height);const svg=window.SketchVector.vectorize(g.getImageData(0,0,cv.width,cv.height).data,cv.width,cv.height,S.paper,S.inkc);const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'})),a=document.createElement('a');a.href=url;a.download='sketchify-'+S.mode+'.svg';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);$('#status').textContent='Monochrome SVG exported.'}catch(e){$('#status').textContent=e.message}};
$('#file').onchange = (e) => { const file = e.target.files[0]; e.target.value = ''; loadFile(file); };
$('#btnPng').onclick = () => out.toBlob((b) => { if (!b) { $('#status').textContent = 'Image encoding failed. Try a smaller resolution.'; return; } const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `sketchify-${S.mode}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); });
$('#btnCopy').onclick = () => out.toBlob(async (b) => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]); $('#btnCopy').textContent = 'Copied ✓'; } catch (e) { $('#btnCopy').textContent = 'Not allowed'; } setTimeout(() => $('#btnCopy').textContent = 'Copy', 1500); });
$('#btnTheme').onclick = () => { const d = document.documentElement, cur = d.dataset.theme || (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light'), n = cur === 'dark' ? 'light' : 'dark'; d.dataset.theme = n; try { localStorage.setItem('sketchify.theme', n); } catch (e) {} };
const drop = $('#drop');
['dragenter', 'dragover'].forEach((t) => addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('on'); }));
['dragleave', 'drop'].forEach((t) => addEventListener(t, (e) => { e.preventDefault(); if (t === 'drop' || e.target === drop) drop.classList.remove('on'); }));
addEventListener('drop', (e) => loadFile(e.dataTransfer.files[0]));
addEventListener('paste', (e) => { const it = [...(e.clipboardData || {}).items || []].find((i) => /^image\//.test(i.type)); if (it) loadFile(it.getAsFile()); });

$('#btnSurprise').onclick = () => {
  const r = Math.random, pick = (a) => a[Math.floor(r() * a.length)], pp = pick(Object.values(PAPERS));
  S = Object.assign({}, D, { quality: S.quality, seed: Math.floor(r() * 99999) }, { mode: pick(ALL), paper: pp[0], inkc: pp[1], detail: 4 + r() * 18, strength: .8 + r() * .7, contrast: 1 + r() * .6, thr: .4 + r() * .25, sharp: .8 + r() * 1.2, spacing: 5 + r() * 6, weight: .8 + r() * 1, cell: 6 + r() * 10, angle: Math.floor(r() * 90), colour: r() > .55 ? r() : 0, grain: .2 + r() * .6, dens: .7 + r() * 1.2, dsize: .9 + r() * 1.2, cut: .28 + r() * .15, carve: 5 + r() * 6, levels: 3 + Math.floor(r() * 3) });
  sync(); render();
};
let zoom100 = false;
$('#btnZoom').onclick = () => { zoom100 = !zoom100; $('#stage').classList.toggle('z100', zoom100); $('#btnZoom').textContent = zoom100 ? 'Fit' : '100%'; };
$('#btnJpg').onclick = () => out.toBlob((b) => { if (!b) { $('#status').textContent = 'Image encoding failed. Try a smaller resolution.'; return; } const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `sketchify-${S.mode}.jpg`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, 'image/jpeg', .93);
const frame = $('#frame'), split = $('#split');
const setCmp = (v) => { v = clamp(v, 0, 100); $('#cmp').value = v; orig.style.clipPath = `inset(0 ${100 - v}% 0 0)`; split.style.left = v + '%'; split.classList.toggle('hide', v <= 0 || v >= 100); };
$('#cmp').oninput = (e) => setCmp(+e.target.value);
let dragging = false;
frame.addEventListener('pointerdown', (e) => { if(batchBusy)return;if($('#maskMode').value!=='compare'){if(strokes.length>=200){$('#status').textContent='Mask stroke limit reached. Undo or clear.';return;}setCmp(0);const b=out.getBoundingClientRect();activeStroke={erase:$('#maskMode').value==='erase',size:Number($('#brushSize').value)/100,opacity:Number($('#brushOpacity').value)/100,points:[[clamp((e.clientX-b.left)/b.width),clamp((e.clientY-b.top)/b.height)]]};strokes.push(activeStroke);frame.setPointerCapture(e.pointerId);applyMask();return;}dragging = true; frame.setPointerCapture(e.pointerId); const b = frame.getBoundingClientRect(); setCmp((e.clientX - b.left) / b.width * 100); });
frame.addEventListener('pointermove', (e) => { if(activeStroke){if(activeStroke.points.length>=2000)return;const b=out.getBoundingClientRect();activeStroke.points.push([clamp((e.clientX-b.left)/b.width),clamp((e.clientY-b.top)/b.height)]);applyMask();return;}if (!dragging) return; const b = frame.getBoundingClientRect(); setCmp((e.clientX - b.left) / b.width * 100); });
frame.addEventListener('pointerup', () => { dragging = false;activeStroke=null; });
frame.addEventListener('pointercancel',()=>{dragging=false;activeStroke=null;});
addEventListener('keydown', (e) => { if (batchBusy || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '') || document.activeElement?.isContentEditable) return; if (e.key === 's') $('#btnSurprise').click(); if (e.key === 'c') setCmp(+$('#cmp').value > 0 ? 0 : 50); });

$('#maskUndo').onclick=()=>{strokes.pop();activeStroke=null;applyMask();};
$('#maskClear').onclick=()=>{strokes=[];activeStroke=null;applyMask();};
$('#maskMode').onchange=()=>{setCmp(0);frame.style.touchAction=$('#maskMode').value==='compare'?'':'none';};
function loadBatchImage(file){return new Promise((resolve,reject)=>{const u=URL.createObjectURL(file),im=new Image();im.onload=()=>{URL.revokeObjectURL(u);resolve(im)};im.onerror=()=>{URL.revokeObjectURL(u);reject(Error('Cannot decode '+file.name))};im.src=u;});}
$('#batchFiles').onchange=async e=>{
 const files=[...e.target.files];e.target.value='';if(batchBusy||!files.length)return;
 if(files.length>12||files.some(f=>!/^image\//.test(f.type)||f.size>25*1024*1024)){ $('#status').textContent='Select up to 12 images, each below 25 MB.';return;}
 if(!confirm('Render '+files.length+' files using the current look? Brush masks are not applied to batch images.'))return;
 const previous=img,previousStrokes=strokes,header=document.querySelector('header');batchBusy=true;header.inert=true;$('#panel').inert=true;clearTimeout(settle);cancelAnimationFrame(pending);clearTimeout(renderTimer);
 const entries=[];let total=0;
 try{
   strokes=[];activeStroke=null;
   for(let i=0;i<files.length;i++){
     $('#status').textContent='Batch '+(i+1)+' / '+files.length;await new Promise(r=>setTimeout(r,30));
     img=await loadBatchImage(files[i]);cache=null;renderFrame(Math.min(2200,S.quality));
     const b=await new Promise((resolve,reject)=>out.toBlob(v=>v?resolve(v):reject(Error('PNG encoding failed')),'image/png'));total+=b.size;if(total>160*1024*1024)throw Error('Batch output exceeds 160 MB. Reduce quality or file count.');
     const name=(files[i].name.replace(/\.[^.]+$/,'').replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,80)||'image')+'-'+(i+1)+'.png';entries.push({name,bytes:new Uint8Array(await b.arrayBuffer())});
   }
   const u=URL.createObjectURL(window.SketchZip.makeZip(entries)),link=document.createElement('a');link.href=u;link.download='sketchify-batch.zip';link.click();setTimeout(()=>URL.revokeObjectURL(u),4000);
 }catch(err){alert(err.message);}finally{img=previous;strokes=previousStrokes;cache=null;header.inert=false;$('#panel').inert=false;batchBusy=false;render();}
};
buildPanel(); sync(); sample();
window.__sketchify = { get S() { return S; }, set: (o) => { Object.assign(S, o); sync(); render(); } };
})();
