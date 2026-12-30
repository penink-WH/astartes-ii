import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;

function std(color, metalness = 0.5, roughness = 0.5, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
}

// Deterministic PRNG so every generated asset is reproducible.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function finishDetailTexture(canvas, srgb, repeat = 2) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function addGrain(ctx, size, rand, amount) {
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * amount;
    d[i] = clampByte(d[i] + n);
    d[i + 1] = clampByte(d[i + 1] + n);
    d[i + 2] = clampByte(d[i + 2] + n);
  }
  ctx.putImageData(img, 0, 0);
}

function addChannelNoise(ctx, size, rand, ampR, ampG, ampB) {
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = clampByte(d[i] + (rand() - 0.5) * ampR);
    d[i + 1] = clampByte(d[i + 1] + (rand() - 0.5) * ampG);
    d[i + 2] = clampByte(d[i + 2] + (rand() - 0.5) * ampB);
  }
  ctx.putImageData(img, 0, 0);
}

// Convert a grayscale height canvas into a tangent-space normal map.
function heightToNormal(heightCanvas, strength = 2.0) {
  const size = heightCanvas.width;
  const src = heightCanvas.getContext('2d').getImageData(0, 0, size, size).data;
  const out = makeCanvas(size);
  const octx = out.getContext('2d');
  const img = octx.createImageData(size, size);
  const dst = img.data;
  const at = (x, y) => {
    x = (x + size) % size;
    y = (y + size) % size;
    return src[(y * size + x) * 4] / 255;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hL = at(x - 1, y);
      const hR = at(x + 1, y);
      const hU = at(x, y - 1);
      const hD = at(x, y + 1);
      let nx = (hL - hR) * strength;
      let ny = (hU - hD) * strength;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;
      const i = (y * size + x) * 4;
      dst[i] = (nx * 0.5 + 0.5) * 255;
      dst[i + 1] = (ny * 0.5 + 0.5) * 255;
      dst[i + 2] = (nz * 0.5 + 0.5) * 255;
      dst[i + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return out;
}

// Worn metal: albedo variation, packed AO/roughness/metalness, and micro-normal detail.
function makeMetalMaps() {
  const size = 512;
  const rand = mulberry32(0x51a7e11);

  const albedo = makeCanvas(size);
  const actx = albedo.getContext('2d');
  actx.fillStyle = '#e9e9e9';
  actx.fillRect(0, 0, size, size);
  for (let i = 0; i < 70; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 20 + rand() * 80;
    const g = actx.createRadialGradient(x, y, 0, x, y, r);
    const dark = rand() < 0.55;
    const c = dark ? '40,36,30' : '255,255,255';
    g.addColorStop(0, `rgba(${c},${0.1 + rand() * 0.16})`);
    g.addColorStop(1, `rgba(${c},0)`);
    actx.fillStyle = g;
    actx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 26; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 15 + rand() * 50;
    const g = actx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(28,22,16,${0.22 + rand() * 0.24})`);
    g.addColorStop(1, 'rgba(28,22,16,0)');
    actx.fillStyle = g;
    actx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 90; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 10 + rand() * 70;
    const ang = rand() * Math.PI * 2;
    actx.strokeStyle =
      rand() < 0.6
        ? `rgba(255,255,255,${0.2 + rand() * 0.3})`
        : `rgba(20,18,16,${0.24 + rand() * 0.28})`;
    actx.lineWidth = 0.5 + rand() * 1.2;
    actx.beginPath();
    actx.moveTo(x, y);
    actx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    actx.stroke();
  }
  for (let i = 0; i < 160; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.5 + rand() * 1.8;
    actx.fillStyle = `rgba(20,18,16,${0.32 + rand() * 0.38})`;
    actx.beginPath();
    actx.arc(x, y, r, 0, TAU);
    actx.fill();
  }
  addGrain(actx, size, rand, 24);

  const orm = makeCanvas(size);
  const octx = orm.getContext('2d');
  octx.fillStyle = 'rgb(255, 205, 220)';
  octx.fillRect(0, 0, size, size);
  addChannelNoise(octx, size, rand, 0, 42, 34);
  for (let i = 0; i < 90; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 10 + rand() * 70;
    const ang = rand() * Math.PI * 2;
    octx.strokeStyle = `rgba(255,${110 + rand() * 30},255,${0.35 + rand() * 0.3})`;
    octx.lineWidth = 0.5 + rand() * 1.2;
    octx.beginPath();
    octx.moveTo(x, y);
    octx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    octx.stroke();
  }
  for (let i = 0; i < 26; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 15 + rand() * 50;
    const g = octx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${180 + rand() * 30},${230 + rand() * 20},${110 + rand() * 30},${0.25 + rand() * 0.25})`);
    g.addColorStop(1, 'rgba(180,230,120,0)');
    octx.fillStyle = g;
    octx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 160; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.5 + rand() * 1.8;
    octx.fillStyle = `rgba(190,245,90,${0.3 + rand() * 0.3})`;
    octx.beginPath();
    octx.arc(x, y, r, 0, TAU);
    octx.fill();
  }

  const height = makeCanvas(size);
  const hctx = height.getContext('2d');
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, size, size);
  addGrain(hctx, size, rand, 32);
  for (let i = 0; i < 90; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 10 + rand() * 70;
    const ang = rand() * Math.PI * 2;
    hctx.strokeStyle = rand() < 0.55 ? `rgba(255,255,255,${0.35 + rand() * 0.38})` : `rgba(0,0,0,${0.35 + rand() * 0.38})`;
    hctx.lineWidth = 0.5 + rand() * 1.1;
    hctx.beginPath();
    hctx.moveTo(x, y);
    hctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    hctx.stroke();
  }
  for (let i = 0; i < 160; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.5 + rand() * 1.8;
    hctx.fillStyle = `rgba(0,0,0,${0.38 + rand() * 0.4})`;
    hctx.beginPath();
    hctx.arc(x, y, r, 0, TAU);
    hctx.fill();
  }

  return {
    albedo: finishDetailTexture(albedo, true),
    orm: finishDetailTexture(orm, false),
    normal: finishDetailTexture(heightToNormal(height, 3.4), false)
  };
}

// Armor plate: subtler weathering than the bolter metal, neutral grime, fewer blotches.
function makeArmorMaps() {
  const size = 512;
  const rand = mulberry32(0x7a11c0de);

  const albedo = makeCanvas(size);
  const actx = albedo.getContext('2d');
  actx.fillStyle = '#e9e9e9';
  actx.fillRect(0, 0, size, size);
  for (let i = 0; i < 34; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 20 + rand() * 70;
    const g = actx.createRadialGradient(x, y, 0, x, y, r);
    const dark = rand() < 0.5;
    const c = dark ? '60,60,60' : '255,255,255';
    g.addColorStop(0, `rgba(${c},${0.03 + rand() * 0.05})`);
    g.addColorStop(1, `rgba(${c},0)`);
    actx.fillStyle = g;
    actx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 18; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 15 + rand() * 45;
    const g = actx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(48,48,48,${0.12 + rand() * 0.14})`);
    g.addColorStop(1, 'rgba(48,48,48,0)');
    actx.fillStyle = g;
    actx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 50; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 10 + rand() * 60;
    const ang = rand() * Math.PI * 2;
    actx.strokeStyle =
      rand() < 0.6
        ? `rgba(255,255,255,${0.08 + rand() * 0.12})`
        : `rgba(24,24,24,${0.12 + rand() * 0.18})`;
    actx.lineWidth = 0.5 + rand() * 1.1;
    actx.beginPath();
    actx.moveTo(x, y);
    actx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    actx.stroke();
  }
  for (let i = 0; i < 120; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.5 + rand() * 1.8;
    actx.fillStyle = `rgba(24,24,24,${0.25 + rand() * 0.3})`;
    actx.beginPath();
    actx.arc(x, y, r, 0, TAU);
    actx.fill();
  }
  addGrain(actx, size, rand, 20);

  const orm = makeCanvas(size);
  const octx = orm.getContext('2d');
  octx.fillStyle = 'rgb(255, 215, 225)';
  octx.fillRect(0, 0, size, size);
  addChannelNoise(octx, size, rand, 0, 36, 30);
  for (let i = 0; i < 80; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 10 + rand() * 60;
    const ang = rand() * Math.PI * 2;
    octx.strokeStyle = `rgba(255,${120 + rand() * 30},255,${0.3 + rand() * 0.28})`;
    octx.lineWidth = 0.5 + rand() * 1.1;
    octx.beginPath();
    octx.moveTo(x, y);
    octx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    octx.stroke();
  }
  for (let i = 0; i < 18; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 15 + rand() * 45;
    const g = octx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${190 + rand() * 25},${235 + rand() * 15},${120 + rand() * 25},${0.2 + rand() * 0.22})`);
    g.addColorStop(1, 'rgba(190,235,120,0)');
    octx.fillStyle = g;
    octx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 120; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.5 + rand() * 1.8;
    octx.fillStyle = `rgba(195,245,95,${0.25 + rand() * 0.28})`;
    octx.beginPath();
    octx.arc(x, y, r, 0, TAU);
    octx.fill();
  }

  const height = makeCanvas(size);
  const hctx = height.getContext('2d');
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, size, size);
  addGrain(hctx, size, rand, 28);
  for (let i = 0; i < 80; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 10 + rand() * 60;
    const ang = rand() * Math.PI * 2;
    hctx.strokeStyle = rand() < 0.55 ? `rgba(255,255,255,${0.3 + rand() * 0.32})` : `rgba(0,0,0,${0.3 + rand() * 0.32})`;
    hctx.lineWidth = 0.5 + rand() * 1.1;
    hctx.beginPath();
    hctx.moveTo(x, y);
    hctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    hctx.stroke();
  }
  for (let i = 0; i < 120; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.5 + rand() * 1.8;
    hctx.fillStyle = `rgba(0,0,0,${0.32 + rand() * 0.34})`;
    hctx.beginPath();
    hctx.arc(x, y, r, 0, TAU);
    hctx.fill();
  }

  return {
    albedo: finishDetailTexture(albedo, true),
    orm: finishDetailTexture(orm, false),
    normal: finishDetailTexture(heightToNormal(height, 1.2), false)
  };
}

// Organic carapace / bone / cloth: pores, ridges, cracks and grime.
function makeOrganicMaps() {
  const size = 512;
  const rand = mulberry32(0x0c17a11);

  const albedo = makeCanvas(size);
  const actx = albedo.getContext('2d');
  actx.fillStyle = '#e6e6e6';
  actx.fillRect(0, 0, size, size);
  for (let i = 0; i < 60; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 18 + rand() * 70;
    const g = actx.createRadialGradient(x, y, 0, x, y, r);
    const dark = rand() < 0.6;
    const c = dark ? '32,26,24' : '255,255,255';
    g.addColorStop(0, `rgba(${c},${0.12 + rand() * 0.18})`);
    g.addColorStop(1, `rgba(${c},0)`);
    actx.fillStyle = g;
    actx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // pores
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.6 + rand() * 2.2;
    actx.fillStyle = `rgba(24,18,16,${0.3 + rand() * 0.35})`;
    actx.beginPath();
    actx.arc(x, y, r, 0, TAU);
    actx.fill();
  }
  // ridges
  for (let i = 0; i < 70; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 20 + rand() * 90;
    const ang = rand() * Math.PI * 2;
    actx.strokeStyle = `rgba(255,255,255,${0.2 + rand() * 0.26})`;
    actx.lineWidth = 0.8 + rand() * 1.6;
    actx.beginPath();
    actx.moveTo(x, y);
    actx.quadraticCurveTo(
      x + Math.cos(ang + 0.4) * len * 0.5,
      y + Math.sin(ang + 0.4) * len * 0.5,
      x + Math.cos(ang) * len,
      y + Math.sin(ang) * len
    );
    actx.stroke();
  }
  // cracks
  for (let i = 0; i < 45; i++) {
    let x = rand() * size;
    let y = rand() * size;
    actx.strokeStyle = `rgba(18,12,10,${0.36 + rand() * 0.36})`;
    actx.lineWidth = 0.6 + rand() * 1.1;
    actx.beginPath();
    actx.moveTo(x, y);
    for (let j = 0; j < 4; j++) {
      x += (rand() - 0.5) * 26;
      y += (rand() - 0.5) * 26;
      actx.lineTo(x, y);
    }
    actx.stroke();
  }
  addGrain(actx, size, rand, 26);

  const orm = makeCanvas(size);
  const octx = orm.getContext('2d');
  octx.fillStyle = 'rgb(255, 222, 140)';
  octx.fillRect(0, 0, size, size);
  addChannelNoise(octx, size, rand, 0, 40, 38);
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.6 + rand() * 2.2;
    octx.fillStyle = `rgba(205,245,80,${0.42 + rand() * 0.38})`;
    octx.beginPath();
    octx.arc(x, y, r, 0, TAU);
    octx.fill();
  }
  for (let i = 0; i < 70; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 20 + rand() * 90;
    const ang = rand() * Math.PI * 2;
    octx.strokeStyle = `rgba(255,${180 + rand() * 20},${170 + rand() * 30},${0.42 + rand() * 0.32})`;
    octx.lineWidth = 0.8 + rand() * 1.6;
    octx.beginPath();
    octx.moveTo(x, y);
    octx.quadraticCurveTo(
      x + Math.cos(ang + 0.4) * len * 0.5,
      y + Math.sin(ang + 0.4) * len * 0.5,
      x + Math.cos(ang) * len,
      y + Math.sin(ang) * len
    );
    octx.stroke();
  }
  for (let i = 0; i < 45; i++) {
    let x = rand() * size;
    let y = rand() * size;
    octx.strokeStyle = `rgba(190,250,70,${0.46 + rand() * 0.36})`;
    octx.lineWidth = 0.6 + rand() * 1.1;
    octx.beginPath();
    octx.moveTo(x, y);
    for (let j = 0; j < 4; j++) {
      x += (rand() - 0.5) * 26;
      y += (rand() - 0.5) * 26;
      octx.lineTo(x, y);
    }
    octx.stroke();
  }

  const height = makeCanvas(size);
  const hctx = height.getContext('2d');
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, size, size);
  addGrain(hctx, size, rand, 34);
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.6 + rand() * 2.2;
    hctx.fillStyle = `rgba(0,0,0,${0.42 + rand() * 0.38})`;
    hctx.beginPath();
    hctx.arc(x, y, r, 0, TAU);
    hctx.fill();
  }
  for (let i = 0; i < 70; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 20 + rand() * 90;
    const ang = rand() * Math.PI * 2;
    hctx.strokeStyle = `rgba(255,255,255,${0.36 + rand() * 0.38})`;
    hctx.lineWidth = 0.8 + rand() * 1.6;
    hctx.beginPath();
    hctx.moveTo(x, y);
    hctx.quadraticCurveTo(
      x + Math.cos(ang + 0.4) * len * 0.5,
      y + Math.sin(ang + 0.4) * len * 0.5,
      x + Math.cos(ang) * len,
      y + Math.sin(ang) * len
    );
    hctx.stroke();
  }
  for (let i = 0; i < 45; i++) {
    let x = rand() * size;
    let y = rand() * size;
    hctx.strokeStyle = `rgba(0,0,0,${0.42 + rand() * 0.38})`;
    hctx.lineWidth = 0.6 + rand() * 1.1;
    hctx.beginPath();
    hctx.moveTo(x, y);
    for (let j = 0; j < 4; j++) {
      x += (rand() - 0.5) * 26;
      y += (rand() - 0.5) * 26;
      hctx.lineTo(x, y);
    }
    hctx.stroke();
  }

  return {
    albedo: finishDetailTexture(albedo, true),
    orm: finishDetailTexture(orm, false),
    normal: finishDetailTexture(heightToNormal(height, 3.8), false)
  };
}

function applyDetail(mat, maps, normalScale = 0.7) {
  mat.map = maps.albedo;
  mat.roughnessMap = maps.orm;
  mat.metalnessMap = maps.orm;
  mat.aoMap = maps.orm;
  mat.aoMapIntensity = 0.85;
  mat.normalMap = maps.normal;
  mat.normalScale.set(normalScale, normalScale);
  return mat;
}

function rounded(w, h, d, r, seg = 1) {
  return new RoundedBoxGeometry(w, h, d, seg, Math.min(r, Math.min(w, h, d) * 0.48));
}

function sphere(r, ws = 16, hs = 10) {
  return new THREE.SphereGeometry(r, ws, hs);
}

function cyl(rt, rb, h, seg = 12) {
  return new THREE.CylinderGeometry(rt, rb, h, seg);
}

function torus(r, t, rs = 6, ts = 12) {
  return new THREE.TorusGeometry(r, t, rs, ts);
}

function dome(r, ws = 24, hs = 16, thetaLength = Math.PI * 0.55) {
  return new THREE.SphereGeometry(r, ws, hs, 0, Math.PI * 2, 0, thetaLength);
}

class Builder {
  constructor() {
    this.parts = [];
  }

  addRaw(geo, mat, matrix) {
    const g = geo.clone().applyMatrix4(matrix);
    this.parts.push({ g, mat });
    return this;
  }

  add(geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
    const m = new THREE.Matrix4().compose(
      V(...pos),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
      V(...scale)
    );
    return this.addRaw(geo, mat, m);
  }

  limb(a, b, rA, rB, mat, seg = 8) {
    const dir = b.clone().sub(a);
    const len = dir.length();
    if (len < 1e-5) return this;
    const geo = new THREE.CylinderGeometry(rB, rA, len, seg, 1, false);
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.clone().normalize());
    const m = new THREE.Matrix4().compose(
      a.clone().add(b).multiplyScalar(0.5),
      q,
      V(1, 1, 1)
    );
    return this.addRaw(geo, mat, m);
  }

  spike(base, tip, radius, mat) {
    return this.limb(base, tip, radius, 0.004, mat, 6);
  }

  build(group) {
    const byMat = new Map();
    for (const { g, mat } of this.parts) {
      if (!byMat.has(mat)) byMat.set(mat, []);
      byMat.get(mat).push(g);
    }
    for (const [mat, geos] of byMat) {
      let merged = null;
      try {
        const allIndexed = geos.every((g) => g.index);
        const allNonIndexed = geos.every((g) => !g.index);
        if (allIndexed || allNonIndexed) {
          merged = mergeGeometries(geos, false);
        } else {
          const normalized = geos.map((g) => (g.index ? g.toNonIndexed() : g));
          merged = mergeGeometries(normalized, false);
        }
      } catch (err) {
        merged = null;
      }
      if (merged) {
        const mesh = new THREE.Mesh(merged, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
      } else {
        for (const g of geos) {
          const mesh = new THREE.Mesh(g, mat);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          group.add(mesh);
        }
      }
    }
    return group;
  }
}

function limbBand(builder, a, b, t0, t1, rA, rB, mat, seg = 8) {
  const p0 = a.clone().lerp(b, t0);
  const p1 = a.clone().lerp(b, t1);
  const ra = rA + (rB - rA) * t0;
  const rb = rA + (rB - rA) * t1;
  builder.limb(p0, p1, ra, rb, mat, seg);
}

function makePurityTexture() {
  const rand = mulberry32(0x9e3779b9);
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#c8b78e';
  ctx.fillRect(0, 0, 256, 512);
  // aged stains
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(90,60,30,${0.03 + rand() * 0.05})`;
    ctx.beginPath();
    ctx.arc(rand() * 256, rand() * 512, 10 + rand() * 30, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = '#5c1a12';
  ctx.beginPath();
  ctx.arc(128, 78, 44, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#8f2b1c';
  ctx.beginPath();
  ctx.arc(128, 78, 30, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#d8c39a';
  ctx.beginPath();
  ctx.arc(128, 78, 12, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#3a2414';
  ctx.textAlign = 'center';
  ctx.font = 'bold 26px Georgia';
  ctx.fillText('RETRIBUTORS', 128, 170);
  ctx.font = 'bold 22px Georgia';
  ctx.fillText('PURGATION', 128, 202);
  ctx.font = '18px Georgia';
  ctx.fillText('BY THE EMPEROR', 128, 240);
  ctx.fillText('WE PURGE', 128, 268);
  ctx.font = '16px Georgia';
  ctx.fillText('HIS WILL', 128, 318);
  ctx.fillText('BE DONE', 128, 344);
  // bottom ragged edge
  ctx.fillStyle = '#b9a57a';
  ctx.beginPath();
  ctx.moveTo(0, 470);
  for (let x = 0; x <= 256; x += 16) {
    ctx.lineTo(x, 470 + rand() * 24);
  }
  ctx.lineTo(256, 512);
  ctx.lineTo(0, 512);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildBolter() {
  const group = new THREE.Group();
  group.name = 'Bolter';

  const metalMaps = makeMetalMaps();
  const organicMaps = makeOrganicMaps();

  const gunmetal = applyDetail(std('#30343a', 0.72, 0.7), metalMaps, 1.15);
  const darkSteel = applyDetail(std('#16181c', 0.68, 0.78), metalMaps, 1.2);
  const wornSteel = applyDetail(std('#5d6066', 0.78, 0.62), metalMaps, 1.1);
  const brass = applyDetail(std('#b08a4a', 0.76, 0.66), metalMaps, 1.0);
  const armor = applyDetail(std('#1b2430', 0.32, 0.8), metalMaps, 1.2);
  const armorTrim = applyDetail(std('#c9a45c', 0.72, 0.66), metalMaps, 1.0);
  const rubber = applyDetail(std('#0e0f11', 0.0, 0.94), organicMaps, 0.85);
  const lens = std('#1c0e0b', 0.35, 0.14, { emissive: '#4a1008', emissiveIntensity: 0.55 });
  const parchment = applyDetail(std('#c8b78e', 0.0, 0.92), organicMaps, 0.75);
  const wax = applyDetail(std('#7a1414', 0.0, 0.68), organicMaps, 0.8);
  const purityTex = makePurityTexture();
  const purityMat = new THREE.MeshStandardMaterial({
    map: purityTex,
    roughness: 0.92,
    metalness: 0.0,
    roughnessMap: organicMaps.orm,
    metalnessMap: organicMaps.orm,
    aoMap: organicMaps.orm,
    aoMapIntensity: 0.85,
    normalMap: organicMaps.normal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    side: THREE.DoubleSide
  });

  const b = new Builder();

  // Receiver / body
  b.add(rounded(0.155, 0.17, 0.58, 0.035), gunmetal, [0, 0.02, -0.2]);
  b.add(rounded(0.02, 0.115, 0.44, 0.008), darkSteel, [0.083, 0.02, -0.2]);
  b.add(rounded(0.02, 0.115, 0.44, 0.008), darkSteel, [-0.083, 0.02, -0.2]);
  b.add(rounded(0.18, 0.035, 0.5, 0.012), gunmetal, [0, 0.115, -0.22]);
  b.add(rounded(0.07, 0.035, 0.46, 0.012), gunmetal, [0, 0.14, -0.22]);
  // receiver rivets
  for (const z of [-0.04, -0.16, -0.28, -0.4]) {
    for (const x of [0.094, -0.094]) {
      b.add(sphere(0.012, 8, 6), wornSteel, [x, 0.055, z]);
      b.add(sphere(0.012, 8, 6), wornSteel, [x, -0.015, z]);
    }
  }
  // gold trim line
  b.add(rounded(0.012, 0.012, 0.4, 0.004), armorTrim, [0.094, 0.09, -0.2]);
  b.add(rounded(0.012, 0.012, 0.4, 0.004), armorTrim, [-0.094, 0.09, -0.2]);

  // Stock / butt
  b.add(rounded(0.13, 0.145, 0.2, 0.03), gunmetal, [0, 0.01, 0.16]);
  b.add(rounded(0.14, 0.16, 0.03, 0.012), darkSteel, [0, 0.01, 0.27]);
  b.add(rounded(0.145, 0.165, 0.022, 0.008), rubber, [0, 0.01, 0.286]);
  b.add(rounded(0.14, 0.02, 0.2, 0.008), darkSteel, [0, 0.085, 0.16]);
  b.add(rounded(0.012, 0.012, 0.18, 0.004), brass, [0.06, 0.096, 0.16]);
  b.add(rounded(0.012, 0.012, 0.18, 0.004), brass, [-0.06, 0.096, 0.16]);
  // recessed side panels + cheek rest + lower brace
  for (const s of [-1, 1]) {
    b.add(rounded(0.012, 0.085, 0.15, 0.004), darkSteel, [s * 0.066, 0.01, 0.16]);
    for (const z of [0.095, 0.225]) {
      b.add(sphere(0.011, 8, 6), wornSteel, [s * 0.073, 0.01, z]);
    }
  }
  b.add(rounded(0.105, 0.022, 0.16, 0.008), darkSteel, [0, 0.082, 0.16]);
  b.add(rounded(0.05, 0.03, 0.17, 0.008), gunmetal, [0, -0.07, 0.16]);
  b.add(torus(0.022, 0.006, 6, 12), wornSteel, [0, -0.095, 0.24], [Math.PI / 2, 0, 0]);

  // Barrel assembly
  b.add(cyl(0.032, 0.036, 0.46, 12), darkSteel, [0, 0.04, -0.72], [Math.PI / 2, 0, 0]);
  b.add(cyl(0.056, 0.06, 0.24, 12), gunmetal, [0, 0.04, -0.58], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 6; i++) {
    b.add(torus(0.058, 0.008, 8, 12), wornSteel, [0, 0.04, -0.48 - i * 0.04], [0, 0, 0]);
  }
  // vent holes on shroud
  for (let i = 0; i < 5; i++) {
    for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
      const z = -0.49 - i * 0.045;
      b.add(rounded(0.012, 0.02, 0.03, 0.004), rubber, [Math.cos(a) * 0.061, 0.04 + Math.sin(a) * 0.061, z], [0, 0, a]);
    }
  }
  // gas block
  b.add(rounded(0.105, 0.075, 0.12, 0.018), gunmetal, [0, 0.085, -0.5]);
  b.add(rounded(0.11, 0.02, 0.14, 0.006), gunmetal, [0, 0.12, -0.5]);
  b.add(rounded(0.03, 0.012, 0.1, 0.004), brass, [0, 0.132, -0.5]);
  // muzzle brake
  b.add(cyl(0.058, 0.05, 0.12, 12), gunmetal, [0, 0.04, -0.94], [Math.PI / 2, 0, 0]);
  b.add(cyl(0.064, 0.058, 0.03, 12), wornSteel, [0, 0.04, -1.0], [Math.PI / 2, 0, 0]);
  b.add(cyl(0.03, 0.03, 0.02, 16), rubber, [0, 0.04, -1.02], [Math.PI / 2, 0, 0]);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      b.add(rounded(0.012, 0.022, 0.024, 0.004), rubber, [s * 0.058, 0.04, -0.9 - i * 0.028]);
    }
  }

  // Magazine
  b.add(rounded(0.105, 0.25, 0.17, 0.025), darkSteel, [0, -0.13, -0.12], [0.16, 0, 0]);
  for (let i = 0; i < 5; i++) {
    b.add(rounded(0.112, 0.012, 0.18, 0.004), gunmetal, [0, -0.04 - i * 0.045, -0.12 + i * 0.007], [0.16, 0, 0]);
  }
  b.add(rounded(0.115, 0.03, 0.19, 0.008), brass, [0, -0.245, -0.155], [0.16, 0, 0]);
  // exposed rounds at top of magazine
  for (let i = 0; i < 3; i++) {
    b.add(cyl(0.014, 0.014, 0.05, 12), brass, [0, -0.005, -0.06 - i * 0.035], [Math.PI / 2, 0, 0]);
  }

  // Grip and trigger group
  b.add(rounded(0.078, 0.19, 0.095, 0.022), darkSteel, [0, -0.12, 0.06], [0.28, 0, 0]);
  for (let i = 0; i < 4; i++) {
    b.add(rounded(0.082, 0.012, 0.1, 0.004), rubber, [0, -0.06 - i * 0.04, 0.095 - i * 0.012], [0.28, 0, 0]);
  }
  b.add(rounded(0.03, 0.025, 0.16, 0.008), gunmetal, [0, -0.075, -0.03]);
  b.add(rounded(0.025, 0.07, 0.025, 0.008), gunmetal, [0, -0.045, -0.1]);
  b.add(rounded(0.025, 0.06, 0.02, 0.006), wornSteel, [0, -0.05, -0.02], [0.25, 0, 0]);
  b.add(rounded(0.02, 0.02, 0.02, 0.006), brass, [0, -0.08, 0.01]);

  // Scope / sight
  b.add(rounded(0.04, 0.05, 0.05, 0.012), darkSteel, [0, 0.17, -0.08]);
  b.add(rounded(0.04, 0.05, 0.05, 0.012), darkSteel, [0, 0.17, -0.28]);
  b.add(cyl(0.03, 0.03, 0.22, 12), gunmetal, [0, 0.185, -0.18], [Math.PI / 2, 0, 0]);
  b.add(cyl(0.036, 0.036, 0.025, 12), wornSteel, [0, 0.185, -0.29], [Math.PI / 2, 0, 0]);
  b.add(cyl(0.032, 0.032, 0.012, 12), lens, [0, 0.185, -0.305], [Math.PI / 2, 0, 0]);
  b.add(cyl(0.036, 0.036, 0.025, 12), wornSteel, [0, 0.185, -0.07], [Math.PI / 2, 0, 0]);
  b.add(cyl(0.03, 0.03, 0.012, 12), lens, [0, 0.185, -0.055], [Math.PI / 2, 0, 0]);

  // Purity seal (thin parchment + wax)
  b.add(rounded(0.008, 0.17, 0.075, 0.003), parchment, [0.096, -0.02, -0.08], [0, 0, 0.08]);
  b.add(cyl(0.022, 0.022, 0.008, 16), wax, [0.102, 0.055, -0.08], [0, 0, Math.PI / 2]);
  b.add(sphere(0.012, 8, 6), brass, [0.108, 0.055, -0.08]);

  // Right gauntlet on grip
  b.add(rounded(0.1, 0.13, 0.11, 0.03), armor, [0.03, -0.13, 0.06], [0.28, 0, 0]);
  for (let i = 0; i < 4; i++) {
    b.add(rounded(0.024, 0.095, 0.032, 0.01), armor, [0.02, -0.15 - i * 0.004, 0.0 - i * 0.032], [0.28, 0, 0]);
    b.add(rounded(0.028, 0.03, 0.036, 0.008), armorTrim, [0.02, -0.11 - i * 0.004, 0.0 - i * 0.032], [0.28, 0, 0]);
  }
  b.add(rounded(0.03, 0.09, 0.035, 0.01), armor, [0.075, -0.1, 0.03], [0.28, 0, 0.2]);
  b.add(rounded(0.028, 0.03, 0.04, 0.008), armorTrim, [0.075, -0.06, 0.03], [0.28, 0, 0.2]);
  // right forearm
  b.add(rounded(0.11, 0.12, 0.26, 0.035), armor, [0.07, -0.2, 0.2], [0.35, 0.08, 0]);
  b.add(rounded(0.115, 0.025, 0.27, 0.008), armorTrim, [0.07, -0.14, 0.2], [0.35, 0.08, 0]);
  b.add(rounded(0.115, 0.025, 0.27, 0.008), armorTrim, [0.07, -0.26, 0.2], [0.35, 0.08, 0]);

  // Left gauntlet on foregrip
  b.add(rounded(0.1, 0.13, 0.11, 0.03), armor, [-0.02, -0.13, -0.35], [0.28, 0, 0]);
  for (let i = 0; i < 4; i++) {
    b.add(rounded(0.024, 0.095, 0.032, 0.01), armor, [-0.02, -0.15 - i * 0.004, -0.41 + i * 0.032], [0.28, 0, 0]);
    b.add(rounded(0.028, 0.03, 0.036, 0.008), armorTrim, [-0.02, -0.11 - i * 0.004, -0.41 + i * 0.032], [0.28, 0, 0]);
  }
  b.add(rounded(0.03, 0.09, 0.035, 0.01), armor, [-0.075, -0.1, -0.38], [0.28, 0, -0.2]);
  b.add(rounded(0.028, 0.03, 0.04, 0.008), armorTrim, [-0.075, -0.06, -0.38], [0.28, 0, -0.2]);
  // left forearm
  b.add(rounded(0.11, 0.12, 0.26, 0.035), armor, [-0.07, -0.2, -0.2], [0.35, -0.08, 0]);
  b.add(rounded(0.115, 0.025, 0.27, 0.008), armorTrim, [-0.07, -0.14, -0.2], [0.35, -0.08, 0]);
  b.add(rounded(0.115, 0.025, 0.27, 0.008), armorTrim, [-0.07, -0.26, -0.2], [0.35, -0.08, 0]);

  // Purity seal plane (textured) slightly proud of the backing strip
  const sealGeo = new THREE.PlaneGeometry(0.072, 0.165);
  const sealMesh = new THREE.Mesh(sealGeo, purityMat);
  sealMesh.position.set(0.1015, -0.02, -0.08);
  sealMesh.rotation.set(0, Math.PI / 2, 0.08);
  sealMesh.castShadow = false;
  group.add(sealMesh);

  b.build(group);

  const muzzle = new THREE.Object3D();
  muzzle.name = 'muzzle';
  muzzle.position.set(0, 0.04, -1.04);
  group.add(muzzle);

  group.userData = { type: 'bolter', forward: '-Z' };
  return group;
}

function buildXenos() {
  const root = new THREE.Group();
  root.name = 'Xenos';

  const organicMaps = makeOrganicMaps();
  const chitin = applyDetail(std('#241a33', 0.06, 0.9), organicMaps, 1.4);
  const chitinLight = applyDetail(std('#3d2a58', 0.08, 0.86), organicMaps, 1.4);
  const chitinDark = applyDetail(std('#140f1f', 0.04, 0.93), organicMaps, 1.4);
  const bone = applyDetail(std('#c9b79a', 0.0, 0.92), organicMaps, 1.25);
  const flesh = applyDetail(std('#5a2433', 0.0, 0.95), organicMaps, 1.2);
  const eye = std('#8dff2e', 0.1, 0.3, { emissive: '#5cff1a', emissiveIntensity: 1.5 });

  const body = new THREE.Group();
  body.name = 'body';
  root.add(body);
  const bb = new Builder();

  // pelvis and torso
  bb.add(sphere(1, 20, 12), chitin, [0, 0.98, 0.0], [0, 0, 0], [0.33, 0.28, 0.3]);
  bb.add(sphere(1, 20, 12), chitin, [0, 1.38, 0.08], [-0.12, 0, 0], [0.46, 0.56, 0.5]);
  bb.add(sphere(1, 20, 12), chitinLight, [0, 1.32, 0.27], [-0.1, 0, 0], [0.37, 0.33, 0.34]);
  bb.add(sphere(1, 16, 10), chitinDark, [0, 1.1, -0.05], [0, 0, 0], [0.3, 0.26, 0.3]);
  // overlapping ventral plates
  bb.add(rounded(0.44, 0.1, 0.16, 0.045), chitinLight, [0, 1.2, 0.31], [-0.12, 0, 0]);
  bb.add(rounded(0.48, 0.1, 0.16, 0.045), chitinDark, [0, 1.32, 0.35], [-0.1, 0, 0]);
  bb.add(rounded(0.4, 0.09, 0.14, 0.04), chitinLight, [0, 1.44, 0.3], [-0.08, 0, 0]);

  // rib arches on the flanks
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const y = 1.2 + i * 0.085;
      bb.limb(V(side * 0.1, y, -0.12), V(side * 0.38, y - 0.02, 0.16), 0.028, 0.022, chitinLight, 8);
      bb.limb(V(side * 0.38, y - 0.02, 0.16), V(side * 0.3, y - 0.07, 0.31), 0.022, 0.016, chitinLight, 8);
    }
  }

  // back carapace plates
  const plateYs = [1.12, 1.27, 1.42, 1.57];
  for (let i = 0; i < plateYs.length; i++) {
    const y = plateYs[i];
    bb.add(rounded(0.52 - i * 0.04, 0.17, 0.32, 0.07), i % 2 ? chitinLight : chitinDark, [0, y, -0.27 - i * 0.015], [-0.18, 0, 0]);
    bb.spike(V(0, y + 0.06, -0.34 - i * 0.015), V(0, y + 0.2, -0.48 - i * 0.02), 0.05, bone);
  }
  // shoulder carapace
  for (const side of [-1, 1]) {
    bb.add(sphere(1, 16, 10), chitinLight, [side * 0.5, 1.48, 0.05], [0, 0, side * 0.15], [0.29, 0.25, 0.33]);
    bb.add(rounded(0.34, 0.16, 0.36, 0.08), chitinDark, [side * 0.52, 1.56, 0.02], [0, 0, side * 0.2]);
    bb.spike(V(side * 0.58, 1.62, 0.0), V(side * 0.76, 1.84, -0.12), 0.06, bone);
    bb.spike(V(side * 0.42, 1.6, -0.08), V(side * 0.5, 1.78, -0.22), 0.045, bone);
  }
  // neck
  bb.limb(V(0, 1.52, 0.22), V(0, 1.64, 0.35), 0.15, 0.12, flesh, 12);
  bb.add(sphere(0.14, 12, 8), flesh, [0, 1.58, 0.28]);

  bb.build(body);

  // head
  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 1.62, 0.35);
  root.add(head);
  const hb = new Builder();
  hb.add(sphere(1, 20, 12), chitin, [0, 0.08, 0.08], [0.14, 0, 0], [0.23, 0.26, 0.36]);
  hb.add(rounded(0.36, 0.08, 0.14, 0.035), chitinDark, [0, 0.18, 0.22], [0.18, 0, 0]);
  hb.add(sphere(1, 16, 10), chitinLight, [0, 0.24, -0.12], [-0.42, 0, 0], [0.13, 0.17, 0.42]);
  hb.spike(V(0, 0.34, -0.24), V(0, 0.52, -0.5), 0.05, bone);
  for (const side of [-1, 1]) {
    // eye sockets and eyes
    hb.add(sphere(0.052, 12, 8), chitinDark, [side * 0.11, 0.14, 0.29]);
    hb.add(sphere(0.034, 12, 8), eye, [side * 0.112, 0.145, 0.325]);
    // cheek plates
    hb.add(rounded(0.08, 0.14, 0.18, 0.03), chitinLight, [side * 0.17, 0.04, 0.2], [0, 0, side * 0.1]);
    // horns
    hb.spike(V(side * 0.15, 0.26, 0.0), V(side * 0.3, 0.4, -0.12), 0.045, bone);
    // mandibles
    hb.spike(V(side * 0.11, 0.0, 0.3), V(side * 0.19, -0.1, 0.46), 0.035, bone);
    hb.spike(V(side * 0.06, -0.02, 0.32), V(side * 0.1, -0.12, 0.43), 0.028, bone);
  }
  // lower jaw
  hb.add(rounded(0.18, 0.08, 0.2, 0.03), chitinDark, [0, -0.06, 0.28], [0.2, 0, 0]);
  hb.build(head);

  function makeArm(name, side, shoulderPos, scale) {
    const arm = new THREE.Group();
    arm.name = name;
    arm.position.copy(shoulderPos);
    root.add(arm);
    const ab = new Builder();
    const s = side;
    const k = scale;
    // shoulder ball
    ab.add(sphere(0.16 * k, 14, 9), flesh, [0, 0, 0]);
    // upper arm
    const elbow = V(s * 0.2 * k, -0.4 * k, 0.28 * k);
    ab.limb(V(0, 0, 0), elbow, 0.13 * k, 0.1 * k, chitin, 12);
    limbBand(ab, V(0, 0, 0), elbow, 0.2, 0.34, 0.145 * k, 0.125 * k, chitinLight, 8);
    limbBand(ab, V(0, 0, 0), elbow, 0.5, 0.64, 0.135 * k, 0.115 * k, chitinDark, 8);
    limbBand(ab, V(0, 0, 0), elbow, 0.78, 0.9, 0.125 * k, 0.105 * k, chitinLight, 8);
    ab.add(sphere(0.105 * k, 12, 8), flesh, elbow.toArray());
    // forearm
    const wrist = V(s * 0.12 * k, -0.63 * k, 0.5 * k);
    ab.limb(elbow, wrist, 0.1 * k, 0.08 * k, chitinLight, 12);
    limbBand(ab, elbow, wrist, 0.18, 0.32, 0.115 * k, 0.1 * k, chitinDark, 8);
    limbBand(ab, elbow, wrist, 0.5, 0.64, 0.105 * k, 0.09 * k, chitin, 8);
    limbBand(ab, elbow, wrist, 0.78, 0.9, 0.095 * k, 0.085 * k, chitinDark, 8);
    ab.add(sphere(0.085 * k, 12, 8), flesh, wrist.toArray());
    // hand
    ab.add(sphere(1, 14, 9), chitin, [s * 0.12 * k, -0.69 * k, 0.55 * k], [0, 0, 0], [0.1 * k, 0.08 * k, 0.12 * k]);
    // claws
    ab.spike(V(s * 0.18 * k, -0.72 * k, 0.6 * k), V(s * 0.24 * k, -0.93 * k, 0.79 * k), 0.042 * k, bone);
    ab.spike(V(s * 0.1 * k, -0.72 * k, 0.62 * k), V(s * 0.1 * k, -0.96 * k, 0.82 * k), 0.046 * k, bone);
    ab.spike(V(s * 0.05 * k, -0.7 * k, 0.58 * k), V(s * 0.0 * k, -0.9 * k, 0.72 * k), 0.036 * k, bone);
    ab.spike(V(s * 0.05 * k, -0.64 * k, 0.52 * k), V(s * -0.02 * k, -0.82 * k, 0.62 * k), 0.032 * k, bone);
    // armor plate and elbow spike
    ab.add(rounded(0.22 * k, 0.3 * k, 0.22 * k, 0.06 * k), chitinLight, [s * 0.08 * k, -0.2 * k, 0.13 * k], [0.3, 0, s * 0.2]);
    ab.spike(V(s * 0.24 * k, -0.44 * k, 0.3 * k), V(s * 0.38 * k, -0.56 * k, 0.36 * k), 0.05 * k, bone);
    ab.build(arm);
    return arm;
  }

  makeArm('armL', -1, V(-0.5, 1.48, 0.05), 1);
  makeArm('armR', 1, V(0.5, 1.48, 0.05), 1);
  makeArm('armLowL', -1, V(-0.3, 1.15, 0.28), 0.72);
  makeArm('armLowR', 1, V(0.3, 1.15, 0.28), 0.72);

  function makeLeg(name, side) {
    const leg = new THREE.Group();
    leg.name = name;
    leg.position.set(side * 0.28, 1.0, 0.0);
    root.add(leg);
    const lb = new Builder();
    const s = side;
    lb.add(sphere(0.17, 14, 9), flesh, [0, 0, 0]);
    const knee = V(s * 0.04, -0.45, 0.15);
    lb.limb(V(0, 0, 0), knee, 0.17, 0.13, chitin, 12);
    limbBand(lb, V(0, 0, 0), knee, 0.2, 0.34, 0.185, 0.16, chitinLight, 8);
    limbBand(lb, V(0, 0, 0), knee, 0.52, 0.66, 0.17, 0.145, chitinDark, 8);
    lb.add(sphere(0.115, 12, 8), flesh, knee.toArray());
    const ankle = V(s * 0.03, -0.8, -0.05);
    lb.limb(knee, ankle, 0.115, 0.085, chitinLight, 12);
    limbBand(lb, knee, ankle, 0.2, 0.34, 0.13, 0.11, chitinDark, 8);
    limbBand(lb, knee, ankle, 0.55, 0.7, 0.115, 0.095, chitin, 8);
    lb.add(sphere(0.09, 12, 8), flesh, ankle.toArray());
    const toe = V(s * 0.03, -0.95, 0.25);
    lb.limb(ankle, toe, 0.09, 0.065, chitin, 12);
    // thigh plate
    lb.add(rounded(0.22, 0.36, 0.24, 0.07), chitinLight, [s * 0.02, -0.22, 0.08], [0.25, 0, 0]);
    // knee spike
    lb.spike(V(s * 0.04, -0.45, 0.15), V(s * 0.08, -0.5, 0.34), 0.055, bone);
    // toe claws
    lb.spike(V(s * 0.03, -0.95, 0.25), V(s * 0.03, -1.0, 0.46), 0.05, bone);
    lb.spike(V(s * 0.1, -0.95, 0.22), V(s * 0.13, -1.0, 0.4), 0.04, bone);
    lb.spike(V(s * -0.04, -0.95, 0.22), V(s * -0.07, -1.0, 0.4), 0.04, bone);
    lb.build(leg);
    return leg;
  }

  makeLeg('legL', -1);
  makeLeg('legR', 1);

  // tail
  const tail = new THREE.Group();
  tail.name = 'tail';
  tail.position.set(0, 0.95, -0.25);
  root.add(tail);
  const tb = new Builder();
  const pts = [
    V(0, 0, 0),
    V(0, -0.12, -0.32),
    V(0, -0.3, -0.58),
    V(0, -0.5, -0.72),
    V(0, -0.65, -0.86),
    V(0, -0.75, -0.95)
  ];
  const radii = [0.11, 0.095, 0.08, 0.065, 0.05, 0.035];
  for (let i = 0; i < pts.length - 1; i++) {
    tb.limb(pts[i], pts[i + 1], radii[i], radii[i + 1], chitin, 10);
    tb.add(sphere(radii[i] * 0.95, 12, 8), flesh, pts[i].toArray());
  }
  tb.add(sphere(radii[radii.length - 1], 12, 8), chitin, pts[pts.length - 1].toArray());
  tb.spike(pts[pts.length - 1], V(0, -0.85, -1.15), 0.035, bone);
  for (let i = 1; i < pts.length - 1; i++) {
    tb.spike(pts[i], V(0, pts[i].y + 0.12, pts[i].z - 0.08), 0.035, bone);
  }
  tb.build(tail);

  root.userData = { type: 'xenos', forward: '+Z', height: 1.9 };
  return root;
}

function buildMarine() {
  const root = new THREE.Group();
  root.name = 'Marine';

  const metalMaps = makeMetalMaps();
  const armorMaps = makeArmorMaps();
  const organicMaps = makeOrganicMaps();
  const armor = applyDetail(std('#7e868e', 0.5, 0.7), armorMaps, 0.35);
  const armorMid = applyDetail(std('#6a727a', 0.48, 0.74), armorMaps, 0.35);
  const armorDark = applyDetail(std('#525a62', 0.45, 0.78), armorMaps, 0.35);
  const armorLight = applyDetail(std('#9aa2aa', 0.55, 0.64), armorMaps, 0.3);
  const trim = applyDetail(std('#b08a4a', 0.78, 0.56), metalMaps, 1.0);
  const trimDark = applyDetail(std('#6a5632', 0.7, 0.66), metalMaps, 1.0);
  const leather = applyDetail(std('#4a3524', 0.0, 0.92), organicMaps, 0.9);
  const rubber = applyDetail(std('#0e0f11', 0.0, 0.94), organicMaps, 0.85);
  const lens = std('#0b0b0b', 0.35, 0.12, { emissive: '#3a0a06', emissiveIntensity: 0.25 });
  const wax = applyDetail(std('#7a1414', 0.0, 0.68), organicMaps, 0.8);
  const purityTex = makePurityTexture();
  const purityMat = new THREE.MeshStandardMaterial({
    map: purityTex,
    roughness: 0.92,
    metalness: 0.0,
    roughnessMap: organicMaps.orm,
    metalnessMap: organicMaps.orm,
    aoMap: organicMaps.orm,
    aoMapIntensity: 0.85,
    normalMap: organicMaps.normal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    side: THREE.DoubleSide
  });

  function addRivet(b, x, y, z, mat = trim, r = 0.012) {
    b.add(sphere(r, 8, 6), mat, [x, y, z]);
  }
  function addSkull(b, x, y, z, s, mat, eyeMat, rot = [0, 0, 0]) {
    b.add(sphere(0.075 * s, 12, 8), mat, [x, y, z], rot);
    b.add(rounded(0.09 * s, 0.07 * s, 0.06 * s, 0.02 * s), mat, [x, y - 0.06 * s, z], rot);
    for (const side of [-1, 1]) {
      b.add(sphere(0.018 * s, 8, 6), eyeMat, [x + side * 0.028 * s, y + 0.015 * s, z - 0.065 * s], rot);
      b.add(rounded(0.02 * s, 0.03 * s, 0.02 * s, 0.006 * s), mat, [x + side * 0.03 * s, y - 0.04 * s, z - 0.03 * s], rot);
    }
    for (const dx of [-0.03, -0.01, 0.01, 0.03]) {
      b.add(rounded(0.012 * s, 0.025 * s, 0.012 * s, 0.004 * s), mat, [x + dx * s, y - 0.09 * s, z - 0.03 * s], rot);
    }
  }
  function addWing(b, side, x, y, z, s, mat) {
    const rows = [
      { count: 5, len: 0.16, y: 0.0, z: 0.0, tilt: 0.2, spread: 0.06 },
      { count: 4, len: 0.14, y: -0.05, z: -0.012, tilt: 0.32, spread: 0.055 },
      { count: 3, len: 0.12, y: -0.095, z: -0.024, tilt: 0.44, spread: 0.05 }
    ];
    for (const row of rows) {
      for (let i = 0; i < row.count; i++) {
        const t = i / (row.count - 1);
        const px = x + side * (0.07 + t * 0.14) * s;
        const py = y + row.y * s - t * 0.02 * s;
        const rz = side * (row.tilt + t * 0.28);
        b.add(rounded(row.len * s, 0.06 * s, 0.04 * s, 0.02 * s), mat, [px, py, z + row.z * s], [0, 0, rz]);
      }
    }
  }
  function addHose(b, side, mat) {
    const p0 = V(side * 0.13, 0.09, -0.2);
    const p1 = V(side * 0.14, 0.02, -0.26);
    const p2 = V(side * 0.05, 0.03, -0.27);
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const a = p0.clone().lerp(p1, t);
      const b2 = p1.clone().lerp(p2, t);
      pts.push(a.lerp(b2, t));
    }
    for (let i = 0; i < 12; i++) {
      const r = i % 2 === 0 ? 0.026 : 0.02;
      b.limb(pts[i], pts[i + 1], r, r, mat, 8);
    }
  }
  function addPuritySeal(b, x, y, z, rot = [0, 0, 0], s = 1) {
    b.add(rounded(0.11 * s, 0.18 * s, 0.012, 0.004), purityMat, [x, y, z], rot);
    b.add(cyl(0.03 * s, 0.03 * s, 0.02, 12), wax, [x, y + 0.08 * s, z - 0.01], [Math.PI / 2, 0, 0]);
    b.add(sphere(0.012 * s, 8, 6), trim, [x, y + 0.08 * s, z - 0.02]);
  }

  const body = new THREE.Group();
  body.name = 'body';
  root.add(body);

  const torso = new THREE.Group();
  torso.name = 'torso';
  torso.position.set(0, 1.14, 0);
  body.add(torso);

  // Pelvis / belt / pouches / groin plate
  const pb = new Builder();
  pb.add(rounded(0.44, 0.24, 0.34, 0.06), armorDark, [0, 1.1, 0]);
  pb.add(rounded(0.5, 0.08, 0.36, 0.02), leather, [0, 1.12, 0]);
  pb.add(rounded(0.12, 0.1, 0.06, 0.02), trim, [0, 1.12, -0.18]);
  pb.add(rounded(0.08, 0.06, 0.02, 0.01), armorDark, [0, 1.12, -0.21]);
  for (const side of [-1, 1]) {
    pb.add(rounded(0.12, 0.14, 0.08, 0.03), leather, [side * 0.2, 1.06, -0.15], [0, 0, side * 0.1]);
    pb.add(rounded(0.03, 0.03, 0.03, 0.01), trim, [side * 0.2, 1.09, -0.2]);
    pb.add(rounded(0.1, 0.12, 0.07, 0.03), leather, [side * 0.12, 1.06, -0.17], [0, 0, side * 0.06]);
    pb.add(rounded(0.025, 0.025, 0.025, 0.01), trim, [side * 0.12, 1.09, -0.22]);
    pb.add(rounded(0.14, 0.22, 0.18, 0.05), armorMid, [side * 0.27, 1.02, 0], [0, 0, side * 0.1]);
    pb.add(rounded(0.02, 0.2, 0.02, 0.01), trim, [side * 0.34, 1.02, -0.08]);
  }
  pb.add(rounded(0.18, 0.24, 0.12, 0.06), armorDark, [0, 0.94, -0.14], [0.1, 0, 0]);
  pb.add(rounded(0.02, 0.2, 0.02, 0.01), trim, [0, 0.94, -0.21]);
  addSkull(pb, 0, 0.96, -0.21, 0.35, trim, armorDark);
  pb.add(rounded(0.2, 0.025, 0.03, 0.01), trim, [0, 1.06, -0.18]);
  pb.build(body);

  // Torso / chest armor / aquila / purity seal / gorget
  const tb = new Builder();
  tb.add(rounded(0.56, 0.5, 0.42, 0.08), armor, [0, 0.36, 0]);
  tb.add(rounded(0.52, 0.34, 0.18, 0.06), armorLight, [0, 0.46, -0.2]);
  tb.add(rounded(0.42, 0.22, 0.34, 0.06), armorMid, [0, 0.18, -0.02]);
  tb.add(rounded(0.38, 0.16, 0.28, 0.06), armorDark, [0, 0.14, 0]);
  tb.add(rounded(0.38, 0.12, 0.3, 0.05), armorMid, [0, 0.72, 0]);
  tb.add(rounded(0.4, 0.025, 0.32, 0.01), trim, [0, 0.78, 0]);
  tb.add(rounded(0.52, 0.38, 0.12, 0.05), armorMid, [0, 0.44, 0.2]);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      tb.add(rounded(0.03, 0.02, 0.06, 0.01), armorDark, [side * 0.23, 0.4 + i * 0.03, -0.3]);
    }
    tb.add(rounded(0.04, 0.3, 0.04, 0.01), trim, [side * 0.27, 0.42, -0.2]);
  }
  for (let i = 0; i < 3; i++) {
    tb.add(rounded(0.34, 0.05, 0.14, 0.02), armorMid, [0, 0.12 + i * 0.06, -0.2]);
  }
  for (const side of [-1, 1]) {
    tb.add(cyl(0.02, 0.02, 0.2, 8), rubber, [side * 0.16, 0.18, -0.22]);
  }
  addSkull(tb, 0, 0.5, -0.32, 0.9, trim, armorDark);
  for (const side of [-1, 1]) {
    tb.add(rounded(0.22, 0.12, 0.03, 0.04), trim, [side * 0.15, 0.46, -0.33], [0, 0, side * 0.18]);
  }
  addWing(tb, -1, 0, 0.5, -0.32, 0.9, trim);
  addWing(tb, 1, 0, 0.5, -0.32, 0.9, trim);
  addPuritySeal(tb, 0.18, 0.34, -0.33, [0, 0, 0.1], 1);
  for (const side of [-1, 1]) {
    addRivet(tb, side * 0.21, 0.62, -0.31, trim, 0.012);
    addRivet(tb, side * 0.21, 0.3, -0.31, trim, 0.012);
    addRivet(tb, side * 0.25, 0.5, -0.22, trim, 0.012);
  }
  tb.add(cyl(0.09, 0.1, 0.12, 12), rubber, [0, 0.7, 0]);
  tb.build(torso);

  // Head / Mark VII helmet with skull, cheek hoses, vertical grille
  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 0.78, 0);
  head.scale.set(1.12, 1.12, 1.12);
  torso.add(head);

  const hb = new Builder();
  hb.add(rounded(0.3, 0.26, 0.34, 0.12), armor, [0, 0.18, 0]);
  hb.add(rounded(0.04, 0.06, 0.3, 0.02), armorMid, [0, 0.31, 0]);
  hb.add(rounded(0.22, 0.24, 0.12, 0.08), armorLight, [0, 0.1, -0.15]);
  hb.add(rounded(0.05, 0.14, 0.05, 0.02), armorMid, [0, 0.14, -0.22]);
  hb.add(rounded(0.06, 0.05, 0.28, 0.02), armorLight, [0, 0.31, 0]);
  hb.add(rounded(0.08, 0.025, 0.3, 0.01), trim, [0, 0.32, 0]);
  for (const side of [-1, 1]) {
    hb.add(rounded(0.13, 0.05, 0.14, 0.025), armorMid, [side * 0.07, 0.23, -0.17], [0, 0, side * 0.18]);
    hb.add(rounded(0.09, 0.03, 0.025, 0.01), lens, [side * 0.07, 0.17, -0.23], [0, 0, side * 0.12]);
    hb.add(rounded(0.08, 0.12, 0.08, 0.03), armorDark, [side * 0.12, 0.1, -0.18]);
    hb.add(cyl(0.05, 0.05, 0.08, 12), armorDark, [side * 0.17, 0.14, 0], [0, 0, Math.PI / 2]);
    hb.add(cyl(0.035, 0.035, 0.02, 12), armorMid, [side * 0.21, 0.14, 0], [0, 0, Math.PI / 2]);
  }
  hb.add(rounded(0.11, 0.13, 0.06, 0.03), armorDark, [0, 0.06, -0.22]);
  for (const x of [-0.035, 0, 0.035]) {
    hb.add(rounded(0.012, 0.11, 0.02, 0.006), armorMid, [x, 0.06, -0.26]);
  }
  addHose(hb, -1, rubber);
  addHose(hb, 1, rubber);
  addSkull(hb, 0, 0.29, -0.18, 0.55, trim, armorDark);
  for (const x of [-0.03, -0.015, 0, 0.015, 0.03]) {
    hb.add(rounded(0.012, 0.05, 0.012, 0.004), trim, [x, 0.35, -0.18]);
  }
  hb.add(cyl(0.008, 0.008, 0.18, 6), armorMid, [0.17, 0.3, 0]);
  hb.add(sphere(0.012, 8, 6), trim, [0.17, 0.4, 0]);
  for (const side of [-1, 1]) {
    addRivet(hb, side * 0.13, 0.28, -0.12, trim, 0.01);
    addRivet(hb, side * 0.13, 0.04, -0.12, trim, 0.01);
  }
  hb.build(head);

  // Backpack / power pack
  const backpack = new THREE.Group();
  backpack.name = 'backpack';
  backpack.position.set(0, 0.45, 0.24);
  torso.add(backpack);

  const bb = new Builder();
  bb.add(rounded(0.46, 0.42, 0.28, 0.08), armor, [0, 0, 0]);
  bb.add(rounded(0.34, 0.08, 0.18, 0.03), armorDark, [0, 0.22, 0]);
  bb.add(rounded(0.36, 0.02, 0.2, 0.01), trim, [0, 0.26, 0]);
  for (const x of [-0.12, -0.04, 0.04, 0.12]) {
    bb.add(rounded(0.02, 0.06, 0.02, 0.006), armorMid, [x, 0.22, 0.1]);
  }
  for (const x of [-0.14, 0.14]) {
    bb.add(cyl(0.06, 0.07, 0.18, 12), armorMid, [x, 0.3, 0.05]);
    bb.add(cyl(0.072, 0.072, 0.02, 12), trim, [x, 0.36, 0.05]);
    bb.add(cyl(0.07, 0.075, 0.04, 12), trimDark, [x, 0.4, 0.05]);
    bb.add(cyl(0.05, 0.06, 0.08, 12), rubber, [x, 0.46, 0.05]);
  }
  bb.add(cyl(0.08, 0.08, 0.1, 12), armorLight, [0, 0.05, 0.16], [Math.PI / 2, 0, 0]);
  bb.add(cyl(0.09, 0.09, 0.02, 12), trim, [0, 0.05, 0.21], [Math.PI / 2, 0, 0]);
  for (const side of [-1, 1]) {
    bb.add(cyl(0.018, 0.018, 0.3, 8), rubber, [side * 0.2, 0.1, 0.1]);
    bb.add(cyl(0.022, 0.022, 0.03, 8), trim, [side * 0.2, 0.2, 0.1]);
    for (let i = 0; i < 3; i++) {
      bb.add(rounded(0.03, 0.02, 0.06, 0.01), armorDark, [side * 0.23, 0.1 + i * 0.04, 0.02]);
    }
    bb.add(rounded(0.03, 0.02, 0.08, 0.01), trim, [side * 0.23, 0.22, 0.02]);
  }
  addSkull(bb, 0, 0.1, 0.22, 0.5, trim, armorDark);
  addWing(bb, -1, 0, 0.1, 0.22, 0.5, trim);
  addWing(bb, 1, 0, 0.1, 0.22, 0.5, trim);
  addPuritySeal(bb, 0.18, 0.0, 0.16, [0, 0, 0.1], 0.8);
  addPuritySeal(bb, -0.18, 0.0, 0.16, [0, 0, -0.1], 0.8);
  for (const side of [-1, 1]) {
    addRivet(bb, side * 0.18, 0.18, 0.14, trim, 0.012);
    addRivet(bb, side * 0.18, -0.1, 0.14, trim, 0.012);
    addRivet(bb, side * 0.18, 0.04, 0.14, trim, 0.012);
  }
  bb.build(backpack);

  // Arms: asymmetric pose holding the bolter across the chest
  function makeArm(name, side) {
    const arm = new THREE.Group();
    arm.name = name;
    arm.position.set(side * 0.46, 0.45, 0);
    torso.add(arm);

    const ab = new Builder();
    const elbow = V(-side * 0.08, -0.32, -0.12);
    const wrist = side < 0 ? V(0.70, -0.45, -0.55) : V(-0.34, -0.55, -0.36);

    // Shoulder joint under the pauldron
    ab.add(sphere(0.13, 12, 8), armorDark, [0, 0, 0]);
    // Layered angular pauldron: shell, raised top plate, gold rims, emblem
    ab.add(rounded(0.38, 0.34, 0.38, 0.06), armor, [side * 0.04, 0.02, 0]);
    ab.add(rounded(0.34, 0.1, 0.34, 0.03), armorLight, [side * 0.04, 0.18, 0]);
    ab.add(rounded(0.32, 0.02, 0.32, 0.01), trim, [side * 0.04, 0.23, 0]);
    ab.add(rounded(0.32, 0.02, 0.02, 0.01), trim, [side * 0.04, 0.23, -0.16]);
    ab.add(torus(0.18, 0.018, 8, 24), trim, [side * 0.04, -0.14, 0], [Math.PI / 2, 0, 0]);
    if (side < 0) {
      ab.add(rounded(0.28, 0.16, 0.04, 0.02), armor, [side * 0.09, 0.06, -0.17]);
      addSkull(ab, side * 0.09, 0.06, -0.2, 0.4, trim, armorDark);
      addWing(ab, -1, side * 0.09, 0.06, -0.2, 0.4, trim);
      addWing(ab, 1, side * 0.09, 0.06, -0.2, 0.4, trim);
    } else {
      addPuritySeal(ab, side * 0.12, 0.02, -0.2, [0, 0, side * 0.1], 0.75);
    }
    for (const dx of [-0.1, -0.05, 0, 0.05, 0.1]) {
      addRivet(ab, side * 0.04 + dx, -0.14, -0.19, trim, 0.012);
    }

    // Upper arm / forearm
    ab.limb(V(0, 0, 0), elbow, 0.14, 0.12, armorDark, 10);
    limbBand(ab, V(0, 0, 0), elbow, 0.22, 0.36, 0.145, 0.135, armorMid, 10);
    limbBand(ab, V(0, 0, 0), elbow, 0.55, 0.68, 0.135, 0.125, armorLight, 10);
    ab.add(sphere(0.14, 16, 12), armor, [elbow.x * 0.5, elbow.y * 0.5, elbow.z * 0.5], [0.3, 0, side * 0.1], [0.9, 1.1, 0.9]);
    ab.limb(elbow, wrist, 0.12, 0.105, armorDark, 10);
    limbBand(ab, elbow, wrist, 0.2, 0.34, 0.125, 0.115, armorMid, 10);
    limbBand(ab, elbow, wrist, 0.62, 0.78, 0.115, 0.105, armorLight, 10);
    ab.add(sphere(0.12, 16, 12), armor, [elbow.x * 0.5 + wrist.x * 0.5, elbow.y * 0.5 + wrist.y * 0.5, elbow.z * 0.5 + wrist.z * 0.5], [0.4, 0, side * 0.1], [0.9, 1.1, 0.9]);
    ab.add(sphere(0.11, 12, 8), armorLight, elbow.toArray());
    ab.add(rounded(0.15, 0.12, 0.15, 0.04), armorDark, wrist.toArray());

    // Hand / fingers
    ab.add(rounded(0.09, 0.07, 0.11, 0.03), rubber, [wrist.x, wrist.y, wrist.z]);
    ab.add(rounded(0.09, 0.04, 0.09, 0.02), armor, [wrist.x, wrist.y + 0.04, wrist.z]);
    for (let i = -1; i <= 1; i++) {
      ab.add(rounded(0.022, 0.09, 0.03, 0.01), rubber, [wrist.x + i * 0.028, wrist.y - 0.07, wrist.z - 0.02], [0.3, 0, 0]);
    }
    ab.add(rounded(0.022, 0.07, 0.03, 0.01), rubber, [wrist.x - side * 0.055, wrist.y - 0.02, wrist.z - 0.02], [0, 0, side * 0.4]);

    for (const dx of [-0.05, 0.05]) {
      addRivet(ab, elbow.x * 0.5 + wrist.x * 0.5 + dx, elbow.y * 0.5 + wrist.y * 0.5, elbow.z * 0.5 + wrist.z * 0.5 - 0.09, trim, 0.01);
    }
    ab.build(arm);
  }
  makeArm('armL', -1);
  makeArm('armR', 1);

  // Legs / rounded thigh, knee, shin, boot
  function makeLeg(name, side) {
    const leg = new THREE.Group();
    leg.name = name;
    leg.position.set(side * 0.24, 1.14, 0);
    leg.scale.set(1, 1.14, 1);
    body.add(leg);

    const lb = new Builder();
    const knee = V(side * 0.02, -0.45, -0.05);
    const ankle = V(side * 0.02, -0.85, 0);

    lb.limb(V(0, 0, 0), knee, 0.16, 0.14, armorDark, 10);
    lb.limb(knee, ankle, 0.14, 0.12, armorDark, 10);
    limbBand(lb, V(0, 0, 0), knee, 0.2, 0.35, 0.17, 0.155, armorMid, 10);
    limbBand(lb, V(0, 0, 0), knee, 0.55, 0.7, 0.155, 0.14, armorMid, 10);
    limbBand(lb, knee, ankle, 0.2, 0.35, 0.145, 0.13, armorMid, 10);
    limbBand(lb, knee, ankle, 0.58, 0.72, 0.13, 0.115, armorMid, 10);

    // Thigh plate
    lb.add(rounded(0.34, 0.38, 0.34, 0.08), armor, [side * 0.02, -0.22, 0.06], [0.1, 0, 0]);
    lb.add(rounded(0.28, 0.32, 0.14, 0.06), armorLight, [side * 0.02, -0.22, -0.14], [0.1, 0, 0]);
    lb.add(rounded(0.24, 0.025, 0.03, 0.01), trim, [side * 0.02, -0.4, -0.21]);
    for (const dx of [-0.12, 0.12]) {
      lb.add(rounded(0.02, 0.3, 0.02, 0.01), trim, [side * 0.02 + dx, -0.22, -0.21]);
    }
    // Angular knee pad with gold rim
    lb.add(rounded(0.24, 0.2, 0.14, 0.07), armorLight, [side * 0.02, -0.45, -0.16]);
    lb.add(rounded(0.22, 0.02, 0.02, 0.01), trim, [side * 0.02, -0.55, -0.23]);
    for (const dx of [-0.12, 0.12]) {
      lb.add(rounded(0.02, 0.18, 0.02, 0.01), trim, [side * 0.02 + dx, -0.45, -0.23]);
    }
    // Shin guard
    lb.add(rounded(0.28, 0.42, 0.28, 0.06), armor, [side * 0.02, -0.65, 0.06]);
    lb.add(rounded(0.2, 0.34, 0.12, 0.05), armorLight, [side * 0.02, -0.65, -0.14]);
    lb.add(rounded(0.02, 0.3, 0.02, 0.01), trim, [side * 0.14, -0.65, -0.1]);
    for (const dx of [-0.1, 0.1]) {
      lb.add(rounded(0.02, 0.3, 0.02, 0.01), trim, [side * 0.02 + dx, -0.65, -0.2]);
    }
    // Ankle guard / boot / sole / toe cap / heel
    lb.add(rounded(0.2, 0.1, 0.22, 0.04), armorDark, [side * 0.02, -0.84, -0.02]);
    lb.add(rounded(0.26, 0.16, 0.42, 0.06), armorDark, [side * 0.02, -0.92, -0.1]);
    lb.add(rounded(0.28, 0.05, 0.44, 0.02), rubber, [side * 0.02, -0.975, -0.1]);
    lb.add(rounded(0.24, 0.12, 0.18, 0.05), armorLight, [side * 0.02, -0.9, -0.3]);
    lb.add(rounded(0.22, 0.12, 0.14, 0.04), armorDark, [side * 0.02, -0.9, 0.08]);
    lb.add(rounded(0.26, 0.025, 0.03, 0.01), trim, [side * 0.02, -0.95, -0.3]);
    lb.add(rounded(0.24, 0.02, 0.02, 0.01), trim, [side * 0.02, -0.84, -0.39]);
    lb.add(rounded(0.24, 0.02, 0.02, 0.01), trim, [side * 0.02, -0.95, 0.15]);
    addPuritySeal(lb, side * 0.17, -0.3, -0.13, [0, 0, side * 0.1], 0.7);
    for (const dx of [-0.08, 0.08]) {
      addRivet(lb, side * 0.02 + dx, -0.22, -0.21, trim, 0.012);
      addRivet(lb, side * 0.02 + dx, -0.65, -0.2, trim, 0.012);
    }
    lb.build(leg);
  }
  makeLeg('legL', -1);
  makeLeg('legR', 1);

  // Compact bolter held across the chest
  const bolter = new THREE.Group();
  bolter.name = 'Bolter';
  bolter.position.set(0.18, 0.0, -0.5);
  torso.add(bolter);

  const gunmetal = applyDetail(std('#30343a', 0.72, 0.7), metalMaps, 1.15);
  const darkSteel = applyDetail(std('#16181c', 0.68, 0.78), metalMaps, 1.2);
  const brass = applyDetail(std('#b08a4a', 0.76, 0.66), metalMaps, 1.0);
  const gunLens = std('#1c0e0b', 0.35, 0.14, { emissive: '#4a1008', emissiveIntensity: 0.55 });

  const gb = new Builder();
  gb.add(rounded(0.12, 0.14, 0.42, 0.03), gunmetal, [0, 0, 0]);
  gb.add(rounded(0.09, 0.09, 0.3, 0.03), darkSteel, [0, 0.03, -0.3]);
  gb.add(cyl(0.035, 0.035, 0.4, 12), gunmetal, [0, 0.03, -0.35], [Math.PI / 2, 0, 0]);
  gb.add(cyl(0.045, 0.045, 0.08, 12), darkSteel, [0, 0.03, -0.56], [Math.PI / 2, 0, 0]);
  gb.add(rounded(0.1, 0.12, 0.18, 0.03), gunmetal, [0, -0.01, 0.25]);
  gb.add(rounded(0.08, 0.18, 0.1, 0.02), darkSteel, [0, -0.14, 0.02], [0.2, 0, 0]);
  gb.add(rounded(0.07, 0.14, 0.08, 0.02), rubber, [0, -0.12, 0.14], [0.2, 0, 0]);
  gb.add(cyl(0.03, 0.03, 0.18, 12), gunmetal, [0, 0.12, -0.05], [Math.PI / 2, 0, 0]);
  gb.add(cyl(0.036, 0.036, 0.025, 12), brass, [0, 0.12, -0.15], [Math.PI / 2, 0, 0]);
  gb.add(cyl(0.032, 0.032, 0.012, 12), gunLens, [0, 0.12, -0.17], [Math.PI / 2, 0, 0]);
  gb.add(cyl(0.036, 0.036, 0.025, 12), brass, [0, 0.12, 0.05], [Math.PI / 2, 0, 0]);
  gb.add(cyl(0.03, 0.03, 0.012, 12), gunLens, [0, 0.12, 0.07], [Math.PI / 2, 0, 0]);
  for (const side of [-1, 1]) {
    gb.add(rounded(0.012, 0.012, 0.16, 0.004), brass, [side * 0.05, 0.08, 0.1]);
    gb.add(rounded(0.02, 0.02, 0.02, 0.006), brass, [side * 0.05, 0.08, 0.02]);
  }
  addPuritySeal(gb, 0.07, -0.02, 0.02, [0, 0, 0.08], 0.55);
  gb.build(bolter);

  const muzzle = new THREE.Object3D();
  muzzle.name = 'muzzle';
  muzzle.position.set(0, 0.03, -0.6);
  bolter.add(muzzle);

  root.userData = { type: 'marine', forward: '-Z', height: 2.2 };
  return root;
}

function exportGroup(group) {
  return new Promise((resolve, reject) => {
    group.updateMatrixWorld(true);
    const exporter = new GLTFExporter();
    exporter.parse(
      group,
      (result) => {
        try {
          const bytes = new Uint8Array(result);
          let binary = '';
          const chunk = 0x8000;
          for (let i = 0; i < bytes.length; i += chunk) {
            binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
          }
          resolve(btoa(binary));
        } catch (err) {
          reject(err);
        }
      },
      reject,
      { binary: true, onlyVisible: true, trs: false, maxTextureSize: 1024 }
    );
  });
}

window.__exportBolter = async () => {
  const group = buildBolter();
  return await exportGroup(group);
};

window.__exportXenos = async () => {
  const group = buildXenos();
  return await exportGroup(group);
};

window.__exportMarine = async () => {
  const group = buildMarine();
  return await exportGroup(group);
};

window.__ready = true;
