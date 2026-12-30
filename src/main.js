import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createTextures, disposeTextures } from './textures.js';
import { ARENA, createArena, resolveCircle, rayCircleDistance } from './arena.js';
import { createAudio } from './audio.js';
import { createWeapon } from './weapon.js';
import { createEnemyManager } from './entities.js';
import { createPlayer } from './player.js';

const EYE_HEIGHT = 1.65;
const PLAYER_RADIUS = 0.55;
const WALK_SPEED = 4.6;
const SPRINT_SPEED = 6.5;
const LOOK_SENSITIVITY = 0.0022;
const PITCH_LIMIT = 1.2;
const MAX_HEALTH = 100;
const MAX_ARMOR = 100;
const BODY_DAMAGE = 34;
const HEAD_DAMAGE = 62;
const BODY_SCORE = 100;
const HEADSHOT_SCORE = 150;
const BOSS_SCORE = 5000;
const SPAWN_INTERVAL = 0.7;
const INTERMISSION = 3.0;
const IMPACT_POOL = 12;
const LOW_POWER = /Mobi|Android/i.test(navigator.userAgent) || (navigator.hardwareConcurrency || 8) <= 4;
const TOUCH = new URLSearchParams(window.location.search).has('touch') || window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;

const WAVES = [
  { count: 5, subtitle: 'HOSTILE SIGNAL // 異形蟲群' },
  { count: 7, subtitle: 'BROOD ACTIVITY RISING' },
  { count: 9, subtitle: 'PURGE WITH FAITH' },
  { count: 11, subtitle: 'THE HULK AWAKENS' },
  { count: 13, subtitle: 'RETRIBUTION' },
  { boss: true, subtitle: 'BROODLORD // GENESTEALER PATRIARCH' }
];

const canvas = document.getElementById('game-canvas');
const hud = document.getElementById('hud');
const waveValue = document.getElementById('wave-value');
const objective = document.getElementById('objective');
const scoreValue = document.getElementById('score-value');
const killsValue = document.getElementById('kills-value');
const bossBar = document.getElementById('boss-bar');
const bossFill = document.getElementById('boss-fill');
const hitMarker = document.getElementById('hit-marker');
const healthValue = document.getElementById('health-value');
const healthFill = document.getElementById('health-fill');
const armorValue = document.getElementById('armor-value');
const armorFill = document.getElementById('armor-fill');
const ammoValue = document.getElementById('ammo-value');
const reserveValue = document.getElementById('reserve-value');
const reloadLabel = document.getElementById('reload-label');
const waveBanner = document.getElementById('wave-banner');
const waveBannerTitle = document.getElementById('wave-banner-title');
const waveBannerSub = document.getElementById('wave-banner-sub');
const toast = document.getElementById('toast');
const pointerHint = document.getElementById('pointer-hint');
const damageFlash = document.getElementById('damage-flash');
const btnStart = document.getElementById('btn-start');
const btnResume = document.getElementById('btn-resume');
const btnVictoryRestart = document.getElementById('btn-victory-restart');
const btnDefeatRestart = document.getElementById('btn-defeat-restart');
const btnRetry = document.getElementById('btn-retry');
const btnMute = document.getElementById('btn-mute');
const loadingStatus = document.getElementById('loading-status');
const errorMessage = document.getElementById('error-message');
const victoryTime = document.getElementById('victory-time');
const victoryKills = document.getElementById('victory-kills');
const victoryScore = document.getElementById('victory-score');
const defeatTime = document.getElementById('defeat-time');
const defeatKills = document.getElementById('defeat-kills');
const defeatScore = document.getElementById('defeat-score');
const touchControls = document.getElementById('touch-controls');
const touchJoystick = document.getElementById('touch-joystick');
const touchKnob = document.getElementById('touch-knob');
const touchFire = document.getElementById('touch-fire');
const touchAim = document.getElementById('touch-aim');
const touchJump = document.getElementById('touch-jump');
const touchReload = document.getElementById('touch-reload');
const touchCrouch = document.getElementById('touch-crouch');
const touchView = document.getElementById('touch-view');
const touchPause = document.getElementById('touch-pause');

document.body.classList.toggle('touch', TOUCH);

const overlays = {
  loading: document.getElementById('overlay-loading'),
  title: document.getElementById('overlay-title'),
  paused: document.getElementById('overlay-pause'),
  victory: document.getElementById('overlay-victory'),
  defeat: document.getElementById('overlay-defeat'),
  error: document.getElementById('overlay-error')
};

const state = {
  mode: 'loading',
  waveIndex: 0,
  waveActive: false,
  waveCleared: false,
  waveTimer: 0,
  spawnTimer: 0,
  spawnQueue: [],
  boss: null,
  bossDead: false,
  bossDeathTimer: 0,
  gateOpened: false,
  victoryReady: false,
  score: 0,
  kills: 0,
  shotsFired: 0,
  shotsHit: 0,
  elapsed: 0,
  ambientTime: 0,
  health: MAX_HEALTH,
  armor: MAX_ARMOR,
  hudTimer: 0,
  damageFlash: 0,
  recoilPitch: 0,
  recoilYaw: 0,
  hitMarkerTimer: 0,
  waveBannerTimer: 0,
  toastTimer: 0,
  fireHeld: false,
  moving: false,
  sprint: false,
  crouch: false,
  ads: false,
  lean: 0,
  adsAmount: 0,
  lookDeltaX: 0,
  pointerLocked: false
};

const player = {
  pos: new THREE.Vector3(0, 0, 22),
  yaw: 0,
  pitch: 0,
  vx: 0,
  vz: 0,
  vy: 0,
  jumpY: 0,
  grounded: true
};
const keys = {
  w: false,
  a: false,
  s: false,
  d: false,
  shift: false,
  space: false,
  q: false,
  e: false,
  arrowLeft: false,
  arrowRight: false,
  arrowUp: false,
  arrowDown: false
};
const touch = {
  moveX: 0,
  moveY: 0,
  sprint: false,
  lookId: null,
  lookX: 0,
  lookY: 0,
  joyId: null,
  joyRadius: 0,
  joyCenterX: 0,
  joyCenterY: 0
};

let renderer;
let scene;
let camera;
let composer;
let textures;
let arena;
let audio;
let weapon;
let enemyManager;
let marine;
let impacts = [];
let lastFrame = performance.now();

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function syncCamera() {
  if (marine) {
    marine.updateCamera(camera, {
      pos: player.pos,
      yaw: player.yaw,
      pitch: player.pitch,
      crouchAmount: marine.crouchAmount,
      jumpY: player.jumpY,
      leanAmount: marine.leanAmount,
      recoilPitch: state.recoilPitch,
      recoilYaw: state.recoilYaw,
      obstacles: arena ? arena.obstacles : []
    });
    return;
  }
  camera.position.set(player.pos.x, EYE_HEIGHT, player.pos.z);
  camera.rotation.set(player.pitch + state.recoilPitch, player.yaw + state.recoilYaw, 0);
}

function updatePointerHint() {
  const show = state.mode === 'playing' && !state.pointerLocked && !TOUCH;
  pointerHint.classList.toggle('active', show);
  pointerHint.setAttribute('aria-hidden', String(!show));
}

function resetTouchInput() {
  state.fireHeld = false;
  state.ads = false;
  touch.moveX = 0;
  touch.moveY = 0;
  touch.sprint = false;
  touch.lookId = null;
  touch.joyId = null;
  if (touchKnob) touchKnob.style.transform = 'translate(0px, 0px)';
  if (touchFire) touchFire.classList.remove('active');
  if (touchAim) touchAim.classList.remove('active');
  if (touchJump) touchJump.classList.remove('active');
  if (touchReload) touchReload.classList.remove('active');
  syncTouchButtons();
}

function syncTouchButtons() {
  if (touchCrouch) touchCrouch.classList.toggle('active', state.crouch);
  if (touchView) touchView.classList.toggle('active', !!marine && marine.view === 'third');
}

function setMode(mode) {
  state.mode = mode;
  if (mode !== 'playing') resetTouchInput();
  if (mode !== 'playing' && document.pointerLockElement === canvas) {
    const result = document.exitPointerLock ? document.exitPointerLock() : null;
    if (result && typeof result.catch === 'function') result.catch(() => {});
  }
  for (const [key, el] of Object.entries(overlays)) {
    const active = key === mode;
    el.classList.toggle('active', active);
    el.setAttribute('aria-hidden', String(!active));
  }
  const showHud = mode === 'playing' || mode === 'paused';
  hud.classList.toggle('active', showHud);
  hud.setAttribute('aria-hidden', String(!showHud));
  updatePointerHint();
  if (mode === 'playing') {
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
  } else if (mode === 'title') {
    btnStart.focus({ preventScroll: true });
  } else if (mode === 'paused') {
    btnResume.focus({ preventScroll: true });
  } else if (mode === 'victory') {
    btnVictoryRestart.focus({ preventScroll: true });
  } else if (mode === 'defeat') {
    btnDefeatRestart.focus({ preventScroll: true });
  } else if (mode === 'error') {
    btnRetry.focus({ preventScroll: true });
  }
}

function showToast(text) {
  toast.textContent = text;
  toast.classList.add('active');
  state.toastTimer = 2.4;
}

function showWaveBanner(title, sub) {
  waveBannerTitle.textContent = title;
  waveBannerSub.textContent = sub;
  waveBanner.classList.add('active');
  state.waveBannerTimer = 2.8;
}

function showHitMarker(head) {
  hitMarker.classList.add('active');
  hitMarker.classList.toggle('headshot', head);
  state.hitMarkerTimer = 0.18;
}

function showError(message) {
  errorMessage.textContent = message;
  setMode('error');
  window.__gameError = message;
}

function updateHUD() {
  const wave = WAVES[state.waveIndex];
  const isBossWave = !!(wave && wave.boss);
  waveValue.textContent = isBossWave ? 'FINAL WAVE' : `WAVE ${state.waveIndex + 1} / ${WAVES.length - 1}`;
  objective.textContent = state.victoryReady
    ? '前往撤離閘門'
    : isBossWave
      ? '擊倒 Broodlord，開啟撤離閘門'
      : '肅清異形蟲群';
  scoreValue.textContent = String(state.score);
  killsValue.textContent = String(state.kills);
  healthValue.textContent = String(Math.ceil(state.health));
  armorValue.textContent = String(Math.ceil(state.armor));
  healthFill.style.width = `${Math.max(0, Math.min(100, state.health))}%`;
  armorFill.style.width = `${Math.max(0, Math.min(100, state.armor))}%`;
  ammoValue.textContent = String(weapon.ammo);
  reserveValue.textContent = String(weapon.reserve);
  ammoValue.classList.toggle('low', weapon.ammo <= 5);
  reloadLabel.textContent = weapon.reloading ? 'RELOADING' : weapon.ammo === 0 ? 'EMPTY' : '';
  reloadLabel.classList.toggle('active', weapon.reloading || weapon.ammo === 0);
  if (state.boss && !state.bossDead) {
    const pct = Math.max(0, Math.min(1, state.boss.health / state.boss.maxHealth));
    bossFill.style.width = `${pct * 100}%`;
    bossBar.classList.add('active');
    bossBar.setAttribute('aria-hidden', 'false');
  } else {
    bossBar.classList.remove('active');
    bossBar.setAttribute('aria-hidden', 'true');
  }
  syncTouchButtons();
}

function resetRun() {
  state.waveIndex = 0;
  state.waveActive = false;
  state.waveCleared = false;
  state.waveTimer = 0;
  state.spawnTimer = 0;
  state.spawnQueue.length = 0;
  state.boss = null;
  state.bossDead = false;
  state.bossDeathTimer = 0;
  state.gateOpened = false;
  state.victoryReady = false;
  state.score = 0;
  state.kills = 0;
  state.shotsFired = 0;
  state.shotsHit = 0;
  state.elapsed = 0;
  state.ambientTime = 0;
  state.health = MAX_HEALTH;
  state.armor = MAX_ARMOR;
  state.hudTimer = 0;
  state.damageFlash = 0;
  state.recoilPitch = 0;
  state.recoilYaw = 0;
  state.hitMarkerTimer = 0;
  state.waveBannerTimer = 0;
  state.toastTimer = 0;
  state.fireHeld = false;
  state.moving = false;
  state.sprint = false;
  state.crouch = false;
  state.ads = false;
  state.lean = 0;
  state.adsAmount = 0;
  state.lookDeltaX = 0;
  state.pointerLocked = false;
  player.pos.set(0, 0, 22);
  player.yaw = 0;
  player.pitch = 0;
  player.vx = 0;
  player.vz = 0;
  player.vy = 0;
  player.jumpY = 0;
  player.grounded = true;
  weapon.reset();
  if (marine) marine.reset();
  enemyManager.clear();
  arena.reset();
  hitMarker.classList.remove('active', 'headshot');
  waveBanner.classList.remove('active');
  toast.classList.remove('active');
  damageFlash.style.opacity = '0';
  bossBar.classList.remove('active');
  bossBar.setAttribute('aria-hidden', 'true');
  bossFill.style.width = '0%';
  resetTouchInput();
  syncCamera();
  updateHUD();
}

function beginWave(index) {
  state.waveIndex = index;
  state.waveActive = true;
  state.waveCleared = false;
  state.waveTimer = 0;
  state.spawnQueue.length = 0;
  state.boss = null;
  state.bossDead = false;
  state.bossDeathTimer = 0;
  state.gateOpened = false;
  state.victoryReady = false;
  arena.reset();
  const wave = WAVES[index];
  if (!wave) return;
  if (wave.boss) {
    state.boss = enemyManager.spawn('boss', ARENA.bossSpawn.clone());
    audio.bossRoar();
    showWaveBanner('FINAL WAVE', wave.subtitle);
    showToast('Broodlord 甦醒 — 擊倒牠以開啟撤離閘門');
  } else {
    for (let i = 0; i < wave.count; i++) state.spawnQueue.push(i % ARENA.spawnPoints.length);
    state.spawnTimer = 0.35;
    audio.wave();
    showWaveBanner(`WAVE ${index + 1} / ${WAVES.length - 1}`, wave.subtitle);
    showToast('異形蟲群接近 — 保持火力');
  }
  updateHUD();
}

function startRun() {
  audio.init();
  audio.resume();
  resetRun();
  setMode('playing');
  beginWave(0);
  updateHUD();
  requestPointerLock();
}

function pauseRun() {
  if (state.mode !== 'playing') return;
  state.fireHeld = false;
  setMode('paused');
  if (document.pointerLockElement === canvas) {
    const result = document.exitPointerLock ? document.exitPointerLock() : null;
    if (result && typeof result.catch === 'function') result.catch(() => {});
  }
}

function resumeRun() {
  if (state.mode !== 'paused') return;
  audio.resume();
  setMode('playing');
  requestPointerLock();
}

function triggerVictory() {
  if (state.mode !== 'playing') return;
  state.fireHeld = false;
  audio.victory();
  if (document.pointerLockElement === canvas) {
    const result = document.exitPointerLock ? document.exitPointerLock() : null;
    if (result && typeof result.catch === 'function') result.catch(() => {});
  }
  victoryTime.textContent = formatTime(state.elapsed);
  victoryKills.textContent = String(state.kills);
  victoryScore.textContent = String(state.score);
  setMode('victory');
}

function triggerDefeat() {
  if (state.mode !== 'playing') return;
  state.fireHeld = false;
  audio.defeat();
  if (document.pointerLockElement === canvas) {
    const result = document.exitPointerLock ? document.exitPointerLock() : null;
    if (result && typeof result.catch === 'function') result.catch(() => {});
  }
  defeatTime.textContent = formatTime(state.elapsed);
  defeatKills.textContent = String(state.kills);
  defeatScore.textContent = String(state.score);
  setMode('defeat');
}

function takeDamage(amount) {
  if (state.mode !== 'playing') return;
  const absorbed = Math.min(state.armor, amount * 0.6);
  state.armor -= absorbed;
  state.health = Math.max(0, state.health - (amount - absorbed));
  state.damageFlash = Math.min(1, state.damageFlash + 0.55);
  audio.hurt();
  if (state.health <= 0) triggerDefeat();
}

function raySphere(origin, dir, center, radius) {
  const mx = origin.x - center.x;
  const my = origin.y - center.y;
  const mz = origin.z - center.z;
  const b = mx * dir.x + my * dir.y + mz * dir.z;
  const c = mx * mx + my * my + mz * mz - radius * radius;
  if (c > 0 && b > 0) return Infinity;
  const disc = b * b - c;
  if (disc < 0) return Infinity;
  const t = -b - Math.sqrt(disc);
  return t > 0 ? t : Infinity;
}

function rayWorldDistance(origin, dir) {
  let t = Infinity;
  if (dir.x > 0.0001) t = Math.min(t, (ARENA.wallHalf - origin.x) / dir.x);
  else if (dir.x < -0.0001) t = Math.min(t, (-ARENA.wallHalf - origin.x) / dir.x);
  if (dir.z > 0.0001) t = Math.min(t, (ARENA.wallHalf - origin.z) / dir.z);
  else if (dir.z < -0.0001) t = Math.min(t, (-ARENA.wallHalf - origin.z) / dir.z);
  if (dir.y > 0.0001) t = Math.min(t, (ARENA.ceilingY - origin.y) / dir.y);
  else if (dir.y < -0.0001) t = Math.min(t, (0 - origin.y) / dir.y);
  for (const o of arena.obstacles) {
    const ot = rayCircleDistance(origin.x, origin.z, dir.x, dir.z, o.x, o.z, o.radius);
    if (ot > 0 && ot < t) {
      const y = origin.y + dir.y * ot;
      if (y >= 0 && y <= o.height) t = ot;
    }
  }
  return t;
}

function enemyHitCenters(enemy) {
  const s = enemy.root.scale.x;
  const ry = enemy.root.rotation.y;
  const fx = Math.sin(ry);
  const fz = Math.cos(ry);
  const x = enemy.root.position.x;
  const z = enemy.root.position.z;
  return {
    body: new THREE.Vector3(x + fx * 0.08 * s, 1.05 * s, z + fz * 0.08 * s),
    head: new THREE.Vector3(x + fx * 0.35 * s, 1.65 * s, z + fz * 0.35 * s)
  };
}

function spawnImpact(position, color, scale) {
  let sprite = impacts.find((s) => !s.visible);
  if (!sprite) sprite = impacts[0];
  sprite.position.copy(position);
  sprite.material.color.setHex(color);
  sprite.material.opacity = 1;
  sprite.visible = true;
  sprite.userData.life = sprite.userData.maxLife;
  sprite.userData.baseScale = scale;
  sprite.scale.setScalar(scale);
  sprite.userData.velocity.set((Math.random() - 0.5) * 2.5, Math.random() * 2.5 + 0.5, (Math.random() - 0.5) * 2.5);
}

function updateImpacts(dt) {
  for (const sprite of impacts) {
    if (!sprite.visible) continue;
    const data = sprite.userData;
    data.life -= dt;
    if (data.life <= 0) {
      sprite.visible = false;
      sprite.material.opacity = 0;
      continue;
    }
    sprite.position.addScaledVector(data.velocity, dt);
    data.velocity.y -= 5 * dt;
    const k = data.life / data.maxLife;
    sprite.material.opacity = k;
    sprite.scale.setScalar(data.baseScale * (0.6 + k * 0.8));
  }
}

function tryFire() {
  if (state.mode !== 'playing') return;
  if (!weapon.fire()) {
    if (weapon.ammo === 0 && !weapon.reloading) weapon.reload();
    return;
  }
  state.shotsFired += 1;
  if (marine) {
    marine.triggerMuzzleFlash();
    marine.triggerRecoil();
  }
  const recoilScale = 1 - (marine ? marine.adsAmount : 0) * 0.5;
  state.recoilPitch += 0.012 * recoilScale;
  state.recoilYaw += (Math.random() - 0.5) * 0.006 * recoilScale;
  camera.updateMatrixWorld(true);
  const origin = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  const worldDist = rayWorldDistance(origin, dir);
  let best = null;
  for (const enemy of enemyManager.enemies) {
    if (enemy.state === 'dead') continue;
    const centers = enemyHitCenters(enemy);
    const tBody = raySphere(origin, dir, centers.body, 0.55 * enemy.root.scale.x);
    const tHead = raySphere(origin, dir, centers.head, 0.34 * enemy.root.scale.x);
    const t = Math.min(tBody, tHead);
    if (t < worldDist && (!best || t < best.t)) {
      best = { enemy, t, head: tHead <= tBody + 0.001 };
    }
  }
  if (best) {
    const hitPoint = origin.clone().addScaledVector(dir, best.t);
    const damage = best.head ? HEAD_DAMAGE : BODY_DAMAGE;
    const killed = enemyManager.damage(best.enemy, damage, best.head);
    state.shotsHit += 1;
    showHitMarker(best.head);
    spawnImpact(hitPoint, best.head ? 0xffd27a : 0x8dff4a, best.head ? 0.28 : 0.22);
    if (killed) {
      state.kills += 1;
      state.score += best.head ? HEADSHOT_SCORE : BODY_SCORE;
      if (best.enemy.isBoss) {
        state.bossDead = true;
        state.bossDeathTimer = 0;
        state.score += BOSS_SCORE;
      }
      audio.kill();
    }
    updateHUD();
  } else if (worldDist < 80) {
    const hitPoint = origin.clone().addScaledVector(dir, worldDist);
    spawnImpact(hitPoint, 0xffc27a, 0.18);
  }
}

function updatePlayer(dt) {
  const forwardX = -Math.sin(player.yaw);
  const forwardZ = -Math.cos(player.yaw);
  const rightX = Math.cos(player.yaw);
  const rightZ = -Math.sin(player.yaw);
  let moveX = 0;
  let moveZ = 0;
  if (keys.w) moveZ += 1;
  if (keys.s) moveZ -= 1;
  if (keys.d) moveX += 1;
  if (keys.a) moveX -= 1;
  if (touch.moveX !== 0 || touch.moveY !== 0) {
    moveX += touch.moveX;
    moveZ += touch.moveY;
  }
  const len = Math.hypot(moveX, moveZ);
  state.moving = len > 0;
  state.sprint = state.moving && (keys.shift || touch.sprint) && !state.crouch && !state.ads;
  if (len > 0) {
    moveX /= len;
    moveZ /= len;
  }
  const speed = state.crouch ? 2.8 : state.ads ? 3.2 : state.sprint ? SPRINT_SPEED : WALK_SPEED;
  const targetVx = (rightX * moveX + forwardX * moveZ) * speed;
  const targetVz = (rightZ * moveX + forwardZ * moveZ) * speed;
  const accel = Math.min(1, dt * 10);
  player.vx += (targetVx - player.vx) * accel;
  player.vz += (targetVz - player.vz) * accel;
  player.pos.x += player.vx * dt;
  player.pos.z += player.vz * dt;
  resolveCircle(player.pos, PLAYER_RADIUS, arena.obstacles);

  if (keys.space && player.grounded) {
    player.vy = 5.2;
    player.grounded = false;
  }
  if (!player.grounded) {
    player.vy -= 14 * dt;
    player.jumpY += player.vy * dt;
    if (player.jumpY <= 0) {
      player.jumpY = 0;
      player.vy = 0;
      player.grounded = true;
    }
  }

  const lookSpeed = 1.8;
  if (keys.arrowLeft) player.yaw += lookSpeed * dt;
  if (keys.arrowRight) player.yaw -= lookSpeed * dt;
  if (keys.arrowUp) player.pitch += lookSpeed * dt;
  if (keys.arrowDown) player.pitch -= lookSpeed * dt;
  player.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, player.pitch));

  state.lean = keys.q ? -1 : keys.e ? 1 : 0;
  state.adsAmount += ((state.ads ? 1 : 0) - state.adsAmount) * Math.min(1, dt * 10);

  if (marine) {
    marine.update(dt, state.elapsed, {
      pos: player.pos,
      yaw: player.yaw,
      pitch: player.pitch,
      moving: state.moving,
      sprint: state.sprint,
      crouch: state.crouch,
      aiming: state.ads,
      reloading: weapon.reloading,
      jumpY: player.jumpY,
      jump: !player.grounded,
      lean: state.lean
    });
  }
  syncCamera();
}

function updateWaves(dt) {
  const wave = WAVES[state.waveIndex];
  if (!wave) return;
  if (wave.boss) {
    if (state.bossDead) {
      state.bossDeathTimer += dt;
      if (!state.gateOpened && state.bossDeathTimer >= 1.2) {
        state.gateOpened = true;
        state.victoryReady = true;
        arena.openGate();
        arena.setExtractionActive(true);
        audio.gate();
        showToast('BROODLORD 已殞命 — 撤離閘門開啟');
        updateHUD();
      }
    }
    return;
  }
  if (state.waveActive && !state.waveCleared) {
    if (state.spawnQueue.length > 0) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        const pointIndex = state.spawnQueue.shift();
        const point = ARENA.spawnPoints[pointIndex % ARENA.spawnPoints.length];
        enemyManager.spawn('xenos', point.clone());
        state.spawnTimer = SPAWN_INTERVAL;
      }
    } else {
      const alive = enemyManager.enemies.some((e) => e.state !== 'dead');
      if (!alive) {
        state.waveCleared = true;
        state.waveTimer = INTERMISSION;
        state.health = Math.min(MAX_HEALTH, state.health + 12);
        state.armor = Math.min(MAX_ARMOR, state.armor + 25);
        weapon.addAmmo(60);
        audio.pickup();
        showToast('區域肅清 — 彈藥與裝甲補充');
        updateHUD();
      }
    }
  } else if (state.waveActive && state.waveCleared) {
    state.waveTimer -= dt;
    if (state.waveTimer <= 0 && state.waveIndex + 1 < WAVES.length) {
      beginWave(state.waveIndex + 1);
    }
  }
}

function update(dt) {
  state.elapsed += dt;
  state.ambientTime += dt;
  state.recoilPitch *= Math.max(0, 1 - dt * 9);
  state.recoilYaw *= Math.max(0, 1 - dt * 9);
  if (state.hitMarkerTimer > 0) {
    state.hitMarkerTimer -= dt;
    if (state.hitMarkerTimer <= 0) hitMarker.classList.remove('active', 'headshot');
  }
  if (state.waveBannerTimer > 0) {
    state.waveBannerTimer -= dt;
    if (state.waveBannerTimer <= 0) waveBanner.classList.remove('active');
  }
  if (state.toastTimer > 0) {
    state.toastTimer -= dt;
    if (state.toastTimer <= 0) toast.classList.remove('active');
  }
  if (state.damageFlash > 0) {
    state.damageFlash = Math.max(0, state.damageFlash - dt * 1.8);
    damageFlash.style.opacity = String(Math.min(0.55, state.damageFlash));
  }
  updatePlayer(dt);
  weapon.update(dt, state.elapsed, {
    moving: state.moving,
    sprint: state.sprint,
    lookDeltaX: state.lookDeltaX,
    ads: state.ads
  });
  state.lookDeltaX = 0;
  const targetFov = 72 - 17 * (marine ? marine.adsAmount : 0);
  if (Math.abs(camera.fov - targetFov) > 0.01) {
    camera.fov = targetFov;
    camera.updateProjectionMatrix();
  }
  if (state.fireHeld) tryFire();
  updateWaves(dt);
  enemyManager.update(dt, player.pos, arena.obstacles, takeDamage);
  updateImpacts(dt);
  arena.update(dt, state.ambientTime);
  if (state.victoryReady && state.mode === 'playing') {
    const dx = player.pos.x - ARENA.extraction.x;
    const dz = player.pos.z - ARENA.extraction.z;
    const radius = ARENA.extractionRadius + 0.5;
    if (dx * dx + dz * dz <= radius * radius) triggerVictory();
  }
  state.hudTimer -= dt;
  if (state.hudTimer <= 0) {
    state.hudTimer = 0.1;
    updateHUD();
  }
}

function requestPointerLock() {
  if (TOUCH) return;
  if (!canvas.requestPointerLock) {
    showToast('此瀏覽器不支援指標鎖定，可用方向鍵轉向');
    return;
  }
  try {
    const result = canvas.requestPointerLock();
    if (result && typeof result.catch === 'function') result.catch(() => {});
  } catch (err) {
    showToast('指標鎖定失敗，可用方向鍵轉向');
  }
}

function toggleMute() {
  audio.init();
  const next = !audio.isMuted();
  audio.setMuted(next);
  btnMute.setAttribute('aria-pressed', String(next));
  btnMute.textContent = next ? '音效：關' : '音效：開';
  showToast(next ? '音效已關閉' : '音效已開啟');
}

function onKeyDown(event) {
  const code = event.code;
  if (code === 'KeyW') {
    keys.w = true;
    event.preventDefault();
  } else if (code === 'KeyA') {
    keys.a = true;
    event.preventDefault();
  } else if (code === 'KeyS') {
    keys.s = true;
    event.preventDefault();
  } else if (code === 'KeyD') {
    keys.d = true;
    event.preventDefault();
  } else if (code === 'ShiftLeft' || code === 'ShiftRight') {
    keys.shift = true;
  } else if (code === 'Space') {
    keys.space = true;
    event.preventDefault();
  } else if (code === 'KeyQ') {
    keys.q = true;
  } else if (code === 'KeyE') {
    keys.e = true;
  } else if (code === 'ArrowLeft') {
    keys.arrowLeft = true;
    event.preventDefault();
  } else if (code === 'ArrowRight') {
    keys.arrowRight = true;
    event.preventDefault();
  } else if (code === 'ArrowUp') {
    keys.arrowUp = true;
    event.preventDefault();
  } else if (code === 'ArrowDown') {
    keys.arrowDown = true;
    event.preventDefault();
  } else if (code === 'KeyR') {
    if (state.mode === 'playing') {
      weapon.reload();
      updateHUD();
    }
  } else if (code === 'KeyM') {
    toggleMute();
  } else if (code === 'KeyC') {
    if (state.mode === 'playing') {
      state.crouch = !state.crouch;
      showToast(state.crouch ? '蹲下' : '站立');
    }
  } else if (code === 'KeyV') {
    if (state.mode === 'playing' && marine) {
      marine.setView(marine.view === 'first' ? 'third' : 'first');
      showToast(marine.view === 'third' ? '第三人稱視角' : '第一人稱視角');
      syncCamera();
    }
  } else if (code === 'KeyP' || code === 'Escape') {
    if (state.mode === 'playing') pauseRun();
    else if (state.mode === 'paused') resumeRun();
  } else if (code === 'Enter') {
    if (state.mode === 'title' || state.mode === 'victory' || state.mode === 'defeat') startRun();
    else if (state.mode === 'paused') resumeRun();
  }
}

function onKeyUp(event) {
  const code = event.code;
  if (code === 'KeyW') keys.w = false;
  else if (code === 'KeyA') keys.a = false;
  else if (code === 'KeyS') keys.s = false;
  else if (code === 'KeyD') keys.d = false;
  else if (code === 'ShiftLeft' || code === 'ShiftRight') keys.shift = false;
  else if (code === 'Space') keys.space = false;
  else if (code === 'KeyQ') keys.q = false;
  else if (code === 'KeyE') keys.e = false;
  else if (code === 'ArrowLeft') keys.arrowLeft = false;
  else if (code === 'ArrowRight') keys.arrowRight = false;
  else if (code === 'ArrowUp') keys.arrowUp = false;
  else if (code === 'ArrowDown') keys.arrowDown = false;
}

function onMouseMove(event) {
  if (state.mode !== 'playing' || !state.pointerLocked) return;
  const dx = event.movementX || 0;
  const dy = event.movementY || 0;
  player.yaw -= dx * LOOK_SENSITIVITY;
  player.pitch -= dy * LOOK_SENSITIVITY;
  player.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, player.pitch));
  state.lookDeltaX += dx;
  syncCamera();
}

function onMouseDown(event) {
  if (state.mode !== 'playing') return;
  if (event.button === 2) {
    event.preventDefault();
    state.ads = true;
    if (!state.pointerLocked) requestPointerLock();
    return;
  }
  if (event.button !== 0) return;
  event.preventDefault();
  if (!state.pointerLocked) requestPointerLock();
  state.fireHeld = true;
  tryFire();
}

function onMouseUp(event) {
  if (event.button === 0) state.fireHeld = false;
  else if (event.button === 2) state.ads = false;
}

function onTouchLookStart(event) {
  if (event.pointerType !== 'touch') return;
  if (state.mode !== 'playing' || touch.lookId !== null) return;
  touch.lookId = event.pointerId;
  touch.lookX = event.clientX;
  touch.lookY = event.clientY;
  if (canvas.setPointerCapture) {
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch (err) {
      // Pointer capture can fail if the pointer is already released.
    }
  }
  event.preventDefault();
}

function onTouchLookMove(event) {
  if (event.pointerId !== touch.lookId) return;
  const dx = event.clientX - touch.lookX;
  const dy = event.clientY - touch.lookY;
  touch.lookX = event.clientX;
  touch.lookY = event.clientY;
  const sensitivity = LOOK_SENSITIVITY * 1.1;
  player.yaw -= dx * sensitivity;
  player.pitch -= dy * sensitivity;
  player.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, player.pitch));
  state.lookDeltaX += dx;
  syncCamera();
  event.preventDefault();
}

function onTouchLookEnd(event) {
  if (event.pointerId !== touch.lookId) return;
  touch.lookId = null;
  if (canvas.releasePointerCapture) {
    try {
      canvas.releasePointerCapture(event.pointerId);
    } catch (err) {
      // Pointer capture can fail if the pointer is already released.
    }
  }
}

function updateJoystick(event) {
  const rect = touchJoystick.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const radius = rect.width * 0.3;
  let dx = event.clientX - cx;
  let dy = event.clientY - cy;
  const dist = Math.hypot(dx, dy);
  if (dist > radius) {
    dx = (dx / dist) * radius;
    dy = (dy / dist) * radius;
  }
  touchKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  const nx = dx / radius;
  const ny = dy / radius;
  touch.moveX = nx;
  touch.moveY = -ny;
  touch.sprint = Math.hypot(nx, ny) > 0.82;
}

function onJoystickDown(event) {
  if (state.mode !== 'playing' || touch.joyId !== null) return;
  touch.joyId = event.pointerId;
  if (touchJoystick.setPointerCapture) {
    try {
      touchJoystick.setPointerCapture(event.pointerId);
    } catch (err) {
      // Pointer capture can fail if the pointer is already released.
    }
  }
  updateJoystick(event);
  event.preventDefault();
}

function onJoystickMove(event) {
  if (event.pointerId !== touch.joyId) return;
  updateJoystick(event);
  event.preventDefault();
}

function onJoystickEnd(event) {
  if (event.pointerId !== touch.joyId) return;
  touch.joyId = null;
  touch.moveX = 0;
  touch.moveY = 0;
  touch.sprint = false;
  touchKnob.style.transform = 'translate(0px, 0px)';
  if (touchJoystick.releasePointerCapture) {
    try {
      touchJoystick.releasePointerCapture(event.pointerId);
    } catch (err) {
      // Pointer capture can fail if the pointer is already released.
    }
  }
}

function bindTouchButton(button, onDown, onUp) {
  if (!button) return;
  button.addEventListener('pointerdown', (event) => {
    if (state.mode !== 'playing') return;
    event.preventDefault();
    if (button.setPointerCapture) {
      try {
        button.setPointerCapture(event.pointerId);
      } catch (err) {
        // Pointer capture can fail if the pointer is already released.
      }
    }
    button.classList.add('active');
    onDown(event);
  });
  const end = (event) => {
    button.classList.remove('active');
    if (onUp) onUp(event);
  };
  button.addEventListener('pointerup', end);
  button.addEventListener('pointercancel', end);
}

function onTouchFireDown() {
  state.fireHeld = true;
  tryFire();
}

function onTouchFireUp() {
  state.fireHeld = false;
}

function onTouchAimDown() {
  state.ads = true;
}

function onTouchAimUp() {
  state.ads = false;
}

function onTouchJumpDown() {
  keys.space = true;
}

function onTouchJumpUp() {
  keys.space = false;
}

function onTouchReloadDown() {
  weapon.reload();
  updateHUD();
}

function onTouchCrouchDown() {
  state.crouch = !state.crouch;
  showToast(state.crouch ? '蹲下' : '站立');
}

function onTouchCrouchUp() {
  syncTouchButtons();
}

function onTouchViewDown() {
  if (!marine) return;
  marine.setView(marine.view === 'first' ? 'third' : 'first');
  showToast(marine.view === 'third' ? '第三人稱視角' : '第一人稱視角');
  syncCamera();
}

function onTouchViewUp() {
  syncTouchButtons();
}

function onTouchPause(event) {
  event.preventDefault();
  if (state.mode === 'playing') pauseRun();
}

function onPointerLockChange() {
  state.pointerLocked = document.pointerLockElement === canvas;
  updatePointerHint();
}

function onPointerLockError() {
  showToast('指標鎖定失敗，可用方向鍵轉向');
}

function onVisibilityChange() {
  if (document.hidden && state.mode === 'playing') pauseRun();
}

function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, LOW_POWER ? 1.25 : 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(width, height, false);
  composer.setPixelRatio(dpr);
  composer.setSize(width, height);
  camera.aspect = width / Math.max(1, height);
  camera.updateProjectionMatrix();
}

function snapshot() {
  return {
    mode: state.mode,
    wave: state.waveIndex,
    waveActive: state.waveActive,
    waveCleared: state.waveCleared,
    waveTimer: state.waveTimer,
    spawnQueue: state.spawnQueue.length,
    enemies: enemyManager.enemies.length,
    boss: state.boss
      ? {
          health: state.boss.health,
          maxHealth: state.boss.maxHealth,
          state: state.boss.state,
          dead: state.bossDead
        }
      : null,
    bossDead: state.bossDead,
    gateProgress: arena.gateProgress,
    victoryReady: state.victoryReady,
    score: state.score,
    kills: state.kills,
    shotsFired: state.shotsFired,
    shotsHit: state.shotsHit,
    health: state.health,
    armor: state.armor,
    ammo: weapon.ammo,
    reserve: weapon.reserve,
    reloading: weapon.reloading,
    reloadProgress: weapon.reloadProgress,
    elapsed: state.elapsed,
    player: {
      x: player.pos.x,
      y: EYE_HEIGHT + player.jumpY,
      z: player.pos.z,
      yaw: player.yaw,
      pitch: player.pitch
    },
    view: marine ? marine.view : 'first',
    crouch: state.crouch,
    ads: state.ads,
    jumpY: player.jumpY,
    lean: state.lean,
    render: {
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles
    },
    pointerLocked: state.pointerLocked
  };
}

function aimAtNearestEnemy() {
  let best = null;
  let bestDist = Infinity;
  for (const enemy of enemyManager.enemies) {
    if (enemy.state === 'dead') continue;
    const dx = enemy.root.position.x - player.pos.x;
    const dz = enemy.root.position.z - player.pos.z;
    const dist = dx * dx + dz * dz;
    if (dist < bestDist) {
      bestDist = dist;
      best = enemy;
    }
  }
  if (!best) return null;
  const s = best.root.scale.x;
  const ry = best.root.rotation.y;
  const fx = Math.sin(ry);
  const fz = Math.cos(ry);
  const tx = best.root.position.x + fx * 0.08 * s;
  const tz = best.root.position.z + fz * 0.08 * s;
  const ty = 1.05 * s;
  const dx = tx - player.pos.x;
  const dy = ty - EYE_HEIGHT;
  const dz = tz - player.pos.z;
  player.yaw = Math.atan2(-dx, -dz);
  player.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, Math.atan2(dy, Math.hypot(dx, dz))));
  syncCamera();
  return { enemy: best.type, dist: Math.sqrt(bestDist), yaw: player.yaw, pitch: player.pitch };
}

function installQA() {
  window.__qa = {
    snapshot: () => snapshot(),
    aimAtNearestEnemy: () => aimAtNearestEnemy(),
    fire: () => {
      state.fireHeld = false;
      tryFire();
      return snapshot();
    },
    reload: () => {
      const ok = weapon.reload();
      updateHUD();
      return ok;
    },
    look: (yaw, pitch) => {
      player.yaw = yaw;
      player.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, pitch));
      syncCamera();
      return snapshot();
    },
    teleport: (x, z) => {
      player.pos.set(x, 0, z);
      resolveCircle(player.pos, PLAYER_RADIUS, arena.obstacles);
      syncCamera();
      return snapshot();
    },
    killAllEnemies: () => {
      for (const enemy of enemyManager.enemies) {
        if (enemy.state === 'dead') continue;
        const killed = enemyManager.damage(enemy, 99999, false);
        if (killed) {
          state.kills += 1;
          state.score += BODY_SCORE;
          if (enemy.isBoss) {
            state.bossDead = true;
            state.bossDeathTimer = 0;
            state.score += BOSS_SCORE;
          }
        }
      }
      updateHUD();
      return snapshot();
    },
    setHealth: (value) => {
      state.health = Math.max(0, Math.min(MAX_HEALTH, value));
      updateHUD();
      return snapshot();
    },
    setArmor: (value) => {
      state.armor = Math.max(0, Math.min(MAX_ARMOR, value));
      updateHUD();
      return snapshot();
    },
    setAmmo: (mag, reserve) => {
      weapon.setAmmo(mag, reserve);
      updateHUD();
      return snapshot();
    },
    setBossHealth: (value) => {
      if (state.boss) {
        state.boss.health = Math.max(0, Math.min(state.boss.maxHealth, value));
        updateHUD();
      }
      return snapshot();
    },
    damagePlayer: (amount) => {
      takeDamage(amount);
      return snapshot();
    },
    spawnBossNow: () => {
      enemyManager.clear();
      state.waveIndex = WAVES.length - 1;
      state.waveActive = true;
      state.waveCleared = false;
      state.waveTimer = 0;
      state.spawnQueue.length = 0;
      state.boss = enemyManager.spawn('boss', ARENA.bossSpawn.clone());
      state.bossDead = false;
      state.bossDeathTimer = 0;
      state.gateOpened = false;
      state.victoryReady = false;
      arena.reset();
      updateHUD();
      return snapshot();
    },
    openGate: () => {
      arena.openGate();
      arena.setExtractionActive(true);
      state.gateOpened = true;
      state.victoryReady = true;
      updateHUD();
      return snapshot();
    },
    setExtractionActive: (active) => {
      arena.setExtractionActive(active);
      return snapshot();
    },
    startWave: (index) => {
      beginWave(Math.max(0, Math.min(WAVES.length - 1, index)));
      return snapshot();
    },
    getEnemyPositions: () =>
      enemyManager.enemies.map((e) => ({
        type: e.type,
        x: e.root.position.x,
        y: e.root.position.y,
        z: e.root.position.z,
        state: e.state,
        health: e.health,
        scale: e.root.scale.x
      })),
    renderInfo: () => ({
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures
    }),
    setMode: (mode) => {
      setMode(mode);
      return snapshot();
    },
    setView: (view) => {
      if (marine) {
        marine.setView(view);
        syncCamera();
      }
      return snapshot();
    },
    setCrouch: (value) => {
      state.crouch = !!value;
      return snapshot();
    },
    setAds: (value) => {
      state.ads = !!value;
      return snapshot();
    },
    jump: () => {
      if (player.grounded) {
        player.vy = 5.2;
        player.grounded = false;
      }
      return snapshot();
    },
    getPlayerState: () => ({
      view: marine ? marine.view : 'first',
      crouchAmount: marine ? marine.crouchAmount : 0,
      adsAmount: marine ? marine.adsAmount : 0,
      leanAmount: marine ? marine.leanAmount : 0,
      jumpAmount: marine ? marine.jumpAmount : 0,
      moveAmount: marine ? marine.moveAmount : 0,
      walkPhase: marine ? marine.walkPhase : 0,
      rootVisible: marine ? marine.root.visible : false,
      weaponVisible: weapon.group.visible,
      cameraPos: camera.position.toArray(),
      cameraRot: [camera.rotation.x, camera.rotation.y, camera.rotation.z],
      fov: camera.fov
    }),
    startRun: () => {
      startRun();
      return snapshot();
    },
    pause: () => {
      pauseRun();
      return snapshot();
    },
    resume: () => {
      resumeRun();
      return snapshot();
    },
    triggerVictory: () => {
      triggerVictory();
      return snapshot();
    },
    triggerDefeat: () => {
      triggerDefeat();
      return snapshot();
    }
  };
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  if (state.mode === 'playing') {
    update(dt);
  } else if (state.mode === 'title' || state.mode === 'victory' || state.mode === 'defeat') {
    state.ambientTime += dt;
    arena.update(dt, state.ambientTime);
    updateImpacts(dt);
  }
  renderer.info.reset();
  composer.render();
}

async function init() {
  try {
    loadingStatus.textContent = '正在建立渲染器…';
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, LOW_POWER ? 1.25 : 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.info.autoReset = false;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x06070a);
    scene.fog = new THREE.FogExp2(0x06070a, 0.014);

    camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 120);
    camera.rotation.order = 'YXZ';
    camera.position.set(0, EYE_HEIGHT, 22);
    scene.add(camera);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.18;
    pmrem.dispose();

    loadingStatus.textContent = '正在生成材質貼圖…';
    textures = createTextures();

    loadingStatus.textContent = '正在建造空間廢船…';
    arena = createArena(scene, textures);

    audio = createAudio();

    loadingStatus.textContent = '正在載入爆彈槍…';
    weapon = await createWeapon({ camera, textures, audio });

    loadingStatus.textContent = '正在載入異形蟲群…';
    enemyManager = await createEnemyManager({ scene });

    loadingStatus.textContent = '正在載入 Retributor…';
    marine = await createPlayer({ scene, camera, textures, audio, weapon });
    loadingStatus.textContent = '準備完成';

    // Mounted beyond the muzzle so the forward cone lights the hulk but does not
    // overexpose the bolter held in front of the camera.
    const flashlight = new THREE.SpotLight(0xffe2c4, 22, 45, Math.PI / 7, 0.55, 1.2);
    flashlight.position.set(0.25, -0.15, -2.8);
    flashlight.target.position.set(0, 0, -15);
    camera.add(flashlight);
    camera.add(flashlight.target);

    for (let i = 0; i < IMPACT_POOL; i++) {
      const mat = new THREE.SpriteMaterial({
        map: textures.spark,
        color: 0xffffff,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        opacity: 0
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.scale.setScalar(0.2);
      sprite.userData = {
        life: 0,
        maxLife: 0.35,
        baseScale: 0.2,
        velocity: new THREE.Vector3()
      };
      scene.add(sprite);
      impacts.push(sprite);
    }

    composer = new EffectComposer(renderer);
    composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, LOW_POWER ? 1.25 : 2));
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      LOW_POWER ? 0.35 : 0.55,
      0.6,
      0.85
    );
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    resetRun();
    resize();
    setMode('title');
    window.__game = { snapshot };
    window.__gameReady = true;
    if (new URLSearchParams(window.location.search).has('qa')) installQA();
    lastFrame = performance.now();
    requestAnimationFrame(frame);
  } catch (err) {
    console.error(err);
    showError(err && err.message ? err.message : String(err));
  }
}

window.addEventListener('resize', resize);
window.addEventListener('keydown', onKeyDown);
window.addEventListener('keyup', onKeyUp);
window.addEventListener('mousemove', onMouseMove);
window.addEventListener('mouseup', onMouseUp);
window.addEventListener('pointerlockchange', onPointerLockChange);
window.addEventListener('pointerlockerror', onPointerLockError);
window.addEventListener('visibilitychange', onVisibilityChange);
canvas.addEventListener('mousedown', onMouseDown);
canvas.addEventListener('contextmenu', (event) => event.preventDefault());
btnStart.addEventListener('click', startRun);
btnResume.addEventListener('click', resumeRun);
btnVictoryRestart.addEventListener('click', startRun);
btnDefeatRestart.addEventListener('click', startRun);
btnRetry.addEventListener('click', () => window.location.reload());
btnMute.addEventListener('click', toggleMute);
canvas.addEventListener('pointerdown', onTouchLookStart);
canvas.addEventListener('pointermove', onTouchLookMove);
canvas.addEventListener('pointerup', onTouchLookEnd);
canvas.addEventListener('pointercancel', onTouchLookEnd);
touchJoystick.addEventListener('pointerdown', onJoystickDown);
touchJoystick.addEventListener('pointermove', onJoystickMove);
touchJoystick.addEventListener('pointerup', onJoystickEnd);
touchJoystick.addEventListener('pointercancel', onJoystickEnd);
bindTouchButton(touchFire, onTouchFireDown, onTouchFireUp);
bindTouchButton(touchAim, onTouchAimDown, onTouchAimUp);
bindTouchButton(touchJump, onTouchJumpDown, onTouchJumpUp);
bindTouchButton(touchReload, onTouchReloadDown, null);
bindTouchButton(touchCrouch, onTouchCrouchDown, onTouchCrouchUp);
bindTouchButton(touchView, onTouchViewDown, onTouchViewUp);
touchPause.addEventListener('pointerdown', onTouchPause);

init();
