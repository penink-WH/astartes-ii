import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const ARENA = {
  half: 28,
  wallHalf: 27.5,
  wallHeight: 14,
  ceilingY: 14.2,
  playerSpawn: new THREE.Vector3(0, 0, 22),
  extraction: new THREE.Vector3(0, 0, -25),
  extractionRadius: 2.2,
  gateZ: -27.5,
  gateWidth: 7,
  gateHeight: 9,
  bossSpawn: new THREE.Vector3(0, 0, -20),
  spawnPoints: [
    new THREE.Vector3(-22, 0, -20),
    new THREE.Vector3(22, 0, -20),
    new THREE.Vector3(-22, 0, 12),
    new THREE.Vector3(22, 0, 12),
    new THREE.Vector3(-10, 0, -24),
    new THREE.Vector3(10, 0, -24)
  ]
};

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

function boxGeo(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function cylGeo(rt, rb, h, x, y, z, seg = 16, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function torusGeo(r, tube, x, y, z, radialSeg = 8, tubularSeg = 24, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.TorusGeometry(r, tube, radialSeg, tubularSeg);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function mergeOrNull(geos) {
  if (!geos.length) return null;
  const allIndexed = geos.every((g) => g.index);
  const allNonIndexed = geos.every((g) => !g.index);
  if (allIndexed || allNonIndexed) return mergeGeometries(geos, false);
  return mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)), false);
}

export function resolveCircle(pos, radius, obstacles) {
  const limit = ARENA.wallHalf - radius;
  pos.x = Math.max(-limit, Math.min(limit, pos.x));
  pos.z = Math.max(-limit, Math.min(limit, pos.z));
  for (const o of obstacles) {
    const dx = pos.x - o.x;
    const dz = pos.z - o.z;
    const minDist = radius + o.radius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq) || 0.0001;
      const push = minDist - dist;
      pos.x += (dx / dist) * push;
      pos.z += (dz / dist) * push;
    }
  }
  pos.x = Math.max(-limit, Math.min(limit, pos.x));
  pos.z = Math.max(-limit, Math.min(limit, pos.z));
}

export function rayCircleDistance(ox, oz, dx, dz, cx, cz, r) {
  const mx = ox - cx;
  const mz = oz - cz;
  const b = mx * dx + mz * dz;
  const c = mx * mx + mz * mz - r * r;
  if (c > 0 && b > 0) return Infinity;
  const disc = b * b - c;
  if (disc < 0) return Infinity;
  const t = -b - Math.sqrt(disc);
  return t > 0 ? t : Infinity;
}

export function createArena(scene, textures) {
  const ownedGeometries = [];
  const ownedMaterials = [];
  const obstacles = [];
  const banners = [];
  const flames = [];
  const brazierLights = [];
  const dust = { points: null, positions: null, base: null, count: 0 };
  const embers = { points: null, positions: null, base: null, count: 0 };
  const rand = mulberry32(0xa57e11);

  function mat(params) {
    const m = new THREE.MeshStandardMaterial(params);
    ownedMaterials.push(m);
    return m;
  }

  const stoneMat = mat({ map: textures.stone, color: 0x9a9aa0, roughness: 0.86, metalness: 0.12 });
  const darkStoneMat = mat({ map: textures.stone, color: 0x4a4c52, roughness: 0.92, metalness: 0.08 });
  const metalMat = mat({ color: 0x4a4d55, roughness: 0.52, metalness: 0.82 });
  const darkMetalMat = mat({ color: 0x1c1e23, roughness: 0.48, metalness: 0.86 });
  const goldMat = mat({ color: 0xb08a48, roughness: 0.36, metalness: 0.9 });
  const floorMat = mat({ map: textures.floor, color: 0xb8bcc4, roughness: 0.78, metalness: 0.48 });
  const wallMat = mat({ map: textures.wall, color: 0x9aa0aa, roughness: 0.88, metalness: 0.12 });
  const crateMat = mat({ map: textures.crate, color: 0xb0a89a, roughness: 0.82, metalness: 0.08 });
  const plaqueMat = mat({ map: textures.plaque, color: 0xffffff, roughness: 0.82, metalness: 0.08 });
  const bannerMat = mat({ map: textures.banner, color: 0xffffff, roughness: 0.9, metalness: 0.0, side: THREE.DoubleSide });
  const flameMat = mat({ color: 0x2a0d00, emissive: 0xff7a20, emissiveIntensity: 3.2, roughness: 0.6, metalness: 0.0 });
  const greenGlowMat = mat({ color: 0x06140b, emissive: 0x54ff8a, emissiveIntensity: 1.6, roughness: 0.4, metalness: 0.2 });

  function addMerged(geos, material, { castShadow = false, receiveShadow = true } = {}) {
    const merged = mergeOrNull(geos);
    if (!merged) return null;
    ownedGeometries.push(merged);
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    scene.add(mesh);
    return mesh;
  }

  function addPlaque(w, h, x, y, z, ry = 0) {
    const g = new THREE.BoxGeometry(w, h, 0.14);
    ownedGeometries.push(g);
    const mesh = new THREE.Mesh(g, [stoneMat, stoneMat, stoneMat, stoneMat, plaqueMat, stoneMat]);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }

  // ---------------------------------------------------------------------------
  // Floor, walls, ceiling
  // ---------------------------------------------------------------------------
  const floorGeo = new THREE.PlaneGeometry(56, 56);
  floorGeo.rotateX(-Math.PI / 2);
  ownedGeometries.push(floorGeo);
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.receiveShadow = true;
  scene.add(floor);

  const ceilingGeo = new THREE.PlaneGeometry(56, 56);
  ceilingGeo.rotateX(Math.PI / 2);
  ceilingGeo.translate(0, ARENA.ceilingY, 0);
  ownedGeometries.push(ceilingGeo);
  const ceiling = new THREE.Mesh(ceilingGeo, darkStoneMat);
  scene.add(ceiling);

  const wallGeos = [];
  // North wall split around the gate opening.
  wallGeos.push(boxGeo(24.5, 14, 1, -15.75, 7, -27.5));
  wallGeos.push(boxGeo(24.5, 14, 1, 15.75, 7, -27.5));
  wallGeos.push(boxGeo(7, 5, 1, 0, 11.5, -27.5));
  // South, east and west walls.
  wallGeos.push(boxGeo(56, 14, 1, 0, 7, 27.5));
  wallGeos.push(boxGeo(1, 14, 56, 27.5, 7, 0));
  wallGeos.push(boxGeo(1, 14, 56, -27.5, 7, 0));
  addMerged(wallGeos, wallMat, { receiveShadow: true });

  // Wall pilasters / buttresses.
  const pilasterGeos = [];
  for (const x of [-21, -14, -7, 7, 14, 21]) {
    for (const z of [-26.9, 26.9]) {
      pilasterGeos.push(boxGeo(1.5, 14, 1.5, x, 7, z));
      pilasterGeos.push(boxGeo(2.1, 0.8, 2.1, x, 0.4, z));
      pilasterGeos.push(boxGeo(2.1, 0.8, 2.1, x, 13.4, z));
    }
  }
  for (const z of [-21, -14, -7, 7, 14, 21]) {
    for (const x of [-26.9, 26.9]) {
      pilasterGeos.push(boxGeo(1.5, 14, 1.5, x, 7, z));
      pilasterGeos.push(boxGeo(2.1, 0.8, 2.1, x, 0.4, z));
      pilasterGeos.push(boxGeo(2.1, 0.8, 2.1, x, 13.4, z));
    }
  }
  addMerged(pilasterGeos, stoneMat, { castShadow: true, receiveShadow: true });

  // Ceiling beams and ribs.
  const beamGeos = [];
  for (const z of [-21, -14, -7, 0, 7, 14, 21]) {
    beamGeos.push(boxGeo(56, 0.7, 0.9, 0, 13.35, z));
  }
  for (const x of [-21, -7, 7, 21]) {
    beamGeos.push(boxGeo(0.9, 0.7, 56, x, 13.35, 0));
  }
  addMerged(beamGeos, darkMetalMat, { receiveShadow: false });

  // ---------------------------------------------------------------------------
  // Gate frame, doors and extraction beacon
  // ---------------------------------------------------------------------------
  const gateFrameGeos = [];
  gateFrameGeos.push(boxGeo(1.6, 10, 1.6, -4.3, 5, -27.0));
  gateFrameGeos.push(boxGeo(1.6, 10, 1.6, 4.3, 5, -27.0));
  gateFrameGeos.push(boxGeo(10.2, 1.4, 1.6, 0, 9.7, -27.0));
  gateFrameGeos.push(boxGeo(1.2, 0.8, 1.2, -4.3, 0.4, -27.0));
  gateFrameGeos.push(boxGeo(1.2, 0.8, 1.2, 4.3, 0.4, -27.0));
  addMerged(gateFrameGeos, stoneMat, { castShadow: true, receiveShadow: true });
  addPlaque(3.2, 3.2, 0, 11.2, -26.86, 0);

  function makeGateDoor(sign) {
    const group = new THREE.Group();
    group.position.set(sign * 1.75, 0, -27.15);
    const panelGeo = new THREE.BoxGeometry(3.5, 9, 0.5);
    ownedGeometries.push(panelGeo);
    const panel = new THREE.Mesh(panelGeo, metalMat);
    panel.position.y = 4.5;
    panel.castShadow = true;
    panel.receiveShadow = true;
    group.add(panel);

    const ribGeos = [];
    for (const y of [1.1, 2.9, 4.5, 6.1, 7.9]) {
      ribGeos.push(boxGeo(3.3, 0.22, 0.12, 0, y, 0.3));
    }
    for (const x of [-1.45, 1.45]) {
      ribGeos.push(boxGeo(0.22, 8.6, 0.12, x, 4.5, 0.3));
    }
    const mergedRibs = mergeOrNull(ribGeos);
    if (mergedRibs) {
      ownedGeometries.push(mergedRibs);
      const ribs = new THREE.Mesh(mergedRibs, darkMetalMat);
      ribs.castShadow = true;
      group.add(ribs);
    }

    const plaqueGeo = new THREE.BoxGeometry(1.9, 1.9, 0.12);
    ownedGeometries.push(plaqueGeo);
    const plaque = new THREE.Mesh(plaqueGeo, [darkMetalMat, darkMetalMat, darkMetalMat, darkMetalMat, plaqueMat, darkMetalMat]);
    plaque.position.set(0, 5.3, 0.34);
    group.add(plaque);
    scene.add(group);
    return group;
  }

  const gateLeft = makeGateDoor(-1);
  const gateRight = makeGateDoor(1);
  let gateProgress = 0;
  let gateTarget = 0;

  const extractionGroup = new THREE.Group();
  extractionGroup.position.copy(ARENA.extraction);
  const ringGeo = new THREE.RingGeometry(1.25, 1.62, 48);
  ringGeo.rotateX(-Math.PI / 2);
  ownedGeometries.push(ringGeo);
  const ring = new THREE.Mesh(ringGeo, greenGlowMat);
  ring.position.y = 0.035;
  extractionGroup.add(ring);

  const innerRingGeo = new THREE.RingGeometry(0.72, 0.86, 40);
  innerRingGeo.rotateX(-Math.PI / 2);
  ownedGeometries.push(innerRingGeo);
  const innerRing = new THREE.Mesh(innerRingGeo, greenGlowMat);
  innerRing.position.y = 0.04;
  extractionGroup.add(innerRing);

  const beaconMat = new THREE.SpriteMaterial({ map: textures.glow, color: 0x64ff9a, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false });
  ownedMaterials.push(beaconMat);
  const beacon = new THREE.Sprite(beaconMat);
  beacon.position.set(0, 0.55, 0);
  beacon.scale.set(2.6, 2.6, 1);
  extractionGroup.add(beacon);
  extractionGroup.visible = false;
  scene.add(extractionGroup);

  const extractionLight = new THREE.PointLight(0x62ff92, 0, 11, 2);
  extractionLight.position.set(0, 1.4, -25);
  scene.add(extractionLight);

  // ---------------------------------------------------------------------------
  // Pillars, altar and crates
  // ---------------------------------------------------------------------------
  const pillarGeos = [];
  for (const x of [-14, 14]) {
    for (const z of [-10, 10]) {
      pillarGeos.push(cylGeo(1.9, 1.9, 12, x, 6, z, 20));
      pillarGeos.push(boxGeo(4.4, 1.0, 4.4, x, 0.5, z));
      pillarGeos.push(boxGeo(4.4, 1.0, 4.4, x, 11.5, z));
      pillarGeos.push(torusGeo(1.96, 0.09, x, 2.2, z, 8, 32));
      pillarGeos.push(torusGeo(1.96, 0.09, x, 9.8, z, 8, 32));
      obstacles.push({ x, z, radius: 1.9, height: 12, type: 'pillar' });
    }
  }
  addMerged(pillarGeos, stoneMat, { castShadow: true, receiveShadow: true });

  // Plaques on the pillars, facing the centre aisle.
  addPlaque(2.2, 2.2, 12.02, 6.2, 10, -Math.PI / 2);
  addPlaque(2.2, 2.2, -12.02, 6.2, 10, Math.PI / 2);
  addPlaque(2.2, 2.2, 12.02, 6.2, -10, -Math.PI / 2);
  addPlaque(2.2, 2.2, -12.02, 6.2, -10, Math.PI / 2);

  const altarGeos = [];
  altarGeos.push(cylGeo(2.5, 2.6, 0.4, 0, 0.2, -5, 28));
  altarGeos.push(cylGeo(2.05, 2.15, 0.4, 0, 0.6, -5, 28));
  altarGeos.push(boxGeo(3.0, 1.2, 2.0, 0, 1.4, -5));
  altarGeos.push(boxGeo(3.5, 0.22, 2.5, 0, 2.1, -5));
  altarGeos.push(boxGeo(0.7, 0.5, 0.7, -1.1, 2.46, -5));
  altarGeos.push(boxGeo(0.7, 0.5, 0.7, 1.1, 2.46, -5));
  addMerged(altarGeos, stoneMat, { castShadow: true, receiveShadow: true });
  obstacles.push({ x: 0, z: -5, radius: 2.0, height: 3.2, type: 'altar' });
  addPlaque(2.2, 2.2, 0, 1.55, -3.92, 0);

  // Candles on the altar.
  const candleGeos = [];
  for (const [cx, cz] of [[-1.1, -5], [1.1, -5], [-1.1, -4.2], [1.1, -4.2], [0, -5.8]]) {
    candleGeos.push(cylGeo(0.09, 0.11, 0.55, cx, 2.75, cz, 8));
  }
  addMerged(candleGeos, mat({ color: 0xd8c9a8, roughness: 0.8, metalness: 0.0 }), { receiveShadow: true });
  const candleFlameMat = mat({ color: 0x2a1500, emissive: 0xffb347, emissiveIntensity: 2.6, roughness: 0.6, metalness: 0.0 });
  for (const [cx, cz] of [[-1.1, -5], [1.1, -5], [-1.1, -4.2], [1.1, -4.2], [0, -5.8]]) {
    const fg = new THREE.ConeGeometry(0.07, 0.22, 6);
    ownedGeometries.push(fg);
    const flame = new THREE.Mesh(fg, candleFlameMat);
    flame.position.set(cx, 3.12, cz);
    scene.add(flame);
    flames.push({ mesh: flame, baseY: 3.12, phase: rand() * 6.28, scale: 0.7 });
  }

  // Crate stacks.
  const crateGeos = [];
  for (const [x, z] of [[-8, 4], [8, 4], [-8, -14], [8, -14]]) {
    crateGeos.push(boxGeo(2.4, 2.0, 2.4, x, 1.0, z));
    crateGeos.push(boxGeo(1.6, 1.2, 1.6, x + 0.15, 2.6, z - 0.1, 0, 0.18, 0));
    crateGeos.push(boxGeo(2.6, 0.12, 2.6, x, 0.06, z));
    obstacles.push({ x, z, radius: 1.3, height: 3.2, type: 'crate' });
  }
  addMerged(crateGeos, crateMat, { castShadow: true, receiveShadow: true });

  // ---------------------------------------------------------------------------
  // Braziers
  // ---------------------------------------------------------------------------
  const brazierPositions = [[-11, 0], [11, 0], [-11, -18], [11, -18]];
  const brazierGeos = [];
  for (const [x, z] of brazierPositions) {
    brazierGeos.push(cylGeo(0.22, 0.32, 1.0, x, 0.5, z, 10));
    brazierGeos.push(cylGeo(0.62, 0.42, 0.42, x, 1.18, z, 12));
    brazierGeos.push(torusGeo(0.58, 0.07, x, 1.38, z, 8, 24));
    obstacles.push({ x, z, radius: 0.72, height: 1.6, type: 'brazier' });
  }
  addMerged(brazierGeos, darkMetalMat, { castShadow: true, receiveShadow: true });

  for (const [x, z] of brazierPositions) {
    const fg = new THREE.ConeGeometry(0.34, 0.95, 8);
    ownedGeometries.push(fg);
    const flame = new THREE.Mesh(fg, flameMat);
    flame.position.set(x, 1.82, z);
    scene.add(flame);
    flames.push({ mesh: flame, baseY: 1.82, phase: rand() * 6.28, scale: 1.0 });

    const glowMat = new THREE.SpriteMaterial({ map: textures.glow, color: 0xff8a3d, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
    ownedMaterials.push(glowMat);
    const glow = new THREE.Sprite(glowMat);
    glow.position.set(x, 1.85, z);
    glow.scale.set(2.4, 2.4, 1);
    scene.add(glow);

    const light = new THREE.PointLight(0xff7a2e, 22, 13, 2);
    light.position.set(x, 2.2, z);
    scene.add(light);
    brazierLights.push({ light, base: 22, phase: rand() * 6.28 });
  }

  // Altar fire.
  const altarFlameGeo = new THREE.ConeGeometry(0.46, 1.15, 8);
  ownedGeometries.push(altarFlameGeo);
  const altarFlame = new THREE.Mesh(altarFlameGeo, flameMat);
  altarFlame.position.set(0, 3.0, -5);
  scene.add(altarFlame);
  flames.push({ mesh: altarFlame, baseY: 3.0, phase: 1.7, scale: 1.15 });
  const altarGlowMat = new THREE.SpriteMaterial({ map: textures.glow, color: 0xff9a4a, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false });
  ownedMaterials.push(altarGlowMat);
  const altarGlow = new THREE.Sprite(altarGlowMat);
  altarGlow.position.set(0, 3.1, -5);
  altarGlow.scale.set(3.4, 3.4, 1);
  scene.add(altarGlow);

  // ---------------------------------------------------------------------------
  // Banners, wall plaques and chains
  // ---------------------------------------------------------------------------
  function makeBanner(x, y, z, ry, phase) {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = ry;

    const clothGeo = new THREE.PlaneGeometry(2.4, 5.2, 8, 16);
    const pos = clothGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const fold = Math.sin(px * 2.4 + py * 0.9) * 0.12 + Math.sin(py * 1.6) * 0.05;
      pos.setZ(i, fold);
    }
    clothGeo.computeVertexNormals();
    ownedGeometries.push(clothGeo);
    const cloth = new THREE.Mesh(clothGeo, bannerMat);
    cloth.castShadow = false;
    cloth.receiveShadow = false;
    group.add(cloth);

    const rodGeo = new THREE.CylinderGeometry(0.06, 0.06, 2.9, 8);
    rodGeo.rotateZ(Math.PI / 2);
    rodGeo.translate(0, 2.62, 0);
    ownedGeometries.push(rodGeo);
    const rod = new THREE.Mesh(rodGeo, goldMat);
    group.add(rod);

    for (const sx of [-1.45, 1.45]) {
      const finGeo = new THREE.SphereGeometry(0.11, 10, 8);
      ownedGeometries.push(finGeo);
      const fin = new THREE.Mesh(finGeo, goldMat);
      fin.position.set(sx, 2.62, 0);
      group.add(fin);
    }

    scene.add(group);
    banners.push({ group, phase, baseRotZ: 0 });
  }

  makeBanner(-12, 6.5, -26.85, 0, 0.2);
  makeBanner(12, 6.5, -26.85, 0, 1.1);
  makeBanner(-12, 6.5, 26.85, Math.PI, 2.0);
  makeBanner(12, 6.5, 26.85, Math.PI, 2.7);
  makeBanner(26.85, 6.5, -12, -Math.PI / 2, 3.4);
  makeBanner(26.85, 6.5, 12, -Math.PI / 2, 4.1);
  makeBanner(-26.85, 6.5, -12, Math.PI / 2, 4.9);
  makeBanner(-26.85, 6.5, 12, Math.PI / 2, 5.6);

  // Wall plaques flanking the gate and on the south wall.
  addPlaque(2.6, 2.6, -9, 8.2, -26.86, 0);
  addPlaque(2.6, 2.6, 9, 8.2, -26.86, 0);
  addPlaque(2.6, 2.6, -9, 8.2, 26.86, Math.PI);
  addPlaque(2.6, 2.6, 9, 8.2, 26.86, Math.PI);

  // Hanging chains.
  const chainGeos = [];
  for (const [cx, cz, links] of [[-20, -20, 9], [20, -20, 9], [-20, 20, 8], [20, 20, 8], [-6, -24, 7], [6, -24, 7]]) {
    for (let i = 0; i < links; i++) {
      const y = 13.4 - i * 0.42;
      const g = new THREE.TorusGeometry(0.16, 0.035, 6, 12);
      if (i % 2 === 0) g.rotateY(Math.PI / 2);
      g.translate(cx, y, cz);
      chainGeos.push(g);
    }
  }
  addMerged(chainGeos, darkMetalMat, { receiveShadow: false });

  // ---------------------------------------------------------------------------
  // Dust and embers
  // ---------------------------------------------------------------------------
  {
    const count = 520;
    const positions = new Float32Array(count * 3);
    const base = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const x = (rand() - 0.5) * 52;
      const y = 0.4 + rand() * 12.5;
      const z = (rand() - 0.5) * 52;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      base[i * 3] = x;
      base[i * 3 + 1] = y;
      base[i * 3 + 2] = z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    ownedGeometries.push(geo);
    const dustMat = new THREE.PointsMaterial({
      map: textures.spark,
      color: 0xb6a58c,
      size: 0.075,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true
    });
    ownedMaterials.push(dustMat);
    const points = new THREE.Points(geo, dustMat);
    points.frustumCulled = false;
    scene.add(points);
    dust.points = points;
    dust.positions = positions;
    dust.base = base;
    dust.count = count;
  }

  {
    const count = 140;
    const positions = new Float32Array(count * 3);
    const base = new Float32Array(count * 3);
    const sources = [
      [0, 3.2, -5, 1.6],
      [-11, 2.0, 0, 0.8],
      [11, 2.0, 0, 0.8],
      [-11, 2.0, -18, 0.8],
      [11, 2.0, -18, 0.8]
    ];
    for (let i = 0; i < count; i++) {
      const src = sources[Math.floor(rand() * sources.length)];
      const a = rand() * Math.PI * 2;
      const r = rand() * src[3];
      const x = src[0] + Math.cos(a) * r;
      const z = src[2] + Math.sin(a) * r;
      const y = src[1] + rand() * 2.4;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      base[i * 3] = x;
      base[i * 3 + 1] = y;
      base[i * 3 + 2] = z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    ownedGeometries.push(geo);
    const emberMat = new THREE.PointsMaterial({
      map: textures.spark,
      color: 0xff7a2e,
      size: 0.14,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true
    });
    ownedMaterials.push(emberMat);
    const points = new THREE.Points(geo, emberMat);
    points.frustumCulled = false;
    scene.add(points);
    embers.points = points;
    embers.positions = positions;
    embers.base = base;
    embers.count = count;
  }

  // ---------------------------------------------------------------------------
  // Lights
  // ---------------------------------------------------------------------------
  const hemi = new THREE.HemisphereLight(0x8fa3bd, 0x1a1410, 0.48);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xffe2c4, 1.8);
  key.position.set(18, 24, 14);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -30;
  key.shadow.camera.right = 30;
  key.shadow.camera.top = 30;
  key.shadow.camera.bottom = -30;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 80;
  key.shadow.bias = -0.0008;
  key.shadow.normalBias = 0.03;
  scene.add(key);
  scene.add(key.target);
  key.target.position.set(0, 2, -4);

  const fill = new THREE.DirectionalLight(0x6f8fb8, 0.5);
  fill.position.set(-20, 12, -16);
  scene.add(fill);

  const rim = new THREE.SpotLight(0xff4a2e, 80, 55, Math.PI / 4.2, 0.65, 1.5);
  rim.position.set(0, 10, 24);
  rim.target.position.set(0, 2, -10);
  scene.add(rim);
  scene.add(rim.target);

  const altarLight = new THREE.PointLight(0xff8a3d, 35, 18, 2);
  altarLight.position.set(0, 4.2, -5);
  scene.add(altarLight);

  const redLights = [];
  for (const [x, z] of [[-22, -20], [22, -20], [-22, 20], [22, 20]]) {
    const l = new THREE.PointLight(0xff3a22, 25, 24, 2);
    l.position.set(x, 9, z);
    scene.add(l);
    redLights.push(l);
  }

  const gateLight = new THREE.PointLight(0x62ff92, 0, 14, 2);
  gateLight.position.set(0, 5.5, -26.4);
  scene.add(gateLight);

  // ---------------------------------------------------------------------------
  // Update / controls
  // ---------------------------------------------------------------------------
  function openGate() {
    gateTarget = 1;
    extractionGroup.visible = true;
  }

  function setExtractionActive(active) {
    extractionGroup.visible = !!active;
    if (!active) {
      extractionLight.intensity = 0;
      gateLight.intensity = 0;
    }
  }

  function reset() {
    gateTarget = 0;
    gateProgress = 0;
    gateLeft.position.x = -1.75;
    gateRight.position.x = 1.75;
    extractionGroup.visible = false;
    extractionGroup.rotation.y = 0;
    extractionLight.intensity = 0;
    gateLight.intensity = 0;
    greenGlowMat.emissiveIntensity = 1.6;
    beaconMat.opacity = 0.75;
  }

  function update(dt, time) {
    // Gate doors slide apart.
    if (gateProgress !== gateTarget) {
      const dir = gateTarget > gateProgress ? 1 : -1;
      gateProgress = Math.max(0, Math.min(1, gateProgress + dir * dt * 0.55));
      const eased = gateProgress * gateProgress * (3 - 2 * gateProgress);
      gateLeft.position.x = -1.75 - eased * 3.55;
      gateRight.position.x = 1.75 + eased * 3.55;
    }

    const active = extractionGroup.visible;
    if (active) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 2.4);
      extractionLight.intensity = 10 + pulse * 10;
      gateLight.intensity = 8 + pulse * 8;
      greenGlowMat.emissiveIntensity = 1.3 + pulse * 1.2;
      beaconMat.opacity = 0.55 + pulse * 0.3;
      extractionGroup.rotation.y = time * 0.35;
    } else {
      extractionLight.intensity = 0;
      gateLight.intensity = 0;
    }

    // Flame flicker.
    for (const f of flames) {
      const s = f.scale * (0.88 + 0.16 * Math.sin(time * 9 + f.phase) + 0.05 * Math.sin(time * 17 + f.phase * 2));
      f.mesh.scale.set(s, s * (0.92 + 0.12 * Math.sin(time * 11 + f.phase)), s);
      f.mesh.position.y = f.baseY + 0.03 * Math.sin(time * 13 + f.phase);
      f.mesh.rotation.y = time * 0.7 + f.phase;
    }
    for (const b of brazierLights) {
      b.light.intensity = b.base * (0.86 + 0.14 * Math.sin(time * 8 + b.phase));
    }
    altarLight.intensity = 35 * (0.88 + 0.12 * Math.sin(time * 7.3));
    rim.intensity = 80 * (0.92 + 0.08 * Math.sin(time * 1.7));

    // Banner sway.
    for (const b of banners) {
      b.group.rotation.z = Math.sin(time * 0.65 + b.phase) * 0.018;
      b.group.rotation.x = Math.sin(time * 0.5 + b.phase * 1.3) * 0.012;
    }

    // Dust drift.
    if (dust.points) {
      const pos = dust.positions;
      const base = dust.base;
      for (let i = 0; i < dust.count; i++) {
        const i3 = i * 3;
        let y = pos[i3 + 1] + dt * 0.045;
        if (y > 13.5) y = 0.4;
        pos[i3] = base[i3] + Math.sin(time * 0.11 + i * 0.37) * 0.55;
        pos[i3 + 1] = y;
        pos[i3 + 2] = base[i3 + 2] + Math.cos(time * 0.09 + i * 0.29) * 0.45;
      }
      dust.points.geometry.attributes.position.needsUpdate = true;
    }

    // Embers rise and reset.
    if (embers.points) {
      const pos = embers.positions;
      const base = embers.base;
      for (let i = 0; i < embers.count; i++) {
        const i3 = i * 3;
        let y = pos[i3 + 1] + dt * (0.35 + (i % 7) * 0.05);
        if (y > base[i3 + 1] + 3.0) y = base[i3 + 1];
        pos[i3] = base[i3] + Math.sin(time * 1.3 + i) * 0.18;
        pos[i3 + 1] = y;
        pos[i3 + 2] = base[i3 + 2] + Math.cos(time * 1.1 + i * 1.7) * 0.18;
      }
      embers.points.geometry.attributes.position.needsUpdate = true;
    }
  }

  function dispose() {
    for (const g of ownedGeometries) g.dispose();
    for (const m of ownedMaterials) m.dispose();
  }

  return {
    obstacles,
    spawnPoints: ARENA.spawnPoints,
    bossSpawn: ARENA.bossSpawn,
    extraction: ARENA.extraction,
    extractionRadius: ARENA.extractionRadius,
    gateLeft,
    gateRight,
    extractionGroup,
    extractionLight,
    gateLight,
    openGate,
    setExtractionActive,
    reset,
    update,
    dispose,
    get gateProgress() {
      return gateProgress;
    }
  };
}
