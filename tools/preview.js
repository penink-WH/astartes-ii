import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const params = new URLSearchParams(location.search);
const requested = params.get('model');
const modelName = requested === 'xenos' ? 'xenos' : requested === 'marine' ? 'marine' : 'bolter';

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0c0e);
scene.fog = new THREE.Fog(0x0b0c0e, 6, 14);

const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.05, 40);
camera.position.set(0.55, 0.18, 0.95);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.18;

const key = new THREE.DirectionalLight(0xffe6c8, 2.7);
key.position.set(3.5, 5.5, 4.5);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
key.shadow.camera.near = 0.1;
key.shadow.camera.far = 20;
key.shadow.camera.left = -3;
key.shadow.camera.right = 3;
key.shadow.camera.top = 3;
key.shadow.camera.bottom = -3;
key.shadow.bias = -0.0005;
scene.add(key);

const fill = new THREE.DirectionalLight(0x8fb6ff, 0.9);
fill.position.set(-4, 2.5, -3);
scene.add(fill);

const rim = new THREE.SpotLight(0xff9a6a, 12, 12, Math.PI / 5, 0.6, 1.5);
rim.position.set(0, 3.2, -4.5);
rim.target.position.set(0, 0.9, 0);
scene.add(rim);
scene.add(rim.target);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(18, 18),
  new THREE.MeshStandardMaterial({ color: 0x1a1c20, metalness: 0.35, roughness: 0.78 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Subtle circular plinth ring for grounding.
const ring = new THREE.Mesh(
  new THREE.TorusGeometry(1.55, 0.012, 8, 96),
  new THREE.MeshStandardMaterial({ color: 0x5a4632, metalness: 0.9, roughness: 0.35 })
);
ring.rotation.x = Math.PI / 2;
ring.position.y = 0.004;
scene.add(ring);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 0.6;
controls.maxDistance = 9;
controls.target.set(0, -0.06, -0.35);

const views = {
  bolter: {
    hero: { pos: [0.55, 0.18, 0.95], target: [0, -0.06, -0.35] },
    side: { pos: [1.15, 0.1, -0.35], target: [0, -0.06, -0.35] },
    muzzle: { pos: [0, 0.08, -1.75], target: [0, -0.06, -0.55] },
    top: { pos: [0, 0.95, -0.35], target: [0, -0.1, -0.35] },
    grip: { pos: [-0.5, -0.1, 0.65], target: [0, -0.12, -0.18] }
  },
  xenos: {
    hero: { pos: [2.4, 1.7, 3.4], target: [0, 1.05, 0] },
    front: { pos: [0, 1.3, 4.2], target: [0, 1.05, 0] },
    side: { pos: [4.0, 1.3, 0], target: [0, 1.05, 0] },
    back: { pos: [0, 1.4, -4.2], target: [0, 1.05, 0] },
    top: { pos: [0, 4.0, 0.01], target: [0, 1.0, 0] }
  },
  marine: {
    hero: { pos: [2.4, 1.7, -3.4], target: [0, 1.05, 0] },
    front: { pos: [0, 1.3, -4.2], target: [0, 1.05, 0] },
    side: { pos: [4.0, 1.3, 0], target: [0, 1.05, 0] },
    back: { pos: [0, 1.4, 4.2], target: [0, 1.05, 0] },
    top: { pos: [0, 4.0, 0.01], target: [0, 1.0, 0] }
  }
};

window.__setView = (name) => {
  const v = views[modelName][name] || views[modelName].hero;
  camera.position.set(...v.pos);
  controls.target.set(...v.target);
  controls.update();
};

window.__modelInfo = null;
window.__ready = false;
window.__error = null;

const loader = new GLTFLoader();
loader.load(
  `../src/assets/${modelName}.glb`,
  (gltf) => {
    const root = gltf.scene;
    root.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    scene.add(root);

    const box = new THREE.Box3().setFromObject(root);
    let meshes = 0;
    let materials = new Set();
    let textures = new Set();
    root.traverse((obj) => {
      if (obj.isMesh) {
        meshes++;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          materials.add(m.name || m.uuid);
          for (const keyName of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) {
            if (m[keyName]) textures.add(m[keyName].uuid);
          }
        }
      }
    });

    if (modelName === 'bolter') {
      ground.position.y = box.min.y - 0.002;
      ring.position.y = ground.position.y + 0.006;
      ring.scale.setScalar(0.55);
      ring.position.z = -0.35;
    } else {
      ground.position.y = 0;
      ring.position.y = 0.006;
      ring.scale.setScalar(1.0);
    }

    window.__modelInfo = {
      name: modelName,
      meshes,
      materials: materials.size,
      textures: textures.size,
      bboxMin: box.min.toArray(),
      bboxMax: box.max.toArray(),
      size: box.getSize(new THREE.Vector3()).toArray()
    };
    window.__setView('hero');
    window.__ready = true;
  },
  undefined,
  (err) => {
    window.__error = String(err && err.message ? err.message : err);
    console.error('Preview load failed:', err);
  }
);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});
