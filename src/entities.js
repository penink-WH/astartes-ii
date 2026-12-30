import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { XENOS_GLB_BASE64 } from './assets.js';
import { resolveCircle } from './arena.js';

const FLASH_COLOR = new THREE.Color(0x8dff4a);
const BOSS_GLOW = new THREE.Color(0x2a0508);

function decodeBase64(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function loadXenos() {
  return new Promise((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.parse(decodeBase64(XENOS_GLB_BASE64), '', (gltf) => resolve(gltf.scene), reject);
  });
}

function cloneMaterials(root, isBoss) {
  const owned = [];
  root.traverse((node) => {
    if (!node.isMesh) return;
    const cloneOne = (mat) => {
      const m = mat.clone();
      m.userData.baseEmissive = m.emissive.clone();
      m.userData.baseEmissiveIntensity = m.emissiveIntensity;
      if (isBoss) {
        m.color.multiplyScalar(0.82);
        if (m.emissive.getHex() === 0) {
          m.emissive.copy(BOSS_GLOW);
          m.emissiveIntensity = 0.35;
          m.userData.baseEmissive.copy(BOSS_GLOW);
          m.userData.baseEmissiveIntensity = 0.35;
        }
      }
      owned.push(m);
      return m;
    };
    if (Array.isArray(node.material)) node.material = node.material.map(cloneOne);
    else node.material = cloneOne(node.material);
  });
  return owned;
}

function makeEnemy(root, template, type, position, scene) {
  const isBoss = type === 'boss';
  const scale = isBoss ? 1.85 : 1.0;
  const ownedMaterials = cloneMaterials(root, isBoss);

  const parts = {};
  root.traverse((node) => {
    if (node.name) parts[node.name] = node;
    if (node.isMesh) {
      node.castShadow = true;
      node.receiveShadow = true;
      node.frustumCulled = true;
    }
  });

  root.position.copy(position);
  root.position.y = 0;
  root.rotation.set(0, 0, 0);
  root.scale.setScalar(0.01);
  root.name = isBoss ? 'Broodlord' : 'Xenos';
  scene.add(root);

  return {
    root,
    parts,
    ownedMaterials,
    type,
    isBoss,
    scale,
    health: isBoss ? 820 : 90,
    maxHealth: isBoss ? 820 : 90,
    speed: isBoss ? 2.0 : 2.6,
    damage: isBoss ? 22 : 12,
    attackRange: isBoss ? 2.7 : 1.7,
    radius: isBoss ? 0.95 : 0.55,
    height: isBoss ? 3.5 : 1.9,
    state: 'spawn',
    spawnTimer: 0,
    attackTimer: 0,
    attackCooldown: 0.4,
    damageApplied: false,
    hitFlash: 0,
    deadTimer: 0,
    walkPhase: Math.random() * Math.PI * 2,
    idlePhase: Math.random() * Math.PI * 2,
    moving: false,
    removed: false
  };
}

export async function createEnemyManager({ scene }) {
  const template = await loadXenos();
  template.updateMatrixWorld(true);
  const enemies = [];

  function spawn(type, position) {
    const root = template.clone(true);
    const enemy = makeEnemy(root, template, type, position, scene);
    enemies.push(enemy);
    return enemy;
  }

  function applyFlash(enemy, dt) {
    if (enemy.hitFlash <= 0) return;
    enemy.hitFlash = Math.max(0, enemy.hitFlash - dt * 7);
    const t = enemy.hitFlash;
    for (const m of enemy.ownedMaterials) {
      if (t > 0) {
        m.emissive.copy(FLASH_COLOR);
        m.emissiveIntensity = 1.8 * t;
      } else {
        m.emissive.copy(m.userData.baseEmissive);
        m.emissiveIntensity = m.userData.baseEmissiveIntensity;
      }
    }
  }

  function animate(enemy, dt, time, attacking) {
    const p = enemy.parts;
    const speedFactor = enemy.moving ? 1 : 0.25;
    enemy.walkPhase += dt * enemy.speed * 2.6 * speedFactor;
    const swing = Math.sin(enemy.walkPhase);
    const idle = Math.sin(time * 1.1 + enemy.idlePhase);

    if (p.legL) p.legL.rotation.x = swing * 0.55 * speedFactor;
    if (p.legR) p.legR.rotation.x = -swing * 0.55 * speedFactor;

    if (attacking) {
      const t = Math.min(1, enemy.attackTimer / 0.55);
      const strike = Math.sin(t * Math.PI);
      if (p.armL) p.armL.rotation.x = -0.35 - strike * 1.05;
      if (p.armR) p.armR.rotation.x = -0.35 - Math.sin(Math.min(1, t * 1.12) * Math.PI) * 1.05;
      if (p.armLowL) p.armLowL.rotation.x = -strike * 0.85;
      if (p.armLowR) p.armLowR.rotation.x = -Math.sin(Math.min(1, t * 1.12) * Math.PI) * 0.85;
    } else {
      if (p.armL) p.armL.rotation.x = -swing * 0.3 * speedFactor + idle * 0.04;
      if (p.armR) p.armR.rotation.x = swing * 0.3 * speedFactor - idle * 0.04;
      if (p.armLowL) p.armLowL.rotation.x = -swing * 0.18 * speedFactor;
      if (p.armLowR) p.armLowR.rotation.x = swing * 0.18 * speedFactor;
    }

    if (p.tail) {
      p.tail.rotation.y = Math.sin(time * 1.8 + enemy.idlePhase) * 0.22;
      p.tail.rotation.x = Math.sin(time * 1.3 + enemy.idlePhase) * 0.08;
    }
    if (p.head) {
      p.head.rotation.y = Math.sin(time * 1.25 + enemy.idlePhase) * 0.12;
      p.head.rotation.x = Math.sin(time * 0.9 + enemy.idlePhase) * 0.05;
    }
  }

  function update(dt, playerPos, obstacles, onDamage) {
    for (let i = enemies.length - 1; i >= 0; i--) {
      const enemy = enemies[i];
      const root = enemy.root;

      if (enemy.state === 'dead') {
        enemy.deadTimer += dt;
        const fall = Math.min(1, enemy.deadTimer / 0.9);
        const eased = fall * fall * (3 - 2 * fall);
        root.rotation.x = 1.35 * eased;
        root.position.y = -0.35 * eased;
        applyFlash(enemy, dt);
        if (enemy.deadTimer > 1.5) {
          scene.remove(root);
          for (const m of enemy.ownedMaterials) m.dispose();
          enemy.removed = true;
          enemies.splice(i, 1);
        }
        continue;
      }

      applyFlash(enemy, dt);
      enemy.attackCooldown = Math.max(0, enemy.attackCooldown - dt);

      if (enemy.state === 'spawn') {
        enemy.spawnTimer += dt;
        const grow = Math.min(1, enemy.spawnTimer / 0.7);
        root.scale.setScalar(enemy.scale * grow);
        if (grow >= 1) enemy.state = 'chase';
        animate(enemy, dt, performance.now() / 1000, false);
        continue;
      }

      const dx = playerPos.x - root.position.x;
      const dz = playerPos.z - root.position.z;
      const dist = Math.hypot(dx, dz) || 0.0001;
      root.rotation.y = Math.atan2(dx, dz);

      let attacking = false;
      if (enemy.state === 'attack') {
        attacking = true;
        enemy.attackTimer += dt;
        if (!enemy.damageApplied && enemy.attackTimer >= 0.3) {
          enemy.damageApplied = true;
          if (dist <= enemy.attackRange + 0.85) onDamage(enemy.damage, enemy);
        }
        if (enemy.attackTimer >= 0.55) {
          enemy.state = 'chase';
          enemy.attackTimer = 0;
        }
      } else {
        if (dist <= enemy.attackRange * 0.92 && enemy.attackCooldown <= 0) {
          enemy.state = 'attack';
          enemy.attackTimer = 0;
          enemy.damageApplied = false;
          enemy.attackCooldown = 1.1;
          attacking = true;
        } else if (dist > enemy.attackRange * 0.88) {
          const step = Math.min(enemy.speed * dt, dist - enemy.attackRange * 0.85);
          root.position.x += (dx / dist) * step;
          root.position.z += (dz / dist) * step;
          enemy.moving = true;
        } else {
          enemy.moving = false;
        }
      }

      // Separation from other enemies.
      for (let j = 0; j < enemies.length; j++) {
        if (j === i) continue;
        const other = enemies[j];
        if (other.state === 'dead' || other.state === 'spawn') continue;
        const ox = root.position.x - other.root.position.x;
        const oz = root.position.z - other.root.position.z;
        const minDist = enemy.radius + other.radius + 0.35;
        const dSq = ox * ox + oz * oz;
        if (dSq < minDist * minDist && dSq > 0.0001) {
          const d = Math.sqrt(dSq);
          const push = (minDist - d) * 0.5;
          root.position.x += (ox / d) * push;
          root.position.z += (oz / d) * push;
        }
      }

      resolveCircle(root.position, enemy.radius, obstacles);
      animate(enemy, dt, performance.now() / 1000, attacking);
    }
  }

  function damage(enemy, amount, headshot) {
    if (enemy.state === 'dead') return false;
    enemy.health -= amount;
    enemy.hitFlash = 1;
    if (enemy.health <= 0) {
      enemy.health = 0;
      enemy.state = 'dead';
      enemy.deadTimer = 0;
      enemy.moving = false;
      return true;
    }
    return false;
  }

  function clear() {
    for (const enemy of enemies) {
      scene.remove(enemy.root);
      for (const m of enemy.ownedMaterials) m.dispose();
    }
    enemies.length = 0;
  }

  function dispose() {
    clear();
  }

  return {
    spawn,
    update,
    damage,
    clear,
    dispose,
    enemies,
    get boss() { return enemies.find((e) => e.isBoss) || null; }
  };
}
