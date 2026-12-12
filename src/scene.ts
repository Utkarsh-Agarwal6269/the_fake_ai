import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { WalkableArea } from './controls';
import type { InteractiveTarget } from './interaction';
import type { CameraRevealTarget } from './tools';
import { createProceduralTextures } from './textures';

export interface FacilityRoom extends WalkableArea {
  id: string;
  name: string;
}

export interface FacilityScene {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  primaryLight: THREE.SpotLight;
  hemisphere: THREE.HemisphereLight;
  ceilingLights: THREE.Mesh[];
  core: THREE.Mesh;
  orbitalRing: THREE.Mesh;
  rooms: FacilityRoom[];
  walkableAreas: WalkableArea[];
  interactiveTargets: InteractiveTarget[];
  cameraRevealTargets: CameraRevealTarget[];
  setRenderingTier: (tier: 1 | 2 | 3) => void;
  updateTerminal: (delta: number) => void;
  updateAnomalies: (delta: number, camera: THREE.Camera) => boolean;
}

const ROOM_SIZE = {
  wallHeight: 4.2,
  reception: { minX: -5.5, maxX: 5.5, minZ: -4, maxZ: 18 },
  connectorOne: { minX: -2.2, maxX: 2.2, minZ: -6, maxZ: -4 },
  testing: { minX: -8, maxX: 8, minZ: -25, maxZ: -6 },
  connectorTwo: { minX: -2.2, maxX: 2.2, minZ: -27, maxZ: -25 },
  observation: { minX: -8, maxX: 8, minZ: -47, maxZ: -27 },
} as const;

const ROOMS: FacilityRoom[] = [
  { id: 'sector-01', roomId: 'sector-01', name: 'Sector 01 — Reception Lobby', ...ROOM_SIZE.reception, isRoom: true },
  { id: 'sector-02', roomId: 'sector-02', name: 'Sector 02 — Cognitive Testing Wing', ...ROOM_SIZE.testing, isRoom: true },
  { id: 'sector-03', roomId: 'sector-03', name: 'Sector 03 — Observation Room', ...ROOM_SIZE.observation, isRoom: true },
];

const WALKABLE_AREAS: WalkableArea[] = [
  ...ROOMS,
  {
    roomId: 'sector-01',
    ...ROOM_SIZE.connectorOne,
    maxZ: ROOM_SIZE.connectorOne.maxZ + 0.66,
    minZ: ROOM_SIZE.connectorOne.minZ - 0.66,
    isRoom: false,
  },
  {
    roomId: 'sector-02',
    ...ROOM_SIZE.connectorTwo,
    minZ: ROOM_SIZE.connectorTwo.minZ - 0.66,
    maxZ: ROOM_SIZE.connectorTwo.maxZ + 0.66,
    isRoom: false,
  },
];

interface StaticMeshBucket {
  material: THREE.Material;
  castShadow: boolean;
  geometries: THREE.BufferGeometry[];
}

const staticMeshBuckets = new Map<string, StaticMeshBucket>();

function addStaticMesh<T extends THREE.Mesh>(
  mesh: T,
  scene: THREE.Scene,
  castShadow = false,
  mergeable = true,
): T {
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  if (!mergeable || mesh.material instanceof THREE.Material && mesh.material.transparent) {
    scene.add(mesh);
    return mesh;
  }
  if (Array.isArray(mesh.material)) {
    scene.add(mesh);
    return mesh;
  }

  const key = `${mesh.material.uuid}:${castShadow}`;
  let bucket = staticMeshBuckets.get(key);
  if (!bucket) {
    bucket = { material: mesh.material, castShadow, geometries: [] };
    staticMeshBuckets.set(key, bucket);
  }
  const geometry = mesh.geometry.clone();
  geometry.applyMatrix4(mesh.matrix);
  bucket.geometries.push(geometry);
  return mesh;
}

function addMergedStaticMeshes(scene: THREE.Scene): void {
  for (const bucket of staticMeshBuckets.values()) {
    const geometry = mergeGeometries(bucket.geometries, false);
    if (!geometry) throw new Error('Unable to combine static facility geometry.');
    const mesh = new THREE.Mesh(geometry, bucket.material);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = true;
    scene.add(mesh);
    for (const source of bucket.geometries) source.dispose();
  }
  staticMeshBuckets.clear();
}

function addBox(
  scene: THREE.Scene,
  geometry: THREE.BoxGeometry,
  material: THREE.Material,
  position: THREE.Vector3,
  castShadow = false,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(position);
  return addStaticMesh(mesh, scene, castShadow);
}

function addRoomShell(
  scene: THREE.Scene,
  material: THREE.Material,
  ceilingMaterial: THREE.Material,
  floorMaterial: THREE.Material,
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
): void {
  const width = bounds.maxX - bounds.minX;
  const length = bounds.maxZ - bounds.minZ;
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerZ = (bounds.minZ + bounds.maxZ) / 2;
  const halfWall = 0.16;
  const height = ROOM_SIZE.wallHeight;

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, length), floorMaterial);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(centerX, 0, centerZ);
  addStaticMesh(floor, scene);

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(width, length), ceilingMaterial);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(centerX, height, centerZ);
  addStaticMesh(ceiling, scene);

  for (const x of [bounds.minX, bounds.maxX]) {
    addBox(
      scene,
      new THREE.BoxGeometry(halfWall, height, length + halfWall),
      material,
      new THREE.Vector3(x, height / 2, centerZ),
    );
  }
}

function addEndWall(
  scene: THREE.Scene,
  material: THREE.Material,
  aluminum: THREE.Material,
  z: number,
  halfWidth: number,
  doorHalfWidth?: number,
): void {
  const height = ROOM_SIZE.wallHeight;
  const depth = 0.16;
  if (doorHalfWidth === undefined) {
    addBox(
      scene,
      new THREE.BoxGeometry(halfWidth * 2, height, depth),
      material,
      new THREE.Vector3(0, height / 2, z),
    );
    return;
  }

  const segmentWidth = halfWidth - doorHalfWidth;
  for (const side of [-1, 1]) {
    addBox(
      scene,
      new THREE.BoxGeometry(segmentWidth, height, depth),
      material,
      new THREE.Vector3(side * (doorHalfWidth + segmentWidth / 2), height / 2, z),
    );
    addBox(
      scene,
      new THREE.BoxGeometry(0.12, height, 0.18),
      aluminum,
      new THREE.Vector3(side * doorHalfWidth, height / 2, z),
    );
  }
  addBox(
    scene,
    new THREE.BoxGeometry(doorHalfWidth * 2 + 0.12, 0.42, depth),
    material,
    new THREE.Vector3(0, height - 0.21, z),
  );
}

function addConnector(
  scene: THREE.Scene,
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  wall: THREE.Material,
  ceiling: THREE.Material,
  floor: THREE.Material,
): void {
  const width = bounds.maxX - bounds.minX;
  const length = bounds.maxZ - bounds.minZ;
  const centerZ = (bounds.minZ + bounds.maxZ) / 2;
  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(width, length), floor);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(0, 0, centerZ);
  addStaticMesh(floorMesh, scene);
  const ceilingMesh = new THREE.Mesh(new THREE.PlaneGeometry(width, length), ceiling);
  ceilingMesh.rotation.x = Math.PI / 2;
  ceilingMesh.position.set(0, ROOM_SIZE.wallHeight, centerZ);
  addStaticMesh(ceilingMesh, scene);

  for (const x of [bounds.minX, bounds.maxX]) {
    addBox(
      scene,
      new THREE.BoxGeometry(0.16, ROOM_SIZE.wallHeight, length),
      wall,
      new THREE.Vector3(x, ROOM_SIZE.wallHeight / 2, centerZ),
    );
  }
}

function drawDisplay(
  canvas: HTMLCanvasElement,
  header: string,
  lines: string[],
): void {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D context is unavailable for facility displays.');
  context.fillStyle = '#09131b';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = '#86cfda';
  context.lineWidth = 2;
  context.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);
  context.fillStyle = '#a6e7ed';
  context.font = `bold ${Math.round(canvas.height * 0.13)}px monospace`;
  context.fillText(header, 14, 30);
  context.fillStyle = '#e2e8f0';
  context.font = `${Math.round(canvas.height * 0.105)}px monospace`;
  lines.forEach((line, index) => context.fillText(line, 14, 57 + index * 20));
}

function makeHiddenMessage(text: string): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D context is unavailable for anomaly text.');
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#ff4659';
  context.font = 'bold 28px monospace';
  context.textAlign = 'center';
  context.fillText(text, 256, 57);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 0.6),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  mesh.visible = false;
  return mesh;
}

export function createFacilityScene(aspect: number): FacilityScene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#e8eef5');
  scene.fog = new THREE.Fog('#e8eef5', 22, 72);

  const camera = new THREE.PerspectiveCamera(72, aspect, 0.08, 100);
  camera.position.set(0, 1.65, 12);

  const textures = createProceduralTextures();
  textures.wallColor.repeat.set(2, 1.4);
  textures.wallBump.repeat.set(2, 1.4);
  textures.terrazzoColor.repeat.set(2, 5);
  textures.terrazzoRoughness.repeat.set(2, 5);
  textures.aluminumColor.repeat.set(1, 2);
  textures.aluminumBump.repeat.set(1, 2);

  const wallMaterial = new THREE.MeshStandardMaterial({
    map: textures.wallColor,
    bumpMap: textures.wallBump,
    bumpScale: 0.014,
    roughness: 0.62,
    metalness: 0.03,
  });
  const floorMaterial = new THREE.MeshStandardMaterial({
    map: textures.terrazzoColor,
    roughnessMap: textures.terrazzoRoughness,
    roughness: 0.33,
    metalness: 0.08,
  });
  const aluminum = new THREE.MeshStandardMaterial({
    map: textures.aluminumColor,
    bumpMap: textures.aluminumBump,
    bumpScale: 0.018,
    metalness: 0.68,
    roughness: 0.32,
  });
  const ceilingMaterial = new THREE.MeshStandardMaterial({
    color: '#f1f5f9',
    roughness: 0.82,
    metalness: 0.02,
  });
  const darkMetal = new THREE.MeshStandardMaterial({
    color: '#303b49',
    metalness: 0.72,
    roughness: 0.31,
  });
  const glassMaterial = new THREE.MeshStandardMaterial({
    color: '#b5d5e0',
    metalness: 0.08,
    roughness: 0.14,
    transparent: true,
    opacity: 0.27,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  let corridorFillLights: THREE.PointLight[] = [];
  let shadowLight: THREE.SpotLight | undefined;
  let coreGlow: THREE.PointLight | undefined;

  const setRenderingTier = (tier: 1 | 2 | 3): void => {
    const lowQuality = tier === 1;
    wallMaterial.bumpMap = lowQuality ? null : textures.wallBump;
    floorMaterial.roughnessMap = lowQuality ? null : textures.terrazzoRoughness;
    aluminum.bumpMap = lowQuality ? null : textures.aluminumBump;
    floorMaterial.roughness = lowQuality ? 0.48 : 0.33;
    scene.environmentIntensity = lowQuality ? 0.16 : 0.42;
    floorMaterial.metalness = lowQuality ? 0.02 : 0.08;
    aluminum.metalness = lowQuality ? 0.18 : 0.68;
    for (const light of corridorFillLights) light.visible = !lowQuality;
    if (shadowLight) shadowLight.visible = !lowQuality;
    if (coreGlow) coreGlow.visible = !lowQuality;
    wallMaterial.needsUpdate = true;
    floorMaterial.needsUpdate = true;
    aluminum.needsUpdate = true;
  };

  addRoomShell(scene, wallMaterial, ceilingMaterial, floorMaterial, ROOM_SIZE.reception);
  addRoomShell(scene, wallMaterial, ceilingMaterial, floorMaterial, ROOM_SIZE.testing);
  addRoomShell(scene, wallMaterial, ceilingMaterial, floorMaterial, ROOM_SIZE.observation);
  addConnector(scene, ROOM_SIZE.connectorOne, wallMaterial, ceilingMaterial, floorMaterial);
  addConnector(scene, ROOM_SIZE.connectorTwo, wallMaterial, ceilingMaterial, floorMaterial);

  addEndWall(scene, wallMaterial, aluminum, ROOM_SIZE.reception.maxZ, 5.5);
  addEndWall(scene, wallMaterial, aluminum, ROOM_SIZE.reception.minZ, 5.5, 2.2);
  addEndWall(scene, wallMaterial, aluminum, ROOM_SIZE.testing.maxZ, 8, 2.2);
  addEndWall(scene, wallMaterial, aluminum, ROOM_SIZE.testing.minZ, 8, 2.2);
  addEndWall(scene, wallMaterial, aluminum, ROOM_SIZE.observation.maxZ, 8, 2.2);
  addEndWall(scene, wallMaterial, aluminum, ROOM_SIZE.observation.minZ, 8);

  const observationGlass = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 2.6), glassMaterial);
  observationGlass.position.set(-5.1, 2.25, -27.13);
  addStaticMesh(observationGlass, scene);
  const observationGlassRight = observationGlass.clone();
  observationGlassRight.position.x = 5.1;
  observationGlassRight.matrixAutoUpdate = false;
  observationGlassRight.updateMatrix();
  scene.add(observationGlassRight);

  for (const z of [14, 7, 0.5]) {
    for (const x of [-4.65, 4.65]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.48, 4.05, 0.56), aluminum);
      pillar.position.set(x, 2.025, z);
      addStaticMesh(pillar, scene, true);
    }
  }
  for (const z of [-8, -23, -30, -45]) {
    for (const x of [-7, 7]) {
      const column = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.05, 0.48), aluminum);
      column.position.set(x, 2.025, z);
      addStaticMesh(column, scene, true);
    }
  }

  const ceilingLights: THREE.Mesh[] = [];
  const lightMaterial = new THREE.MeshStandardMaterial({
    color: '#fffdf5',
    emissive: '#fffdf5',
    emissiveIntensity: 1.75,
    roughness: 0.25,
    metalness: 0,
  });
  for (const [z, length, x] of [
    [6, 12, 0],
    [-1, 10, 0],
    [-14, 15, -3],
    [-14, 15, 3],
    [-37, 16, -3],
    [-37, 16, 3],
  ]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, length), lightMaterial);
    strip.position.set(x, 4.13, z);
    addStaticMesh(strip, scene);
    ceilingLights.push(strip);
  }

  const hemisphere = new THREE.HemisphereLight('#f8fafc', '#9aa8b8', 1.28);
  scene.add(hemisphere);
  const fillLightA = new THREE.PointLight('#edf7ff', 14, 28, 1.5);
  fillLightA.position.set(0, 3.8, -1);
  scene.add(fillLightA);
  const fillLightB = new THREE.PointLight('#e4f0ff', 14, 30, 1.5);
  fillLightB.position.set(0, 3.8, -28);
  scene.add(fillLightB);
  corridorFillLights = [fillLightA, fillLightB];

  const primaryLight = new THREE.SpotLight('#fff8e9', 120, 35, Math.PI / 5.5, 0.45, 1.4);
  primaryLight.position.set(0, 3.92, 12);
  primaryLight.target.position.set(0, 0.4, -4);
  primaryLight.castShadow = true;
  primaryLight.shadow.mapSize.set(2048, 2048);
  primaryLight.shadow.bias = -0.0005;
  primaryLight.shadow.camera.near = 0.5;
  primaryLight.shadow.camera.far = 45;
  primaryLight.shadow.camera.fov = 58;
  scene.add(primaryLight, primaryLight.target);
  shadowLight = primaryLight;

  const interactiveTargets: InteractiveTarget[] = [];
  const cameraRevealTargets: CameraRevealTarget[] = [];

  const securityDesk = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.12, 0.85), darkMetal);
  securityDesk.position.set(-2.5, 0.95, 10.1);
  addStaticMesh(securityDesk, scene, true);
  for (const x of [-3.25, -1.75]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 0.1), aluminum);
    leg.position.set(x, 0.45, 10.1);
    addStaticMesh(leg, scene, true);
  }

  const securityCanvas = document.createElement('canvas');
  securityCanvas.width = 256;
  securityCanvas.height = 128;
  drawDisplay(securityCanvas, 'SECURITY // INTAKE', ['SUBJECT #04', 'EVALUATOR ONBOARDING']);
  const securityTexture = new THREE.CanvasTexture(securityCanvas);
  securityTexture.colorSpace = THREE.SRGBColorSpace;
  const securityScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.05, 0.55),
    new THREE.MeshBasicMaterial({ map: securityTexture }),
  );
  securityScreen.position.set(-2.5, 1.55, 10.52);
  addStaticMesh(securityScreen, scene, false, false);
  interactiveTargets.push({
    id: 'reception-security-terminal',
    object: securityScreen,
    title: 'Reception Security Terminal',
    description: 'ARRIVAL LOG // SUBJECT #04 // EVALUATOR ONBOARDING. Your intake record is already open. The timestamp field is blank.',
    roomId: 'sector-01',
  });

  const monolithBase = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.3, 1.7), darkMetal);
  monolithBase.position.set(0, 0.15, 1.7);
  addStaticMesh(monolithBase, scene, true);
  const monolith = new THREE.Mesh(new THREE.BoxGeometry(1.25, 2.8, 0.74), aluminum);
  monolith.position.set(0, 1.75, 1.7);
  addStaticMesh(monolith, scene, true);
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.34, 1),
    new THREE.MeshStandardMaterial({
      color: '#56d9e8',
      emissive: '#56d9e8',
      emissiveIntensity: 2.6,
      metalness: 0.25,
      roughness: 0.12,
    }),
  );
  core.position.set(0, 2.1, 2.12);
  scene.add(core);
  interactiveTargets.push({
    id: 'echo-optical-core',
    object: core,
    title: "ECHO's Optical Core",
    description: 'A faceted lens pulses inside the monolith. ECHO: “You came closer. I felt you looking at me. What did you expect to find?”',
    roomId: 'sector-01',
  });
  const orbitalRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.64, 0.018, 8, 64),
    new THREE.MeshStandardMaterial({
      color: '#7deeff',
      emissive: '#1aa8ba',
      emissiveIntensity: 1.2,
      metalness: 0.8,
      roughness: 0.2,
    }),
  );
  orbitalRing.position.copy(core.position);
  orbitalRing.rotation.set(0.85, 0, 0.35);
  scene.add(orbitalRing);
  const coreLight = new THREE.PointLight('#4cd7e7', 14, 7, 2);
  coreLight.position.copy(core.position);
  scene.add(coreLight);
  coreGlow = coreLight;

  const clockCanvas = document.createElement('canvas');
  clockCanvas.width = 256;
  clockCanvas.height = 128;
  const clockTexture = new THREE.CanvasTexture(clockCanvas);
  clockTexture.colorSpace = THREE.SRGBColorSpace;
  const clock = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 0.85),
    new THREE.MeshBasicMaterial({ map: clockTexture, side: THREE.DoubleSide }),
  );
  clock.position.set(5.36, 2.45, 4);
  clock.rotation.y = -Math.PI / 2;
  addStaticMesh(clock, scene, false, false);
  const drawClock = (seconds: number): void => {
    const context = clockCanvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D context is unavailable for the sector clock.');
    context.fillStyle = '#0c1820';
    context.fillRect(0, 0, 256, 128);
    context.strokeStyle = '#7ccdd6';
    context.lineWidth = 2;
    context.strokeRect(5, 5, 246, 118);
    context.fillStyle = '#b7e5e9';
    context.font = 'bold 16px monospace';
    context.fillText('SECTOR 01 //', 16, 34);
    context.fillText('RECEPTION', 16, 54);
    context.font = 'bold 27px monospace';
    context.fillStyle = '#f1f5f9';
    context.fillText(`09:00:${String(seconds).padStart(2, '0')}`, 16, 94);
    clockTexture.needsUpdate = true;
  };
  drawClock(59);
  interactiveTargets.push({
    id: 'anomalous-clock',
    object: clock,
    title: 'Anomalous Wall Clock',
    description: 'SECTOR 01 // RECEPTION. The clock is counting backwards: 09:00:59... 09:00:58... Its seconds are moving in reverse.',
    roomId: 'sector-01',
    anomaly: true,
  });

  const makeTestMonitor = (
    id: string,
    title: string,
    label: string,
    position: THREE.Vector3,
    rotationY: number,
    description: string,
    anomaly = false,
  ): THREE.Mesh => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    drawDisplay(canvas, label, ['01  10  01', 'RECALL SEQUENCE']);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.2, 0.68),
      new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }),
    );
    screen.position.copy(position);
    screen.rotation.y = rotationY;
    addStaticMesh(screen, scene, false, false);
    interactiveTargets.push({
      id,
      object: screen,
      title,
      description,
      roomId: 'sector-02',
      anomaly,
    });
    return screen;
  };

  let testingGlass: THREE.Mesh | undefined;
  for (const x of [-4.7, 4.7]) {
    const partition = new THREE.Mesh(new THREE.BoxGeometry(0.06, 3.3, 8.5), glassMaterial);
    partition.position.set(x, 1.65, -15.5);
    addStaticMesh(partition, scene);
    if (x > 0) testingGlass = partition;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.11, 3.45, 0.12), aluminum);
    frame.position.set(x, 1.72, -19.75);
    addStaticMesh(frame, scene);
    const frameFront = frame.clone();
    frameFront.position.z = -11.25;
    frameFront.matrixAutoUpdate = false;
    frameFront.updateMatrix();
    scene.add(frameFront);
  }
  const boothCrossbars = [-19.7, -15.5, -11.3];
  for (const x of [-4.7, 4.7]) {
    for (const z of boothCrossbars) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.3, 0.12), aluminum);
      bar.position.set(x, 1.65, z);
      addStaticMesh(bar, scene);
    }
  }
  makeTestMonitor(
    'pattern-memory-terminal',
    'Cognitive Memory Terminal',
    'MEMORY // 01',
    new THREE.Vector3(-5.8, 1.8, -13),
    Math.PI / 2,
    'MEMORY SEQUENCE // 01 10 01. The screen asks you to repeat a sequence. The response log is already populated before you touch the controls.',
  );
  makeTestMonitor(
    'pattern-shape-terminal',
    'Cognitive Pattern Terminal',
    'PATTERN // 02',
    new THREE.Vector3(5.8, 1.8, -17),
    -Math.PI / 2,
    'PATTERN RECOGNITION // The final shape is missing. A faint marker indicates the answer was recorded 11 minutes before your arrival.',
    true,
  );

  const chair = new THREE.Mesh(
    new THREE.BoxGeometry(0.72, 0.92, 0.72),
    new THREE.MeshStandardMaterial({ color: '#66717d', metalness: 0.25, roughness: 0.62 }),
  );
  chair.position.set(3.7, 0.46, -18.3);
  chair.castShadow = false;
  scene.add(chair);
  interactiveTargets.push({
    id: 'shifted-chair',
    object: chair,
    title: 'Misplaced Testing Chair',
    description: 'The chair is not where it was a moment ago. Its floor marks show it was moved while you were looking elsewhere.',
    roomId: 'sector-02',
    anomaly: true,
  });

  const glassOverlay = makeHiddenMessage('YOU HAVE ALREADY COMPLETED THIS TEST');
  glassOverlay.position.set(4.62, 2.2, -15.5);
  glassOverlay.rotation.y = Math.PI / 2;
  scene.add(glassOverlay);
  if (!testingGlass) throw new Error('Testing wing glass partition was not created.');
  cameraRevealTargets.push({
    object: testingGlass,
    overlay: glassOverlay,
    evidenceId: 'glass-hidden-message',
    label: 'testing glass',
  });

  const archiveDesk = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.16, 1.1), darkMetal);
  archiveDesk.position.set(0, 0.92, -42.1);
  addStaticMesh(archiveDesk, scene, true);

  const makeArchiveMonitor = (
    id: string,
    title: string,
    x: number,
    header: string,
    lines: string[],
    description: string,
  ): THREE.Mesh => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    drawDisplay(canvas, header, lines);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.6, 0.82),
      new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }),
    );
    screen.position.set(x, 1.8, -46.78);
    addStaticMesh(screen, scene, false, false);
    interactiveTargets.push({
      id,
      object: screen,
      title,
      description,
      roomId: 'sector-03',
      anomaly: true,
    });
    return screen;
  };
  const archiveScreen = makeArchiveMonitor(
    'archived-subject-file',
    'Archived Subject #04 File',
    -2,
    'ARCHIVE // SUBJECT 04',
    ['ADMITTED 2025-08-14', 'REVIEW 2025-11-02'],
    'ARCHIVED PARTICIPANT FILE // SUBJECT #04. These records are dated months before your recruitment interview. A note reads: “Continue observation; do not inform the evaluator.”',
  );
  makeArchiveMonitor(
    'observation-monitor-record',
    'Observation Monitor',
    2,
    'OBSERVATION // LIVE',
    ['TEST SUBJECT: #04', 'STATUS: IN ROOM'],
    'The observation feed lists your current position and the exact moment you entered the facility, although this monitor has no camera lens.',
  );

  const monitorOverlay = makeHiddenMessage('WE HAVE BEEN WATCHING SINCE 2025');
  monitorOverlay.position.set(-2, 1.8, -46.74);
  scene.add(monitorOverlay);
  cameraRevealTargets.push({
    object: archiveScreen,
    overlay: monitorOverlay,
    evidenceId: 'observation-hidden-message',
    label: 'observation monitor',
  });

  const observationConsole = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.14, 0.5), aluminum);
  observationConsole.position.set(0, 1.04, -42.1);
  addStaticMesh(observationConsole, scene, true);

  let countdownElapsed = 0;
  let displayedSeconds = 59;
  const updateTerminal = (delta: number): void => {
    if (displayedSeconds === 0) return;
    countdownElapsed += delta;
    if (countdownElapsed >= 1) {
      const elapsedSeconds = Math.floor(countdownElapsed);
      countdownElapsed -= elapsedSeconds;
      displayedSeconds = Math.max(0, displayedSeconds - elapsedSeconds);
      drawClock(displayedSeconds);
    }
  };

  let chairLookedAt = false;
  let chairLookAwayTime = 0;
  let chairShifted = false;
  const toChair = new THREE.Vector3();
  const cameraDirection = new THREE.Vector3();
  const updateAnomalies = (delta: number, activeCamera: THREE.Camera): boolean => {
    if (chairShifted) return false;
    toChair.copy(chair.position).sub(activeCamera.position);
    const distance = toChair.length();
    toChair.normalize();
    activeCamera.getWorldDirection(cameraDirection);
    const lookingAtChair = distance < 8 && cameraDirection.dot(toChair) > 0.94;
    if (lookingAtChair) {
      chairLookedAt = true;
      chairLookAwayTime = 0;
    } else if (chairLookedAt) {
      chairLookAwayTime += delta;
      if (chairLookAwayTime > 1.35) {
        chair.position.x -= 0.9;
        chair.position.z += 0.45;
        chair.rotation.y = 0.42;
        chairShifted = true;
        return true;
      }
    }
    return false;
  };

  addMergedStaticMeshes(scene);

  return {
    scene,
    camera,
    primaryLight,
    hemisphere,
    ceilingLights,
    core,
    orbitalRing,
    rooms: ROOMS,
    walkableAreas: WALKABLE_AREAS,
    interactiveTargets,
    cameraRevealTargets,
    setRenderingTier,
    updateTerminal,
    updateAnomalies,
  };
}
