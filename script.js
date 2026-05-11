class PRNG {
  constructor(s) { this.s = s | 0; }
  next() {
    this.s = (this.s * 1664525 + 1013904223) & 0xffffffff;
    return (this.s >>> 0) / 0xffffffff;
  }
  range(a, b) { return a + this.next() * (b - a); }
  int(a, b)   { return Math.floor(this.range(a, b)); }
  pick(arr)   { return arr[this.int(0, arr.length)]; }
}

// ── Perlin noise ──────────────────────────────────────────────────────────────
const _perm = new Uint8Array(512);

function _buildPerm(s) {
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  let st = s | 0;
  for (let i = 255; i > 0; i--) {
    st = (st * 1664525 + 1013904223) & 0xffffffff;
    const j = (st >>> 0) % (i + 1);
    const t = p[i]; p[i] = p[j]; p[j] = t;
  }
  for (let i = 0; i < 512; i++) _perm[i] = p[i & 255];
}

function _fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
function _lerp(a, b, t) { return a + t * (b - a); }
function _grad(h, x, y) {
  const u = (h & 1) ? x : y;
  const v = (h & 2) ? -((h & 1) ? y : x) : ((h & 1) ? y : x);
  return ((h & 1) ? u : -u) + ((h & 2) ? v : -v);
}

function _perlin(x, y) {
  const X = Math.floor(x) & 255;
  const Y = Math.floor(y) & 255;
  x -= Math.floor(x);
  y -= Math.floor(y);
  const u = _fade(x), v = _fade(y);
  const A = _perm[X] + Y, B = _perm[X + 1] + Y;
  return _lerp(
    _lerp(_grad(_perm[A],     x,   y  ), _grad(_perm[B],     x - 1, y  ), u),
    _lerp(_grad(_perm[A + 1], x,   y - 1), _grad(_perm[B + 1], x - 1, y - 1), u),
    v
  );
}

function noise2(x, y, freq, r) {
  const ox = r * 31.71, oy = r * 17.39;
  let v = 0, amp = 1, f = freq * 0.01, total = 0;
  for (let i = 0; i < 4; i++) {
    v     += _perlin(x * f + ox, y * f + oy) * amp;
    total += amp;
    f     *= 2;
    amp   *= 0.5;
  }
  return v / total;
}
// ─────────────────────────────────────────────────────────────────────────────

function warp(x, y, amt, r) {
  const wx = noise2(x + 50, y, 2, r + 0.1);
  const wy = noise2(x, y + 50, 2, r + 0.3);
  return [x + wx * amt, y + wy * amt];
}

// ── Global flow field ──────────────────────────────────────────────────────────
// _currentSeed is set by generate() before any drawing, so all domain drawers
// (defined at module scope) pick up the correct per-panel seed via this closure.
let _currentSeed = 0;

const LIGHT_ANGLE = -Math.PI * 0.65;

function flowAngle(x, y) {
  const a = (noise2(x * 0.0018, y * 0.0018, 1.0, _currentSeed * 0.0013 + 1.3) * 0.5 + 0.5) * Math.PI * 2;
  const b = (noise2(x * 0.0055, y * 0.0055, 1.8, _currentSeed * 0.0027 + 7.7) * 0.5 + 0.5) * Math.PI;
  return a + b * 0.45;
}

// ── Domain type: partial fan with herringbone sub-branching ───────────────────
function drawFan(ctx, site, rng, cw, ch, lineCount, noiseAmt) {
  const domainR        = Math.min(cw, ch) * rng.range(2.5, 5.0);
  const spreadAngle    = rng.range(Math.PI * 0.30, Math.PI * 1.4);
  const nLines         = Math.floor(lineCount * rng.range(1.5, 3.0));
  const herringbone    = rng.next() > 0.35;
  const lineBrightBase = rng.int(145, 230);

  const baseAngle = site.angle * 0.45 + flowAngle(site.x, site.y) * 0.55;

  const jAmt = Math.min(cw, ch) * rng.range(0.08, 0.30);
  const ox   = site.x + (rng.next() - 0.5) * jAmt * 2;
  const oy   = site.y + (rng.next() - 0.5) * jAmt * 2;

  const numTeeth     = rng.int(6, 16);
  const toothLenFrac = rng.range(0.05, 0.12);
  const toothAngle   = rng.range(0.68, 0.92);

  for (let li = 0; li < nLines; li++) {
    const t     = nLines > 1 ? li / (nLines - 1) : 0.5;
    const angle = baseAngle - spreadAngle / 2 + t * spreadAngle;

    const lenFrac = 0.72 + 0.24 * Math.cos((t - 0.5) * Math.PI) + rng.range(-0.05, 0.05);
    const len     = domainR * lenFrac;

    let ex = ox + Math.cos(angle) * len;
    let ey = oy + Math.sin(angle) * len;
    const [wx, wy] = warp(ex, ey, noiseAmt * 0.45, site.id * 0.37 + _currentSeed * 0.01);
    ex = wx; ey = wy;

    ctx.beginPath();
    ctx.moveTo(ox, oy);
    const m1x = ox + (ex - ox) * 0.33 + (rng.next()-0.5)*noiseAmt*0.06;
    const m1y = oy + (ey - oy) * 0.33 + (rng.next()-0.5)*noiseAmt*0.06;
    const m2x = ox + (ex - ox) * 0.66 + (rng.next()-0.5)*noiseAmt*0.06;
    const m2y = oy + (ey - oy) * 0.66 + (rng.next()-0.5)*noiseAmt*0.06;
    ctx.bezierCurveTo(m1x, m1y, m2x, m2y, ex, ey);
    const bright = Math.min(255, lineBrightBase + rng.int(-18, 28));
    ctx.strokeStyle = `rgba(${bright},${bright},${bright},${rng.range(0.12, 0.72).toFixed(2)})`;
    ctx.lineWidth   = rng.range(0.2, 0.95);
    ctx.stroke();

    if (herringbone) {
      const branchLen = len * toothLenFrac;
      for (let bi = 1; bi < numTeeth; bi++) {
        const bt = bi / numTeeth;
        const bx = ox + (ex - ox) * bt;
        const by = oy + (ey - oy) * bt;
        for (const side of [1, -1]) {
          const bAngle = angle + (Math.PI / 2) * side * (toothAngle + rng.range(-0.06, 0.06));
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + Math.cos(bAngle) * branchLen, by + Math.sin(bAngle) * branchLen);
          const bb = Math.min(255, bright + rng.int(-10, 20));
          ctx.strokeStyle = `rgba(${bb},${bb},${bb},${rng.range(0.06, 0.28).toFixed(2)})`;
          ctx.lineWidth   = rng.range(0.10, 0.38);
          ctx.stroke();
        }
      }
    }
  }
}

// ── Domain type: full 360° radial petal fan ───────────────────────────────────
function drawFullRadial(ctx, site, rng, cw, ch, lineCount, noiseAmt) {
  const domainR    = Math.min(cw, ch) * rng.range(1.8, 3.8);
  const nFineLines = Math.floor(lineCount * rng.range(4.0, 8.0));
  const nRidges    = Math.floor(lineCount * rng.range(1.2, 2.5));

  const domeGrad = ctx.createRadialGradient(site.x, site.y, 0, site.x, site.y, domainR);
  domeGrad.addColorStop(0,    'rgba(150,150,150,0.07)');
  domeGrad.addColorStop(0.45, 'rgba(50,50,50,0.03)');
  domeGrad.addColorStop(1.0,  'rgba(0,0,0,0)');
  ctx.beginPath();
  ctx.arc(site.x, site.y, domainR, 0, Math.PI * 2);
  ctx.fillStyle = domeGrad;
  ctx.fill();

  for (let li = 0; li < nFineLines; li++) {
    const angle = (li / nFineLines) * Math.PI * 2;
    const len   = domainR * rng.range(0.55, 1.0);
    const ex    = site.x + Math.cos(angle) * len;
    const ey    = site.y + Math.sin(angle) * len;
    const [wx, wy] = warp(ex, ey, noiseAmt * 0.35, site.id * 0.37 + _currentSeed * 0.01 + li * 0.03);

    ctx.beginPath();
    ctx.moveTo(site.x, site.y);
    const cpx = site.x + (wx - site.x) * 0.5 + (rng.next()-0.5)*noiseAmt*0.15;
    const cpy = site.y + (wy - site.y) * 0.5 + (rng.next()-0.5)*noiseAmt*0.15;
    ctx.quadraticCurveTo(cpx, cpy, wx, wy);
    ctx.strokeStyle = `rgba(128,128,128,${rng.range(0.04, 0.14).toFixed(2)})`;
    ctx.lineWidth   = rng.range(0.12, 0.50);
    ctx.stroke();
  }

  for (let pi = 0; pi < nRidges; pi++) {
    const angle = (pi / nRidges) * Math.PI * 2;
    const len   = domainR * rng.range(0.65, 1.0);
    const ex    = site.x + Math.cos(angle) * len;
    const ey    = site.y + Math.sin(angle) * len;
    const [wx, wy] = warp(ex, ey, noiseAmt * 0.28, site.id * 0.5 + _currentSeed * 0.01 + pi * 0.07);

    ctx.beginPath();
    ctx.moveTo(site.x, site.y);
    const cpx = site.x + (wx - site.x) * 0.5 + (rng.next()-0.5)*noiseAmt*0.10;
    const cpy = site.y + (wy - site.y) * 0.5 + (rng.next()-0.5)*noiseAmt*0.10;
    ctx.quadraticCurveTo(cpx, cpy, wx, wy);
    const bright = rng.int(165, 255);
    ctx.strokeStyle = `rgba(${bright},${bright},${bright},${rng.range(0.20, 0.75).toFixed(2)})`;
    ctx.lineWidth   = rng.range(0.3, 1.2);
    ctx.stroke();
  }
}

// ── Domain type: star/snowflake ───────────────────────────────────────────────
function drawStar(ctx, site, rng, cw, ch, noiseAmt) {
  const armCount  = rng.int(3, 8);
  const baseArmLen = Math.min(cw, ch) * rng.range(1.0, 2.8);
  const armLen    = baseArmLen + noiseAmt * 0.5;
  const armHalfW  = rng.range(0.12, 0.28);
  const armBright = rng.int(45, 110);

  for (let arm = 0; arm < armCount; arm++) {
    const armAngle = site.angle + (arm / armCount) * Math.PI * 2;
    const thisLen  = armLen * rng.range(0.50, 1.0);
    const leftA    = armAngle - armHalfW;
    const rightA   = armAngle + armHalfW;

    ctx.beginPath();
    ctx.moveTo(site.x, site.y);
    const steps = 6;
    for (let s = 0; s <= steps; s++) {
      const a = leftA + (s / steps) * armHalfW * 2;
      const r = thisLen * (0.95 + Math.sin((s / steps) * Math.PI) * 0.05);
      ctx.lineTo(site.x + Math.cos(a) * r, site.y + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fillStyle = `rgba(${armBright},${armBright},${armBright},${rng.range(0.20, 0.42).toFixed(2)})`;
    ctx.fill();

    const linesInArm = rng.int(4, 10);
    for (let li = 0; li < linesInArm; li++) {
      const t = (li + 0.5) / linesInArm;
      const lineAngle = leftA + t * armHalfW * 2;
      const lineLen   = thisLen * rng.range(0.45, 0.90);
      ctx.beginPath();
      ctx.moveTo(site.x, site.y);
      ctx.lineTo(site.x + Math.cos(lineAngle) * lineLen, site.y + Math.sin(lineAngle) * lineLen);
      const lb = Math.min(255, armBright + rng.int(12, 48));
      ctx.strokeStyle = `rgba(${lb},${lb},${lb},${rng.range(0.08, 0.25).toFixed(2)})`;
      ctx.lineWidth   = rng.range(0.12, 0.45);
      ctx.stroke();
    }

    for (const edgeA of [leftA, rightA]) {
      const eLen = thisLen * rng.range(0.50, 0.88);
      ctx.beginPath();
      ctx.moveTo(site.x, site.y);
      ctx.lineTo(site.x + Math.cos(edgeA) * eLen, site.y + Math.sin(edgeA) * eLen);
      const eb = Math.min(255, armBright + 70);
      ctx.strokeStyle = `rgba(${eb},${eb},${eb},${rng.range(0.18, 0.45).toFixed(2)})`;
      ctx.lineWidth   = rng.range(0.3, 0.85);
      ctx.stroke();
    }
  }
}

// ── Domain type: striated blades ──────────────────────────────────────────────
function drawBlade(ctx, site, rng, cw, ch, noiseAmt) {
  const bladeCount = rng.int(2, 6);
  const bladeLen   = Math.min(cw, ch) * rng.range(2.0, 4.8);
  const bladeWidth = Math.min(cw, ch) * rng.range(0.14, 0.42);
  const bright     = rng.int(90, 195);

  for (let b = 0; b < bladeCount; b++) {
    const bladeAngle = site.angle + flowAngle(site.x, site.y) * 0.4 + rng.range(-0.4, 0.4);
    const offsetPerp = (b - (bladeCount - 1) / 2) * bladeWidth * rng.range(0.7, 1.2);
    const bx = site.x + Math.cos(bladeAngle + Math.PI / 2) * offsetPerp;
    const by = site.y + Math.sin(bladeAngle + Math.PI / 2) * offsetPerp;
    const striationCount = rng.int(16, 50);
    const perpX = Math.cos(bladeAngle + Math.PI / 2);
    const perpY = Math.sin(bladeAngle + Math.PI / 2);
    const fwdX  = Math.cos(bladeAngle);
    const fwdY  = Math.sin(bladeAngle);

    for (let si = 0; si < striationCount; si++) {
      const sOff = ((si / (striationCount - 1)) - 0.5) * bladeWidth * 0.9;
      const sx0  = bx + perpX * sOff - fwdX * bladeLen * 0.5;
      const sy0  = by + perpY * sOff - fwdY * bladeLen * 0.5;
      const sx1  = bx + perpX * sOff + fwdX * bladeLen * 0.5;
      const sy1  = by + perpY * sOff + fwdY * bladeLen * 0.5;
      const [wx0, wy0] = warp(sx0, sy0, noiseAmt * 0.25, site.id * 0.5 + _currentSeed * 0.01 + si * 0.11);
      const [wx1, wy1] = warp(sx1, sy1, noiseAmt * 0.25, site.id * 0.5 + _currentSeed * 0.01 + si * 0.11 + 0.5);

      ctx.beginPath();
      ctx.moveTo(wx0, wy0);
      ctx.lineTo(wx1, wy1);
      const lb = Math.min(255, bright + rng.int(-28, 28));
      ctx.strokeStyle = `rgba(${lb},${lb},${lb},${rng.range(0.06, 0.28).toFixed(2)})`;
      ctx.lineWidth   = rng.range(0.15, 0.70);
      ctx.stroke();
    }

    for (const edgeSign of [-1, 1]) {
      const edgeSoff = edgeSign * bladeWidth * 0.45;
      const ex0 = bx + perpX * edgeSoff - fwdX * bladeLen * 0.46;
      const ey0 = by + perpY * edgeSoff - fwdY * bladeLen * 0.46;
      const ex1 = bx + perpX * edgeSoff + fwdX * bladeLen * 0.46;
      const ey1 = by + perpY * edgeSoff + fwdY * bladeLen * 0.46;
      const [wex0, wey0] = warp(ex0, ey0, noiseAmt * 0.14, site.id * 0.7 + b * 0.3);
      const [wex1, wey1] = warp(ex1, ey1, noiseAmt * 0.14, site.id * 0.7 + b * 0.3 + 0.4);
      ctx.beginPath();
      ctx.moveTo(wex0, wey0);
      ctx.lineTo(wex1, wey1);
      const eb = Math.min(255, bright + 50);
      ctx.strokeStyle = `rgba(${eb},${eb},${eb},${rng.range(0.18, 0.45).toFixed(2)})`;
      ctx.lineWidth   = rng.range(0.4, 1.4);
      ctx.stroke();
    }
  }
}

// ── Domain type: flowing parallel wavy ridges ─────────────────────────────────
function drawFlow(ctx, site, rng, cw, ch, noiseAmt) {
  const domainR   = Math.min(cw, ch) * rng.range(1.8, 3.8);
  const nLines    = rng.int(28, 80);
  const flowBias  = flowAngle(site.x, site.y);
  const flowAngle_ = site.angle * 0.4 + flowBias * 0.6;
  const bright    = rng.int(165, 245);

  const perpAngle = flowAngle_ + Math.PI / 2;
  const perpX     = Math.cos(perpAngle), perpY = Math.sin(perpAngle);
  const fwdX      = Math.cos(flowAngle_), fwdY = Math.sin(flowAngle_);

  const litSide      = Math.cos(perpAngle - LIGHT_ANGLE) >= 0 ? 1 : -1;
  const ridgeSpacing = (domainR * 2) / nLines;
  const shadowWidth  = ridgeSpacing * 0.42;

  for (let li = 0; li < nLines; li++) {
    const offset = ((li / (nLines - 1)) - 0.5) * domainR * 2;
    const baseX  = site.x + perpX * offset;
    const baseY  = site.y + perpY * offset;

    const sx = baseX - fwdX * domainR;
    const sy = baseY - fwdY * domainR;
    const ex = baseX + fwdX * domainR;
    const ey = baseY + fwdY * domainR;

    const [wsx, wsy] = warp(sx, sy, noiseAmt * 0.40, site.id * 0.3 + li * 0.08);
    const [wex, wey] = warp(ex, ey, noiseAmt * 0.40, site.id * 0.3 + li * 0.08 + 0.5);

    const cpx = (wsx + wex) / 2 + (rng.next()-0.5) * noiseAmt * 0.70;
    const cpy = (wsy + wey) / 2 + (rng.next()-0.5) * noiseAmt * 0.70;

    const sOff = shadowWidth * litSide;
    ctx.beginPath();
    ctx.moveTo(wsx + perpX * sOff, wsy + perpY * sOff);
    ctx.quadraticCurveTo(
      cpx + perpX * sOff, cpy + perpY * sOff,
      wex + perpX * sOff, wey + perpY * sOff
    );
    ctx.strokeStyle = `rgba(0,0,0,${rng.range(0.22, 0.48).toFixed(2)})`;
    ctx.lineWidth   = shadowWidth * 2.0;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(wsx, wsy);
    ctx.quadraticCurveTo(cpx, cpy, wex, wey);
    const lb = Math.min(255, bright + rng.int(-14, 22));
    ctx.strokeStyle = `rgba(${lb},${lb},${lb},${rng.range(0.45, 0.88).toFixed(2)})`;
    ctx.lineWidth   = rng.range(0.4, 1.6);
    ctx.stroke();
  }
}

// ── Domain type: network mesh ─────────────────────────────────────────────────
function drawNetwork(ctx, site, rng, cw, ch, lineCount, noiseAmt) {
  const domainR = Math.min(cw, ch) * rng.range(2.5, 5.0);
  const nLines  = Math.floor(lineCount * rng.range(2.0, 4.0));
  const bright  = rng.int(120, 210);

  for (let li = 0; li < nLines; li++) {
    const sa = rng.range(0, Math.PI * 2);
    const sd = rng.range(0, domainR * 0.85);
    const sx = site.x + Math.cos(sa) * sd;
    const sy = site.y + Math.sin(sa) * sd;

    const angle = flowAngle(sx, sy) + rng.range(-Math.PI * 0.38, Math.PI * 0.38);
    const len   = rng.range(domainR * 0.25, domainR * 0.90);

    let ex = sx + Math.cos(angle) * len;
    let ey = sy + Math.sin(angle) * len;
    const [wx, wy] = warp(ex, ey, noiseAmt * 0.55, site.id * 0.4 + li * 0.13);
    ex = wx; ey = wy;

    ctx.beginPath();
    ctx.moveTo(sx, sy);
    const cpx = sx + (ex - sx) * 0.5 + (rng.next()-0.5) * noiseAmt * 0.50;
    const cpy = sy + (ey - sy) * 0.5 + (rng.next()-0.5) * noiseAmt * 0.50;
    ctx.quadraticCurveTo(cpx, cpy, ex, ey);
    const lb = Math.min(255, bright + rng.int(-25, 35));
    ctx.strokeStyle = `rgba(${lb},${lb},${lb},${rng.range(0.07, 0.26).toFixed(2)})`;
    ctx.lineWidth   = rng.range(0.18, 0.85);
    ctx.stroke();
  }
}

// ── Domain type: fibrous field ─────────────────────────────────────────────────
function drawFibrous(ctx, site, rng, cw, ch, lineCount, noiseAmt) {
  const domainR   = Math.min(cw, ch) * rng.range(2.2, 4.2);
  const nLines    = Math.floor(lineCount * rng.range(3.0, 6.0));
  const baseAng   = flowAngle(site.x, site.y);
  const bright    = rng.int(130, 215);
  const perpX     = Math.cos(baseAng + Math.PI / 2);
  const perpY     = Math.sin(baseAng + Math.PI / 2);

  for (let li = 0; li < nLines; li++) {
    const offset = ((li / (nLines - 1)) - 0.5) * domainR * 2;
    const sx = site.x + perpX * offset - Math.cos(baseAng) * domainR;
    const sy = site.y + perpY * offset - Math.sin(baseAng) * domainR;
    const ex = site.x + perpX * offset + Math.cos(baseAng) * domainR;
    const ey = site.y + perpY * offset + Math.sin(baseAng) * domainR;

    const [wsx, wsy] = warp(sx, sy, noiseAmt * 0.50, site.id * 0.3 + li * 0.09);
    const [wex, wey] = warp(ex, ey, noiseAmt * 0.50, site.id * 0.3 + li * 0.09 + 0.5);

    const cpx = (wsx + wex) / 2 + (rng.next()-0.5) * noiseAmt * 0.60;
    const cpy = (wsy + wey) / 2 + (rng.next()-0.5) * noiseAmt * 0.60;

    ctx.beginPath();
    ctx.moveTo(wsx, wsy);
    ctx.quadraticCurveTo(cpx, cpy, wex, wey);
    const lb = Math.min(255, bright + rng.int(-18, 28));
    ctx.strokeStyle = `rgba(${lb},${lb},${lb},${rng.range(0.05, 0.22).toFixed(2)})`;
    ctx.lineWidth   = rng.range(0.12, 0.70);
    ctx.stroke();
  }
}

// ── Domain type: L-system dendritic branching ─────────────────────────────────
function drawLSystem(ctx, site, rng, cw, ch, noiseAmt) {
  const numRoots    = rng.int(1, 5);
  const maxDepth    = rng.int(4, 7);
  const rootLen     = Math.min(cw, ch) * rng.range(0.55, 1.65);
  const splitAngle  = rng.range(Math.PI * 0.10, Math.PI * 0.40);
  const lenDecay    = rng.range(0.58, 0.75);
  const numBranches = rng.next() > 0.45 ? 3 : 2;
  const baseAngle   = site.angle * 0.5 + flowAngle(site.x, site.y) * 0.5;

  const stack = [];
  for (let r = 0; r < numRoots; r++) {
    const rootAngle = baseAngle + (r / numRoots) * Math.PI * 2;
    stack.push({
      x: site.x, y: site.y,
      angle: rootAngle,
      len:   rootLen,
      depth: maxDepth,
      alpha: rng.range(0.42, 0.82),
      lw:    rng.range(1.0, 2.8),
    });
  }

  while (stack.length) {
    const { x, y, angle, len, depth, alpha, lw } = stack.pop();
    if (depth < 0 || len < 1.0) continue;

    const ex0 = x + Math.cos(angle) * len;
    const ey0 = y + Math.sin(angle) * len;
    const warpAmt = noiseAmt * 0.28 * (depth / maxDepth);
    const [ex, ey] = warp(ex0, ey0, warpAmt, site.id * 0.4 + depth * 0.7 + angle);

    const tipFrac = 1 - depth / maxDepth;
    const bright  = Math.min(255, 110 + tipFrac * 145) | 0;

    ctx.beginPath();
    ctx.moveTo(x, y);
    const cpx = x + (ex-x)*0.5 + (rng.next()-0.5)*noiseAmt*0.07;
    const cpy = y + (ey-y)*0.5 + (rng.next()-0.5)*noiseAmt*0.07;
    ctx.quadraticCurveTo(cpx, cpy, ex, ey);
    ctx.strokeStyle = `rgba(${bright},${bright},${bright},${alpha.toFixed(2)})`;
    ctx.lineWidth   = Math.max(0.15, lw);
    ctx.lineCap     = 'round';
    ctx.stroke();

    const nextLen   = len * lenDecay;
    const nextAlpha = Math.max(0.04, alpha * 0.80);
    const nextLW    = lw * 0.66;

    for (let b = 0; b < numBranches; b++) {
      const offset = numBranches === 2
        ? (b === 0 ? -splitAngle : splitAngle)
        : (b - 1) * splitAngle;
      const jitter = (rng.next()-0.5) * 0.20;
      stack.push({ x: ex, y: ey, angle: angle + offset + jitter,
                   len: nextLen, depth: depth - 1,
                   alpha: nextAlpha, lw: nextLW });
    }
  }
}

// ── Long-range veins ──────────────────────────────────────────────────────────
function drawVeins(ctx, rng, noiseAmt, W, H) {
  const veinCount = rng.int(8, 22);
  ctx.save();
  for (let vi = 0; vi < veinCount; vi++) {
    const startEdge = rng.int(0, 6);
    let cx_, cy_;
    if (startEdge < 2) {
      cx_ = rng.range(-0.1, 1.1) * W;
      cy_ = startEdge === 0 ? -5 : H + 5;
    } else if (startEdge < 4) {
      cx_ = startEdge === 2 ? -5 : W + 5;
      cy_ = rng.range(-0.1, 1.1) * H;
    } else {
      cx_ = rng.range(0.1, 0.9) * W;
      cy_ = rng.range(0.1, 0.9) * H;
    }

    const segments  = rng.int(3, 9);
    const segLen    = rng.range(W * 0.08, W * 0.30);
    const bright    = rng.int(110, 215);
    const isDark    = rng.next() > 0.65;
    const lineAlpha = rng.range(0.05, 0.22);
    const lw        = rng.range(0.25, 1.6);

    ctx.beginPath();
    ctx.moveTo(cx_, cy_);
    for (let s = 0; s < segments; s++) {
      const ang = flowAngle(cx_, cy_) + rng.range(-0.55, 0.55);
      const nx = cx_ + Math.cos(ang) * segLen;
      const ny = cy_ + Math.sin(ang) * segLen;
      const [wnx, wny] = warp(nx, ny, noiseAmt * 0.65, vi * 0.31 + s * 0.19);
      const cpx = (cx_ + wnx) / 2 + (rng.next()-0.5) * noiseAmt * 0.90;
      const cpy = (cy_ + wny) / 2 + (rng.next()-0.5) * noiseAmt * 0.90;
      ctx.quadraticCurveTo(cpx, cpy, wnx, wny);
      cx_ = wnx; cy_ = wny;
    }
    const cv = isDark ? 0 : bright;
    ctx.strokeStyle = `rgba(${cv},${cv},${cv},${lineAlpha.toFixed(2)})`;
    ctx.lineWidth   = lw;
    ctx.lineCap     = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

// ── Reaction-diffusion ground texture ─────────────────────────────────────────
function renderReactionDiffusion(ctx, rng, noiseAmt, W, H) {
  const RW = 240, RH = 180;
  const size = RW * RH;

  let A  = new Float32Array(size).fill(1.0);
  let B  = new Float32Array(size).fill(0.0);
  let nA = new Float32Array(size);
  let nB = new Float32Array(size);

  const seedCount = rng.int(5, 18);
  for (let s = 0; s < seedCount; s++) {
    const sx = rng.int(3, RW - 3), sy = rng.int(3, RH - 3);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const idx = (sy+dy)*RW + (sx+dx);
        if (idx >= 0 && idx < size) { A[idx] = 0.50; B[idx] = 0.25; }
      }
    }
  }

  const modes = [
    { f: 0.0545, k: 0.062 },
    { f: 0.035,  k: 0.065 },
    { f: 0.040,  k: 0.060 },
    { f: 0.025,  k: 0.060 },
    { f: 0.022,  k: 0.059 },
    { f: 0.060,  k: 0.062 },
  ];
  const { f, k } = modes[rng.int(0, modes.length)];
  const dA = 1.0, dB = 0.5;

  const iters = 160 + Math.floor(noiseAmt * 2.8);

  for (let iter = 0; iter < iters; iter++) {
    for (let y = 1; y < RH - 1; y++) {
      for (let x = 1; x < RW - 1; x++) {
        const i   = y*RW + x;
        const a   = A[i], b = B[i];
        const lapA = A[i-1] + A[i+1] + A[i-RW] + A[i+RW] - 4*a;
        const lapB = B[i-1] + B[i+1] + B[i-RW] + B[i+RW] - 4*b;
        const abb  = a * b * b;
        nA[i] = Math.max(0, Math.min(1, a + dA*lapA - abb + f*(1-a)));
        nB[i] = Math.max(0, Math.min(1, b + dB*lapB + abb - (k+f)*b));
      }
    }
    [A, nA] = [nA, A];
    [B, nB] = [nB, B];
  }

  let minB = 1, maxB = 0;
  for (let i = 0; i < size; i++) {
    if (B[i] < minB) minB = B[i];
    if (B[i] > maxB) maxB = B[i];
  }
  const rangeB = maxB - minB || 1;

  const rdImg = ctx.createImageData(RW, RH);
  for (let i = 0; i < size; i++) {
    const v = ((B[i] - minB) / rangeB * 255) | 0;
    rdImg.data[i*4] = rdImg.data[i*4+1] = rdImg.data[i*4+2] = v;
    rdImg.data[i*4+3] = 255;
  }

  const tmp = document.createElement('canvas');
  tmp.width = RW; tmp.height = RH;
  tmp.getContext('2d').putImageData(rdImg, 0, 0);

  ctx.save();
  ctx.globalAlpha = rng.range(0.07, 0.22);
  ctx.globalCompositeOperation = 'screen';
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(tmp, 0, 0, W, H);
  ctx.restore();
}

// ── Main generation ──────────────────────────────────────────────────────────
// All per-panel state passed as parameters; _currentSeed set for flowAngle.
function generate(ctx, W, H, seed, count, lineCount, noiseAmt) {
  _currentSeed = seed;
  const rng = new PRNG(seed);
  _buildPerm(seed);

  function zoneAt(x, y) {
    const z1 = noise2(x * 0.0008, y * 0.0008, 0.5, seed * 0.0041 + 2.3) * 0.5 + 0.5;
    const z2 = noise2(x * 0.0014, y * 0.0014, 0.9, seed * 0.0073 + 9.1) * 0.5 + 0.5;
    const z3 = noise2(x * 0.0030, y * 0.0030, 1.4, seed * 0.0031 + 5.5) * 0.5 + 0.5;
    return Math.max(0, Math.min(1, z1 * 0.55 + z2 * 0.30 + z3 * 0.15));
  }

  // ── Background ──
  const imageData = ctx.createImageData(W, H);
  const data = imageData.data;
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const n  = noise2(px,       py,       1.5, seed * 0.001      ) * 0.5 + 0.5;
      const n2 = noise2(px * 2.3, py * 2.3, 2.2, seed * 0.002 + 3.7) * 0.5 + 0.5;
      const n3 = noise2(px * 0.4, py * 0.4, 0.8, seed * 0.003 + 8.1) * 0.5 + 0.5;
      const zone = zoneAt(px, py);
      const baseV  = zone * zone * 28;
      const grainV = n * 7 + n2 * 3 + n3 * 5;
      const v = Math.min(255, (baseV + grainV) | 0);
      const idx = (py * W + px) * 4;
      data[idx] = v; data[idx+1] = v; data[idx+2] = v; data[idx+3] = 255;
    }
  }
  ctx.putImageData(imageData, 0, 0);

  renderReactionDiffusion(ctx, rng, noiseAmt, W, H);

  // ── Nucleation sites ──
  const actualCount = count * 3;
  const cols = Math.ceil(Math.sqrt(actualCount * W / H));
  const rows = Math.ceil(actualCount / cols);
  const cw = W / cols, ch = H / rows;
  const sites = [];

  const sparsityThreshold = 0.22 + (noiseAmt / 100) * 0.28 + (rng.next() * 0.20);

  const domainTypes = [
    'fan', 'fan',
    'full_radial', 'full_radial',
    'star', 'blade',
    'flow', 'flow',
    'network',
    'fibrous', 'fibrous',
    'lsystem', 'lsystem', 'lsystem',
  ];

  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      if (sites.length >= actualCount) break;
      const sx = (gx + 0.06 + rng.next() * 0.88) * cw;
      const sy = (gy + 0.06 + rng.next() * 0.88) * ch;
      const zone = zoneAt(sx, sy);

      if (zone < sparsityThreshold && rng.next() > 0.12) continue;

      sites.push({
        x:     sx,
        y:     sy,
        angle: flowAngle(sx, sy) * 0.6 + rng.range(0, Math.PI * 2) * 0.4,
        id:    sites.length,
        type:  rng.pick(domainTypes),
        zone,
      });
    }
  }

  // ── Draw domains ──
  for (const site of sites) {
    const domAlpha = 0.06 + Math.pow(site.zone, 0.65) * 0.94;
    ctx.save();
    ctx.globalAlpha = domAlpha;
    switch (site.type) {
      case 'fan':         drawFan(ctx, site, rng, cw, ch, lineCount, noiseAmt);         break;
      case 'full_radial': drawFullRadial(ctx, site, rng, cw, ch, lineCount, noiseAmt); break;
      case 'star':        drawStar(ctx, site, rng, cw, ch, noiseAmt);                  break;
      case 'blade':       drawBlade(ctx, site, rng, cw, ch, noiseAmt);                 break;
      case 'flow':        drawFlow(ctx, site, rng, cw, ch, noiseAmt);                  break;
      case 'network':     drawNetwork(ctx, site, rng, cw, ch, lineCount, noiseAmt);    break;
      case 'fibrous':     drawFibrous(ctx, site, rng, cw, ch, lineCount, noiseAmt);    break;
      case 'lsystem':     drawLSystem(ctx, site, rng, cw, ch, noiseAmt);               break;
    }
    ctx.restore();
  }

  drawVeins(ctx, rng, noiseAmt, W, H);

  // ── Isolated foreground features ──
  const isolatedCount = rng.int(1, 6);
  for (let ii = 0; ii < isolatedCount; ii++) {
    let ix, iy;
    for (let attempt = 0; attempt < 12; attempt++) {
      ix = rng.range(W * 0.05, W * 0.95);
      iy = rng.range(H * 0.05, H * 0.95);
      if (zoneAt(ix, iy) < 0.45) break;
    }
    const iType = rng.pick(['blade', 'star', 'fan', 'lsystem', 'blade']);
    const iSite = {
      x: ix, y: iy,
      angle: rng.range(0, Math.PI * 2),
      id:    9000 + ii,
      type:  iType,
      zone:  1.0,
    };
    ctx.save();
    ctx.globalAlpha = 0.75 + rng.next() * 0.25;
    switch (iType) {
      case 'fan':     drawFan(ctx, iSite, rng, cw * 0.5, ch * 0.5, lineCount, noiseAmt); break;
      case 'star':    drawStar(ctx, iSite, rng, cw * 0.4, ch * 0.4, noiseAmt);          break;
      case 'blade':   drawBlade(ctx, iSite, rng, cw * 0.4, ch * 0.4, noiseAmt);         break;
      case 'lsystem': drawLSystem(ctx, iSite, rng, cw * 0.5, ch * 0.5, noiseAmt);       break;
    }
    ctx.restore();
  }

  // ── Hairline cracks ──
  ctx.save();
  const crackCount = rng.int(5, 22);
  for (let ci = 0; ci < crackCount; ci++) {
    const cx_ = rng.range(0, W), cy_ = rng.range(0, H);
    const crackAngle = rng.range(0, Math.PI);
    const crackLen   = rng.range(30, Math.min(W, H) * 0.45);
    const ex = cx_ + Math.cos(crackAngle) * crackLen;
    const ey = cy_ + Math.sin(crackAngle) * crackLen;
    const cpx = (cx_ + ex) / 2 + (rng.next()-0.5) * 38;
    const cpy = (cy_ + ey) / 2 + (rng.next()-0.5) * 38;
    ctx.beginPath();
    ctx.moveTo(cx_, cy_);
    ctx.quadraticCurveTo(cpx, cpy, ex, ey);
    ctx.strokeStyle = `rgba(0,0,0,${rng.range(0.45, 0.85).toFixed(2)})`;
    ctx.lineWidth   = rng.range(0.18, 0.80);
    ctx.stroke();
  }
  ctx.restore();

  // ── Platelet crystals ──
  const plateletCount = rng.int(60, 180);
  ctx.save();
  for (let pi = 0; pi < plateletCount; pi++) {
    const px    = rng.range(0, W), py = rng.range(0, H);
    const size  = rng.range(1.5, 22);
    const angle = rng.range(0, Math.PI * 2);
    const bright = rng.int(155, 255);
    const alpha  = rng.range(0.35, 0.88);

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);

    const shapeType = rng.int(0, 6);

    if (shapeType === 0) {
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.lineTo(size * 0.72, size * 0.62);
      ctx.lineTo(-size * 0.72, size * 0.62);
      ctx.closePath();
      ctx.fillStyle   = `rgba(${bright},${bright},${bright},${alpha.toFixed(2)})`;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.40)';
      ctx.lineWidth   = 0.4;
      ctx.stroke();
      const b1 = Math.max(0, bright - 45);
      ctx.beginPath();
      ctx.moveTo(0, -size * 0.70);
      ctx.lineTo(size * 0.50, size * 0.43);
      ctx.lineTo(-size * 0.50, size * 0.43);
      ctx.closePath();
      ctx.fillStyle = `rgba(${b1},${b1},${b1},${(alpha * 0.82).toFixed(2)})`;
      ctx.fill();
      const b2 = Math.max(0, bright - 85);
      ctx.beginPath();
      ctx.moveTo(0, -size * 0.40);
      ctx.lineTo(size * 0.28, size * 0.24);
      ctx.lineTo(-size * 0.28, size * 0.24);
      ctx.closePath();
      ctx.fillStyle = `rgba(${b2},${b2},${b2},${(alpha * 0.72).toFixed(2)})`;
      ctx.fill();

    } else if (shapeType === 1) {
      const s = size * 0.6;
      ctx.beginPath();
      ctx.rect(-s, -s, s * 2, s * 2);
      ctx.closePath();
      ctx.fillStyle   = `rgba(${bright},${bright},${bright},${alpha.toFixed(2)})`;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.40)';
      ctx.lineWidth   = 0.4;
      ctx.stroke();

    } else if (shapeType === 2) {
      ctx.beginPath();
      ctx.rect(-size * 0.1, -size, size * 0.2, size * 2.2);
      ctx.closePath();
      ctx.fillStyle = `rgba(${bright},${bright},${bright},${alpha.toFixed(2)})`;
      ctx.fill();

    } else if (shapeType === 3) {
      ctx.beginPath();
      ctx.moveTo(-size, -size * 0.38);
      ctx.lineTo(size, -size * 0.33);
      ctx.lineTo(size * 0.82, size * 0.42);
      ctx.lineTo(-size * 0.88, size * 0.42);
      ctx.closePath();
      ctx.fillStyle   = `rgba(${bright},${bright},${bright},${alpha.toFixed(2)})`;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.40)';
      ctx.lineWidth   = 0.4;
      ctx.stroke();

    } else if (shapeType === 4) {
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.lineTo(size * 0.5, -size * 0.1);
      ctx.lineTo(size * 0.75, -size * 0.1);
      ctx.lineTo(size * 0.75, size * 0.5);
      ctx.lineTo(-size * 0.75, size * 0.5);
      ctx.lineTo(-size * 0.75, -size * 0.1);
      ctx.lineTo(-size * 0.5, -size * 0.1);
      ctx.closePath();
      ctx.fillStyle   = `rgba(${bright},${bright},${bright},${alpha.toFixed(2)})`;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.40)';
      ctx.lineWidth   = 0.4;
      ctx.stroke();
      const s1 = Math.max(0, bright - 42);
      ctx.beginPath();
      ctx.moveTo(0, -size * 0.58);
      ctx.lineTo(size * 0.30, -size * 0.05);
      ctx.lineTo(size * 0.50, -size * 0.05);
      ctx.lineTo(size * 0.50, size * 0.28);
      ctx.lineTo(-size * 0.50, size * 0.28);
      ctx.lineTo(-size * 0.50, -size * 0.05);
      ctx.lineTo(-size * 0.30, -size * 0.05);
      ctx.closePath();
      ctx.fillStyle = `rgba(${s1},${s1},${s1},${(alpha * 0.82).toFixed(2)})`;
      ctx.fill();
      const s2 = Math.max(0, bright - 80);
      ctx.beginPath();
      ctx.moveTo(0, -size * 0.28);
      ctx.lineTo(size * 0.14, size * 0.06);
      ctx.lineTo(size * 0.28, size * 0.06);
      ctx.lineTo(size * 0.28, size * 0.16);
      ctx.lineTo(-size * 0.28, size * 0.16);
      ctx.lineTo(-size * 0.28, size * 0.06);
      ctx.lineTo(-size * 0.14, size * 0.06);
      ctx.closePath();
      ctx.fillStyle = `rgba(${s2},${s2},${s2},${(alpha * 0.72).toFixed(2)})`;
      ctx.fill();

    } else {
      const sides = rng.int(4, 7);
      ctx.beginPath();
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2 - Math.PI / 2;
        const r = size * rng.range(0.62, 1.0);
        if (s === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else         ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle   = `rgba(${bright},${bright},${bright},${alpha.toFixed(2)})`;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.40)';
      ctx.lineWidth   = 0.4;
      ctx.stroke();
    }

    ctx.restore();
  }
  ctx.restore();

  // ── Micro-crystal scatter ──
  const microCount = rng.int(120, 520);
  ctx.save();
  for (let mi = 0; mi < microCount; mi++) {
    const mx     = rng.range(0, W), my = rng.range(0, H);
    const msize  = rng.range(0.4, 4.2);
    const mangle = rng.range(0, Math.PI * 2);
    const mbright = rng.int(85, 190);

    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(mangle);
    ctx.beginPath();
    if (rng.next() > 0.38) {
      ctx.rect(-msize * 0.12, -msize, msize * 0.24, msize * 2);
    } else {
      const s = msize * 0.45;
      ctx.rect(-s, -s, s * 2, s * 2);
    }
    ctx.fillStyle = `rgba(${mbright},${mbright},${mbright},${rng.range(0.25, 0.68).toFixed(2)})`;
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // ── Fine specular sparkle pass ──
  ctx.save();
  const sparkCount = rng.int(800, 2200);
  for (let si = 0; si < sparkCount; si++) {
    const sx = rng.range(0, W), sy = rng.range(0, H);
    const v  = rng.int(165, 255);
    ctx.beginPath();
    ctx.arc(sx, sy, rng.range(0.10, 1.0), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${v},${v},${v},${rng.range(0.06, 0.80).toFixed(2)})`;
    ctx.fill();
  }
  ctx.restore();

  // ── Global tonal darkening pass ──
  const shadowCx   = rng.range(W * 0.05, W * 0.95);
  const shadowCy   = rng.range(H * 0.05, H * 0.95);
  const shadowRx   = rng.range(W * 0.25, W * 0.60);
  const shadowRy   = rng.range(H * 0.25, H * 0.60);
  ctx.save();
  ctx.scale(1, shadowRy / shadowRx);
  const shadowGrad = ctx.createRadialGradient(
    shadowCx, shadowCy * (shadowRx / shadowRy), 0,
    shadowCx, shadowCy * (shadowRx / shadowRy), shadowRx
  );
  shadowGrad.addColorStop(0,   'rgba(0,0,0,0)');
  shadowGrad.addColorStop(0.5, 'rgba(0,0,0,0.04)');
  shadowGrad.addColorStop(1,   'rgba(0,0,0,0.22)');
  ctx.beginPath();
  ctx.rect(0, 0, W, H * (shadowRx / shadowRy));
  ctx.fillStyle = shadowGrad;
  ctx.fill();
  ctx.restore();

  const vigGrad = ctx.createRadialGradient(W/2, H/2, Math.min(W,H)*0.28, W/2, H/2, Math.max(W,H)*0.78);
  vigGrad.addColorStop(0,   'rgba(0,0,0,0)');
  vigGrad.addColorStop(0.7, 'rgba(0,0,0,0)');
  vigGrad.addColorStop(1,   'rgba(0,0,0,0.38)');
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.fillStyle = vigGrad;
  ctx.fill();
}

// ── Knob renderer & interaction ──────────────────────────────────────────────
class Knob {
  constructor(canvasEl, state, stateKey, outputEl, onChange) {
    this.el       = canvasEl;
    this.kctx     = canvasEl.getContext('2d');
    this.stateKey = stateKey;
    this.state    = state;
    this.outputEl = outputEl;
    this.min      = parseFloat(canvasEl.dataset.min);
    this.max      = parseFloat(canvasEl.dataset.max);
    this.step     = parseFloat(canvasEl.dataset.step);
    this.value    = parseFloat(canvasEl.dataset.value);
    this.onChange = onChange;

    this._drag = null;

    this._onDown  = this._onDown.bind(this);
    this._onMove  = this._onMove.bind(this);
    this._onUp    = this._onUp.bind(this);

    canvasEl.addEventListener('mousedown',  this._onDown);
    canvasEl.addEventListener('touchstart', this._onDown, { passive: false });

    state[stateKey] = this.value;
    outputEl.textContent = this.value;
    this.draw();
  }

  setValue(v, silent = false) {
    v = Math.round(v / this.step) * this.step;
    this.value = Math.max(this.min, Math.min(this.max, v));
    this.state[this.stateKey] = this.value;
    this.outputEl.textContent = this.value;
    this.draw();
    if (!silent) this.onChange();
  }

  _onDown(e) {
    e.preventDefault();
    const y = e.touches ? e.touches[0].clientY : e.clientY;
    this._drag = { startY: y, startVal: this.value };
    window.addEventListener('mousemove', this._onMove);
    window.addEventListener('touchmove', this._onMove, { passive: false });
    window.addEventListener('mouseup',   this._onUp);
    window.addEventListener('touchend',  this._onUp);
  }

  _onMove(e) {
    if (!this._drag) return;
    e.preventDefault();
    const y     = e.touches ? e.touches[0].clientY : e.clientY;
    const delta = this._drag.startY - y;
    const range = this.max - this.min;
    const sens  = range / 120;
    this.setValue(this._drag.startVal + delta * sens);
  }

  _onUp() {
    this._drag = null;
    window.removeEventListener('mousemove', this._onMove);
    window.removeEventListener('touchmove', this._onMove);
    window.removeEventListener('mouseup',   this._onUp);
    window.removeEventListener('touchend',  this._onUp);
  }

  draw() {
    const kctx = this.kctx;
    const size  = this.el.width;
    const cx    = size / 2, cy = size / 2;
    const R     = size / 2 - 5;

    kctx.clearRect(0, 0, size, size);

    kctx.save();
    kctx.shadowColor   = 'rgba(0,0,0,0.9)';
    kctx.shadowBlur    = 10;
    kctx.shadowOffsetY = 4;
    kctx.beginPath();
    kctx.arc(cx, cy, R, 0, Math.PI * 2);
    kctx.fillStyle = '#1a1a1a';
    kctx.fill();
    kctx.restore();

    const hx = cx - R * 0.28, hy = cy - R * 0.28;
    const bodyGrad = kctx.createRadialGradient(hx, hy, R * 0.05, cx, cy, R);
    bodyGrad.addColorStop(0.00, '#484848');
    bodyGrad.addColorStop(0.30, '#2c2c2c');
    bodyGrad.addColorStop(1.00, '#141414');
    kctx.beginPath();
    kctx.arc(cx, cy, R, 0, Math.PI * 2);
    kctx.fillStyle = bodyGrad;
    kctx.fill();

    kctx.beginPath();
    kctx.arc(cx, cy, R - 0.5, Math.PI * 1.1, Math.PI * 1.65);
    kctx.strokeStyle = 'rgba(255,255,255,0.18)';
    kctx.lineWidth   = 2.5;
    kctx.lineCap     = 'round';
    kctx.stroke();

    kctx.beginPath();
    kctx.arc(cx, cy, R, Math.PI * 0.1, Math.PI * 0.9);
    kctx.strokeStyle = 'rgba(0,0,0,0.55)';
    kctx.lineWidth   = 1.5;
    kctx.stroke();

    const START_A = Math.PI * 0.75;
    const END_A   = Math.PI * 2.25;
    const trackR  = R - 9;
    kctx.beginPath();
    kctx.arc(cx, cy, trackR, START_A, END_A);
    kctx.strokeStyle = 'rgba(255,255,255,0.06)';
    kctx.lineWidth   = 3;
    kctx.lineCap     = 'butt';
    kctx.stroke();

    const t       = (this.value - this.min) / (this.max - this.min);
    const currA   = START_A + t * (END_A - START_A);
    kctx.beginPath();
    kctx.arc(cx, cy, trackR, START_A, currA);
    kctx.strokeStyle = 'rgba(200,200,200,0.28)';
    kctx.lineWidth   = 3;
    kctx.stroke();

    const iInner = R * 0.22;
    const iOuter = R - 5;
    kctx.beginPath();
    kctx.moveTo(cx + Math.cos(currA) * iInner, cy + Math.sin(currA) * iInner);
    kctx.lineTo(cx + Math.cos(currA) * iOuter, cy + Math.sin(currA) * iOuter);
    kctx.strokeStyle = 'rgba(255,255,255,0.90)';
    kctx.lineWidth   = 2;
    kctx.lineCap     = 'round';
    kctx.stroke();

    for (const a of [START_A, END_A]) {
      const tx1 = cx + Math.cos(a) * (R + 2);
      const ty1 = cy + Math.sin(a) * (R + 2);
      const tx2 = cx + Math.cos(a) * (R + 6);
      const ty2 = cy + Math.sin(a) * (R + 6);
      kctx.beginPath();
      kctx.moveTo(tx1, ty1);
      kctx.lineTo(tx2, ty2);
      kctx.strokeStyle = 'rgba(255,255,255,0.22)';
      kctx.lineWidth   = 1;
      kctx.stroke();
    }
  }
}

// ── Panel factory ─────────────────────────────────────────────────────────────
// All four combinations: normal / inverted-only / colored-only / inverted+colored.
const FILTER_VARIANTS = [
  // ── normal ──
  { filter: '',                                                                           glow: '220, 220, 220' },
  { filter: '',                                                                           glow: '220, 220, 220' },

  // ── inverted, no color ──
  { filter: 'invert(1) brightness(0.75)',                                                 glow: '220, 220, 220' },
  { filter: 'invert(1) brightness(0.75)',                                                 glow: '220, 220, 220' },

  // ── colored, not inverted ──
  { filter: 'sepia(0.55) hue-rotate(168deg) saturate(1.8)',                              glow:  '80, 140, 255' },
  { filter: 'sepia(0.50) hue-rotate(22deg)  saturate(1.6) brightness(1.05)',             glow: '255, 200,  70' },
  { filter: 'sepia(0.40) hue-rotate(188deg) saturate(1.5)',                              glow: '110, 160, 220' },
  { filter: 'sepia(0.50) hue-rotate(38deg)  saturate(1.6) brightness(1.05)',             glow: '255, 170,  50' },

  // ── inverted + colored ──
  { filter: 'invert(1) sepia(0.45) hue-rotate(168deg) saturate(1.5)  brightness(0.72)', glow:  '80, 140, 255' },
  { filter: 'invert(1) sepia(0.40) hue-rotate(22deg)  saturate(1.35) brightness(0.70)', glow: '255, 200,  70' },
  { filter: 'invert(1) sepia(0.28) hue-rotate(188deg) saturate(1.2)  brightness(0.68)', glow: '110, 160, 220' },
  { filter: 'invert(1) sepia(0.35) hue-rotate(38deg)  saturate(1.3)  brightness(0.73)', glow: '255, 170,  50' },
];

function createPanel(panelEl) {
  const canvas = panelEl.querySelector('.glaze-canvas');
  const ctx    = canvas.getContext('2d');
  const W      = canvas.width;
  const H      = canvas.height;
  let seed     = Math.random() * 99999 | 0;

  const ri = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
  const recipe = {
    countLo: ri(6,  14), countHi: ri(20, 40),
    linesLo: ri(12, 22), linesHi: ri(32, 60),
    noiseLo: ri(0,  20), noiseHi: ri(50, 100),
  };

  const state = { intensity: 50 };

  function paramsFromIntensity(v) {
    const t = v / 100;
    return {
      count: Math.round(recipe.countLo + t * (recipe.countHi - recipe.countLo)),
      lines: Math.round(recipe.linesLo + t * (recipe.linesHi - recipe.linesLo)),
      noise: Math.round(recipe.noiseLo + t * (recipe.noiseHi - recipe.noiseLo)),
    };
  }

  const canvasWrap = panelEl.querySelector('.canvas-wrap');

  function pickFilter() {
    const v = FILTER_VARIANTS[Math.floor(Math.random() * FILTER_VARIANTS.length)];
    canvas.style.filter = v.filter;
    // Glow on wrapper so it is unaffected by the canvas's CSS filter
    canvasWrap.style.boxShadow = [
      `0 0 12px rgba(${v.glow}, 0.28)`,
      `0 0 45px rgba(${v.glow}, 0.14)`,
      `0 0 100px rgba(${v.glow}, 0.07)`,
    ].join(', ');
  }

  function redraw() {
    const { count, lines, noise } = paramsFromIntensity(state.intensity);
    generate(ctx, W, H, seed, count, lines, noise);
  }

  // Debounce: knob visuals update instantly; expensive canvas render waits
  // until the user pauses dragging.
  let _debounceTimer = null;
  function redrawDebounced() {
    clearTimeout(_debounceTimer);
    _debounceTimer = setTimeout(redraw, 80);
  }

  const knobEl   = panelEl.querySelector('.knob');
  const outputEl = panelEl.querySelector('.val-intensity');
  const knob     = new Knob(knobEl, state, 'intensity', outputEl, redrawDebounced);

  panelEl.querySelector('.btn-regen').addEventListener('click', () => {
    seed = Math.random() * 99999 | 0;
    pickFilter();
    knob.setValue(Math.floor(Math.random() * 101), true);
    redraw();
  });

  canvas.addEventListener('click', () => {
    seed = Math.random() * 99999 | 0;
    pickFilter();
    knob.setValue(Math.floor(Math.random() * 101), true);
    redraw();
  });

  pickFilter();
  redraw();
}

document.querySelectorAll('.panel').forEach(createPanel);
