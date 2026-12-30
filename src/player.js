import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MARINE_GLB_BASE64 } from './assets.js';
import { resolveCircle } from './arena.js';

const EYE_HEIGHT = 1.65;
const CROUCH_EYE_DROP = 0.6;
const CROUCH_ROOT_DROP = 0.18;
const LEAN_ROLL = 0.15;
const JUMP_LEG_TUCK = 0.35;
const THIRD_OFFSET = new THREE.Vector3(0.9, 2.6, 4.4);

function decodeBase64(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function loadMarine() {
  return new Promise((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.parse(decodeBase64(MARINE_GLB_BASE64), '', (gltf) => resolve(gltf.scene), reject);
  });
}

export async function createPlayer({ scene, camera, textures, audio, weapon }) {
  const root = await loadMarine();
  root.name = 'Marine';
  root.traverse((node) => {
    if (node.isMesh) {
      node.castShadow = true;
      node.receiveShadow = true;
      node.frustumCulled = false;
    }
  });
  scene.add(root);

  const torso = root.getObjectByName('torso') || root;
  const head = root.getObjectByName('head') || torso;
  const armL = root.getObjectByName('armL') || torso;
  const armR = root.getObjectByName('armR') || torso;
  const legL = root.getObjectByName('legL') || root;
  const legR = root.getObjectByName('legR') || root;
  const bolter = root.getObjectByName('Bolter') || torso;
  const muzzle = root.getObjectByName('muzzle') || bolter;
  const backpack = root.getObjectByName('backpack') || null;

  // Third-person muzzle flash, mounted on the marine's own bolter.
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

  const baseTorsoPos = torso.position.clone();
  const baseHeadRot = head.rotation.clone();
  const baseArmL = armL.rotation.clone();
  const baseArmR = armR.rotation.clone();
  const baseLegL = legL.rotation.clone();
  const baseLegR = legR.rotation.clone();
  const baseLegLScale = legL.scale.clone();
  const baseLegRScale = legR.scale.clone();
  const baseBolterPos = bolter.position.clone();
  const baseBolterRot = bolter.rotation.clone();
  const baseBackpackPos = backpack ? backpack.position.clone() : null;

  let view = 'first';
  let crouchAmount = 0;
  let leanAmount = 0;
  let adsAmount = 0;
  let jumpAmount = 0;
  let moveAmount = 0;
  let sprintAmount = 0;
  let walkPhase = 0;
  let recoil = 0;
  let reloadAmount = 0;
  let flashTimer = 0;

  function setView(next) {
    view = next === 'third' ? 'third' : 'first';
    root.visible = view === 'third';
    if (weapon && weapon.group) weapon.group.visible = view === 'first';
  }

  function triggerMuzzleFlash() {
    flashTimer = 0.06;
    flash.visible = true;
    flash.material.rotation = Math.random() * Math.PI * 2;
    flash.scale.setScalar(0.28 + Math.random() * 0.14);
    flashLight.intensity = 9;
  }

  function triggerRecoil() {
    recoil = 1;
  }

  function update(dt, time, params) {
    const { pos, yaw, pitch, moving, sprint, crouch, aiming, reloading, jumpY, jump, lean } = params;
    const k = (rate) => Math.min(1, dt * rate);

    crouchAmount += ((crouch ? 1 : 0) - crouchAmount) * k(8);
    leanAmount += ((lean || 0) - leanAmount) * k(8);
    adsAmount += ((aiming ? 1 : 0) - adsAmount) * k(10);
    jumpAmount += ((jump ? 1 : 0) - jumpAmount) * k(12);
    reloadAmount += ((reloading ? 1 : 0) - reloadAmount) * k(8);
    recoil = Math.max(0, recoil - dt * 7.5);

    const targetMove = moving ? (sprint ? 1.4 : 1) : 0;
    moveAmount += (targetMove - moveAmount) * k(6);
    sprintAmount += ((sprint ? 1 : 0) - sprintAmount) * k(6);
    walkPhase += dt * (sprint ? 11.5 : 8.2) * (moving ? 1 : 0.25);

    root.position.set(pos.x, pos.y + jumpY - crouchAmount * CROUCH_ROOT_DROP, pos.z);
    root.rotation.y = yaw;

    const breathe = Math.sin(time * 1.3) * 0.008;
    torso.position.x = baseTorsoPos.x + leanAmount * 0.06;
    torso.position.y = baseTorsoPos.y + Math.abs(Math.sin(walkPhase)) * 0.03 * moveAmount - crouchAmount * 0.05 + breathe;
    torso.rotation.x = -adsAmount * 0.12 + recoil * 0.06 - reloadAmount * 0.08 + Math.sin(walkPhase * 2) * 0.02 * moveAmount;
    torso.rotation.y = Math.sin(walkPhase) * 0.06 * moveAmount;
    torso.rotation.z = leanAmount * 0.12;

    head.rotation.x = baseHeadRot.x + pitch * 0.35 - adsAmount * 0.05 + Math.sin(walkPhase * 2) * 0.02 * moveAmount;
    head.rotation.y = baseHeadRot.y + Math.sin(walkPhase * 0.5) * 0.08 * moveAmount + Math.sin(time * 0.7) * 0.03;
    head.rotation.z = baseHeadRot.z + leanAmount * 0.08;

    const swing = Math.sin(walkPhase) * 0.55 * moveAmount;
    const crouchBend = crouchAmount * 0.25;
    const tuck = jumpAmount * JUMP_LEG_TUCK;
    legL.rotation.x = baseLegL.x + swing + crouchBend - tuck;
    legR.rotation.x = baseLegR.x - swing + crouchBend - tuck;
    legL.rotation.z = baseLegL.z + leanAmount * 0.05;
    legR.rotation.z = baseLegR.z + leanAmount * 0.05;
    const legScaleY = 1 - crouchAmount * 0.18;
    legL.scale.set(baseLegLScale.x, baseLegLScale.y * legScaleY, baseLegLScale.z);
    legR.scale.set(baseLegRScale.x, baseLegRScale.y * legScaleY, baseLegRScale.z);

    const armSwing = Math.sin(walkPhase) * 0.35 * moveAmount;
    armL.rotation.x = baseArmL.x - armSwing + adsAmount * 0.15 - reloadAmount * 0.45 - recoil * 0.08;
    armR.rotation.x = baseArmR.x + armSwing + adsAmount * 0.15 - recoil * 0.08;
    armL.rotation.z = baseArmL.z - leanAmount * 0.1 - reloadAmount * 0.1;
    armR.rotation.z = baseArmR.z - leanAmount * 0.1;
    armL.rotation.y = baseArmL.y + reloadAmount * 0.15;
    armR.rotation.y = baseArmR.y;

    bolter.position.x = baseBolterPos.x - adsAmount * 0.04;
    bolter.position.y = baseBolterPos.y + adsAmount * 0.12 - reloadAmount * 0.08 + recoil * 0.03;
    bolter.position.z = baseBolterPos.z - adsAmount * 0.08 + recoil * 0.06;
    bolter.rotation.x = baseBolterRot.x - adsAmount * 0.04 - reloadAmount * 0.35 + recoil * 0.08;
    bolter.rotation.z = baseBolterRot.z + reloadAmount * 0.15;

    if (backpack && baseBackpackPos) {
      backpack.position.y = baseBackpackPos.y + Math.sin(walkPhase * 2) * 0.01 * moveAmount;
      backpack.rotation.x = Math.sin(walkPhase * 2) * 0.02 * moveAmount;
    }

    if (flashTimer > 0) {
      flashTimer -= dt;
      if (flashTimer <= 0) flash.visible = false;
    }
    flashLight.intensity = Math.max(0, flashLight.intensity - dt * 90);
  }

  function updateCamera(cam, params) {
    const { pos, yaw, pitch, crouchAmount: crouch, jumpY, leanAmount: lean, recoilPitch, recoilYaw, obstacles } = params;
    if (view === 'first') {
      cam.position.set(pos.x, pos.y + jumpY + EYE_HEIGHT - crouch * CROUCH_EYE_DROP, pos.z);
    } else {
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      const portrait = cam.aspect < 1;
      const offsetX = portrait ? 0.6 : THIRD_OFFSET.x;
      const offsetY = portrait ? 2.6 : THIRD_OFFSET.y;
      const offsetZ = portrait ? 5.2 : THIRD_OFFSET.z;
      const camX = pos.x + offsetX * cos + offsetZ * sin;
      const camZ = pos.z - offsetX * sin + offsetZ * cos;
      const camY = pos.y + jumpY + offsetY - crouch * 0.35;
      const camPos = new THREE.Vector3(camX, camY, camZ);
      resolveCircle(camPos, 0.3, obstacles || []);
      cam.position.set(camPos.x, camY, camPos.z);
    }
    cam.rotation.set(pitch + recoilPitch, yaw + recoilYaw, lean * LEAN_ROLL);
  }

  function reset() {
    crouchAmount = 0;
    leanAmount = 0;
    adsAmount = 0;
    jumpAmount = 0;
    moveAmount = 0;
    sprintAmount = 0;
    walkPhase = 0;
    recoil = 0;
    reloadAmount = 0;
    flashTimer = 0;
    flash.visible = false;
    flashLight.intensity = 0;
    torso.position.copy(baseTorsoPos);
    torso.rotation.set(0, 0, 0);
    head.rotation.copy(baseHeadRot);
    armL.rotation.copy(baseArmL);
    armR.rotation.copy(baseArmR);
    legL.rotation.copy(baseLegL);
    legR.rotation.copy(baseLegR);
    legL.scale.copy(baseLegLScale);
    legR.scale.copy(baseLegRScale);
    bolter.position.copy(baseBolterPos);
    bolter.rotation.copy(baseBolterRot);
    if (backpack && baseBackpackPos) {
      backpack.position.copy(baseBackpackPos);
      backpack.rotation.set(0, 0, 0);
    }
  }

  setView('first');
  reset();

  return {
    root,
    setView,
    triggerMuzzleFlash,
    triggerRecoil,
    update,
    updateCamera,
    reset,
    get view() { return view; },
    get crouchAmount() { return crouchAmount; },
    get leanAmount() { return leanAmount; },
    get adsAmount() { return adsAmount; },
    get jumpAmount() { return jumpAmount; },
    get moveAmount() { return moveAmount; },
    get walkPhase() { return walkPhase; }
  };
}
