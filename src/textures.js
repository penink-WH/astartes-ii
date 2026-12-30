import * as THREE from 'three';

// Deterministic PRNG so the gothic dressing looks the same on every load.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finish(c, { repeatX = 1, repeatY = 1, repeat = true } = {}) {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

function grime(ctx, w, h, rand, count = 90) {
  for (let i = 0; i < count; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 4 + rand() * 26;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const dark = rand() > 0.45;
    g.addColorStop(0, dark ? 'rgba(0,0,0,0.20)' : 'rgba(120,95,70,0.14)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

function rivet(ctx, x, y, r = 3, color = '#0b0d10', highlight = 'rgba(190,200,210,0.35)') {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = highlight;
  ctx.beginPath();
  ctx.arc(x - r * 0.28, y - r * 0.28, r * 0.42, 0, Math.PI * 2);
  ctx.fill();
}

function makeFloorTexture() {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  const rand = mulberry32(0x51f15e);
  ctx.fillStyle = '#24272d';
  ctx.fillRect(0, 0, S, S);

  const cell = S / 4;
  for (let gy = 0; gy < 4; gy++) {
    for (let gx = 0; gx < 4; gx++) {
      const x = gx * cell;
      const y = gy * cell;
      const shade = 28 + Math.floor(rand() * 12);
      ctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 6})`;
      ctx.fillRect(x + 3, y + 3, cell - 6, cell - 6);

      // Recessed inner plate and bevel highlights.
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 3, y + 3, cell - 6, cell - 6);
      ctx.strokeStyle = 'rgba(150,160,175,0.16)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 7, y + 7, cell - 14, cell - 14);

      // Plate seams.
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + cell / 2, y + 8);
      ctx.lineTo(x + cell / 2, y + cell - 8);
      ctx.stroke();

      // Corner rivets.
      for (const [ox, oy] of [[12, 12], [cell - 12, 12], [12, cell - 12], [cell - 12, cell - 12]]) {
        rivet(ctx, x + ox, y + oy, 3.2);
      }

      // Scratches.
      for (let k = 0; k < 4; k++) {
        const sx = x + 12 + rand() * (cell - 24);
        const sy = y + 12 + rand() * (cell - 24);
        ctx.strokeStyle = `rgba(${150 + rand() * 40},${150 + rand() * 40},${160 + rand() * 40},${0.08 + rand() * 0.12})`;
        ctx.lineWidth = 0.8 + rand() * 0.8;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + (rand() - 0.5) * 38, sy + (rand() - 0.5) * 20);
        ctx.stroke();
      }
    }
  }

  // Trench-like grooves along tile borders.
  ctx.strokeStyle = 'rgba(0,0,0,0.7)';
  ctx.lineWidth = 5;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(i * cell, 0);
    ctx.lineTo(i * cell, S);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * cell);
    ctx.lineTo(S, i * cell);
    ctx.stroke();
  }

  grime(ctx, S, S, rand, 70);
  return finish(c, { repeatX: 14, repeatY: 14 });
}

function makeWallTexture() {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  const rand = mulberry32(0x7a11ce);
  ctx.fillStyle = '#1d2026';
  ctx.fillRect(0, 0, S, S);

  const cell = S / 2;
  for (let gy = 0; gy < 2; gy++) {
    for (let gx = 0; gx < 2; gx++) {
      const x = gx * cell;
      const y = gy * cell;
      const shade = 24 + Math.floor(rand() * 10);
      ctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
      ctx.fillRect(x + 5, y + 5, cell - 10, cell - 10);

      // Gothic pointed-arch recess.
      ctx.fillStyle = 'rgba(0,0,0,0.30)';
      ctx.beginPath();
      ctx.moveTo(x + cell * 0.5, y + cell * 0.10);
      ctx.quadraticCurveTo(x + cell * 0.72, y + cell * 0.34, x + cell * 0.72, y + cell * 0.62);
      ctx.lineTo(x + cell * 0.72, y + cell * 0.88);
      ctx.lineTo(x + cell * 0.28, y + cell * 0.88);
      ctx.lineTo(x + cell * 0.28, y + cell * 0.62);
      ctx.quadraticCurveTo(x + cell * 0.28, y + cell * 0.34, x + cell * 0.5, y + cell * 0.10);
      ctx.fill();

      ctx.strokeStyle = 'rgba(130,140,155,0.15)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + cell * 0.5, y + cell * 0.10);
      ctx.quadraticCurveTo(x + cell * 0.72, y + cell * 0.34, x + cell * 0.72, y + cell * 0.62);
      ctx.stroke();

      // Stone block joints.
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 2;
      for (let row = 1; row < 4; row++) {
        ctx.beginPath();
        ctx.moveTo(x + 8, y + (cell / 4) * row);
        ctx.lineTo(x + cell - 8, y + (cell / 4) * row);
        ctx.stroke();
      }

      // Vertical pilaster strips.
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(x, y, 10, cell);
      ctx.fillRect(x + cell - 10, y, 10, cell);
      ctx.fillStyle = 'rgba(160,170,185,0.08)';
      ctx.fillRect(x + 10, y, 2, cell);
      ctx.fillRect(x + cell - 12, y, 2, cell);

      for (const [ox, oy] of [[18, 18], [cell - 18, 18], [18, cell - 18], [cell - 18, cell - 18]]) {
        rivet(ctx, x + ox, y + oy, 3.4);
      }
    }
  }

  ctx.strokeStyle = 'rgba(0,0,0,0.75)';
  ctx.lineWidth = 6;
  for (let i = 0; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * cell, 0);
    ctx.lineTo(i * cell, S);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * cell);
    ctx.lineTo(S, i * cell);
    ctx.stroke();
  }

  grime(ctx, S, S, rand, 85);
  return finish(c, { repeatX: 8, repeatY: 2 });
}

function makeStoneTexture() {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  const rand = mulberry32(0x57a0e1);
  ctx.fillStyle = '#2a2b30';
  ctx.fillRect(0, 0, S, S);

  // Marble-like veining.
  for (let i = 0; i < 26; i++) {
    ctx.strokeStyle = `rgba(${120 + rand() * 40},${120 + rand() * 40},${130 + rand() * 40},${0.05 + rand() * 0.10})`;
    ctx.lineWidth = 1 + rand() * 3;
    ctx.beginPath();
    let x = rand() * S;
    let y = rand() * S;
    ctx.moveTo(x, y);
    for (let k = 0; k < 5; k++) {
      x += (rand() - 0.5) * 110;
      y += (rand() - 0.5) * 90;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Chisel marks.
  for (let i = 0; i < 90; i++) {
    const x = rand() * S;
    const y = rand() * S;
    ctx.strokeStyle = `rgba(0,0,0,${0.08 + rand() * 0.14})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 26, y + (rand() - 0.5) * 12);
    ctx.stroke();
  }

  // Block joints.
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 3;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(0, (S / 4) * i);
    ctx.lineTo(S, (S / 4) * i);
    ctx.stroke();
  }
  for (let row = 0; row < 4; row++) {
    const off = row % 2 ? S / 2 : 0;
    for (let col = 0; col < 2; col++) {
      ctx.beginPath();
      ctx.moveTo(off + col * (S / 2), (S / 4) * row);
      ctx.lineTo(off + col * (S / 2), (S / 4) * (row + 1));
      ctx.stroke();
    }
  }

  grime(ctx, S, S, rand, 55);
  return finish(c, { repeatX: 2, repeatY: 2 });
}

function makeCrateTexture() {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  const rand = mulberry32(0xc4a7e5);
  ctx.fillStyle = '#3a2a20';
  ctx.fillRect(0, 0, S, S);

  // Planks.
  for (let i = 0; i < 8; i++) {
    const y = i * (S / 8);
    const shade = 42 + Math.floor(rand() * 16);
    ctx.fillStyle = `rgb(${shade + 8},${shade - 2},${shade - 12})`;
    ctx.fillRect(0, y + 2, S, S / 8 - 4);
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(S, y);
    ctx.stroke();
  }

  // Grain.
  for (let i = 0; i < 80; i++) {
    const x = rand() * S;
    const y = rand() * S;
    ctx.strokeStyle = `rgba(0,0,0,${0.06 + rand() * 0.12})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + 20, y + 2, x + 40, y - 3, x + 70, y + 1);
    ctx.stroke();
  }

  // Iron bands.
  ctx.fillStyle = '#17191d';
  ctx.fillRect(0, 92, S, 34);
  ctx.fillRect(0, S - 126, S, 34);
  ctx.fillRect(70, 0, 30, S);
  ctx.fillRect(S - 100, 0, 30, S);
  ctx.strokeStyle = 'rgba(170,180,190,0.18)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 92, S, 34);
  ctx.strokeRect(0, S - 126, S, 34);

  for (let i = 0; i < 6; i++) {
    rivet(ctx, 50 + i * 82, 109, 4);
    rivet(ctx, 50 + i * 82, S - 109, 4);
  }

  // Stencil.
  ctx.save();
  ctx.translate(S / 2, S / 2);
  ctx.rotate(-0.03);
  ctx.fillStyle = 'rgba(205,190,155,0.72)';
  ctx.font = 'bold 62px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('MUNITIONS', 0, -12);
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText('RETRIBUTORS', 0, 42);
  ctx.strokeStyle = 'rgba(205,190,155,0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(-190, -92, 380, 170);
  ctx.restore();

  grime(ctx, S, S, rand, 45);
  return finish(c, { repeatX: 1, repeatY: 1 });
}

function drawSkull(ctx, cx, cy, r, color = '#d8c39a') {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  // Cranium.
  ctx.beginPath();
  ctx.arc(0, -r * 0.18, r * 0.72, Math.PI, 0);
  ctx.lineTo(r * 0.72, r * 0.28);
  ctx.quadraticCurveTo(r * 0.62, r * 0.62, r * 0.42, r * 0.72);
  ctx.lineTo(r * 0.34, r * 0.98);
  ctx.lineTo(-r * 0.34, r * 0.98);
  ctx.lineTo(-r * 0.42, r * 0.72);
  ctx.quadraticCurveTo(-r * 0.62, r * 0.62, -r * 0.72, r * 0.28);
  ctx.closePath();
  ctx.fill();

  // Eye sockets.
  ctx.fillStyle = '#1a1110';
  ctx.beginPath();
  ctx.ellipse(-r * 0.34, r * 0.08, r * 0.22, r * 0.18, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(r * 0.34, r * 0.08, r * 0.22, r * 0.18, 0.2, 0, Math.PI * 2);
  ctx.fill();

  // Nose.
  ctx.beginPath();
  ctx.moveTo(0, r * 0.22);
  ctx.lineTo(-r * 0.12, r * 0.48);
  ctx.lineTo(r * 0.12, r * 0.48);
  ctx.closePath();
  ctx.fill();

  // Teeth.
  ctx.strokeStyle = '#1a1110';
  ctx.lineWidth = Math.max(1, r * 0.06);
  for (let i = -3; i <= 3; i++) {
    ctx.beginPath();
    ctx.moveTo(i * r * 0.13, r * 0.64);
    ctx.lineTo(i * r * 0.13, r * 0.94);
    ctx.stroke();
  }
  ctx.restore();
}

function makeBannerTexture() {
  const W = 256;
  const H = 512;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  const rand = mulberry32(0xba77e1);

  // Deep crimson cloth with folds.
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#3d1010');
  bg.addColorStop(0.5, '#5a1715');
  bg.addColorStop(1, '#2a0b0b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  for (let i = 0; i < 9; i++) {
    const x = (i / 8) * W + (rand() - 0.5) * 10;
    const g = ctx.createLinearGradient(x - 12, 0, x + 12, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, i % 2 ? 'rgba(0,0,0,0.22)' : 'rgba(255,120,80,0.07)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 14, 0, 28, H);
  }

  // Gold border and trim.
  ctx.strokeStyle = '#b28a45';
  ctx.lineWidth = 8;
  ctx.strokeRect(14, 14, W - 28, H - 28);
  ctx.strokeStyle = 'rgba(240,205,130,0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, W - 48, H - 48);

  // Top and bottom finials.
  ctx.fillStyle = '#b28a45';
  ctx.beginPath();
  ctx.moveTo(W / 2, 4);
  ctx.lineTo(W / 2 + 22, 34);
  ctx.lineTo(W / 2, 50);
  ctx.lineTo(W / 2 - 22, 34);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W / 2, H - 4);
  ctx.lineTo(W / 2 + 22, H - 34);
  ctx.lineTo(W / 2, H - 50);
  ctx.lineTo(W / 2 - 22, H - 34);
  ctx.closePath();
  ctx.fill();

  // Skull sigil.
  ctx.save();
  ctx.globalAlpha = 0.92;
  drawSkull(ctx, W / 2, 238, 62, '#d8c39a');
  ctx.restore();

  // Rays behind the skull.
  ctx.strokeStyle = 'rgba(190,150,80,0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(W / 2 + Math.cos(a) * 84, 238 + Math.sin(a) * 84);
    ctx.lineTo(W / 2 + Math.cos(a) * 108, 238 + Math.sin(a) * 108);
    ctx.stroke();
  }

  ctx.fillStyle = '#d8c39a';
  ctx.textAlign = 'center';
  ctx.font = 'bold 30px Georgia, serif';
  ctx.fillText('RETRIBUTORS', W / 2, 82);
  ctx.font = 'bold 24px Georgia, serif';
  ctx.fillText('PURGATION', W / 2, 116);
  ctx.font = 'bold 22px Georgia, serif';
  ctx.fillText('HIS WILL', W / 2, 414);
  ctx.fillText('BE DONE', W / 2, 446);

  // Tattered lower edge.
  ctx.fillStyle = '#160707';
  for (let i = 0; i < 8; i++) {
    const x = i * (W / 8);
    ctx.beginPath();
    ctx.moveTo(x, H);
    ctx.lineTo(x + W / 16, H - 16 - rand() * 14);
    ctx.lineTo(x + W / 8, H);
    ctx.closePath();
    ctx.fill();
  }

  grime(ctx, W, H, rand, 35);
  return finish(c, { repeat: false });
}

function makePlaqueTexture() {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  const rand = mulberry32(0x91a9e0);

  ctx.fillStyle = '#2b2d32';
  ctx.fillRect(0, 0, S, S);

  // Stone slab inset.
  ctx.fillStyle = '#35373c';
  ctx.fillRect(26, 26, S - 52, S - 52);
  ctx.strokeStyle = 'rgba(0,0,0,0.65)';
  ctx.lineWidth = 8;
  ctx.strokeRect(26, 26, S - 52, S - 52);
  ctx.strokeStyle = 'rgba(190,170,120,0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(42, 42, S - 84, S - 84);

  // Corner studs.
  for (const [x, y] of [[58, 58], [S - 58, 58], [58, S - 58], [S - 58, S - 58]]) {
    rivet(ctx, x, y, 8, '#14161a', 'rgba(210,190,140,0.55)');
  }

  drawSkull(ctx, S / 2, 168, 62, '#cbb58d');

  ctx.fillStyle = '#d9c59d';
  ctx.textAlign = 'center';
  ctx.font = 'bold 36px Georgia, serif';
  ctx.fillText('BY THE EMPEROR', S / 2, 292);
  ctx.font = 'bold 44px Georgia, serif';
  ctx.fillText('WE PURGE', S / 2, 346);
  ctx.font = 'bold 28px Georgia, serif';
  ctx.fillText('HIS WILL BE DONE', S / 2, 392);

  // Chipped edges.
  for (let i = 0; i < 14; i++) {
    const x = rand() * S;
    const y = rand() * S;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.arc(x, y, 2 + rand() * 5, 0, Math.PI * 2);
    ctx.fill();
  }

  grime(ctx, S, S, rand, 45);
  return finish(c, { repeat: false });
}

function makeGlowTexture() {
  const S = 128;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,245,210,1)');
  g.addColorStop(0.18, 'rgba(255,205,120,0.95)');
  g.addColorStop(0.45, 'rgba(255,120,45,0.55)');
  g.addColorStop(1, 'rgba(255,80,20,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return finish(c, { repeat: false });
}

function makeSparkTexture() {
  const S = 64;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,220,160,0.85)');
  g.addColorStop(1, 'rgba(255,160,80,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return finish(c, { repeat: false });
}

function makeBloodTexture() {
  const S = 128;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  const rand = mulberry32(0xb100d);
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(190,255,120,0.95)');
  g.addColorStop(0.35, 'rgba(120,220,80,0.65)');
  g.addColorStop(1, 'rgba(60,160,40,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = `rgba(160,255,100,${0.2 + rand() * 0.4})`;
    ctx.beginPath();
    ctx.arc(S / 2 + (rand() - 0.5) * 80, S / 2 + (rand() - 0.5) * 80, 2 + rand() * 7, 0, Math.PI * 2);
    ctx.fill();
  }
  return finish(c, { repeat: false });
}

export function createTextures() {
  return {
    floor: makeFloorTexture(),
    wall: makeWallTexture(),
    stone: makeStoneTexture(),
    crate: makeCrateTexture(),
    banner: makeBannerTexture(),
    plaque: makePlaqueTexture(),
    glow: makeGlowTexture(),
    spark: makeSparkTexture(),
    blood: makeBloodTexture()
  };
}

export function disposeTextures(textures) {
  if (!textures) return;
  for (const tex of Object.values(textures)) {
    if (tex && typeof tex.dispose === 'function') tex.dispose();
  }
}
