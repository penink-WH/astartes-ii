import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { BOLTER_GLB_BASE64 } from './assets.js';

const MAG_SIZE = 30;
const RESERVE_MAX = 270;
const RELOAD_TIME = 1.6;
const RELOAD_REFILL_AT = 0.8;
const FIRE_COOLDOWN = 0.11;

function decodeBase64(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function loadBolter() {
  return new Promise((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.parse(decodeBase64(BOLTER_GLB_BASE64), '', (gltf) => resolve(gltf.scene), reject);
  });
}

export async function createWeapon({ camera, textures, audio }) {
  const bolter = await loadBolter();
  bolter.name = 'Bolter';
  bolter.scale.setScalar(0.85);
  bolter.position.set(0.23, -0.22, -0.62);
  bolter.rotation.set(0, 0.06, 0);
  bolter.traverse((node) => {
    if (node.isMesh) {
      node.castShadow = false;
      node.receiveShadow = false;
      node.frustumCulled = false;
    }
  });
  camera.add(bolter);

  const muzzle = bolter.getObjectByName('muzzle') || new THREE.Object3D();
  if (!muzzle.parent) {
    muzzle.position.set(0, 0.04, -1.04);
    bolter.add(muzzle);
  }

  const flashMat = new THREE.SpriteMaterial({
    map: textures.glow,
    color: 0xffc27a,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
    transparent: true,
    opacity: 0.95
  });
  const flash = new THREE.Sprite(flashMat);
  flash.position.copy(muzzle.position);
  flash.scale.setScalar(0.34);
  flash.visible = false;
  flash.renderOrder = 20;
  bolter.add(flash);

  const flashLight = new THREE.PointLight(0xffb060, 0, 9, 2);
  flashLight.position.copy(muzzle.position);
  bolter.add(flashLight);

  const basePos = bolter.position.clone();
  const baseRot = bolter.rotation.clone();

  let ammo = MAG_SIZE;
  let reserve = RESERVE_MAX;
  let reloading = false;
  let reloadTimer = 0;
  let reloadRefilled = false;
  let cooldown = 0;
  let recoil = 0;
  let flashTimer = 0;
  let bobPhase = 0;
  let bobAmount = 0;
  let swayX = 0;
  let adsAmount = 0;

  function fire() {
    if (reloading || cooldown > 0 || ammo <= 0) return false;
    ammo -= 1;
    cooldown = FIRE_COOLDOWN;
    recoil = 1;
    flashTimer = 0.06;
    flash.visible = true;
    flash.material.rotation = Math.random() * Math.PI * 2;
    flash.scale.setScalar(0.28 + Math.random() * 0.14);
    flashLight.intensity = 9;
    audio.shot();
    return true;
  }

  function reload() {
    if (reloading || ammo >= MAG_SIZE || reserve <= 0) return false;
    reloading = true;
    reloadTimer = 0;
    reloadRefilled = false;
    audio.reload();
    return true;
  }

  function addAmmo(amount) {
    reserve = Math.min(RESERVE_MAX, reserve + amount);
  }

  function setAmmo(mag, reserveCount) {
    ammo = Math.max(0, Math.min(MAG_SIZE, Math.floor(mag)));
    reserve = Math.max(0, Math.min(RESERVE_MAX, Math.floor(reserveCount)));
    reloading = false;
    reloadTimer = 0;
    reloadRefilled = false;
    cooldown = 0;
  }

  function update(dt, time, { moving = false, sprint = false, lookDeltaX = 0, ads = false } = {}) {
    cooldown = Math.max(0, cooldown - dt);
    recoil = Math.max(0, recoil - dt * 7.5);
    swayX += (lookDeltaX * 0.0012 - swayX) * Math.min(1, dt * 10);
    adsAmount += ((ads ? 1 : 0) - adsAmount) * Math.min(1, dt * 10);

    if (flashTimer > 0) {
      flashTimer -= dt;
      if (flashTimer <= 0) flash.visible = false;
    }
    flashLight.intensity = Math.max(0, flashLight.intensity - dt * 90);

    if (reloading) {
      reloadTimer += dt;
      if (!reloadRefilled && reloadTimer >= RELOAD_REFILL_AT) {
        const need = MAG_SIZE - ammo;
        const take = Math.min(need, reserve);
        ammo += take;
        reserve -= take;
        reloadRefilled = true;
      }
      if (reloadTimer >= RELOAD_TIME) reloading = false;
    }

    const targetBob = moving ? (sprint ? 1.35 : 1) : 0;
    bobAmount += (targetBob - bobAmount) * Math.min(1, dt * 6);
    bobPhase += dt * (sprint ? 11.5 : 8.2) * (moving ? 1 : 0.25);

    const reloadT = reloading ? Math.min(1, reloadTimer / RELOAD_TIME) : 0;
    const reloadDip = Math.sin(reloadT * Math.PI);

    const adsPosX = 0.0;
    const adsPosY = -0.16;
    const adsPosZ = -0.55;
    const px = basePos.x + (adsPosX - basePos.x) * adsAmount;
    const py = basePos.y + (adsPosY - basePos.y) * adsAmount;
    const pz = basePos.z + (adsPosZ - basePos.z) * adsAmount;
    const bobScale = 1 - adsAmount * 0.65;
    const swayScale = 1 - adsAmount * 0.55;
    const recoilScale = 1 - adsAmount * 0.45;

    bolter.position.x = px + Math.sin(bobPhase * 0.5) * 0.006 * bobAmount * bobScale + swayX * swayScale;
    bolter.position.y = py + Math.abs(Math.sin(bobPhase)) * 0.009 * bobAmount * bobScale - reloadDip * 0.11;
    bolter.position.z = pz + recoil * 0.065 * recoilScale;
    bolter.rotation.x = baseRot.x + recoil * 0.07 * recoilScale - reloadDip * 0.3;
    bolter.rotation.y = baseRot.y + swayX * 0.6 * swayScale;
    bolter.rotation.z = reloadDip * 0.32;
  }

  function reset() {
    ammo = MAG_SIZE;
    reserve = RESERVE_MAX;
    reloading = false;
    reloadTimer = 0;
    reloadRefilled = false;
    cooldown = 0;
    recoil = 0;
    flashTimer = 0;
    flash.visible = false;
    flashLight.intensity = 0;
    bobAmount = 0;
    swayX = 0;
    adsAmount = 0;
  }

  function muzzleWorldPosition(target) {
    return muzzle.getWorldPosition(target);
  }

  return {
    group: bolter,
    fire,
    reload,
    addAmmo,
    setAmmo,
    update,
    reset,
    muzzleWorldPosition,
    get ammo() { return ammo; },
    get reserve() { return reserve; },
    get reloading() { return reloading; },
    get reloadProgress() { return reloading ? reloadTimer / RELOAD_TIME : 0; },
    get magSize() { return MAG_SIZE; },
    get adsAmount() { return adsAmount; }
  };
}
