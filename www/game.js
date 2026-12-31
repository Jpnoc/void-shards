(() => {
'use strict';
const ROWS = 8, COLS = 8, TAU = Math.PI * 2;
const COLORS = [
  { name: 'Ruby',     light: '#ffd0da', c1: '#ff3d63', c2: '#7a0019', edge: '#4a0010', glow: '#ff1e4e' },
  { name: 'Amber',    light: '#ffe6c4', c1: '#ff9a1f', c2: '#8a3a00', edge: '#4d2000', glow: '#ff8a00' },
  { name: 'Topaz',    light: '#fffbe0', c1: '#ffe03a', c2: '#8f7000', edge: '#4d3c00', glow: '#ffd400' },
  { name: 'Emerald',  light: '#d6ffe9', c1: '#26f08c', c2: '#00653a', edge: '#003a20', glow: '#00ff88' },
  { name: 'Sapphire', light: '#d6ecff', c1: '#3d9bff', c2: '#0a2a8f', edge: '#06164d', glow: '#2b8cff' },
  { name: 'Amethyst', light: '#f3dcff', c1: '#c35cff', c2: '#4a0a85', edge: '#2a054d', glow: '#b23dff' },
];

// ---------- DOM ----------
const $ = id => document.getElementById(id);
const bgCv = $('bg'), bg = bgCv.getContext('2d');
const cv = $('game'), ctx = cv.getContext('2d');
const screens = ['screen-title', 'screen-map', 'screen-howto', 'screen-intro', 'screen-pause', 'screen-end', 'screen-continue', 'screen-store'];
function show(id) { screens.forEach(s => $(s).classList.toggle('hidden', s !== id)); }
function toast(msg, ms = 1800) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms); }
function vibrate(ms) { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} }

// ---------- persistence ----------
let progress = { unlocked: 1, stars: {} };
try { progress = Object.assign(progress, JSON.parse(localStorage.getItem('vs_progress') || '{}')); } catch (e) {}
function saveProgress() { try { localStorage.setItem('vs_progress', JSON.stringify(progress)); } catch (e) {} }

// ---------- layout ----------
let W = 0, H = 0, dpr = 1, cs = 48, ox = 0, oy = 0;
let sprites = [], tiles = [], nebula = null, crystals = {};
function resize() {
  // Rendering above 2x (1.5x on low-end phones) costs a lot of GPU time and heat for detail nobody can see.
  const lowEnd = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 3;
  dpr = Math.min(window.devicePixelRatio || 1, lowEnd ? 1.5 : 2);
  W = window.innerWidth; H = window.innerHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  bgCv.width = W; bgCv.height = H; // soft background: 1x is enough
  const top = 150, bottom = 86; // bottom leaves room for the booster bar
  cs = Math.floor(Math.min((W - 16) / COLS, (H - top - bottom) / ROWS, 76));
  ox = Math.round((W - cs * COLS) / 2);
  oy = Math.round(top + Math.max(0, (H - top - bottom - cs * ROWS) / 2));
  sprites = COLORS.map((_, i) => makeGemSprite(i, cs * dpr));
  startCutting(cs * dpr);
  tiles = [makeTileSprite(cs * dpr, false), makeTileSprite(cs * dpr, true)];
  nebula = makeNebula();
  makeStaticSprites();
}

// ---------- sprite generation ----------
function polygon(g, n, R, rot, dy = 0) { for (let i = 0; i < n; i++) { const a = rot + i * TAU / n; const x = Math.cos(a) * R, y = Math.sin(a) * R + dy; i ? g.lineTo(x, y) : g.moveTo(x, y); } }
function shapePath(g, type, R) {
  g.beginPath();
  switch (type) {
    case 0: g.moveTo(0, -R); g.lineTo(R * 0.82, -R * 0.15); g.lineTo(0, R); g.lineTo(-R * 0.82, -R * 0.15); break;
    case 1: polygon(g, 6, R * 0.95, -Math.PI / 2); break;
    case 2: for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * TAU / 10, r = i % 2 ? R * 0.52 : R * 1.02; const x = Math.cos(a) * r, y = Math.sin(a) * r + R * 0.06; i ? g.lineTo(x, y) : g.moveTo(x, y); } break;
    case 3: polygon(g, 8, R * 0.95, Math.PI / 8); break;
    case 4: g.arc(0, 0, R * 0.9, 0, TAU); break;
    case 5: polygon(g, 3, R * 1.08, -Math.PI / 2, R * 0.18); break;
  }
  g.closePath();
}
function shapePoints(type, R) {
  const pts = [], P = (n, r, rot, dy = 0) => { for (let i = 0; i < n; i++) { const a = rot + i * TAU / n; pts.push([Math.cos(a) * r, Math.sin(a) * r + dy]); } };
  switch (type) {
    case 0: pts.push([0, -R], [R * 0.82, -R * 0.15], [0, R], [-R * 0.82, -R * 0.15]); break;
    case 1: P(6, R * 0.95, -Math.PI / 2); break;
    case 2: for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * TAU / 10, r = i % 2 ? R * 0.52 : R * 1.02; pts.push([Math.cos(a) * r, Math.sin(a) * r + R * 0.06]); } break;
    case 3: P(8, R * 0.95, Math.PI / 8); break;
    case 4: P(20, R * 0.9, 0); break;
    case 5: P(3, R * 1.08, -Math.PI / 2, R * 0.18); break;
  }
  return pts;
}
function makeGemSprite(i, size) {
  // A cut gem: dark drop shadow, glowing body, bevelled facets lit from the top-left, a raised table and a specular glint.
  const S = Math.ceil(size * 1.6), c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'); g.translate(S / 2, S / 2);
  const R = size * 0.41, col = COLORS[i], pts = shapePoints(i, R);
  const path = (scale = 1, dx = 0, dy = 0) => { g.beginPath(); pts.forEach(([x, y], k) => k ? g.lineTo(x * scale + dx, y * scale + dy) : g.moveTo(x * scale + dx, y * scale + dy)); g.closePath(); };
  // drop shadow
  g.save(); g.fillStyle = 'rgba(0,0,0,0.55)'; g.filter = `blur(${Math.max(1, size * 0.05)}px)`; path(0.95, size * 0.04, size * 0.09); g.fill(); g.restore();
  // body with outer glow
  g.save(); g.shadowColor = col.glow; g.shadowBlur = size * 0.22; path();
  const body = g.createLinearGradient(-R, -R, R, R); body.addColorStop(0, col.light); body.addColorStop(0.35, col.c1); body.addColorStop(1, col.c2);
  g.fillStyle = body; g.fill(); g.restore();
  // bevel facets between the rim and the raised table
  const T = 0.56, tdx = -R * 0.05, tdy = -R * 0.07, n = pts.length;
  for (let k = 0; k < n; k++) {
    const [x1, y1] = pts[k], [x2, y2] = pts[(k + 1) % n];
    const nx = (y2 - y1), ny = -(x2 - x1), len = Math.hypot(nx, ny) || 1;
    const lit = (nx / len) * -0.6 + (ny / len) * -0.8; // facing the top-left light?
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineTo(x2 * T + tdx, y2 * T + tdy); g.lineTo(x1 * T + tdx, y1 * T + tdy); g.closePath();
    g.fillStyle = lit > 0 ? `rgba(255,255,255,${0.05 + lit * 0.38})` : `rgba(0,0,0,${0.08 - lit * 0.32})`; g.fill();
  }
  // table (top face)
  path(T, tdx, tdy);
  const tg = g.createLinearGradient(-R * 0.5, -R * 0.6, R * 0.4, R * 0.5); tg.addColorStop(0, 'rgba(255,255,255,0.55)'); tg.addColorStop(0.5, col.c1); tg.addColorStop(1, col.c2);
  g.fillStyle = tg; g.fill();
  g.lineWidth = Math.max(1, size * 0.012); g.strokeStyle = 'rgba(255,255,255,0.35)'; g.stroke();
  // rim
  path(); g.lineWidth = Math.max(1, size * 0.025); g.strokeStyle = col.edge; g.stroke();
  // specular highlight + star glint
  g.save(); path(); g.clip();
  const hl = g.createRadialGradient(-R * 0.35, -R * 0.45, 0, -R * 0.35, -R * 0.45, R * 0.55); hl.addColorStop(0, 'rgba(255,255,255,0.75)'); hl.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = hl; g.fillRect(-R * 1.8, -R * 1.8, R * 2.4, R * 2.4); g.restore();
  g.fillStyle = '#fff'; g.beginPath();
  for (let k = 0; k < 8; k++) { const a = k * TAU / 8, r = k % 2 ? R * 0.04 : R * 0.2; g.lineTo(-R * 0.36 + Math.cos(a) * r, -R * 0.42 + Math.sin(a) * r); }
  g.fill();
  return c;
}

// ---------- 3D crystals ----------
// Every gem type is a real 3D cut stone. Each is ray traced once per screen size (light enters, bounces between the back
// facets and finds its way out), then drawn as a plain image. The simpler makeGemSprite() gems stand in until that is done.
//  ramp:  traced brightness is mapped onto these, from the gem's darkest depths to a white-hot flash
//  shard: colours of its splinters       glass / glint: where the window reflection and the star sit on its face
const CRYSTALS = [
  { cut: () => [polygonCut(shapePoints(0, 1), { table: 0.24 })], ior: 1.77, ramp: ['#38000f', '#a80026', '#ff2450', '#ff8fa2', '#ffffff'], shard: ['#ffffff', '#ff9db0', '#e8103c'], glass: [-0.36, -0.55], glint: [-0.24, -0.42] },
  { cut: () => [polygonCut(shapePoints(1, 1), { table: 0.30 })], ior: 1.70, ramp: ['#421500', '#b84600', '#ff8a10', '#ffc672', '#ffffff'], shard: ['#ffffff', '#ffc88a', '#f07800'], glass: [-0.42, -0.60], glint: [-0.40, -0.46] },
  { cut: starCut, ior: 1.70, ramp: ['#5c3c00', '#c48c00', '#ffd61a', '#fff19a', '#ffffff'], shard: ['#ffffff', '#fff0a0', '#f0b800'], glass: [-0.30, -0.42], glint: [-0.16, -0.36] },
  { cut: () => [polygonCut(shapePoints(3, 1), { table: 0.30, step: true })], ior: 1.65, ramp: ['#003820', '#009458', '#1cec8a', '#90ffcc', '#ffffff'], shard: ['#ffffff', '#9affd0', '#00b865'], glass: [-0.42, -0.60], glint: [-0.42, -0.50] },
  { cut: () => [brilliantCut()], scale: 0.98, ior: 1.77, ramp: ['#020a3c', '#0a2fb4', '#1a6dff', '#5cbcff', '#ffffff'], shard: ['#ffffff', '#8fd0ff', '#1f6dff'], glass: [-0.42, -0.62], glint: [-0.42, -0.50] },
  { cut: () => [polygonCut(shapePoints(5, 1), { table: 0.24 })], ior: 1.70, ramp: ['#1e0438', '#6410b4', '#b246ff', '#dea4ff', '#ffffff'], shard: ['#ffffff', '#e0b0ff', '#9a28f0'], glass: [-0.32, -0.22], glint: [-0.24, -0.16] },
];
const CRYSTAL_DIE = 0.42, CRYSTAL_PIECES = 8, RAD = Math.PI / 180;
// Effects use their own random numbers, so prettier effects can never change how a board plays out.
let fxSeed = 1;
function fxRand() { fxSeed = (Math.imul(fxSeed, 1664525) + 1013904223) >>> 0; return fxSeed / 4294967296; }

// A stone is a list of flat facets [nx, ny, nz, distance]; it is everything behind all of them. z points at the player.
// facet(): faces direction angle, tipped by slope (0 = facing the player, 90 = side, 180 = facing away), passing through
// the point at distance r from the middle in that direction and height h.
function facet(planes, angle, slope, r, h) {
  const TILT = 0.2, s = slope * RAD, x = Math.sin(s) * Math.cos(angle), y = Math.sin(s) * Math.sin(angle), z = Math.cos(s);
  planes.push([x, y * Math.cos(TILT) - z * Math.sin(TILT), y * Math.sin(TILT) + z * Math.cos(TILT), r * Math.sin(s) + h * Math.cos(s)]); // leaned back a little so it reads as 3D
}
function brilliantCut() { // round
  const planes = []; facet(planes, 0, 0, 0, 0.36);
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8 + TAU / 16;
    facet(planes, a, 37, 1, 0.05);                    // crown: large kite facets
    facet(planes, a + TAU / 16, 25, 0.62, 0.335);     // crown: star facets round the table
    facet(planes, a + TAU / 16, 180 - 41, 1, -0.05);  // back facets, few and large so they still read at phone size
  }
  for (let i = 0; i < 32; i++) facet(planes, i * TAU / 32, 90, 1, 0); // rim
  return planes;
}
// Any convex outline that contains the middle. table = height of the flat top; step = emerald-style terraces instead of corner facets.
function polygonCut(points, { table, step }) {
  const planes = [], n = points.length, RIM = 0.05; facet(planes, 0, 0, 0, table);
  points.forEach(([x1, y1], k) => {
    const [x2, y2] = points[(k + 1) % n], a = Math.atan2(-(x2 - x1), y2 - y1), r = x1 * Math.cos(a) + y1 * Math.sin(a); // outward direction and distance of this side
    facet(planes, a, 90, r, 0);
    if (step) {
      facet(planes, a, 52, r, RIM); facet(planes, a, 30, r - 0.13, RIM + 0.13 * Math.tan(52 * RAD));
      facet(planes, a, 180 - 48, r, -RIM); facet(planes, a, 180 - 36, r - 0.35, -RIM - 0.35 * Math.tan(48 * RAD));
    } else {
      facet(planes, a, 38, r, RIM); facet(planes, a, 180 - 42, r, -RIM);
      // corner facet: from the tip of the corner up to a point just inside where the table's corner would be
      const len = Math.hypot(x1, y1), top = len * (1 - (table - RIM) / Math.tan(38 * RAD) / Math.min(r, 0.95 * len)) - 0.13;
      facet(planes, Math.atan2(y1, x1), Math.atan2(table - RIM, len - top) / RAD, len, RIM);
      facet(planes, Math.atan2(y1, x1), 180 - 33, len * 0.9, -RIM - 0.04);
    }
  });
  return planes;
}
// The star isn't convex, so it is five kite-shaped stones set side by side, each with a ridge running out to its tip.
function starCut() {
  const pts = shapePoints(2, 1), cy = 0.06;
  return Array.from({ length: 5 }, (_, i) => {
    const planes = [], tip = pts[i * 2], kite = [[0, cy], pts[(i * 2 + 9) % 10], tip, pts[i * 2 + 1]], along = Math.atan2(tip[1] - cy, tip[0]);
    kite.forEach(([x1, y1], k) => {
      const [x2, y2] = kite[(k + 1) % 4], a = Math.atan2(-(x2 - x1), y2 - y1), r = x1 * Math.cos(a) + y1 * Math.sin(a), outer = k === 1 || k === 2;
      facet(planes, a, 90, r, 0);
      if (outer) { facet(planes, a, 40, r, 0.05); facet(planes, a, 180 - 42, r, -0.05); }
    });
    facet(planes, along, 12, Math.sin(along) * cy, 0.34); // ridge slopes down towards the tip
    return planes;
  });
}
// The light around the stone: a dark room with a big window top-left and a few spots for sparkle.
function studioLight(x, y, z, spin) {
  const c = Math.cos(spin), s = Math.sin(spin), u = x * c - y * s, v = x * s + y * c;
  const lamp = (lx, ly, lz, size, power) => { const d = u * lx + v * ly + z * lz; return d > size ? power * Math.min(1, (d - size) / (1 - size) * 3) : 0; };
  return 0.10 + 0.35 * Math.max(0, -v) + 0.25 * Math.max(0, -u)
    + lamp(-0.50, -0.62, 0.60, 0.80, 2.4) + lamp(0.80, 0.25, 0.55, 0.88, 1.1) + lamp(0.10, 0.80, 0.59, 0.92, 1.3) + lamp(0.55, -0.75, 0.37, 0.94, 2.2);
}
// A generator, so the work can be spread over many frames: it pauses after every row of pixels.
function* traceCrystal(def, radius, spin) {
  const solids = def.cut(), SS = 3, N = Math.ceil(radius * 2.2) + 4, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), img = g.createImageData(N, N), out = img.data, eta = def.ior, f0 = ((eta - 1) / (eta + 1)) ** 2;
  const fresnel = cos => f0 + (1 - f0) * Math.pow(1 - cos, 5);
  const ramp = def.ramp.map(h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16)));
  const edge = 1.6 / radius; // width of the polished facet edges
  for (let py = 0; py < N; py++, yield) for (let px = 0; px < N; px++) {
    let R = 0, G = 0, B = 0, hits = 0;
    for (let k = 0; k < SS * SS; k++) {
      let x = (px + (k % SS + 0.5) / SS - N / 2) / radius, y = (py + (Math.floor(k / SS) + 0.5) / SS - N / 2) / radius, z = 3;
      const sx = x, sy = y;
      // front surface: looking straight down, find the facet we land on (and the runner-up, to know how close its edge is)
      let planes = null, tIn = -1e9, tNext = -1e9, face = -1, next = -1;
      for (const solid of solids) {
        let near = -1e9, near2 = -1e9, far = 1e9, a = -1, b = -1;
        for (let i = 0; i < solid.length; i++) {
          const q = solid[i], dn = -q[2], dist = q[3] - (q[0] * x + q[1] * y + q[2] * z);
          if (dn < -1e-9) { const t = dist / dn; if (t > near) { near2 = near; b = a; near = t; a = i; } else if (t > near2) { near2 = t; b = i; } } else if (dn > 1e-9) { const t = dist / dn; if (t < far) far = t; } else if (dist < 0) far = -1e9;
        }
        if (near < far) { planes = solid; tIn = near; tNext = near2; face = a; next = b; break; }
      }
      if (!planes) continue;
      const n = planes.length;
      hits++; z -= tIn;
      const f = planes[face], e = planes[next], cosI = f[2], F = fresnel(cosI);
      // bend into the stone, then bounce around inside; every bit of light that finds its way back out adds up in glow
      const k1 = 1 / eta, cosT = Math.sqrt(1 - k1 * k1 * (1 - cosI * cosI)), m = k1 * cosI - cosT;
      let dx = m * f[0], dy = m * f[1], dz = -k1 + m * f[2], w = 1 - F, path = 0, glow = 0;
      for (let b = 0; b < 6 && w > 0.02; b++) {
        let t = 1e9, h = -1;
        for (let i = 0; i < n; i++) { const q = planes[i], dn = q[0] * dx + q[1] * dy + q[2] * dz; if (dn > 1e-6) { const tt = (q[3] - q[0] * x - q[1] * y - q[2] * z) / dn; if (tt < t) { t = tt; h = i; } } }
        if (h < 0) break;
        t = Math.max(0, t); x += dx * t; y += dy * t; z += dz * t; path += t;
        const q = planes[h], cos = q[0] * dx + q[1] * dy + q[2] * dz, sin2 = eta * eta * (1 - cos * cos);
        let refl = 1;
        if (sin2 < 1) { // some light gets out here
          const co = Math.sqrt(1 - sin2), mm = co - eta * cos; refl = fresnel(co);
          glow += w * (1 - refl) * studioLight(eta * dx + mm * q[0], eta * dy + mm * q[1], eta * dz + mm * q[2], spin) * Math.exp(-0.22 * path);
        }
        w *= refl; dx -= 2 * cos * q[0]; dy -= 2 * cos * q[1]; dz -= 2 * cos * q[2];
      }
      // facets turned to the window are brighter, those turned away fall into shade: this is what makes it look solid
      const facing = -0.55 * f[0] - 0.75 * f[1], form = Math.max(0.35, 0.95 + 1.1 * facing);
      let v = 1 - Math.exp(-1.25 * (glow + 0.17) * form);
      const gap = (tIn - tNext) / (Math.hypot(f[0] / f[2] - e[0] / e[2], f[1] / f[2] - e[1] / e[2]) || 1);
      if (gap < edge) v += (0.26 + 0.2 * facing) * (1 - gap / edge);
      v = Math.max(0, Math.min(0.999, v)) * (ramp.length - 1);
      const j = Math.floor(v), q = v - j, c0 = ramp[j], c1 = ramp[j + 1];
      // glass-like reflection of the window across the upper left, fading out towards the middle
      const mirror = Math.max(0, 1 - Math.hypot(sx - def.glass[0], (sy - def.glass[1]) * 1.25) / 0.62) ** 0.8 * (0.42 + 0.5 * Math.max(0, facing));
      R += c0[0] + (c1[0] - c0[0]) * q + 255 * mirror; G += c0[1] + (c1[1] - c0[1]) * q + 255 * mirror; B += c0[2] + (c1[2] - c0[2]) * q + 255 * mirror;
    }
    if (!hits) continue;
    const o = (py * N + px) * 4; out[o] = R / hits; out[o + 1] = G / hits; out[o + 2] = B / hits; out[o + 3] = 255 * hits / (SS * SS);
  }
  g.putImageData(img, 0, 0); return c;
}
function* makeCrystal(i, size) {
  const def = CRYSTALS[i], col = COLORS[i], S = Math.ceil(size * 1.6), R = size * 0.41 * (def.scale || 1), canvas = () => { const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); g.translate(S / 2, S / 2); return [c, g]; };
  const stone = yield* traceCrystal(def, R, 0), lit = yield* traceCrystal(def, R, 0.55), at = -stone.width / 2;
  const outline = (q, k, dx = 0, dy = 0) => { q.save(); q.translate(dx, dy); if (i === 4) { q.beginPath(); q.arc(0, 0, R * k, 0, TAU); } else shapePath(q, i, R * k); q.restore(); };
  // main: shadow on the tile, coloured light spilling through the stone, then the stone and a star glint
  const [main, g] = canvas();
  g.save(); g.filter = `blur(${Math.max(1, size * 0.045)}px)`; g.fillStyle = 'rgba(0,0,0,0.75)'; outline(g, 0.97, size * 0.035, size * 0.10); g.fill(); g.restore();
  g.save(); g.shadowColor = col.glow; g.shadowBlur = size * 0.22; g.fillStyle = col.c2; outline(g, 0.94); g.fill(); g.restore();
  const place = (q, image) => { q.drawImage(image, at, at); q.lineWidth = Math.max(1, size * 0.018); q.strokeStyle = col.edge; q.lineJoin = 'round'; outline(q, 0.985); q.stroke(); };
  place(g, stone);
  g.fillStyle = '#fff'; g.beginPath();
  for (let k = 0; k < 8; k++) { const a = k * TAU / 8, r = k % 2 ? R * 0.035 : R * 0.24; g.lineTo(R * def.glint[0] + Math.cos(a) * r, R * def.glint[1] + Math.sin(a) * r); }
  g.fill();
  // shine: the same stone with the lights moved; fading it in makes the facets flash one after another
  const [shine, sg] = canvas(); place(sg, lit);
  // pieces: the stone split like a pie, for the shatter. Each wedge fits one quarter of the stone, so its image is only
  // that big: drawing eight mostly empty full-size images per gem would slow down large clears.
  const Q = Math.ceil(R * 1.1) + 2, pieces = Array.from({ length: CRYSTAL_PIECES }, (_, k) => {
    const c = document.createElement('canvas'), a = k * TAU / CRYSTAL_PIECES, b = a + TAU / CRYSTAL_PIECES, x = Math.cos((a + b) / 2) < 0 ? -Q : 0, y = Math.sin((a + b) / 2) < 0 ? -Q : 0;
    c.width = c.height = Q; const pg = c.getContext('2d'); pg.translate(-x, -y);
    pg.beginPath(); pg.moveTo(0, 0); for (const t of [a, b]) pg.lineTo(Math.cos(t) * R * 1.8, Math.sin(t) * R * 1.8); pg.closePath(); pg.clip();
    pg.drawImage(lit, at, at); return { image: c, x: x / S, y: y / S, size: Q / S };
  });
  // shards: small bevelled splinters for the particles
  const shards = [[[-14, 9], [2, -15], [13, 6]], [[-8, 12], [-4, -14], [9, -7], [6, 13]], [[-15, 3], [0, -7], [15, -2], [1, 8]]].map(pts => {
    const c = document.createElement('canvas'); c.width = c.height = 32; const q = c.getContext('2d'); q.translate(16, 16);
    pts.forEach((p, k) => { const e = pts[(k + 1) % pts.length]; q.fillStyle = def.shard[k % def.shard.length]; q.beginPath(); q.moveTo(0, 0); q.lineTo(p[0], p[1]); q.lineTo(e[0], e[1]); q.closePath(); q.fill(); });
    return c;
  });
  return { main, shine, pieces, shards };
}
// Cutting all six stones takes a noticeable moment on a phone, so it runs a few milliseconds per frame, starting on the title
// screen. render() drives it, which also means the simulator (which skips render) never spends time on it.
let cutting = null, cutSize = 0;
function startCutting(size) {
  if (size === cutSize && !cutting) { showCrystals(); return; } // same size as before: the stones we have still fit
  if (size === cutSize) return;
  cutSize = size; crystals = {};
  cutting = (function* () { const set = {}; for (let i = 0; i < CRYSTALS.length; i++) set[i] = yield* makeCrystal(i, size); return set; })();
}
function keepCutting(budget) {
  const end = performance.now() + budget;
  while (cutting && performance.now() < end) { const step = cutting.next(); if (step.done) { cutting = null; crystals = step.value; showCrystals(); } }
}
function showCrystals() {
  for (const i in crystals) sprites[i] = crystals[i].main;
  document.querySelectorAll('img[data-gem]').forEach(img => { img.src = sprites[img.dataset.gem].toDataURL(); }); // goal icons already on screen
}

function makeTileSprite(size, dark) {
  const c = document.createElement('canvas'); c.width = c.height = Math.ceil(size); const g = c.getContext('2d'), z = size, r = z * 0.14, m = z * 0.04;
  roundRect(g, m, m, z - 2 * m, z - 2 * m, r);
  const bgd = g.createLinearGradient(0, 0, 0, z); bgd.addColorStop(0, dark ? 'rgba(52,26,96,0.92)' : 'rgba(64,32,112,0.92)'); bgd.addColorStop(1, dark ? 'rgba(20,9,42,0.92)' : 'rgba(28,12,56,0.92)');
  g.fillStyle = bgd; g.fill();
  g.save(); g.clip();
  g.lineWidth = z * 0.06; g.strokeStyle = 'rgba(255,255,255,0.10)'; g.beginPath(); g.moveTo(m, m + r); g.arcTo(m, m, m + r, m, r); g.lineTo(z - m - r, m); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.moveTo(z - m, m + r); g.lineTo(z - m, z - m - r); g.arcTo(z - m, z - m, z - m - r, z - m, r); g.lineTo(m + r, z - m); g.stroke();
  const inner = g.createRadialGradient(z / 2, z * 0.4, 0, z / 2, z / 2, z * 0.7); inner.addColorStop(0, 'rgba(150,90,255,0.10)'); inner.addColorStop(1, 'rgba(0,0,0,0.25)');
  g.fillStyle = inner; g.fillRect(0, 0, z, z); g.restore();
  return c;
}
function makeNebula() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 456;
  const g = c.getContext('2d');
  g.fillStyle = '#05020c'; g.fillRect(0, 0, c.width, c.height);
  const blobs = [[60, 80, 160, 'rgba(120,20,200,0.55)'], [210, 200, 180, 'rgba(20,70,200,0.45)'], [80, 360, 170, 'rgba(200,20,140,0.4)'], [200, 420, 120, 'rgba(30,160,220,0.3)'], [130, 230, 120, 'rgba(60,0,90,0.6)']];
  g.globalCompositeOperation = 'lighter';
  for (const [x, y, r, col] of blobs) { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height); }
  return c;
}
const stars = Array.from({ length: 140 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random() * 0.8 + 0.2, p: Math.random() * TAU }));

// ---------- game state ----------
let level = null, levelIdx = 0, grid = [], moves = 0, score = 0, state = 'menu', busy = false;
let goals = [], collected = [], bombsDefused = 0, corruptHit = false, selected = null, idleTime = 0, hint = null;
let particles = [], fx = [], texts = [], dying = [], shake = 0, flash = 0, flashColor = '255,240,255', punch = 0, time = 0, nextId = 1, glintT = 0;
let settleWaiters = [];
let aiming = false, adContinueUsed = false;

const key = (r, c) => r * COLS + c;
const unkey = k => [Math.floor(k / COLS), k % COLS];
const inBounds = (r, c) => r >= 0 && r < ROWS && c >= 0 && c < COLS;
const cellAt = (r, c) => (inBounds(r, c) && grid[r][c].exists) ? grid[r][c] : null;
const gemAt = (r, c) => { const cell = cellAt(r, c); return cell && !cell.block ? cell.gem : null; };
const colorAt = (r, c) => { const g = gemAt(r, c); return g && g.special !== 'prism' ? g.color : -1; };
const swappable = (r, c) => { const g = gemAt(r, c); return !!g && !g.locked; };
const rand = n => Math.floor(Math.random() * n);
let gen = 0; // bumps on every level load; stale async chains from an old level simply never resume
const wait = ms => { const g = gen; return new Promise(res => setTimeout(() => { if (g === gen) res(); }, ms)); };
const center = (r, c) => ({ x: ox + (c + 0.5) * cs, y: oy + (r + 0.5) * cs });

function newGem(color, r, c, special = null) {
  return { id: nextId++, color, special, bomb: 0, fresh: false, locked: false, x: c, y: r, tx: c, ty: r, v: 0, scale: 1, pop: 0, used: false };
}

function loadLevel(i) {
  gen++; settleWaiters = [];
  levelIdx = i; level = LEVELS[i];
  moves = level.moves; score = 0; collected = [0, 0, 0, 0, 0, 0]; bombsDefused = 0; corruptHit = false;
  particles = []; fx = []; texts = []; dying = []; selected = null; hint = null; idleTime = 0;
  aiming = false; adContinueUsed = false; $('aimbar').classList.add('hidden');
  grid = [];
  for (let r = 0; r < ROWS; r++) {
    grid.push([]);
    for (let c = 0; c < COLS; c++) {
      const ch = level.map[r][c];
      const cell = { exists: ch !== '#', ice: ch === 'i' ? 1 : ch === 'I' ? 2 : 0, block: null, gem: null };
      if (ch === 's') cell.block = { type: 'stone', hp: 2 };
      if (ch === 'c') cell.block = { type: 'corrupt' };
      grid[r].push(cell);
    }
  }
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const cell = grid[r][c]; if (!cell.exists || cell.block) continue;
    let color, tries = 0;
    do { color = rand(level.colors); tries++; }
    while (tries < 50 && ((c >= 2 && colorAt(r, c - 1) === color && colorAt(r, c - 2) === color) || (r >= 2 && colorAt(r - 1, c) === color && colorAt(r - 2, c) === color)));
    const g = newGem(color, r, c);
    g.y = r - ROWS - 2 + Math.random() * 0.5; g.v = 2;   // drop in from above
    const ch = level.map[r][c];
    if (ch === 'L') g.locked = true;
    if (ch === 'b') { g.bomb = (level.bombTimer || 9) + 4; g.bombMax = g.bomb; } // starting bombs get a longer fuse
    cell.gem = g;
  }
  if (!hasValidMove()) shuffleInstant();
  goals = level.goals.map(gl => Object.assign({}, gl, { start: countGoalTarget(gl) }));
  state = 'play'; busy = false;
  $('hud-level').textContent = i + 1;
  buildObjectivesHUD();
  updateHUD();
}

function countGoalTarget(gl) {
  if (gl.type === 'ice') return countWhere(c => c.ice > 0, true);
  if (gl.type === 'stone') return countWhere(c => c.block && c.block.type === 'stone');
  if (gl.type === 'corrupt') return countWhere(c => c.block && c.block.type === 'corrupt');
  return gl.n;
}
function countWhere(fn, iceLayers) {
  let n = 0;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const cell = grid[r][c]; if (cell.exists && fn(cell)) n += iceLayers ? cell.ice : 1; }
  return n;
}
function goalRemaining(gl) {
  switch (gl.type) {
    case 'score': return Math.max(0, gl.n - score);
    case 'collect': return Math.max(0, gl.n - collected[gl.color]);
    case 'ice': return countWhere(c => c.ice > 0, true);
    case 'stone': return countWhere(c => c.block && c.block.type === 'stone');
    case 'corrupt': return countWhere(c => c.block && c.block.type === 'corrupt');
    case 'bombs': return Math.max(0, gl.n - bombsDefused);
  }
  return 0;
}
const allGoalsDone = () => goals.every(g => goalRemaining(g) === 0);

// ---------- HUD ----------
function goalIcon(gl) {
  if (gl.type === 'collect') { const img = document.createElement('img'); img.dataset.gem = gl.color; img.src = sprites[gl.color].toDataURL(); return img; }
  const s = document.createElement('span'); s.className = 'ico';
  s.textContent = { score: '✦', ice: '❄', stone: '▣', corrupt: '☣', bombs: '⏱' }[gl.type];
  return s;
}
function goalLabel(gl) {
  return { score: 'Reach score', collect: 'Collect ' + COLORS[gl.color]?.name, ice: 'Shatter all frost', stone: 'Break all obsidian', corrupt: 'Purge the corruption', bombs: 'Defuse void bombs' }[gl.type];
}
function buildObjectivesHUD() {
  const box = $('objectives'); box.innerHTML = '';
  goals.forEach((gl, i) => { const d = document.createElement('div'); d.className = 'obj'; d.appendChild(goalIcon(gl)); const s = document.createElement('span'); s.id = 'goal-' + i; d.appendChild(s); box.appendChild(d); });
}
function updateHUD() {
  $('hud-moves').textContent = moves;
  $('hud-score').textContent = score;
  document.querySelector('.hud-block.moves').classList.toggle('low', moves <= 5);
  goals.forEach((gl, i) => { const el = $('goal-' + i); if (!el) return; const rem = goalRemaining(gl); el.textContent = rem ? rem : ''; el.parentElement.classList.toggle('done', rem === 0); });
  const [s1, s2, s3] = level.stars;
  $('starfill').style.width = Math.min(100, score / s3 * 100) + '%';
  const marks = document.querySelectorAll('.starbar i');
  [s1, s2, s3].forEach((s, i) => { marks[i].style.left = (s / s3 * 100) + '%'; marks[i].classList.toggle('on', score >= s); });
  let danger = moves <= 5 ? 1 - moves / 6 : 0;
  forEachGem(g => { if (g.bomb) danger = Math.max(danger, 1 - g.bomb / 6); });
  Audio2.setIntensity(0.15 + danger * 0.85);
}
function forEachGem(fn) { for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const g = gemAt(r, c); if (g) fn(g, r, c); } }

// ---------- match finding ----------
function findMatches() {
  const runs = [];
  for (let r = 0; r < ROWS; r++) {
    let c = 0;
    while (c < COLS) {
      const col = colorAt(r, c); let e = c + 1;
      if (col >= 0) while (e < COLS && colorAt(r, e) === col) e++;
      if (col >= 0 && e - c >= 3) runs.push({ dir: 'h', cells: Array.from({ length: e - c }, (_, i) => [r, c + i]) });
      c = e;
    }
  }
  for (let c = 0; c < COLS; c++) {
    let r = 0;
    while (r < ROWS) {
      const col = colorAt(r, c); let e = r + 1;
      if (col >= 0) while (e < ROWS && colorAt(e, c) === col) e++;
      if (col >= 0 && e - r >= 3) runs.push({ dir: 'v', cells: Array.from({ length: e - r }, (_, i) => [r + i, c]) });
      r = e;
    }
  }
  // union runs that share cells into groups
  const parent = runs.map((_, i) => i);
  const find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
  const owner = new Map();
  runs.forEach((run, i) => run.cells.forEach(([r, c]) => { const k = key(r, c); if (owner.has(k)) parent[find(i)] = find(owner.get(k)); else owner.set(k, i); }));
  const groups = new Map();
  runs.forEach((run, i) => { const root = find(i); if (!groups.has(root)) groups.set(root, []); groups.get(root).push(run); });
  return [...groups.values()].map(rs => {
    const cells = new Map();
    rs.forEach(run => run.cells.forEach(([r, c]) => cells.set(key(r, c), [r, c])));
    return { runs: rs, cells: [...cells.values()] };
  });
}
function hasMatchAt(r, c) {
  const col = colorAt(r, c); if (col < 0) return false;
  let h = 1, v = 1;
  for (let i = c - 1; colorAt(r, i) === col; i--) h++;
  for (let i = c + 1; colorAt(r, i) === col; i++) h++;
  for (let i = r - 1; colorAt(i, c) === col; i--) v++;
  for (let i = r + 1; colorAt(i, c) === col; i++) v++;
  return h >= 3 || v >= 3;
}
function rawSwap(a, b) { const t = grid[a[0]][a[1]].gem; grid[a[0]][a[1]].gem = grid[b[0]][b[1]].gem; grid[b[0]][b[1]].gem = t; }
function findValidMove() {
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (!swappable(r, c)) continue;
    for (const [dr, dc] of [[0, 1], [1, 0]]) {
      const r2 = r + dr, c2 = c + dc; if (!swappable(r2, c2)) continue;
      const g1 = gemAt(r, c), g2 = gemAt(r2, c2);
      if ((g1.special && g2.special) || g1.special === 'prism' || g2.special === 'prism') return [[r, c], [r2, c2]];
      rawSwap([r, c], [r2, c2]);
      const ok = hasMatchAt(r, c) || hasMatchAt(r2, c2);
      rawSwap([r, c], [r2, c2]);
      if (ok) return [[r, c], [r2, c2]];
    }
  }
  return null;
}
const hasValidMove = () => !!findValidMove();

function shuffleInstant() {
  const spots = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (swappable(r, c)) spots.push([r, c]);
  for (let attempt = 0; attempt < 200; attempt++) {
    const gems = spots.map(([r, c]) => grid[r][c].gem);
    for (let i = gems.length - 1; i > 0; i--) { const j = rand(i + 1); [gems[i], gems[j]] = [gems[j], gems[i]]; }
    spots.forEach(([r, c], i) => { grid[r][c].gem = gems[i]; });
    if (attempt > 100) spots.forEach(([r, c]) => { const g = grid[r][c].gem; if (!g.special) g.color = rand(level.colors); });
    if (findMatches().length === 0 && hasValidMove()) break;
  }
  spots.forEach(([r, c]) => { const g = grid[r][c].gem; g.tx = c; g.ty = r; g.v = Math.max(g.v, 3); });
}

// ---------- gravity / refill ----------
const isFillable = (r, c) => { const cell = cellAt(r, c); return cell && !cell.block && !cell.gem; };
const canFall = (r, c) => { const g = gemAt(r, c); return g && !g.locked; };
// a cell spawns new shards if nothing above it can ever drop a shard down (holes, obsidian, corruption)
function isSpawn(r, c) { for (let i = r - 1; i >= 0; i--) { const a = grid[i][c]; if (a.exists && !a.block) return false; } return true; }
function moveGem(fr, fc, tr, tc) { const g = grid[fr][fc].gem; grid[fr][fc].gem = null; grid[tr][tc].gem = g; g.tx = tc; g.ty = tr; }
// a cell boxed in by obsidian, corruption, holes or the board edge on all four sides can't be matched or swapped
const walledIn = (r, c) => ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dr, dc]) => { const n = cellAt(r + dr, c + dc); return n && !n.block; });
function spawnGem(r, c, stack) {
  const g = newGem(rand(level.colors), r, c);
  g.y = r - 1 - stack; g.v = 3;
  const live = countBombs();
  // never drop a bomb into a walled-in pocket (e.g. between obsidian on level 18)
  if (level.bombRate && !walledIn(r, c) && live < 3 && !bombGoalDone() && Math.random() < level.bombRate) { g.bomb = level.bombTimer || 8; g.bombMax = g.bomb; g.fresh = true; }
  grid[r][c].gem = g;
}
// once the "defuse bombs" goal is met, no new bombs appear and any left are made safe
function bombGoalDone() { const bg = goals.filter(gl => gl.type === 'bombs'); return bg.length > 0 && bg.every(gl => goalRemaining(gl) === 0); }
function defuseAllBombs() {
  let any = false;
  forEachGem((g, r, c) => { if (!g.bomb) return; g.bomb = 0; g.pop = 1; any = true; const p = center(r, c); fx.push({ type: 'ring', x: p.x, y: p.y, t: 0, life: 0.6, max: cs * 1.3, color: '#7dffa8' }); burst(p.x, p.y, '#7dffa8', 14, 6, 'spark'); });
  if (any) { Audio2.sfx.purge(); texts.push({ text: 'ALL BOMBS SAFE', x: W / 2, y: oy + cs * 4, t: 0, life: 1.3, color: '#7dffa8', size: 30, big: true }); }
}
function countBombs() { let n = 0; forEachGem(g => { if (g.bomb) n++; }); return n; }
async function gravity() {
  const spawned = new Array(COLS).fill(0);
  for (let guard = 0; guard < 500; guard++) {
    let moved = true;
    while (moved) {
      moved = false;
      for (let r = ROWS - 1; r >= 0; r--) for (let c = 0; c < COLS; c++) {
        if (!isFillable(r, c)) continue;
        // first existing cell above (skipping holes)
        let ar = r - 1; while (ar >= 0 && !grid[ar][c].exists) ar--;
        if (ar >= 0 && canFall(ar, c)) { moveGem(ar, c, r, c); moved = true; }
        else if (isSpawn(r, c)) { spawnGem(r, c, spawned[c]++); moved = true; }
      }
    }
    // diagonal slide into cells blocked from above
    let slid = false;
    for (let r = ROWS - 1; r >= 1 && !slid; r--) for (let c = 0; c < COLS && !slid; c++) {
      if (!isFillable(r, c)) continue;
      const sides = Math.random() < 0.5 ? [-1, 1] : [1, -1];
      for (const d of sides) { if (canFall(r - 1, c + d)) { moveGem(r - 1, c + d, r, c); slid = true; break; } }
    }
    if (!slid) break;
  }
  // Pockets sealed off from above (e.g. under corruption or obsidian) can't be reached by falling or sliding
  // shards, so a new shard materialises in place instead of leaving an empty hole on the board.
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (!isFillable(r, c)) continue;
    spawnGem(r, c, 0);
    const g = grid[r][c].gem; g.y = r; g.v = 0; g.pop = 1;
  }
  await waitSettled();
}
function waitSettled() { return new Promise(res => settleWaiters.push(res)); }
function allSettled() {
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const g = grid[r][c].gem; if (g && (g.x !== g.tx || g.y !== g.ty)) return false; }
  return true;
}

// ---------- clearing & specials ----------
function specialArea(g, r, c) {
  const out = [];
  if (g.special === 'row') for (let i = 0; i < COLS; i++) out.push([r, i]);
  else if (g.special === 'col') for (let i = 0; i < ROWS; i++) out.push([i, c]);
  else if (g.special === 'nova') { const R = g.radius || 1; for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) if (inBounds(r + i, c + j)) out.push([r + i, c + j]); }
  else if (g.special === 'prism') {
    const counts = new Array(6).fill(0); forEachGem(x => { if (!x.special) counts[x.color]++; });
    const col = counts.indexOf(Math.max(...counts));
    forEachGem((x, rr, cc) => { if (x.color === col && !x.special) out.push([rr, cc]); });
    fxPrism(r, c, out);
  }
  return out;
}
function playSpecialFx(g, r, c) {
  const p = center(r, c), col = COLORS[g.color] ? COLORS[g.color].glow : '#ffffff';
  if (g.special === 'row' || g.special === 'col') {
    const dir = g.special === 'row' ? 'h' : 'v';
    fx.push({ type: 'beam', dir, r, c, t: 0, life: 0.5, color: col });
    fx.push({ type: 'flashball', x: p.x, y: p.y, t: 0, life: 0.35, max: cs * 1.6, color: 'rgba(255,255,255,A)' });
    lineSparks(dir, r, c, col);
    Audio2.sfx.beam(); shake = Math.max(shake, 9); kick(0.025); vibrate(25);
  } else if (g.special === 'nova') {
    const R = g.radius || 1;
    for (let i = 0; i < 3; i++) fx.push({ type: 'ring', x: p.x, y: p.y, t: -i * 0.08, life: 0.6, max: cs * (R + 1.4) * (1 - i * 0.18), color: i ? '#ffffff' : col });
    fx.push({ type: 'flashball', x: p.x, y: p.y, t: 0, life: 0.5, max: cs * (R + 1.6), color: 'rgba(255,200,120,A)' });
    fx.push({ type: 'rays', x: p.x, y: p.y, t: 0, life: 0.6, max: cs * (R + 2.2), spin: 1.5, n: 14 });
    burst(p.x, p.y, '#ffffff', 26, 10); burst(p.x, p.y, col, 22, 9, 'spark'); burst(p.x, p.y, '#ffb347', 18, 6, 'ember');
    Audio2.sfx.boom(1 + R * 0.3); shake = Math.max(shake, 12 + R * 6); flash = 0.35; kick(0.05 + R * 0.02); vibrate(40);
  } else if (g.special === 'prism') {
    fx.push({ type: 'rays', x: p.x, y: p.y, t: 0, life: 0.9, max: cs * 5, spin: 2.5, n: 18, rainbow: true });
    Audio2.sfx.prism(); shake = Math.max(shake, 14); flash = 0.6; kick(0.06); vibrate(60);
  }
}
function fxPrism(r, c, targets) {
  const p = center(r, c);
  targets.forEach(([tr, tc], i) => { const q = center(tr, tc); fx.push({ type: 'bolt', x1: p.x, y1: p.y, x2: q.x, y2: q.y, t: 0, life: 0.55, hue: (i * 47) % 360 }); burst(q.x, q.y, `hsl(${(i * 47) % 360},100%,70%)`, 4, 5, 'spark'); });
  fx.push({ type: 'flashball', x: p.x, y: p.y, t: 0, life: 0.6, max: cs * 3, color: 'rgba(220,180,255,A)' });
  fx.push({ type: 'ring', x: p.x, y: p.y, t: 0, life: 0.8, max: cs * 4, color: '#ffffff' });
}

async function clearCells(initial, opts = {}) {
  const matched = opts.matched || new Set();
  const creations = new Map((opts.creations || []).map(cr => [key(cr.r, cr.c), cr]));
  const toClear = new Set(), queue = initial.slice(), blockHits = new Set();
  while (queue.length) {
    const [r, c] = queue.shift(); const k = key(r, c);
    if (toClear.has(k)) continue;
    const cell = cellAt(r, c); if (!cell) continue;
    toClear.add(k);
    if (cell.block) { blockHits.add(k); continue; }
    if (opts.shatter && cell.ice > 1) cell.ice = 1; // combos smash thick frost in one go: the hit below takes the last layer
    const g = cell.gem;
    if (g && g.special && !g.used && !g.locked) { g.used = true; queue.push(...specialArea(g, r, c)); playSpecialFx(g, r, c); }
  }
  let cleared = 0, sx = 0, sy = 0, iceCracked = false;
  for (const k of toClear) {
    const [r, c] = unkey(k), cell = grid[r][c];
    if (cell.block) continue;
    if (matched.has(k)) for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = cellAt(r + dr, c + dc); if (n && n.block) blockHits.add(key(r + dr, c + dc)); }
    const g = cell.gem; if (!g) continue;
    const p = center(r, c);
    if (cell.ice > 0) { cell.ice--; iceCracked = true; burst(p.x, p.y, '#bff4ff', cell.ice > 0 ? 22 : 10, 5); if (cell.ice > 0) { burst(p.x, p.y, '#ffffff', 8, 7, 'spark'); fx.push({ type: 'ring', x: p.x, y: p.y, t: 0, life: 0.35, max: cs * 0.9, color: '#bff4ff' }); } }
    if (g.locked) { g.locked = false; burst(p.x, p.y, '#c9c9d6', 12, 5); Audio2.sfx.crack(); continue; }
    cell.gem = null; cleared++; sx += p.x; sy += p.y;
    if (g.special !== 'prism') collected[g.color]++;
    if (g.bomb) { bombsDefused++; texts.push({ text: 'DEFUSED', x: p.x, y: p.y, t: 0, life: 1, color: '#7dffa8', size: 18 }); fx.push({ type: 'ring', x: p.x, y: p.y, t: 0, life: 0.5, max: cs * 1.2, color: '#7dffa8' }); burst(p.x, p.y, '#7dffa8', 10, 6, 'spark'); }
    g.dieT = 0; dying.push(g);
    if (isCrystal(g)) { burst(p.x, p.y, g.color, 9, 6, 'crystal'); glitter(p.x, p.y, COLORS[g.color].glow); } else burst(p.x, p.y, g.special === 'prism' ? '#ffffff' : COLORS[g.color].glow, 9, 6); burst(p.x, p.y, '#ffffff', 3, 6, 'spark');
    const cr = creations.get(k);
    if (cr) { const ng = newGem(cr.color, r, c, cr.special); ng.pop = 1; cell.gem = ng; }
  }
  if (iceCracked) Audio2.sfx.crack();
  for (const k of blockHits) {
    const [r, c] = unkey(k), cell = grid[r][c], b = cell.block, p = center(r, c);
    if (!b) continue;
    if (b.type === 'stone') { b.hp--; burst(p.x, p.y, '#8d8aa0', 14, 6); Audio2.sfx.stone(); shake = Math.max(shake, 4); if (b.hp <= 0) cell.block = null; }
    else if (b.type === 'corrupt') { cell.block = null; corruptHit = true; burst(p.x, p.y, '#b03dff', 18, 7); Audio2.sfx.purge(); }
  }
  if (creations.size) Audio2.sfx.special();
  const cascade = opts.cascade || 1;
  const pts = cleared * 60 * cascade + (opts.bonus || 0);
  score += pts;
  if (cleared) texts.push({ text: '+' + pts, x: sx / cleared, y: sy / cleared, t: 0, life: 0.9, color: '#ffffff', size: 16 + Math.min(14, cascade * 3) });
  updateHUD();
  await wait(200);
}

function chooseSpecial(group, swapKeys) {
  let maxLen = 0, longest = null; const dirs = new Set();
  group.runs.forEach(run => { dirs.add(run.dir); if (run.cells.length > maxLen) { maxLen = run.cells.length; longest = run; } });
  let special = null;
  if (maxLen >= 5) special = 'prism';
  else if (dirs.size === 2) special = 'nova';
  else if (maxLen === 4) special = longest.dir === 'h' ? 'row' : 'col';
  if (!special) return null;
  const ok = ([r, c]) => { const g = gemAt(r, c); return g && !g.locked && !g.special; };
  let spot = group.cells.find(cl => swapKeys && swapKeys.has(key(cl[0], cl[1])) && ok(cl));
  if (!spot && dirs.size === 2) { // corner of L/T shape
    const counts = new Map(); group.runs.forEach(run => run.cells.forEach(cl => { const k = key(cl[0], cl[1]); counts.set(k, (counts.get(k) || 0) + 1); }));
    for (const [k, n] of counts) if (n > 1 && ok(unkey(k))) { spot = unkey(k); break; }
  }
  if (!spot) spot = longest.cells[Math.floor(longest.cells.length / 2)];
  if (!ok(spot)) spot = group.cells.find(ok);
  if (!spot) return null;
  return { r: spot[0], c: spot[1], color: gemAt(spot[0], spot[1]).color, special };
}

async function resolveBoard(swapCells) {
  let cascade = 0;
  let swapKeys = swapCells ? new Set(swapCells.map(([r, c]) => key(r, c))) : null;
  for (let guard = 0; guard < 60; guard++) {
    const groups = findMatches();
    if (!groups.length) break;
    cascade++;
    const matched = new Set(), creations = [], cells = [];
    let count = 0;
    for (const gr of groups) {
      gr.cells.forEach(([r, c]) => { matched.add(key(r, c)); cells.push([r, c]); });
      count += gr.cells.length;
      const cr = chooseSpecial(gr, swapKeys); if (cr) creations.push(cr);
    }
    Audio2.sfx.match(cascade, count);
    if (cascade >= 3) {
      const words = ['', '', '', 'CASCADE x3', 'CHAIN x4', 'VOID STORM!', 'ANNIHILATION!', 'SINGULARITY!!'];
      texts.push({ text: words[Math.min(cascade, 7)] || 'SINGULARITY!!', x: W / 2, y: oy + cs * 4, t: 0, life: 1.3, color: '#ff7cf5', size: 30 + cascade * 2, big: true });
      shake = Math.max(shake, 3 + cascade * 2);
    }
    await clearCells(cells, { matched, creations, cascade });
    swapKeys = null;
    await gravity();
  }
  return cascade;
}

// ---------- player move ----------
async function attemptSwap(a, b) {
  if (busy || state !== 'play') return;
  if (!swappable(a[0], a[1]) || !swappable(b[0], b[1])) { if (gemAt(a[0], a[1])?.locked || gemAt(b[0], b[1])?.locked) { Audio2.sfx.invalid(); toast('Chained shards can\'t move'); } return; }
  busy = true; selected = null; hint = null; idleTime = 0;
  const g1 = gemAt(a[0], a[1]), g2 = gemAt(b[0], b[1]);
  rawSwap(a, b); g1.tx = b[1]; g1.ty = b[0]; g2.tx = a[1]; g2.ty = a[0]; g1.v = g2.v = 7; g1.lift = g2.lift = 1;
  Audio2.sfx.swap();
  await waitSettled();
  const combo = (g1.special && g2.special) || g1.special === 'prism' || g2.special === 'prism';
  if (!combo && !hasMatchAt(a[0], a[1]) && !hasMatchAt(b[0], b[1])) {
    rawSwap(a, b); g1.tx = a[1]; g1.ty = a[0]; g2.tx = b[1]; g2.ty = b[0]; g1.v = g2.v = 7;
    Audio2.sfx.invalid(); vibrate(15);
    await waitSettled();
    busy = false; return;
  }
  moves--; updateHUD();
  if (combo) { await doCombo(g1, b, g2, a); await gravity(); }
  await resolveBoard([a, b]);
  await endTurn();
}

async function doCombo(g1, p1, g2, p2) {
  // g1 now sits at p1, g2 at p2
  const P = g1.special === 'prism' ? [g1, p1, g2, p2] : g2.special === 'prism' ? [g2, p2, g1, p1] : null;
  const allCells = () => { const out = []; for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (grid[r][c].exists) out.push([r, c]); return out; };
  if (P) {
    const [pg, pp, og, op] = P;
    pg.used = true;
    if (og.special === 'prism') {
      og.used = true; Audio2.sfx.prism(); flash = 1; shake = 26; kick(0.1); vibrate(150);
      fx.push({ type: 'rays', x: center(...pp).x, y: center(...pp).y, t: 0, life: 1.2, max: cs * 8, spin: 3, n: 24, rainbow: true });
      texts.push({ text: 'TOTAL ERASURE', x: W / 2, y: oy + cs * 4, t: 0, life: 1.6, color: '#ffffff', size: 40, big: true });
      fx.push({ type: 'ring', x: center(...pp).x, y: center(...pp).y, t: 0, life: 1, max: cs * 10, color: '#ffffff' });
      await clearCells(allCells(), { bonus: 5000, shatter: true }); return;
    }
    const color = og.color, targets = [];
    forEachGem((x, r, c) => { if (x.color === color && x !== pg && !x.special) targets.push([r, c]); });
    fxPrism(pp[0], pp[1], targets); Audio2.sfx.prism(); flash = 0.5; shake = 14; vibrate(60);
    if (og.special) {
      targets.forEach(([r, c]) => { const x = gemAt(r, c); x.special = og.special === 'nova' ? 'nova' : (Math.random() < 0.5 ? 'row' : 'col'); x.pop = 1; });
      await wait(450);
    }
    await clearCells([pp, op, ...targets], { bonus: 1000, shatter: true }); return;
  }
  // two non-prism specials
  g1.used = g2.used = true;
  const [r, c] = p2, cells = [p1, p2];
  const novas = (g1.special === 'nova') + (g2.special === 'nova');
  const p = center(r, c);
  if (novas === 2) {
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (inBounds(r + i, c + j)) cells.push([r + i, c + j]);
    fx.push({ type: 'ring', x: p.x, y: p.y, t: 0, life: 0.8, max: cs * 4.5, color: '#ff9a1f' }); Audio2.sfx.boom(2); shake = 24; flash = 0.7; flashColor = '255,190,110'; kick(0.09); vibrate(90);
    fx.push({ type: 'flashball', x: p.x, y: p.y, t: 0, life: 0.7, max: cs * 4.5, color: 'rgba(255,170,60,A)' }); fx.push({ type: 'rays', x: p.x, y: p.y, t: 0, life: 0.8, max: cs * 5, spin: 1.2, n: 16 });
    burst(p.x, p.y, '#ffb347', 40, 12, 'ember'); burst(p.x, p.y, '#ffffff', 30, 12, 'spark');
    texts.push({ text: 'SUPERNOVA', x: W / 2, y: oy + cs * 4, t: 0, life: 1.3, color: '#ffcf5a', size: 38, big: true });
  } else if (novas === 1) {
    for (let d = -1; d <= 1; d++) { for (let i = 0; i < COLS; i++) cells.push([r + d, i]); for (let i = 0; i < ROWS; i++) cells.push([i, c + d]); }
    for (let d = -1; d <= 1; d++) { fx.push({ type: 'beam', dir: 'h', r: r + d, c, t: 0, life: 0.6, color: '#ffffff', wide: 1 }); fx.push({ type: 'beam', dir: 'v', r, c: c + d, t: 0, life: 0.6, color: '#ffffff', wide: 1 }); }
    Audio2.sfx.beam(); Audio2.sfx.boom(1.5); shake = 20; flash = 0.5; kick(0.07); vibrate(80);
    for (let d = -1; d <= 1; d++) { lineSparks('h', r + d, c, '#36e6ff'); lineSparks('v', r, c + d, '#36e6ff'); }
    texts.push({ text: 'CROSSFIRE', x: W / 2, y: oy + cs * 4, t: 0, life: 1.3, color: '#36e6ff', size: 36, big: true });
  } else {
    for (let i = 0; i < COLS; i++) cells.push([r, i]); for (let i = 0; i < ROWS; i++) cells.push([i, c]);
    fx.push({ type: 'beam', dir: 'h', r, c, t: 0, life: 0.5, color: '#ffffff' }); fx.push({ type: 'beam', dir: 'v', r, c, t: 0, life: 0.5, color: '#ffffff' });
    Audio2.sfx.beam(); shake = 14; kick(0.04); vibrate(50); lineSparks('h', r, c, '#ffffff'); lineSparks('v', r, c, '#ffffff');
  }
  await clearCells(cells.filter(([a, b]) => inBounds(a, b)), { bonus: 800, shatter: true });
}

async function endTurn() {
  updateHUD();
  if (allGoalsDone()) return winSequence();
  if (bombGoalDone()) defuseAllBombs();
  // void bombs tick down
  let worst = 99, boom = null;
  // a bomb walled in where no match can reach it holds its fuse until a neighbour opens up, so it can't cause an unavoidable loss
  forEachGem((g, r, c) => { if (!g.bomb) return; if (g.fresh) { g.fresh = false; return; } if (walledIn(r, c)) return; g.bomb--; g.pop = 0.6; if (g.bomb < worst) worst = g.bomb; if (g.bomb <= 0 && !boom) boom = [r, c]; });
  if (worst < 99) Audio2.sfx.tick(worst <= 3);
  if (boom) {
    const p = center(...boom);
    Audio2.sfx.boom(2.5); shake = 40; flash = 1; flashColor = '255,60,40'; kick(0.14); vibrate([100, 50, 200]);
    fx.push({ type: 'flashball', x: p.x, y: p.y, t: 0, life: 1, max: cs * 7, color: 'rgba(255,90,30,A)' }); fx.push({ type: 'rays', x: p.x, y: p.y, t: 0, life: 1, max: cs * 9, spin: 0.8, n: 20 });
    burst(p.x, p.y, '#ff7a20', 60, 14, 'ember'); burst(p.x, p.y, '#ffd060', 30, 16, 'spark');
    for (let i = 0; i < 4; i++) fx.push({ type: 'ring', x: p.x, y: p.y, t: -i * 0.12, life: 1, max: cs * 9, color: '#ff2040' });
    burst(p.x, p.y, '#ff2040', 80, 14);
    await wait(900);
    return lose('A void bomb detonated.');
  }
  // corruption spreads if you didn't purge any this turn
  if (!corruptHit) await spreadCorruption();
  corruptHit = false;
  updateHUD();
  if (moves <= 0) return outOfMoves();
  if (!hasValidMove()) { toast('No moves left: the void reshuffles'); await wait(500); shuffleInstant(); await waitSettled(); }
  busy = false;
}

async function spreadCorruption() {
  const opts = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const cell = grid[r][c]; if (!cell.exists || !cell.block || cell.block.type !== 'corrupt') continue;
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const g = gemAt(r + dr, c + dc); if (g && !g.special && !g.bomb) opts.push([r, c, r + dr, c + dc]); }
  }
  if (!opts.length) return;
  const [fr, fc, r, c] = opts[rand(opts.length)];
  const a = center(fr, fc), b = center(r, c);
  fx.push({ type: 'tendril', x1: a.x, y1: a.y, x2: b.x, y2: b.y, t: 0, life: 0.6 });
  Audio2.sfx.corrupt(); shake = Math.max(shake, 6);
  await wait(300);
  const g = grid[r][c].gem; g.dieT = 0; dying.push(g);
  grid[r][c].gem = null; grid[r][c].block = { type: 'corrupt', grow: 0 };
  burst(b.x, b.y, '#6a00a8', 20, 5);
  texts.push({ text: 'CORRUPTED', x: b.x, y: b.y - cs * 0.4, t: 0, life: 1, color: '#c06bff', size: 15 });
  await wait(250);
}

async function winSequence() {
  state = 'won';
  Audio2.sfx.win();
  texts.push({ text: 'SECTOR CLEARED', x: W / 2, y: oy + cs * 3.5, t: 0, life: 1.6, color: '#7dffa8', size: 36, big: true });
  await wait(900);
  // remaining moves overload random shards into beams
  if (moves > 0) {
    texts.push({ text: 'VOID OVERLOAD', x: W / 2, y: oy + cs * 4.5, t: 0, life: 1.4, color: '#ffd34d', size: 30, big: true });
    const n = Math.min(moves, 12);
    for (let i = 0; i < n; i++) {
      const cand = []; forEachGem((g, r, c) => { if (!g.special && !g.locked) cand.push(g); });
      if (!cand.length) break;
      const g = cand[rand(cand.length)]; g.special = Math.random() < 0.5 ? 'row' : 'col'; g.pop = 1;
      moves--; score += 250; updateHUD(); Audio2.sfx.select(); await wait(110);
    }
    score += moves * 250; moves = 0; updateHUD();
    const sp = []; forEachGem((g, r, c) => { if (g.special) sp.push([r, c]); });
    if (sp.length) { await clearCells(sp); await gravity(); await resolveBoard(); }
  }
  await wait(500);
  const starsWon = level.stars.filter(s => score >= s).length || 1;
  const earned = Economy.winReward(starsWon, !progress.stars[levelIdx]);
  $('end-reward').textContent = '+' + earned + ' 💎';
  progress.stars[levelIdx] = Math.max(progress.stars[levelIdx] || 0, starsWon);
  progress.unlocked = Math.max(progress.unlocked, Math.min(LEVELS.length, levelIdx + 2));
  saveProgress();
  showEnd(true, starsWon, '');
}
async function lose(reason) {
  state = 'lost';
  $('end-reward').textContent = '';
  Audio2.sfx.lose();
  await wait(600);
  showEnd(false, 0, reason);
}
function showEnd(won, starsWon, reason) {
  $('end-title').textContent = won ? (levelIdx === LEVELS.length - 1 ? 'THE VOID IS SEALED' : 'SECTOR CLEARED') : 'SECTOR LOST';
  $('end-title').style.color = won ? '' : '#ff4058';
  $('end-score').textContent = 'Score ' + score;
  $('end-reason').textContent = reason;
  const st = document.querySelectorAll('#end-stars i');
  st.forEach((s, i) => s.classList.toggle('on', i < starsWon));
  for (let i = 0; i < starsWon; i++) setTimeout(() => Audio2.sfx.star(i), 300 + i * 250);
  $('end-stars').classList.toggle('hidden', !won);
  $('btn-next').classList.toggle('hidden', !won || levelIdx >= LEVELS.length - 1);
  show('screen-end');
}

// ---------- out of moves: continue offer ----------
function outOfMoves() {
  state = 'offer';
  const left = goals.map(g => ({ g, n: goalRemaining(g) })).filter(x => x.n > 0)
    .map(x => x.n + ' ' + (x.g.type === 'collect' ? COLORS[x.g.color].name.toLowerCase() : { score: 'points', ice: 'frost', stone: 'obsidian', corrupt: 'corruption', bombs: 'bombs' }[x.g.type]));
  $('cont-left').textContent = 'Still needed: ' + left.join(', ');
  const E = CONFIG.ECONOMY;
  $('btn-cont-ad').classList.toggle('hidden', adContinueUsed);
  $('btn-cont-ad').textContent = '▶ WATCH AD: +' + E.continueMoves + ' MOVES';
  $('btn-cont-buy').textContent = '💎 ' + E.continueCost + ': +' + E.continueMoves + ' MOVES';
  $('btn-cont-buy').disabled = Economy.crystals < E.continueCost;
  show('screen-continue');
}
function continueGame() {
  moves += CONFIG.ECONOMY.continueMoves; state = 'play'; show(null);
  texts.push({ text: '+' + CONFIG.ECONOMY.continueMoves + ' MOVES', x: W / 2, y: oy + cs * 4, t: 0, life: 1.3, color: '#36e6ff', size: 34, big: true });
  Audio2.sfx.special();
  if (!hasValidMove()) shuffleInstant();
  updateHUD(); busy = false;
}
async function watchAd() {
  if (!Ads.isReady()) toast('Loading ad…');
  Audio2.suspend();
  const ok = await Ads.showRewarded();
  Audio2.resume();
  if (!ok) toast(Ads.isReady() ? 'Ad closed early: no reward' : 'No ad available right now. Try again soon');
  return ok;
}
$('btn-cont-ad').onclick = async () => { if (state !== 'offer') return; if (await watchAd()) { adContinueUsed = true; continueGame(); } };
$('btn-cont-buy').onclick = () => { if (state === 'offer' && Economy.spend(CONFIG.ECONOMY.continueCost)) continueGame(); };
$('btn-cont-quit').onclick = () => { if (state === 'offer') lose('Out of moves.'); };

// ---------- boosters ----------
const BOOSTERS = { hammer: { icon: '🔨', name: 'Hammer', desc: 'Smash any one tile. Free, no move used.' }, shuffle: { icon: '🔀', name: 'Shuffle', desc: 'Reshuffle the board. No move used.' }, defuse: { icon: '🛡', name: 'Defuse', desc: 'Reset every void bomb to full timer.' } };
function refreshWallet() {
  document.querySelectorAll('.crystals').forEach(el => el.textContent = Economy.crystals);
  document.querySelectorAll('.boost').forEach(btn => {
    const b = btn.dataset.b, n = Economy.boosters(b), bc = btn.querySelector('.bc');
    bc.textContent = n ? n : '💎' + CONFIG.ECONOMY.prices[b]; bc.classList.toggle('price', !n);
  });
}
Economy.onChange(refreshWallet);
function setAiming(on) { aiming = on; $('aimbar').classList.toggle('hidden', !on); document.querySelector('.boost[data-b="hammer"]').classList.toggle('active', on); }
document.querySelectorAll('.boost').forEach(btn => btn.onclick = async () => {
  Audio2.init();
  if (state !== 'play' || busy) return;
  const b = btn.dataset.b;
  if (b === 'hammer' && aiming) { setAiming(false); return; }
  if (b === 'defuse') { let any = false; forEachGem(g => { if (g.bomb) any = true; }); if (!any) { toast('No void bombs on the board'); return; } }
  if (!Economy.boosters(b)) {
    if (!Economy.buyBooster(b)) { Audio2.sfx.invalid(); toast('Not enough 💎. Get more in the Store'); return; }
    toast(BOOSTERS[b].name + ' bought');
  }
  if (b === 'hammer') { setAiming(true); return; }
  Economy.useBooster(b); busy = true; selected = null; hint = null;
  if (b === 'shuffle') { Audio2.sfx.swap(); shuffleInstant(); await waitSettled(); }
  if (b === 'defuse') {
    forEachGem((g, r, c) => { if (g.bomb) { g.bomb = Math.max(g.bomb, g.bombMax || level.bombTimer || 9); g.pop = 1; const p = center(r, c); fx.push({ type: 'ring', x: p.x, y: p.y, t: 0, life: 0.6, max: cs * 1.5, color: '#7dffa8' }); } });
    Audio2.sfx.purge(); texts.push({ text: 'BOMBS RESET', x: W / 2, y: oy + cs * 4, t: 0, life: 1.2, color: '#7dffa8', size: 30, big: true });
    await wait(400);
  }
  afterBooster();
});
$('btn-aim-cancel').onclick = () => setAiming(false);
async function useHammer(r, c) {
  setAiming(false);
  if (!Economy.useBooster('hammer')) return;
  busy = true; selected = null; hint = null;
  const p = center(r, c);
  fx.push({ type: 'ring', x: p.x, y: p.y, t: 0, life: 0.5, max: cs * 1.4, color: '#ffd34d' });
  Audio2.sfx.boom(1); shake = 12; vibrate(40);
  await clearCells([[r, c]]);
  await gravity(); await resolveBoard();
  afterBooster();
}
function afterBooster() {
  updateHUD();
  if (allGoalsDone()) return winSequence();
  if (!hasValidMove()) shuffleInstant();
  busy = false;
}

// ---------- particles ----------
const isCrystal = g => g.special !== 'prism' && g.color in crystals;
function burst(x, y, color, n, speed, kind = 'shard') {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, s = (0.3 + Math.random()) * speed * cs / 12;
    particles.push({ x, y, vx: Math.cos(a) * s * 60, vy: Math.sin(a) * s * 60 - (kind === 'ember' ? 20 : 40), life: 0,
      max: kind === 'spark' ? 0.25 + Math.random() * 0.3 : kind === 'ember' ? 0.6 + Math.random() * 0.7 : 0.5 + Math.random() * 0.6,
      size: (kind === 'spark' ? 1.5 + Math.random() * 1.5 : 2.5 + Math.random() * 4.5) * cs / 56, color, rot: Math.random() * TAU, kind });
  }
  if (particles.length > 220) particles.splice(0, particles.length - 220);
}
// slow twinkling dust left hanging where a crystal broke
function glitter(x, y, color) {
  for (let i = 0; i < 5; i++) {
    const a = fxRand() * TAU, s = (0.4 + fxRand()) * cs;
    particles.push({ x, y, vx: Math.cos(a) * s * 1.6, vy: Math.sin(a) * s * 1.6, life: 0, max: 0.5 + fxRand() * 0.45, size: (0.10 + fxRand() * 0.12) * cs, color, rot: fxRand() * TAU, kind: 'glitter' });
  }
  if (particles.length > 220) particles.splice(0, particles.length - 220);
}
function kick(amount) { punch = Math.max(punch, amount); }
function lineSparks(dir, r, c, color) {
  for (let i = 0; i < (dir === 'h' ? COLS : ROWS); i++) { const p = dir === 'h' ? center(r, i) : center(i, c); burst(p.x, p.y, color, 3, 7, 'spark'); burst(p.x, p.y, '#ffffff', 2, 5, 'spark'); }
}

// ---------- input ----------
let down = null;
function cellFromPoint(x, y) { const c = Math.floor((x - ox) / cs), r = Math.floor((y - oy) / cs); return inBounds(r, c) && grid[r] && grid[r][c].exists ? [r, c] : null; }
cv.addEventListener('pointerdown', e => {
  Audio2.init();
  if (state !== 'play' || busy) return;
  const cell = cellFromPoint(e.clientX, e.clientY); if (!cell) { selected = null; return; }
  if (aiming) { useHammer(cell[0], cell[1]); return; }
  down = { x: e.clientX, y: e.clientY, cell, moved: false };
  idleTime = 0; hint = null;
});
cv.addEventListener('pointermove', e => {
  if (!down || down.moved) return;
  const dx = e.clientX - down.x, dy = e.clientY - down.y;
  if (Math.hypot(dx, dy) > cs * 0.35) {
    down.moved = true;
    const [r, c] = down.cell;
    const t = Math.abs(dx) > Math.abs(dy) ? [r, c + Math.sign(dx)] : [r + Math.sign(dy), c];
    if (cellAt(t[0], t[1])) attemptSwap(down.cell, t);
  }
});
cv.addEventListener('pointerup', () => {
  if (!down) return;
  if (!down.moved) {
    const cell = down.cell;
    if (selected && Math.abs(selected[0] - cell[0]) + Math.abs(selected[1] - cell[1]) === 1) attemptSwap(selected, cell);
    else if (selected && selected[0] === cell[0] && selected[1] === cell[1]) selected = null;
    else if (swappable(cell[0], cell[1])) { selected = cell; Audio2.sfx.select(); }
  }
  down = null;
});

// ---------- update & render ----------
function update(dt) {
  time += dt;
  if (state === 'play' && !busy) {
    idleTime += dt;
    if (levelIdx < 4 && idleTime > 7 && !hint) hint = findValidMove();
  }
  if (grid.length) for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const g = grid[r][c].gem; if (!g) continue;
    const dx = g.tx - g.x, dy = g.ty - g.y, d = Math.hypot(dx, dy);
    if (d > 0) {
      g.v = Math.min(g.v + 55 * dt, 20);
      const step = g.v * dt;
      if (step >= d) { g.x = g.tx; g.y = g.ty; if (g.v > 9 && !g.lift) g.squash = 1; g.v = 0; }
      else { g.x += dx / d * step; g.y += dy / d * step; }
    }
    if (g.pop > 0) g.pop = Math.max(0, g.pop - dt * 3);
    if (g.squash > 0) g.squash = Math.max(0, g.squash - dt * 3.2);
    if (g.lift > 0 && g.x === g.tx && g.y === g.ty) g.lift = Math.max(0, g.lift - dt * 4);
    if (g.glint > 0) { g.glint += dt * 1.6; if (g.glint >= 1) g.glint = 0; }
  }
  if (settleWaiters.length && (!grid.length || allSettled())) { const w = settleWaiters; settleWaiters = []; w.forEach(f => f()); }
  dying = dying.filter(g => (g.dieT += dt) < (isCrystal(g) ? CRYSTAL_DIE : 0.3));
  particles = particles.filter(p => {
    p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.kind === 'glitter') { p.vx *= 0.94; p.vy *= 0.94; } else if (p.kind === 'ember') { p.vy -= 120 * dt; p.vx *= 0.96; p.vy *= 0.96; } else { p.vy += 600 * dt * cs / 56; p.vx *= 0.98; }
    return p.life < p.max;
  });
  punch = Math.max(0, punch - dt * 0.25);
  glintT -= dt;
  if (glintT <= 0 && grid.length && state === 'play') { glintT = 0.25 + Math.random() * 0.5; const r = rand(ROWS), c = rand(COLS), g = gemAt(r, c); if (g && !g.glint) g.glint = 0.001; }
  fx = fx.filter(f => (f.t += dt) < f.life);
  texts = texts.filter(t => (t.t += dt) < t.life);
  shake *= Math.pow(0.0015, dt); if (shake < 0.3) shake = 0;
  flash = Math.max(0, flash - dt * 2.2);
}

// ---------- rendering ----------
// Performance rules (phones overheat and stutter otherwise):
//  * nothing uses shadowBlur, canvas filters or new gradients per frame: glows are pre-rendered sprites
//  * the static board (tiles, glow, frost, obsidian) is cached and only re-drawn when it changes
//  * the background canvas is drawn at 1x resolution and refreshed ~12 times a second
//  * when nothing is animating, frames are drawn at 30fps instead of 60
let bgBase = null, vignette = null, lastBg = -1, boardCache = null, boardKey = '', bcX = 0, bcY = 0, bcW = 1, bcH = 1;
let corruptSprite = null, prismSprite = null, beamSprite = null;
const glowSprites = new Map();
function glowSprite(color) {
  let s = glowSprites.get(color); if (s) return s;
  s = document.createElement('canvas'); s.width = s.height = 128; const g = s.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); glowSprites.set(color, s); return s;
}
function makeStaticSprites() {
  // soft vertical band used for beams (stretched, never re-created)
  beamSprite = document.createElement('canvas'); beamSprite.width = 1; beamSprite.height = 64;
  let g = beamSprite.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 64);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 1, 64);
  // corruption blob with its purple glow baked in
  const z = Math.ceil(cs * dpr * 1.5); corruptSprite = document.createElement('canvas'); corruptSprite.width = corruptSprite.height = z;
  g = corruptSprite.getContext('2d'); g.translate(z / 2, z / 2); const u = cs * dpr;
  g.shadowColor = '#a020ff'; g.shadowBlur = u * 0.3; g.beginPath();
  for (let i = 0; i <= 24; i++) { const a = i / 24 * TAU, rr = u * (0.4 + 0.06 * Math.sin(a * 5)); i ? g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  gr = g.createRadialGradient(0, 0, 0, 0, 0, u * 0.5); gr.addColorStop(0, '#000'); gr.addColorStop(0.6, '#25003d'); gr.addColorStop(1, '#7a00c8');
  g.fillStyle = gr; g.fill(); g.shadowBlur = 0;
  g.fillStyle = '#ff2bd6'; for (const sx of [-1, 1]) { g.beginPath(); g.ellipse(sx * u * 0.12, -u * 0.04, u * 0.06, u * 0.04, 0, 0, TAU); g.fill(); }
  // prism (rainbow) with glow baked in
  prismSprite = document.createElement('canvas'); prismSprite.width = prismSprite.height = z;
  g = prismSprite.getContext('2d'); g.translate(z / 2, z / 2); const R = u * 0.38;
  g.shadowColor = '#fff'; g.shadowBlur = u * 0.25;
  if (g.createConicGradient) { gr = g.createConicGradient(0, 0, 0); ['#ff3d63', '#ff9a1f', '#ffe03a', '#26f08c', '#3d9bff', '#c35cff', '#ff3d63'].forEach((c, i) => gr.addColorStop(i / 6, c)); } else gr = '#fff';
  g.fillStyle = gr; g.beginPath(); polygon(g, 12, R, 0); g.closePath(); g.fill(); g.shadowBlur = 0;
  g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); polygon(g, 6, R * 0.45, 0); g.closePath(); g.fill();
  // background base (nebula + two soft colour clouds) and the red danger vignette, both at 1x
  bgBase = document.createElement('canvas'); bgBase.width = W; bgBase.height = H;
  g = bgBase.getContext('2d'); if (nebula) g.drawImage(nebula, 0, 0, W, H);
  g.globalCompositeOperation = 'lighter';
  for (const [x, y, col] of [[0.25, 0.3, 'rgba(255,40,200,0.10)'], [0.75, 0.7, 'rgba(40,120,255,0.10)']]) {
    gr = g.createRadialGradient(W * x, H * y, 0, W * x, H * y, Math.max(W, H) * 0.6); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
  }
  vignette = document.createElement('canvas'); vignette.width = W; vignette.height = H;
  g = vignette.getContext('2d'); gr = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
  gr.addColorStop(0, 'rgba(255,0,40,0)'); gr.addColorStop(1, 'rgba(255,0,40,1)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  boardKey = ''; lastBg = -1;
}

function drawBackground() {
  if (lastBg >= 0 && time - lastBg < 0.08) return; // ~12fps is plenty for slow twinkles
  lastBg = time;
  bg.setTransform(1, 0, 0, 1, 0, 0);
  if (bgBase) bg.drawImage(bgBase, 0, 0); else { bg.fillStyle = '#05020c'; bg.fillRect(0, 0, W, H); }
  for (const s of stars) {
    const y = ((s.y + time * 0.006 * s.z) % 1) * H;
    bg.globalAlpha = (0.3 + 0.7 * Math.abs(Math.sin(time * 1.3 * s.z + s.p))) * s.z;
    bg.fillStyle = '#dcd2ff'; bg.fillRect(s.x * W, y, s.z * 2, s.z * 2);
  }
  bg.globalAlpha = 1;
  let danger = 0;
  if (state === 'play' && level) { if (moves <= 5) danger = 1 - moves / 6; forEachGem(g => { if (g.bomb && g.bomb <= 3) danger = Math.max(danger, 1 - g.bomb / 4); }); }
  if (danger > 0 && vignette) { bg.globalAlpha = 0.45 * danger * (0.55 + 0.45 * Math.sin(time * (4 + danger * 6))); bg.drawImage(vignette, 0, 0); bg.globalAlpha = 1; }
}

function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

function drawFrost(g, layers, x, y) {
  const p = 2, w = cs - 4, rad = cs * 0.12;
  if (layers >= 2) {
    // THICK ice: deep blue, near-opaque, double frame, sheen
    const gr = g.createLinearGradient(x, y, x + cs, y + cs);
    gr.addColorStop(0, 'rgba(150,215,255,0.78)'); gr.addColorStop(1, 'rgba(30,110,220,0.78)');
    g.fillStyle = gr; roundRect(g, x + p, y + p, w, w, rad); g.fill();
    g.strokeStyle = 'rgba(235,252,255,0.98)'; g.lineWidth = 3.5; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1.5;
    roundRect(g, x + cs * 0.15, y + cs * 0.15, cs * 0.7, cs * 0.7, rad * 0.6); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath();
    g.moveTo(x + cs * 0.2, y + cs * 0.2); g.lineTo(x + cs * 0.6, y + cs * 0.2); g.lineTo(x + cs * 0.2, y + cs * 0.6); g.closePath(); g.fill();
  } else {
    // THIN, CRACKED ice: pale, translucent, dashed outline, heavy cracks
    const gr = g.createLinearGradient(x, y, x + cs, y + cs);
    gr.addColorStop(0, 'rgba(210,248,255,0.30)'); gr.addColorStop(1, 'rgba(120,200,240,0.22)');
    g.fillStyle = gr; roundRect(g, x + p, y + p, w, w, rad); g.fill();
    g.save(); g.setLineDash([cs * 0.14, cs * 0.08]); g.strokeStyle = 'rgba(230,255,255,0.8)'; g.lineWidth = 1.5; g.stroke(); g.restore();
    g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 2; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(x + cs * 0.12, y + cs * 0.28); g.lineTo(x + cs * 0.4, y + cs * 0.48); g.lineTo(x + cs * 0.34, y + cs * 0.88);
    g.moveTo(x + cs * 0.4, y + cs * 0.48); g.lineTo(x + cs * 0.88, y + cs * 0.4); g.lineTo(x + cs * 0.78, y + cs * 0.12);
    g.moveTo(x + cs * 0.62, y + cs * 0.44); g.lineTo(x + cs * 0.7, y + cs * 0.88);
    g.stroke(); g.lineCap = 'butt'; g.lineJoin = 'miter';
  }
}

function drawStone(g, b, x, y) {
  g.save(); g.translate(x + cs / 2, y + cs / 2);
  const gr = g.createLinearGradient(-cs / 2, -cs / 2, cs / 2, cs / 2); gr.addColorStop(0, '#5a5670'); gr.addColorStop(1, '#16141f');
  g.fillStyle = gr; g.shadowColor = 'rgba(0,0,0,0.8)'; g.shadowBlur = 8;
  g.beginPath(); polygon(g, 6, cs * 0.46, 0.2); g.closePath(); g.fill();
  g.shadowBlur = 0; g.strokeStyle = '#8f8aa8'; g.lineWidth = 1.5; g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.12)'; g.beginPath(); polygon(g, 6, cs * 0.25, 0.2, -cs * 0.08); g.closePath(); g.fill();
  if (b.hp === 1) { g.strokeStyle = 'rgba(255,120,60,0.9)'; g.lineWidth = 2; g.shadowColor = '#ff5a1f'; g.shadowBlur = 8; g.beginPath(); g.moveTo(-cs * 0.3, -cs * 0.2); g.lineTo(-cs * 0.05, 0); g.lineTo(-cs * 0.12, cs * 0.25); g.moveTo(-cs * 0.05, 0); g.lineTo(cs * 0.3, -cs * 0.1); g.stroke(); }
  g.restore();
}

function boardStateKey() {
  let k = W + ',' + H + ',' + dpr + ',' + cs + ',' + ox + ',' + oy + ':';
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const cell = grid[r][c];
    k += !cell.exists ? '#' : cell.ice + (cell.block && cell.block.type === 'stone' ? 's' + cell.block.hp : '.');
  }
  return k;
}
function renderBoardCache() {
  // everything on the board that doesn't move, drawn once per board change (the blurred glow included)
  // only the board area (plus room for its glow) is cached, so each frame copies as few pixels as possible
  if (!boardCache) boardCache = document.createElement('canvas');
  const m = 40; bcX = ox - m; bcY = oy - m; bcW = cs * COLS + m * 2; bcH = cs * ROWS + m * 2;
  boardCache.width = Math.max(1, Math.round(bcW * dpr)); boardCache.height = Math.max(1, Math.round(bcH * dpr));
  const g = boardCache.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, -bcX * dpr, -bcY * dpr);
  g.shadowColor = 'rgba(170,60,255,0.6)'; g.shadowBlur = 30; g.fillStyle = 'rgba(20,8,44,0.7)';
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (grid[r][c].exists) g.fillRect(ox + c * cs, oy + r * cs, cs, cs);
  g.shadowBlur = 0;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const cell = grid[r][c]; if (!cell.exists) continue;
    const x = ox + c * cs, y = oy + r * cs;
    if (tiles.length) g.drawImage(tiles[(r + c) % 2], x, y, cs, cs);
    if (cell.ice) drawFrost(g, cell.ice, x, y);
    if (cell.block && cell.block.type === 'stone') drawStone(g, cell.block, x, y);
  }
}

function drawBoard() {
  const key = boardStateKey();
  if (key !== boardKey) { boardKey = key; renderBoardCache(); }
  ctx.drawImage(boardCache, bcX, bcY, bcW, bcH);
  // corruption pulses, so it is drawn live, but from a pre-rendered sprite
  const z = cs * 1.5;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const b = grid[r][c].block; if (!b || b.type !== 'corrupt') continue;
    b.grow = Math.min(1, (b.grow ?? 1) + 0.04);
    const s = b.grow * (1 + 0.06 * Math.sin(time * 3 + r + c)), d = z * s;
    ctx.drawImage(corruptSprite, ox + (c + 0.5) * cs - d / 2, oy + (r + 0.5) * cs - d / 2, d, d);
  }
}

// A crystal breaking: it swells and flares for a moment, then its pieces drift apart, turn and fade.
function drawShatter(cr, k, S) {
  const swell = Math.min(1, k / 0.22), out = Math.max(0, (k - 0.22) / 0.78), ease = 1 - (1 - out) ** 3;
  S *= 1 + 0.14 * Math.sin(swell * Math.PI / 2);
  for (let i = 0; i < CRYSTAL_PIECES; i++) {
    const a = (i + 0.5) * TAU / CRYSTAL_PIECES, d = ease * cs * (0.34 + 0.12 * (i % 3)), z = S * (1 - out * 0.45);
    ctx.save(); ctx.globalAlpha = (1 - out) ** 1.3; ctx.translate(Math.cos(a) * d, Math.sin(a) * d + out * out * cs * 0.18);
    // turn each piece about its own middle, not about the centre of the gem
    const mx = Math.cos(a) * S * 0.14, my = Math.sin(a) * S * 0.14; ctx.translate(mx, my); ctx.rotate(ease * (i % 2 ? 0.9 : -0.9)); ctx.translate(-mx, -my);
    const p = cr.pieces[i]; ctx.drawImage(p.image, p.x * z, p.y * z, p.size * z, p.size * z); ctx.restore();
  }
  const fl = k < 0.22 ? swell : 1 - out * 4;
  if (fl > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = fl * 0.55; ctx.drawImage(cr.shine, -S / 2, -S / 2, S, S); }
}

function drawGem(g, alpha = 1, extraScale = 1) {
  const x = ox + (g.x + 0.5) * cs, y = oy + (g.y + 0.5) * cs;
  if (y < oy - cs * 0.5) return; // still above the board
  let s = (g.scale || 1) * extraScale * (1 + g.pop * 0.25) * (1 + (g.lift || 0) * 0.14);
  const sq = g.squash ? Math.sin(g.squash * Math.PI) * g.squash * 0.22 : 0;
  const isSel = selected && grid[selected[0]][selected[1]].gem === g;
  const isHint = hint && (grid[hint[0][0]][hint[0][1]].gem === g || grid[hint[1][0]][hint[1][1]].gem === g);
  if (isSel) s *= 1.12 + 0.05 * Math.sin(time * 10);
  if (isHint) s *= 1 + 0.1 * Math.abs(Math.sin(time * 5));
  ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y);
  if (isSel) {
    roundRect(ctx, -cs * 0.47, -cs * 0.47, cs * 0.94, cs * 0.94, cs * 0.15);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 6; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2; ctx.stroke();
  }
  if (g.special === 'prism') {
    ctx.rotate(time * 1.5); const S = cs * 1.5 * s;
    ctx.drawImage(prismSprite, -S / 2, -S / 2, S, S);
    ctx.restore(); return;
  }
  const sp = sprites[g.color], S = cs * 1.6 * s;
  ctx.save(); ctx.translate(0, cs * 0.35 * sq); ctx.scale(1 + sq, 1 - sq); ctx.translate(0, -cs * 0.35 * sq);
  const cr = crystals[g.color];
  if (cr && g.dieT !== undefined) drawShatter(cr, g.dieT / CRYSTAL_DIE, cs * 1.6 * s / extraScale);
  else {
    if (g.dieT !== undefined) ctx.rotate(g.dieT * 6);
    ctx.drawImage(sp, -S / 2, -S / 2, S, S);
    if (cr && (g.glint > 0 || isSel)) { ctx.globalAlpha = alpha * (isSel ? 0.5 + 0.5 * Math.sin(time * 5) : Math.sin(g.glint * Math.PI)); ctx.drawImage(cr.shine, -S / 2, -S / 2, S, S); ctx.globalAlpha = alpha; }
    if (g.dieT !== undefined || g.lift) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = alpha * Math.min(1, (g.dieT !== undefined ? g.dieT * 5 : g.lift * 0.5)); ctx.drawImage(sp, -S / 2, -S / 2, S, S); ctx.globalAlpha = alpha; ctx.globalCompositeOperation = 'source-over'; }
  }
  ctx.restore();
  if (g.glint > 0) {
    ctx.globalCompositeOperation = 'lighter'; const k = Math.sin(g.glint * Math.PI), R = cs * 0.32 * k;
    ctx.fillStyle = `rgba(255,255,255,${k})`; ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + time * 2, rr = i % 2 ? R * 0.12 : R; ctx.lineTo(-cs * 0.12 + Math.cos(a) * rr, -cs * 0.15 + Math.sin(a) * rr); }
    ctx.fill(); ctx.globalCompositeOperation = 'source-over';
  }
  if (g.special === 'row' || g.special === 'col') {
    if (g.special === 'col') ctx.rotate(Math.PI / 2);
    ctx.globalCompositeOperation = 'lighter';
    const k = 0.6 + 0.4 * Math.sin(time * 8);
    ctx.fillStyle = `rgba(255,255,255,${0.55 * k + 0.3})`;
    for (const o of [-0.13, 0, 0.13]) ctx.fillRect(-cs * 0.36 * s, (o - 0.025) * cs * s, cs * 0.72 * s, cs * 0.05 * s);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(d * cs * 0.48 * s, 0); ctx.lineTo(d * cs * 0.36 * s, -cs * 0.1 * s); ctx.lineTo(d * cs * 0.36 * s, cs * 0.1 * s); ctx.fill(); }
  } else if (g.special === 'nova') {
    ctx.globalCompositeOperation = 'lighter';
    const k = (time * 1.5) % 1;
    ctx.strokeStyle = `rgba(255,255,255,${1 - k})`; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, cs * (0.2 + 0.3 * k) * s, 0, TAU); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + time, rr = i % 2 ? cs * 0.07 : cs * 0.2; i ? ctx.lineTo(Math.cos(a) * rr * s, Math.sin(a) * rr * s) : ctx.moveTo(Math.cos(a) * rr * s, Math.sin(a) * rr * s); }
    ctx.closePath(); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  if (g.bomb) {
    // fuse ring around the shard (its colour stays visible) + a countdown badge in the corner
    const urgent = g.bomb <= 3, pulse = 0.5 + 0.5 * Math.sin(time * (urgent ? 14 : 5)), frac = Math.min(1, g.bomb / (g.bombMax || level.bombTimer || 9));
    const R = cs * 0.47, a0 = -Math.PI / 2, a1 = a0 + TAU * frac;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(30,0,10,0.6)'; ctx.lineWidth = cs * 0.09; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, R, a0, a1);
    ctx.strokeStyle = urgent ? `rgba(255,50,70,${0.25 + 0.3 * pulse})` : 'rgba(255,90,40,0.25)'; ctx.lineWidth = cs * 0.15; ctx.stroke(); // glow
    ctx.strokeStyle = urgent ? `rgb(255,${40 + 60 * pulse},70)` : '#ff8a2a'; ctx.lineWidth = cs * 0.06; ctx.stroke();
    ctx.lineCap = 'butt';
    const sxp = Math.cos(a1) * R, syp = Math.sin(a1) * R; // burning fuse tip
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,${200 + 55 * pulse},120,0.95)`;
    ctx.beginPath(); ctx.arc(sxp, syp, cs * (0.05 + 0.03 * pulse), 0, TAU); ctx.fill(); ctx.globalCompositeOperation = 'source-over';
    if (particles.length < 120 && Math.random() < 0.12) particles.push({ x: x + sxp, y: y + syp, vx: (Math.random() - 0.5) * 60, vy: -Math.random() * 60, life: 0, max: 0.35, size: cs * 0.05, color: '#ffb347', kind: 'ember', rot: 0 });
    const bx = cs * 0.3, by = cs * 0.3, br = cs * 0.19 * (urgent ? 1 + 0.12 * pulse : 1);
    ctx.fillStyle = '#14040c'; ctx.beginPath(); ctx.arc(bx, by, br, 0, TAU); ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = urgent ? '#ff3a55' : '#ff8a2a'; ctx.stroke();
    ctx.fillStyle = urgent ? '#ff6a80' : '#fff'; ctx.font = `900 ${Math.round(cs * 0.24)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(g.bomb, bx, by + cs * 0.01);
  }
  if (g.locked) {
    ctx.lineCap = 'round';
    for (const [col, w] of [['rgba(0,0,0,0.5)', cs * 0.1], ['#b8b6c8', cs * 0.06]]) {
      ctx.strokeStyle = col; ctx.lineWidth = w;
      for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(-cs * 0.45, d * -cs * 0.45); ctx.lineTo(cs * 0.45, d * cs * 0.45); ctx.stroke(); }
    }
    ctx.lineCap = 'butt'; ctx.fillStyle = '#d8d6e6';
    for (const d of [-1, 1]) for (const t of [-0.25, 0.25]) { ctx.beginPath(); ctx.ellipse(t * cs, d * t * cs, cs * 0.07, cs * 0.045, d * Math.PI / 4, 0, TAU); ctx.fill(); }
  }
  ctx.restore();
}

function drawFx() {
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const f of fx) {
    if (f.t < 0) continue;
    const k = f.t / f.life, a = 1 - k;
    if (f.type === 'beam') {
      const w = cs * (f.wide ? 1.1 : 0.8) * (1 - k * 0.7), hw = w * 1.6, cw = Math.max(2, w * 0.16);
      const H2 = f.dir === 'h', mid = H2 ? oy + (f.r + 0.5) * cs : ox + (f.c + 0.5) * cs;
      const band = (thick) => H2 ? [ox - cs, mid - thick / 2, cs * (COLS + 2), thick] : [mid - thick / 2, oy - cs, thick, cs * (ROWS + 2)];
      ctx.globalAlpha = a * 0.45; ctx.fillStyle = f.color; ctx.fillRect(...band(hw));         // coloured halo
      ctx.globalAlpha = a;
      if (H2) ctx.drawImage(beamSprite, ...band(w));                                           // soft white band
      else { ctx.save(); ctx.translate(mid, oy - cs); ctx.rotate(-Math.PI / 2); ctx.drawImage(beamSprite, -cs * (ROWS + 2), -w / 2, cs * (ROWS + 2), w); ctx.restore(); }
      ctx.fillStyle = '#ffffff'; ctx.fillRect(...band(cw));                                    // white-hot core
      ctx.globalAlpha = 1;
    } else if (f.type === 'ring') {
      ctx.strokeStyle = f.color; const rr = f.max * Math.sqrt(k);
      ctx.lineWidth = 14 * a + 3; ctx.globalAlpha = a * 0.3; ctx.beginPath(); ctx.arc(f.x, f.y, rr, 0, TAU); ctx.stroke();
      ctx.lineWidth = 6 * a + 1; ctx.globalAlpha = a; ctx.stroke(); ctx.globalAlpha = 1;
    } else if (f.type === 'flashball') {
      const rad = f.max * (0.3 + 0.7 * Math.sqrt(k));
      ctx.globalAlpha = a; ctx.drawImage(glowSprite(f.color.replace('A', '0.8')), f.x - rad, f.y - rad, rad * 2, rad * 2); ctx.globalAlpha = 1;
    } else if (f.type === 'rays') {
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.spin * f.t);
      const L = f.max * (0.4 + 0.6 * k), n = Math.min(f.n || 12, 12);
      for (let i = 0; i < n; i++) {
        const ang = i * TAU / n;
        ctx.fillStyle = f.rainbow ? `hsla(${i * 360 / n},100%,70%,${a * 0.6})` : `rgba(255,240,200,${a * 0.55})`; ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ang - 0.07) * L, Math.sin(ang - 0.07) * L); ctx.lineTo(Math.cos(ang + 0.07) * L, Math.sin(ang + 0.07) * L); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    } else if (f.type === 'bolt' || f.type === 'tendril') {
      ctx.beginPath(); ctx.moveTo(f.x1, f.y1);
      const n = 6; for (let i = 1; i < n; i++) { const t = i / n; ctx.lineTo(f.x1 + (f.x2 - f.x1) * t + (Math.random() - 0.5) * cs * 0.4, f.y1 + (f.y2 - f.y1) * t + (Math.random() - 0.5) * cs * 0.4); }
      ctx.lineTo(f.x2, f.y2);
      const col = f.type === 'bolt' ? (f.hue !== undefined ? `hsla(${f.hue},100%,75%,` : 'rgba(255,255,255,') : 'rgba(190,60,255,';
      ctx.strokeStyle = col + (a * 0.3) + ')'; ctx.lineWidth = f.type === 'bolt' ? 8 : 10; ctx.stroke(); // glow
      ctx.strokeStyle = col + a + ')'; ctx.lineWidth = f.type === 'bolt' ? 3 : 4; ctx.stroke();
    }
  }
  for (const p of particles) {
    ctx.globalAlpha = 1 - p.life / p.max;
    if (p.kind === 'crystal') {
      // tumbling splinter: squashing one side as it turns makes it flip in 3D and catch the light
      const set = crystals[p.color]; if (!set) continue;
      const z = p.size * 3.2, a = p.rot + p.life * 7, flip = Math.cos(p.rot * 3 + p.life * 13);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(a); ctx.scale(1, 0.25 + 0.75 * Math.abs(flip));
      ctx.drawImage(set.shards[Math.floor(p.rot * 10) % set.shards.length], -z / 2, -z / 2, z, z); ctx.restore();
    } else if (p.kind === 'glitter') {
      const k = p.life / p.max, z = p.size * (1 - k * 0.5) * (0.55 + 0.45 * Math.sin(p.rot + p.life * 22));
      ctx.drawImage(glowSprite(p.color), p.x - z, p.y - z, z * 2, z * 2);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(p.x - z, p.y - z * 0.06, z * 2, z * 0.12); ctx.fillRect(p.x - z * 0.06, p.y - z, z * 0.12, z * 2);
    } else if (p.kind === 'spark') {
      ctx.strokeStyle = p.color; ctx.lineWidth = p.size;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04); ctx.stroke();
    } else {
      const z = p.kind === 'ember' ? p.size * 1.3 : p.size;
      ctx.fillStyle = p.kind === 'ember' ? '#ffd890' : p.color; ctx.fillRect(p.x - z / 2, p.y - z / 2, z, z);
    }
  }
  ctx.globalAlpha = 1; ctx.restore();
  for (const t of texts) {
    const k = t.t / t.life, a = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
    const sc = t.big ? (k < 0.15 ? 0.5 + k / 0.15 * 0.7 : 1.2 - Math.min(0.2, (k - 0.15))) : 1;
    ctx.save(); ctx.globalAlpha = a; ctx.translate(t.x, t.y - (t.big ? 0 : k * cs * 0.8)); ctx.scale(sc, sc);
    ctx.font = `900 ${t.size}px "Trebuchet MS", system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(20,0,40,0.9)'; ctx.strokeText(t.text, 0, 0);
    ctx.fillStyle = t.color; ctx.fillText(t.text, 0, 0);
    ctx.restore();
  }
}

function render() {
  if (cutting) keepCutting(state !== 'play' ? 16 : animating() ? 3 : 10); // ms: more while nothing is moving
  drawBackground();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (!grid.length || state === 'menu') return;
  ctx.save();
  if (shake) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  if (punch > 0) { const bx = ox + cs * COLS / 2, by = oy + cs * ROWS / 2, z = 1 + punch * Math.sin(Math.min(1, punch * 8) * Math.PI / 2); ctx.translate(bx, by); ctx.scale(z, z); ctx.translate(-bx, -by); }
  drawBoard();
  ctx.save(); ctx.beginPath(); ctx.rect(ox - cs, oy, cs * (COLS + 2), cs * ROWS + cs); ctx.clip();
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const g = grid[r][c].gem; if (g) drawGem(g); }
  ctx.restore();
  for (const g of dying) drawGem(g, Math.max(0, 1 - g.dieT / 0.3), 1 + g.dieT * 2.2);
  drawFx();
  ctx.restore();
  if (flash > 0) { ctx.fillStyle = `rgba(${flashColor},${flash * 0.5})`; ctx.fillRect(0, 0, W, H); if (flash < 0.05) flashColor = '255,240,255'; }
}

// something on screen is moving fast: draw every frame; otherwise every other frame (30fps)
function animating() {
  return busy || fx.length > 0 || particles.length > 0 || dying.length > 0 || texts.length > 0 || shake > 0 || punch > 0 || flash > 0 || settleWaiters.length > 0 || !!selected;
}
let last = performance.now(), frameN = 0;
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (state !== 'paused') update(dt);
  if (animating() || (++frameN & 1) === 0) render();
  requestAnimationFrame(loop);
}

// ---------- menus ----------
function refreshAudioButtons() {
  ['btn-music', 'btn-music2'].forEach(id => $(id).textContent = 'MUSIC: ' + (Audio2.musicOn ? 'ON' : 'OFF'));
  ['btn-sfx', 'btn-sfx2'].forEach(id => $(id).textContent = 'SFX: ' + (Audio2.sfxOn ? 'ON' : 'OFF'));
}
function buildMap() {
  const grid_ = $('level-grid'); grid_.innerHTML = '';
  LEVELS.forEach((L, i) => {
    const b = document.createElement('button'); b.className = 'lvl' + (L.boss ? ' boss' : '') + (i + 1 > progress.unlocked ? ' locked' : '');
    const st = progress.stars[i] || 0;
    b.innerHTML = `${i + 1}<small>${'★'.repeat(st)}${'☆'.repeat(i + 1 > progress.unlocked ? 0 : 3 - st)}</small>`;
    b.onclick = () => { Audio2.init(); if (i + 1 > progress.unlocked) { Audio2.sfx.invalid(); toast('Clear the previous sector first'); return; } Audio2.sfx.select(); openIntro(i); };
    grid_.appendChild(b);
  });
}
function openIntro(i) {
  levelIdx = i; const L = LEVELS[i];
  $('intro-title').textContent = (L.boss ? '☠ ' : '') + 'SECTOR ' + (i + 1);
  const box = $('intro-goals'); box.innerHTML = '';
  L.goals.forEach(gl => { const d = document.createElement('div'); d.className = 'obj'; d.appendChild(goalIcon(gl)); const s = document.createElement('span'); s.textContent = goalLabel(gl) + (gl.n ? ' ×' + gl.n : ''); d.appendChild(s); box.appendChild(d); });
  const extra = []; if (L.bombRate || L.map.some(r => r.includes('b'))) extra.push('⏱ Void bombs active');
  $('intro-tip').textContent = [`${L.moves} moves · ${L.colors} shard types`, ...extra, L.tip || ''].filter(Boolean).join('\n');
  $('intro-tip').style.whiteSpace = 'pre-line';
  show('screen-intro');
}
function startLevel(i) { show(null); $('hud').classList.remove('hidden'); $('boosters').classList.remove('hidden'); loadLevel(i); }
function goMap() {
  gen++; settleWaiters = []; state = 'menu'; grid = []; setAiming(false);
  $('hud').classList.add('hidden'); $('boosters').classList.add('hidden');
  buildMap(); refreshMapExtras(); show('screen-map'); Audio2.setIntensity(0.1);
}
function refreshMapExtras() {
  const d = $('btn-daily'), avail = Economy.dailyAvailable();
  d.classList.toggle('claimed', !avail); d.textContent = avail ? '🎁 DAILY REWARD' : '🎁 CLAIMED';
  const left = Economy.adCrystalsLeft();
  $('btn-free').textContent = left ? `▶ FREE 💎${CONFIG.ECONOMY.adCrystals} (watch ad, ${left} left today)` : 'FREE 💎: back tomorrow';
  $('btn-free').disabled = !left;
  refreshWallet();
}
function buildStore() {
  const box = $('store-items'); box.innerHTML = '';
  Object.entries(BOOSTERS).forEach(([k, b]) => {
    const price = CONFIG.ECONOMY.prices[k];
    const d = document.createElement('div'); d.className = 'item';
    d.innerHTML = `<span class="bi">${b.icon}</span><div><b>${b.name} <small>(own ${Economy.boosters(k)})</small></b><small>${b.desc}</small></div><button>💎 ${price}</button>`;
    const btn = d.querySelector('button'); btn.disabled = Economy.crystals < price;
    btn.onclick = () => { if (Economy.buyBooster(k)) { Audio2.sfx.special(); toast(b.name + ' bought'); buildStore(); } };
    box.appendChild(d);
  });
  refreshWallet();
}
$('btn-daily').onclick = () => {
  Audio2.init();
  const n = Economy.claimDaily();
  if (n) { Audio2.sfx.win(); toast(`Day ${Economy.streak} reward: +${n} 💎`, 2500); } else toast('Already claimed today. Come back tomorrow!');
  refreshMapExtras();
};
$('btn-free').onclick = async () => {
  Audio2.init();
  if (!Economy.adCrystalsLeft()) return;
  if (await watchAd()) { const n = Economy.grantAdCrystals(); Audio2.sfx.star(0); toast('+' + n + ' 💎'); }
  refreshMapExtras();
};
$('btn-store').onclick = () => { Audio2.init(); Audio2.sfx.select(); buildStore(); show('screen-store'); };
$('btn-store-back').onclick = () => { refreshMapExtras(); show('screen-map'); };
$('link-privacy').href = CONFIG.PRIVACY_POLICY_URL;
$('btn-privacy').onclick = async () => { if (!(await Ads.privacyOptions())) toast('Ad privacy settings are available in the Android app'); };

$('btn-play').onclick = () => { Audio2.init(); Audio2.sfx.select(); goMap(); };
$('btn-howto').onclick = () => { Audio2.init(); show('screen-howto'); };
$('btn-howto-back').onclick = () => show('screen-title');
$('btn-map-back').onclick = () => show('screen-title');
$('btn-intro-go').onclick = () => { Audio2.sfx.swap(); startLevel(levelIdx); };
$('btn-pause').onclick = () => { if (state === 'play') { state = 'paused'; show('screen-pause'); } };
$('btn-resume').onclick = () => { state = 'play'; show(null); };
$('btn-restart').onclick = () => { if (busy) { busy = false; settleWaiters = []; } startLevel(levelIdx); };
$('btn-quit').onclick = () => { busy = false; settleWaiters = []; goMap(); };
$('btn-next').onclick = () => openIntro(levelIdx + 1);
$('btn-retry').onclick = () => openIntro(levelIdx);
$('btn-end-map').onclick = goMap;
for (const id of ['btn-music', 'btn-music2']) $(id).onclick = () => { Audio2.init(); Audio2.toggleMusic(); refreshAudioButtons(); };
for (const id of ['btn-sfx', 'btn-sfx2']) $(id).onclick = () => { Audio2.init(); Audio2.toggleSfx(); refreshAudioButtons(); };
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { Audio2.suspend(); if (state === 'play') { state = 'paused'; show('screen-pause'); } }
  else Audio2.resume();
});
// Android hardware back button (Capacitor)
try {
  const C = window.Capacitor, App = C && C.isNativePlatform && C.isNativePlatform() ? (C.registerPlugin ? C.registerPlugin('App') : C.Plugins && C.Plugins.App) : null;
  if (App) App.addListener('backButton', () => {
    if (state === 'play') { state = 'paused'; show('screen-pause'); }
    else if (!$('screen-title').classList.contains('hidden')) App.exitApp();
    else if (state === 'paused') { state = 'play'; show(null); }
    else show('screen-title');
  });
} catch (e) {}

window.addEventListener('resize', resize);
// Start the render loop first so nothing below can ever leave the game frozen.
requestAnimationFrame(loop);
resize(); refreshAudioButtons(); refreshWallet();
// Ads start only when the player first asks for one (see ads.js)
// debug hook for automated testing
window.__vs = { get state() { return state; }, get busy() { return busy; }, get moves() { return moves; }, get score() { return score; }, findValidMove, attemptSwap, startLevel, goalRemaining: () => goals.map(goalRemaining) };
})();
