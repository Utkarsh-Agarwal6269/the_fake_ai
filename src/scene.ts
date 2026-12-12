import * as THREE from 'three';
import { createProceduralTextures } from './textures';

export interface FacilityScene {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  primaryLight: THREE.SpotLight;
  core: THREE.Mesh;
  orbitalRing: THREE.Mesh;
  updateTerminal: (delta: number) => void;
}

function addStaticMesh<T extends THREE.Mesh>(mesh: T, scene: THREE.Scene): T {
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

export function createFacilityScene(aspect: number): FacilityScene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#05070b');
  scene.fog = new THREE.Fog('#080c11', 19, 52);

  const camera = new THREE.PerspectiveCamera(72, aspect, 0.08, 90);
  camera.position.set(0, 1.65, 12);

  const textures = createProceduralTextures();
  textures.concreteColor.repeat.set(2, 1.4);
  textures.concreteBump.repeat.set(2, 1.4);
  textures.floorColor.repeat.set(2, 6);
  textures.floorRoughness.repeat.set(2, 6);

  const concrete = new THREE.MeshStandardMaterial({
    map: textures.concreteColor,
    bumpMap: textures.concreteBump,
    bumpScale: 0.075,
    roughness: 0.88,
    metalness: 0.04,
  });
  const floorMaterial = new THREE.MeshStandardMaterial({
    map: textures.floorColor,
    roughnessMap: textures.floorRoughness,
    roughness: 0.19,
    metalness: 0.42,
  });
  const steel = new THREE.MeshStandardMaterial({
    color: '#59636a',
    bumpMap: textures.steelBump,
    bumpScale: 0.035,
    metalness: 0.86,
    roughness: 0.3,
  });
  const darkSteel = new THREE.MeshStandardMaterial({
    color: '#171f25',
    metalness: 0.82,
    roughness: 0.26,
  });

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(11, 32), floorMaterial);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, 0);
  addStaticMesh(floor, scene);

  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(11, 32),
    new THREE.MeshStandardMaterial({ color: '#242a2d', roughness: 0.96, metalness: 0.08 }),
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, 4.2, 0);
  addStaticMesh(ceiling, scene);

  for (const x of [-5.5, 5.5]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(32, 4.2), concrete);
    wall.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2;
    wall.position.set(x, 2.1, 0);
    addStaticMesh(wall, scene);
  }

  for (const z of [-16, 16]) {
    const endWall = new THREE.Mesh(new THREE.PlaneGeometry(11, 4.2), concrete);
    endWall.position.set(0, 2.1, z);
    endWall.rotation.y = z < 0 ? 0 : Math.PI;
    addStaticMesh(endWall, scene);
  }

  for (const z of [-12, -6, 0, 6, 12]) {
    for (const x of [-4.6, 4.6]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.62, 4.05, 0.72), steel);
      pillar.position.set(x, 2.025, z);
      addStaticMesh(pillar, scene);

      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.14, 0.88), darkSteel);
      foot.position.set(x, 0.07, z);
      addStaticMesh(foot, scene);
    }
  }

  const stripMaterial = new THREE.MeshBasicMaterial({ color: '#b8f5ff' });
  for (const x of [-2.2, 2.2]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.035, 28), stripMaterial);
    strip.position.set(x, 4.13, 0);
    addStaticMesh(strip, scene);
  }

  scene.add(new THREE.HemisphereLight('#a9d8e6', '#1d252b', 0.72));
  const fillLightA = new THREE.PointLight('#75c8da', 18, 15, 2);
  fillLightA.position.set(-3.2, 3.3, 3);
  scene.add(fillLightA);
  const fillLightB = new THREE.PointLight('#8fa9c8', 12, 14, 2);
  fillLightB.position.set(3.2, 3.1, -8);
  scene.add(fillLightB);
  const stripGlow = new THREE.PointLight('#b9f4ff', 24, 20, 1.8);
  stripGlow.position.set(0, 3.85, 0);
  scene.add(stripGlow);

  const primaryLight = new THREE.SpotLight('#d5f7ff', 180, 34, Math.PI / 5.5, 0.45, 1.4);
  primaryLight.position.set(0, 3.92, 8);
  primaryLight.target.position.set(0, 0.4, -5);
  primaryLight.castShadow = true;
  primaryLight.shadow.mapSize.set(2048, 2048);
  primaryLight.shadow.bias = -0.0005;
  primaryLight.shadow.camera.near = 0.5;
  primaryLight.shadow.camera.far = 38;
  primaryLight.shadow.camera.fov = 58;
  scene.add(primaryLight, primaryLight.target);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.36, 1.7), darkSteel);
  plinth.position.set(0, 0.18, -3);
  addStaticMesh(plinth, scene);
  const monolith = new THREE.Mesh(new THREE.BoxGeometry(1.25, 2.8, 0.74), steel);
  monolith.position.set(0, 1.76, -3);
  addStaticMesh(monolith, scene);
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.34, 1),
    new THREE.MeshStandardMaterial({
      color: '#77f5ff',
      emissive: '#06cbe5',
      emissiveIntensity: 3.4,
      metalness: 0.25,
      roughness: 0.12,
    }),
  );
  core.position.set(0, 2.12, -2.58);
  scene.add(core);
  const orbitalRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.64, 0.018, 8, 64),
    new THREE.MeshStandardMaterial({
      color: '#7deeff',
      emissive: '#1aa8ba',
      emissiveIntensity: 1.8,
      metalness: 0.8,
      roughness: 0.2,
    }),
  );
  orbitalRing.position.copy(core.position);
  orbitalRing.rotation.set(0.85, 0, 0.35);
  scene.add(orbitalRing);
  const coreLight = new THREE.PointLight('#28ddeb', 18, 7, 2);
  coreLight.position.copy(core.position);
  scene.add(coreLight);

  const terminalCanvas = document.createElement('canvas');
  terminalCanvas.width = 256;
  terminalCanvas.height = 128;
  const terminalContext = terminalCanvas.getContext('2d');
  if (!terminalContext) throw new Error('Canvas 2D context is unavailable for the terminal display.');
  const terminalTexture = new THREE.CanvasTexture(terminalCanvas);
  terminalTexture.colorSpace = THREE.SRGBColorSpace;
  terminalTexture.anisotropy = 8;
  const terminalMaterial = new THREE.MeshBasicMaterial({
    map: terminalTexture,
    side: THREE.DoubleSide,
  });
  const terminal = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.85), terminalMaterial);
  terminal.position.set(5.43, 2.35, 1);
  terminal.rotation.y = -Math.PI / 2;
  addStaticMesh(terminal, scene);

  const drawTerminal = (seconds: number): void => {
    terminalContext.fillStyle = '#07141a';
    terminalContext.fillRect(0, 0, 256, 128);
    terminalContext.strokeStyle = '#38d3df';
    terminalContext.lineWidth = 2;
    terminalContext.strokeRect(5, 5, 246, 118);
    terminalContext.fillStyle = '#8af3f3';
    terminalContext.font = 'bold 16px monospace';
    terminalContext.fillText('SECTOR 01 //', 16, 34);
    terminalContext.fillText('RECEPTION', 16, 54);
    terminalContext.fillStyle = '#d7ffff';
    terminalContext.font = 'bold 27px monospace';
    terminalContext.fillText(`09:00:${String(seconds).padStart(2, '0')}`, 16, 94);
    terminalTexture.needsUpdate = true;
  };
  drawTerminal(59);

  let countdownElapsed = 0;
  let displayedSeconds = 59;
  const updateTerminal = (delta: number): void => {
    if (displayedSeconds === 0) return;
    countdownElapsed += delta;
    if (countdownElapsed >= 1) {
      const elapsedSeconds = Math.floor(countdownElapsed);
      countdownElapsed -= elapsedSeconds;
      displayedSeconds = Math.max(0, displayedSeconds - elapsedSeconds);
      drawTerminal(displayedSeconds);
    }
  };

  return { scene, camera, primaryLight, core, orbitalRing, updateTerminal };
}
