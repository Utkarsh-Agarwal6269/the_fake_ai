import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { reflector as createWebGPUReflector } from 'three/tsl';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { WalkableArea } from './controls';
import type { InteractiveTarget } from './interaction';
import type { CameraRevealTarget } from './tools';
import { createProceduralTextures } from './textures';

export interface FacilityRoom extends WalkableArea {
  id: string;
  name: string;
}

export interface SecurityDoor {
  id: 'door-01' | 'door-02' | 'door-03';
  leaf: THREE.Mesh;
  status: THREE.Mesh;
  floorY: number;
  unlocked: boolean;
}

export interface FacilityScene {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  primaryLight: THREE.SpotLight;
  hemisphere: THREE.HemisphereLight;
  ceilingLights: THREE.Mesh[];
  fillLights: THREE.PointLight[];
  core: THREE.Mesh;
  orbitalRing: THREE.Mesh;
  containmentRings: THREE.Mesh[];
  rooms: FacilityRoom[];
  walkableAreas: WalkableArea[];
  interactiveTargets: InteractiveTarget[];
  cameraRevealTargets: CameraRevealTarget[];
  securityDoors: SecurityDoor[];
  setRenderingTier: (tier: 1 | 2 | 3) => void;
  setReflectionMode: (webgpu: boolean) => void;
  setReflectionEnabled: (enabled: boolean) => void;
  resizeReflector: (width: number, height: number) => void;
  setDoorUnlocked: (id: SecurityDoor['id']) => void;
  updateDoors: (delta: number) => void;
  updateElevator: (delta: number, floorY: number) => void;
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
  { id: 'floor-02', roomId: 'floor-02', name: 'Floor 02 — Cognitive Testing & Observation Mezzanine', minX: -8, maxX: 8, minZ: -47, maxZ: 18, floorY: 4.5, isRoom: true },
  { id: 'basement-01', roomId: 'basement-01', name: 'Basement B1 — Sub-Level Data Center', minX: -8, maxX: 8, minZ: -47, maxZ: 18, floorY: -4.5, isRoom: true },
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
  {
    roomId: 'floor-02',
    minX: -8,
    maxX: 8,
    minZ: -47,
    maxZ: 18,
    floorY: 4.5,
    isRoom: true,
  },
  {
    roomId: 'basement-01',
    minX: -8,
    maxX: 8,
    minZ: -47,
    maxZ: 18,
    floorY: -4.5,
    isRoom: true,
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
  atrium = false,
): void {
  const width = bounds.maxX - bounds.minX;
  const length = bounds.maxZ - bounds.minZ;
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerZ = (bounds.minZ + bounds.maxZ) / 2;
  const halfWall = 0.16;
  const height = ROOM_SIZE.wallHeight;

  const addFloorSection = (minX: number, maxX: number, minZ: number, maxZ: number): void => {
    if (maxX <= minX || maxZ <= minZ) return;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(maxX - minX, maxZ - minZ), floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
    addStaticMesh(floor, scene);
  };
  if (atrium) {
    const shaftHalf = 2.15;
    const shaftMinZ = -0.03;
    const shaftMaxZ = 4.27;
    addFloorSection(bounds.minX, -shaftHalf, bounds.minZ, bounds.maxZ);
    addFloorSection(shaftHalf, bounds.maxX, bounds.minZ, bounds.maxZ);
    addFloorSection(-shaftHalf, shaftHalf, bounds.minZ, shaftMinZ);
    addFloorSection(-shaftHalf, shaftHalf, shaftMaxZ, bounds.maxZ);
  } else {
    addFloorSection(bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ);
  }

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

function addRaisedLevel(
  scene: THREE.Scene,
  floorY: number,
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  wall: THREE.Material,
  ceiling: THREE.Material,
  floor: THREE.Material,
  options: { skylightMaterial?: THREE.Material; basementChasm?: boolean } = {},
): void {
  const width = bounds.maxX - bounds.minX;
  const length = bounds.maxZ - bounds.minZ;
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerZ = (bounds.minZ + bounds.maxZ) / 2;
  const height = ROOM_SIZE.wallHeight;
  const addDeckSection = (minX: number, maxX: number, minZ: number, maxZ: number): void => {
    if (maxX <= minX || maxZ <= minZ) return;
    const deck = new THREE.Mesh(new THREE.PlaneGeometry(maxX - minX, maxZ - minZ), floor);
    deck.rotation.x = -Math.PI / 2;
    deck.position.set((minX + maxX) / 2, floorY, (minZ + maxZ) / 2);
    addStaticMesh(deck, scene);
  };
  const shaftHalf = 2.15;
  const shaftMinZ = -0.03;
  const shaftMaxZ = 4.27;
  if (options.basementChasm) {
    addDeckSection(bounds.minX, bounds.maxX, bounds.minZ, -42);
    addDeckSection(bounds.minX, -3.5, -42, -34);
    addDeckSection(3.5, bounds.maxX, -42, -34);
    addDeckSection(bounds.minX, bounds.maxX, -34, shaftMinZ);
    addDeckSection(bounds.minX, -shaftHalf, shaftMinZ, shaftMaxZ);
    addDeckSection(shaftHalf, bounds.maxX, shaftMinZ, shaftMaxZ);
    addDeckSection(bounds.minX, bounds.maxX, shaftMaxZ, bounds.maxZ);
  } else {
    addDeckSection(bounds.minX, -shaftHalf, bounds.minZ, bounds.maxZ);
    addDeckSection(shaftHalf, bounds.maxX, bounds.minZ, bounds.maxZ);
    addDeckSection(-shaftHalf, shaftHalf, bounds.minZ, shaftMinZ);
    addDeckSection(-shaftHalf, shaftHalf, shaftMaxZ, bounds.maxZ);
  }
  const addRoofSection = (minX: number, maxX: number, minZ: number, maxZ: number, material: THREE.Material): void => {
    if (maxX <= minX || maxZ <= minZ) return;
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(maxX - minX, maxZ - minZ), material);
    roof.rotation.x = Math.PI / 2;
    roof.position.set((minX + maxX) / 2, floorY + height, (minZ + maxZ) / 2);
    addStaticMesh(roof, scene);
  };
  if (options.skylightMaterial) {
    const skylightMinX = -3.4;
    const skylightMaxX = 3.4;
    const skylightMinZ = -1.2;
    const skylightMaxZ = 5.5;
    addRoofSection(bounds.minX, bounds.maxX, bounds.minZ, skylightMinZ, ceiling);
    addRoofSection(bounds.minX, skylightMinX, skylightMinZ, skylightMaxZ, ceiling);
    addRoofSection(skylightMaxX, bounds.maxX, skylightMinZ, skylightMaxZ, ceiling);
    addRoofSection(bounds.minX, bounds.maxX, skylightMaxZ, bounds.maxZ, ceiling);
    addRoofSection(skylightMinX, skylightMaxX, skylightMinZ, skylightMaxZ, options.skylightMaterial);
  } else {
    addRoofSection(bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ, ceiling);
  }
  for (const x of [bounds.minX, bounds.maxX]) {
    addBox(
      scene,
      new THREE.BoxGeometry(0.16, height, length),
      wall,
      new THREE.Vector3(x, floorY + height / 2, centerZ),
    );
  }
  for (const z of [bounds.minZ, bounds.maxZ]) {
    addBox(
      scene,
      new THREE.BoxGeometry(width, height, 0.16),
      wall,
      new THREE.Vector3(centerX, floorY + height / 2, z),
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

function makeAtriumFloorGeometry(): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-5.5, -11);
  shape.lineTo(5.5, -11);
  shape.lineTo(5.5, 11);
  shape.lineTo(-5.5, 11);
  shape.closePath();

  const atriumHole = new THREE.Path();
  atriumHole.moveTo(-2.15, 2.73);
  atriumHole.lineTo(-2.15, 7.03);
  atriumHole.lineTo(2.15, 7.03);
  atriumHole.lineTo(2.15, 2.73);
  atriumHole.closePath();
  shape.holes.push(atriumHole);
  return new THREE.ShapeGeometry(shape);
}

export function createFacilityScene(aspect: number): FacilityScene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#080d16');
  scene.fog = new THREE.FogExp2('#080d16', 0.016);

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
  const oakMaterial = new THREE.MeshStandardMaterial({
    map: textures.oakColor,
    bumpMap: textures.oakBump,
    bumpScale: 0.025,
    roughness: 0.45,
    metalness: 0.02,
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
    color: '#141b29',
    roughness: 0.76,
    metalness: 0.12,
  });
  const darkMetal = new THREE.MeshStandardMaterial({
    color: '#141b29',
    metalness: 0.72,
    roughness: 0.28,
  });
  const glassMaterial = new THREE.MeshStandardMaterial({
    color: '#0284c7',
    metalness: 0.16,
    roughness: 0.18,
    transparent: true,
    opacity: 0.25,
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
    scene.environmentIntensity = 0.22;
    floorMaterial.metalness = lowQuality ? 0.02 : 0.08;
    aluminum.metalness = lowQuality ? 0.18 : 0.68;
    if (shadowLight) shadowLight.visible = !lowQuality;
    if (coreGlow) coreGlow.visible = !lowQuality;
    wallMaterial.needsUpdate = true;
    floorMaterial.needsUpdate = true;
    aluminum.needsUpdate = true;
  };

  addRoomShell(scene, wallMaterial, ceilingMaterial, floorMaterial, ROOM_SIZE.reception, true);
  addRoomShell(scene, wallMaterial, ceilingMaterial, floorMaterial, ROOM_SIZE.testing);
  addRoomShell(scene, wallMaterial, ceilingMaterial, floorMaterial, ROOM_SIZE.observation);
  addConnector(scene, ROOM_SIZE.connectorOne, wallMaterial, ceilingMaterial, floorMaterial);
  addConnector(scene, ROOM_SIZE.connectorTwo, wallMaterial, ceilingMaterial, floorMaterial);
  addRaisedLevel(
    scene,
    4.5,
    { minX: -8, maxX: 8, minZ: -47, maxZ: 18 },
    wallMaterial,
    ceilingMaterial,
    floorMaterial,
    { skylightMaterial: glassMaterial },
  );
  addRaisedLevel(
    scene,
    -4.5,
    { minX: -8, maxX: 8, minZ: -47, maxZ: 18 },
    wallMaterial,
    ceilingMaterial,
    floorMaterial,
    { basementChasm: true },
  );

  const reflectionWidth = Math.max(1, Math.floor(window.innerWidth * 0.5));
  const reflectionHeight = Math.max(1, Math.floor(window.innerHeight * 0.5));
  const reflectiveFloorGeometry = makeAtriumFloorGeometry();
  const webglReflector = new Reflector(reflectiveFloorGeometry.clone(), {
    clipBias: 0.003,
    textureWidth: reflectionWidth,
    textureHeight: reflectionHeight,
    multisample: 0,
    color: '#111827',
  });
  webglReflector.rotation.x = -Math.PI / 2;
  webglReflector.position.set(0, 0.004, 7);
  webglReflector.matrixAutoUpdate = false;
  webglReflector.updateMatrix();
  webglReflector.visible = false;
  scene.add(webglReflector);

  const webgpuReflectionNode = createWebGPUReflector({
    resolutionScale: 0.5,
    samples: 0,
    bounces: false,
  });
  const webgpuReflectionMaterial = new MeshBasicNodeMaterial();
  webgpuReflectionMaterial.colorNode = webgpuReflectionNode.rgb;
  const webgpuReflector = new THREE.Mesh(
    reflectiveFloorGeometry.clone(),
    webgpuReflectionMaterial,
  );
  webgpuReflector.rotation.x = -Math.PI / 2;
  webgpuReflector.position.set(0, 0.006, 7);
  webgpuReflector.matrixAutoUpdate = false;
  webgpuReflector.updateMatrix();
  webgpuReflector.add(webgpuReflectionNode.target);
  webgpuReflector.visible = false;
  scene.add(webgpuReflector);

  const terrazzoOverlayMaterial = new THREE.MeshStandardMaterial({
    color: '#111827',
    roughness: 0.16,
    metalness: 0.32,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const terrazzoOverlay = new THREE.Mesh(
    reflectiveFloorGeometry.clone(),
    terrazzoOverlayMaterial,
  );
  terrazzoOverlay.rotation.x = -Math.PI / 2;
  terrazzoOverlay.position.set(0, 0.011, 7);
  addStaticMesh(terrazzoOverlay, scene, false, false);
  let reflectionEnabled = true;
  let reflectionUsesWebGPU = true;
  const applyReflectionVisibility = (): void => {
    webglReflector.visible = reflectionEnabled && !reflectionUsesWebGPU;
    webgpuReflector.visible = reflectionEnabled && reflectionUsesWebGPU;
  };
  const setReflectionMode = (webgpu: boolean): void => {
    reflectionUsesWebGPU = webgpu;
    applyReflectionVisibility();
  };
  const setReflectionEnabled = (enabled: boolean): void => {
    reflectionEnabled = enabled;
    applyReflectionVisibility();
  };
  const resizeReflector = (width: number, height: number): void => {
    webglReflector.getRenderTarget().setSize(
      Math.max(1, Math.floor(width * 0.5)),
      Math.max(1, Math.floor(height * 0.5)),
    );
  };

  const cofferMaterial = new THREE.MeshStandardMaterial({
    color: '#141b29',
    metalness: 0.78,
    roughness: 0.25,
  });
  for (let x = -3.2; x <= 3.2; x += 1.6) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 6.5), cofferMaterial);
    beam.position.set(x, 8.61, 2.15);
    addStaticMesh(beam, scene, true);
  }
  for (let z = -1; z <= 5.4; z += 1.3) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.09, 0.07), cofferMaterial);
    beam.position.set(0, 8.61, z);
    addStaticMesh(beam, scene, true);
  }
  const warmCofferMaterial = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    emissive: '#f59e0b',
    emissiveIntensity: 1.6,
    roughness: 0.32,
  });
  for (const x of [-2.4, -0.8, 0.8, 2.4]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.025, 6), warmCofferMaterial);
    strip.position.set(x, 8.53, 2.15);
    addStaticMesh(strip, scene);
  }
  for (const z of [-0.4, 1, 2.3, 3.6, 4.9]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(6, 0.025, 0.035), warmCofferMaterial);
    strip.position.set(0, 8.53, z);
    addStaticMesh(strip, scene);
  }

  const shaftMaterial = new THREE.MeshBasicMaterial({
    color: '#f8ddb0',
    transparent: true,
    opacity: 0.085,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (const [x, z, angle] of [[-1.6, 0.5, 0.1], [1.5, 1.3, -0.12], [0.25, 4.7, 0.08]]) {
    const shaft = new THREE.Mesh(new THREE.ConeGeometry(1.1, 8.1, 8, 1, true), shaftMaterial);
    shaft.position.set(x, 4.55, z);
    shaft.rotation.z = angle;
    addStaticMesh(shaft, scene, false, false);
  }

  const dustGeometry = new THREE.BufferGeometry();
  const dustPositions = new Float32Array(300 * 3);
  for (let index = 0; index < 300; index += 1) {
    dustPositions[index * 3] = -3.1 + ((index * 37) % 100) / 100 * 6.2;
    dustPositions[index * 3 + 1] = 0.25 + ((index * 53) % 100) / 100 * 8.1;
    dustPositions[index * 3 + 2] = -1.1 + ((index * 67) % 100) / 100 * 6.4;
  }
  const dustAttribute = new THREE.Float32BufferAttribute(dustPositions, 3);
  dustAttribute.setUsage(THREE.DynamicDrawUsage);
  dustGeometry.setAttribute('position', dustAttribute);
  const dust = new THREE.Points(
    dustGeometry,
    new THREE.PointsMaterial({
      color: '#fff3d4',
      size: 0.022,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  dust.matrixAutoUpdate = false;
  dust.updateMatrix();
  scene.add(dust);

  const slatInstances = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.1, 4.05, 0.09),
    oakMaterial,
    120,
  );
  slatInstances.matrixAutoUpdate = false;
  slatInstances.castShadow = true;
  slatInstances.receiveShadow = true;
  const slatTransform = new THREE.Object3D();
  const oakAmber = new THREE.Color('#fff1d2');
  const oakHoney = new THREE.Color('#ffffff');
  let slatIndex = 0;
  for (const x of [-5.37, 5.37]) {
    for (let z = -3.5; z <= 17.5; z += 0.36) {
      slatTransform.position.set(x, 2.08, z);
      slatTransform.updateMatrix();
      slatInstances.setMatrixAt(slatIndex, slatTransform.matrix);
      slatInstances.setColorAt(slatIndex, slatIndex % 4 === 0 ? oakAmber : oakHoney);
      slatIndex += 1;
    }
  }
  slatInstances.count = slatIndex;
  slatInstances.instanceMatrix.needsUpdate = true;
  if (slatInstances.instanceColor) slatInstances.instanceColor.needsUpdate = true;
  slatInstances.computeBoundingSphere();
  scene.add(slatInstances);
  const navigationCyan = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#0ea5e9',
    emissiveIntensity: 2.4,
    roughness: 0.28,
  });
  const navigationGold = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    emissive: '#d97706',
    emissiveIntensity: 2.4,
    roughness: 0.3,
  });
  for (const x of [-2.8, 2.8]) {
    addBox(
      scene,
      new THREE.BoxGeometry(0.075, 0.018, 11.8),
      x < 0 ? navigationCyan : navigationGold,
      new THREE.Vector3(x, 0.025, 11.2),
    );
  }
  for (const x of [-0.12, 0.12]) {
    addBox(
      scene,
      new THREE.BoxGeometry(0.07, 0.018, 7.2),
      x < 0 ? navigationCyan : navigationGold,
      new THREE.Vector3(x, 0.025, 7.8),
    );
  }
  for (const [radius, material] of [[2.24, navigationCyan], [2.4, navigationGold]] as const) {
    const conduitRing = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.028, 6, 64), material);
    conduitRing.rotation.x = Math.PI / 2;
    conduitRing.position.set(0, 0.025, 2.12);
    addStaticMesh(conduitRing, scene);
  }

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
    color: '#ffdda8',
    emissive: '#f59e0b',
    emissiveIntensity: 1.65,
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

  const hemisphere = new THREE.HemisphereLight('#f8fafc', '#64748b', 0.95);
  scene.add(hemisphere);
  const fillLightA = new THREE.PointLight('#8ba8bb', 8, 30, 1.5);
  fillLightA.position.set(0, 3.8, -1);
  scene.add(fillLightA);
  const fillLightB = new THREE.PointLight('#9cabb7', 7, 30, 1.5);
  fillLightB.position.set(0, 3.8, -28);
  scene.add(fillLightB);
  corridorFillLights = [fillLightA, fillLightB];

  const planterMaterial = new THREE.MeshStandardMaterial({
    color: '#334155',
    metalness: 0.42,
    roughness: 0.34,
  });
  const leafMaterials = [
    new THREE.MeshStandardMaterial({ color: '#064e3b', roughness: 0.82 }),
    new THREE.MeshStandardMaterial({ color: '#065f46', roughness: 0.78 }),
    new THREE.MeshStandardMaterial({ color: '#0f766e', roughness: 0.76 }),
  ];
  for (const [x, z, floorY] of [
    [-4.3, 5, 0],
    [4.1, 5, 0],
    [-4.3, 15, 0],
    [-4.3, 1.2, 4.5],
    [4.3, 1.2, 4.5],
  ]) {
    const pot = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 0.38, 0.72),
      planterMaterial,
    );
    pot.position.set(x, floorY + 0.2, z);
    addStaticMesh(pot, scene, true);
    for (let leaf = 0; leaf < 9; leaf += 1) {
      const angle = leaf * 2.399;
      const radius = 0.12 + (leaf % 3) * 0.08;
      const frond = new THREE.Mesh(
        new THREE.SphereGeometry(1, 8, 6),
        leafMaterials[leaf % leafMaterials.length],
      );
      frond.scale.set(0.105, 0.42 + (leaf % 2) * 0.1, 0.14);
      frond.position.set(x + Math.sin(angle) * radius, floorY + 0.66, z + Math.cos(angle) * radius);
      frond.rotation.z = Math.sin(angle) * 0.42;
      frond.rotation.x = Math.cos(angle) * 0.34;
      addStaticMesh(frond, scene);
    }
  }

  const elevatorFrame = new THREE.MeshStandardMaterial({ color: '#141b29', metalness: 0.78, roughness: 0.25 });
  const balconyGlassMaterial = glassMaterial.clone();
  for (const floorY of [-4.5, 0, 4.5]) {
    const guardY = floorY + 0.56;
    for (const x of [-2.15, 2.15]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.02, 4.3), balconyGlassMaterial);
      panel.position.set(x, guardY, 2.12);
      addStaticMesh(panel, scene);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.065, 4.3), darkMetal);
      cap.position.set(x, floorY + 1.08, 2.12);
      addStaticMesh(cap, scene);
    }
    for (const z of [-0.03, 4.27]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(4.3, 1.02, 0.035), balconyGlassMaterial);
      panel.position.set(0, guardY, z);
      addStaticMesh(panel, scene);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.065, 0.075), darkMetal);
      cap.position.set(0, floorY + 1.08, z);
      addStaticMesh(cap, scene);
    }
  }
  for (const [x, z] of [[-0.9, 11], [0.9, 11], [-0.9, 13], [0.9, 13]]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 13.1, 0.1), elevatorFrame);
    rail.position.set(x, 2.05, z);
    addStaticMesh(rail, scene);
  }
  const elevatorCab = new THREE.Group();
  elevatorCab.position.set(0, 0, 12);
  scene.add(elevatorCab);
  const cabFloor = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.12, 1.8), darkMetal);
  cabFloor.position.y = 0.08;
  elevatorCab.add(cabFloor);
  const cabGlass = new THREE.Mesh(
    new THREE.BoxGeometry(1.55, 2.55, 1.7),
    new THREE.MeshStandardMaterial({
      color: '#0284c7',
      transparent: true,
      opacity: 0.19,
      metalness: 0.2,
      roughness: 0.12,
      depthWrite: false,
    }),
  );
  cabGlass.position.y = 1.42;
  elevatorCab.add(cabGlass);
  const cabLight = new THREE.Mesh(
    new THREE.BoxGeometry(0.07, 2.5, 0.07),
    new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0ea5e9', emissiveIntensity: 1.6 }),
  );
  cabLight.position.set(-0.74, 1.42, 0.82);
  elevatorCab.add(cabLight);

  const rackGeometry = new THREE.BoxGeometry(0.95, 2.7, 0.82);
  const rackMaterial = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.68, roughness: 0.36 });
  const serverRacks = new THREE.InstancedMesh(rackGeometry, rackMaterial, 21);
  serverRacks.matrixAutoUpdate = false;
  serverRacks.receiveShadow = true;
  const rackTransform = new THREE.Object3D();
  let rackIndex = 0;
  for (const z of [-31, -38, -45]) {
    for (const x of [-5.7, -3.8, -1.9, 0, 1.9, 3.8, 5.7]) {
      rackTransform.position.set(x, -3.12, z);
      rackTransform.updateMatrix();
      serverRacks.setMatrixAt(rackIndex, rackTransform.matrix);
      rackIndex += 1;
    }
  }
  serverRacks.count = rackIndex;
  serverRacks.instanceMatrix.needsUpdate = true;
  serverRacks.computeBoundingSphere();
  scene.add(serverRacks);
  const serverLedMaterial = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#ffffff',
    emissiveIntensity: 1.8,
    roughness: 0.28,
    metalness: 0.15,
  });
  const serverLeds = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.045, 6, 4),
    serverLedMaterial,
    rackIndex * 2,
  );
  serverLeds.matrixAutoUpdate = false;
  const ledTransform = new THREE.Object3D();
  let ledIndex = 0;
  for (const z of [-31, -38, -45]) {
    for (const x of [-5.7, -3.8, -1.9, 0, 1.9, 3.8, 5.7]) {
      for (const [row, y] of [ -3.72, -2.72 ].entries()) {
        ledTransform.position.set(x + (row === 0 ? -0.25 : 0.25), y, z + 0.43);
        ledTransform.updateMatrix();
        serverLeds.setMatrixAt(ledIndex, ledTransform.matrix);
        serverLeds.setColorAt(
          ledIndex,
          ledIndex % 2 === 0 ? new THREE.Color('#38bdf8') : new THREE.Color('#f59e0b'),
        );
        ledIndex += 1;
      }
    }
  }
  serverLeds.instanceMatrix.needsUpdate = true;
  if (serverLeds.instanceColor) serverLeds.instanceColor.needsUpdate = true;
  serverLeds.computeBoundingSphere();
  scene.add(serverLeds);
  const serverLights: THREE.PointLight[] = [];
  for (let index = 0; index < 8; index += 1) {
    const led = new THREE.PointLight(index % 2 ? '#f59e0b' : '#0ea5e9', 0.7, 1.4, 2);
    led.position.set(-5.65 + (index % 4) * 3.75, -3.05 + Math.floor(index / 4) * 0.7, -29 - Math.floor(index / 4) * 7);
    scene.add(led);
    serverLights.push(led);
  }

  const chasmBottomMaterial = new THREE.MeshStandardMaterial({
    color: '#061724',
    emissive: '#062b3d',
    emissiveIntensity: 0.7,
    metalness: 0.58,
    roughness: 0.32,
  });
  const chasmBottom = new THREE.Mesh(new THREE.PlaneGeometry(7, 8), chasmBottomMaterial);
  chasmBottom.rotation.x = -Math.PI / 2;
  chasmBottom.position.set(0, -10.98, -38);
  addStaticMesh(chasmBottom, scene);
  for (const [x, z] of [[-3.5, -38], [3.5, -38], [0, -42], [0, -34]]) {
    const sideWall = new THREE.Mesh(
      new THREE.BoxGeometry(x === 0 ? 7 : 0.14, 6.4, x === 0 ? 0.14 : 8),
      darkMetal,
    );
    sideWall.position.set(x, -7.7, z);
    addStaticMesh(sideWall, scene);
  }
  const lowerServerMaterial = new THREE.MeshStandardMaterial({
    color: '#102c3b',
    metalness: 0.74,
    roughness: 0.3,
    emissive: '#052b3d',
    emissiveIntensity: 0.35,
  });
  const lowerServerMonoliths = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.86, 5.3, 0.82),
    lowerServerMaterial,
    6,
  );
  lowerServerMonoliths.matrixAutoUpdate = false;
  const lowerServerTransform = new THREE.Object3D();
  let lowerServerIndex = 0;
  for (const z of [-40.1, -35.9]) {
    for (const x of [-2.25, 0, 2.25]) {
      lowerServerTransform.position.set(x, -8.25, z);
      lowerServerTransform.updateMatrix();
      lowerServerMonoliths.setMatrixAt(lowerServerIndex, lowerServerTransform.matrix);
      lowerServerIndex += 1;
    }
  }
  lowerServerMonoliths.instanceMatrix.needsUpdate = true;
  lowerServerMonoliths.computeBoundingSphere();
  scene.add(lowerServerMonoliths);
  const lowerServerLeds = new THREE.InstancedMesh(
    serverLeds.geometry,
    serverLedMaterial,
    12,
  );
  lowerServerLeds.matrixAutoUpdate = false;
  const lowerLedTransform = new THREE.Object3D();
  let lowerLedIndex = 0;
  for (const z of [-40.1, -35.9]) {
    for (const x of [-2.25, 0, 2.25]) {
      for (const side of [-1, 1]) {
        lowerLedTransform.position.set(x + side * 0.24, -5.68, z + 0.42);
        lowerLedTransform.updateMatrix();
        lowerServerLeds.setMatrixAt(lowerLedIndex, lowerLedTransform.matrix);
        lowerServerLeds.setColorAt(
          lowerLedIndex,
          lowerLedIndex % 2 === 0 ? new THREE.Color('#38bdf8') : new THREE.Color('#f59e0b'),
        );
        lowerLedIndex += 1;
      }
    }
  }
  lowerServerLeds.instanceMatrix.needsUpdate = true;
  if (lowerServerLeds.instanceColor) lowerServerLeds.instanceColor.needsUpdate = true;
  lowerServerLeds.computeBoundingSphere();
  scene.add(lowerServerLeds);
  const chasmGlow = new THREE.PointLight('#38bdf8', 16, 10, 1.7);
  chasmGlow.position.set(-1.6, -9.1, -38);
  scene.add(chasmGlow);
  const chasmAmberGlow = new THREE.PointLight('#f59e0b', 8, 7, 1.8);
  chasmAmberGlow.position.set(1.7, -9.2, -38);
  scene.add(chasmAmberGlow);
  serverLights.push(chasmGlow, chasmAmberGlow);

  const bridgeGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 8),
    new THREE.MeshStandardMaterial({
      color: '#7dd3fc',
      transparent: true,
      opacity: 0.38,
      roughness: 0.16,
      metalness: 0.18,
      side: THREE.DoubleSide,
    }),
  );
  bridgeGlass.rotation.x = -Math.PI / 2;
  bridgeGlass.position.set(0, -4.48, -38);
  addStaticMesh(bridgeGlass, scene);
  const bridgeRailMaterial = new THREE.MeshStandardMaterial({
    color: '#141b29',
    metalness: 0.72,
    roughness: 0.26,
  });
  for (const x of [-1.08, 1.08]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.95, 8), bridgeRailMaterial);
    rail.position.set(x, -3.98, -38);
    addStaticMesh(rail, scene, true);
    for (const z of [-41.8, -34.2]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.05, 0.08), bridgeRailMaterial);
      post.position.set(x, -3.98, z);
      addStaticMesh(post, scene, true);
    }
  }

  const boothMaterial = new THREE.MeshStandardMaterial({ color: '#263244', roughness: 0.42, metalness: 0.22 });
  for (const x of [-5.4, 0, 5.4]) {
    const booth = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.55, 2.2), boothMaterial);
    booth.position.set(x, 5.78, -13.5);
    addStaticMesh(booth, scene, true);
    const boothGlass = new THREE.Mesh(
      new THREE.BoxGeometry(2.18, 2.2, 0.035),
      glassMaterial,
    );
    boothGlass.position.set(x, 5.78, -12.37);
    addStaticMesh(boothGlass, scene);
  }
  for (const x of [-7.1, 7.1]) {
    const railing = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 1.1, 20),
      darkMetal,
    );
    railing.position.set(x, 5.05, -14.5);
    addStaticMesh(railing, scene);
  }

  const primaryLight = new THREE.SpotLight('#fcd38d', 96, 35, 0.92, 0.45, 1.4);
  primaryLight.position.set(0, 8.35, 2.12);
  primaryLight.target.position.set(-5.3, 1.6, 8.6);
  primaryLight.castShadow = true;
  primaryLight.shadow.mapSize.set(2048, 2048);
  primaryLight.shadow.bias = -0.0005;
  primaryLight.shadow.camera.near = 0.5;
  primaryLight.shadow.camera.far = 45;
  primaryLight.shadow.camera.fov = 104;
  scene.add(primaryLight, primaryLight.target);
  shadowLight = primaryLight;

  const interactiveTargets: InteractiveTarget[] = [];
  const cameraRevealTargets: CameraRevealTarget[] = [];
  const elevatorPanelMaterial = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    emissive: '#0c4a6e',
    emissiveIntensity: 0.45,
    metalness: 0.58,
    roughness: 0.3,
  });
  const elevatorButtonMaterial = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#0ea5e9',
    emissiveIntensity: 1.5,
    metalness: 0.35,
    roughness: 0.24,
  });
  for (const [floorY, floorId, floorName] of [
    [0, 'f01', 'F01 Reception'],
    [4.5, 'f02', 'F02 Mezzanine'],
    [-4.5, 'b1', 'B1 Data Center'],
  ] as const) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.9, 0.08), elevatorPanelMaterial);
    panel.position.set(1.05, floorY + 1.55, 14);
    addStaticMesh(panel, scene, false, false);
    const button = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.06), elevatorButtonMaterial);
    button.position.set(1.05, floorY + 1.58, 13.94);
    addStaticMesh(button, scene, false, false);
    interactiveTargets.push({
      id: `elevator-call-${floorId}`,
      object: button,
      title: `${floorName} Elevator Call`,
      description: 'PANORAMIC ELEVATOR // Select a connected research level from the call panel.',
      roomId: floorY === 0 ? 'sector-01' : floorId === 'f02' ? 'floor-02' : 'basement-01',
      quiet: true,
      trackEvidence: false,
    });
  }
  const selectorButtons: Array<[string, string]> = [
    ['elevator-floor-b1', 'B1'],
    ['elevator-floor-f01', 'F01'],
    ['elevator-floor-f02', 'F02'],
  ];
  for (const [index, [id, label]] of selectorButtons.entries()) {
    const button = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.07), elevatorButtonMaterial);
    button.position.set(0.58, 1.12 + index * 0.32, 0.72);
    elevatorCab.add(button);
    interactiveTargets.push({
      id,
      object: button,
      title: `Elevator Selector ${label}`,
      description: `Select elevator destination ${label}.`,
      roomId: 'sector-01',
      quiet: true,
      trackEvidence: false,
    });
  }
  const securityDoors: SecurityDoor[] = [];
  const doorMaterial = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.3,
    metalness: 0.72,
  });
  const makeSecurityDoor = (
    id: SecurityDoor['id'],
    title: string,
    description: string,
    floorY: number,
    z: number,
    roomId: string,
  ): void => {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.85, 0.18), doorMaterial);
    leaf.position.set(0, floorY + 1.45, z);
    scene.add(leaf);
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 3.15, 0.22),
      elevatorFrame,
    );
    frame.position.set(0, floorY + 1.58, z + 0.12);
    addStaticMesh(frame, scene);
    const statusMaterial = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#dc2626',
      emissiveIntensity: 1.5,
      roughness: 0.24,
    });
    const status = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.09, 0.08), statusMaterial);
    status.position.set(0, floorY + 2.98, z - 0.12);
    addStaticMesh(status, scene, false, false);
    securityDoors.push({ id, leaf, status, floorY, unlocked: false });
    interactiveTargets.push({
      id,
      object: leaf,
      title,
      description,
      roomId,
      quiet: true,
    });
  };
  makeSecurityDoor(
    'door-01',
    'F02 Testing Wing Security Door',
    'LOCKED // Observation keypad. The arrival time is hidden in the reception log and reverse-running wall clock.',
    4.5,
    -6.8,
    'floor-02',
  );
  makeSecurityDoor(
    'door-02',
    'F02 Observation Deck Security Door',
    'LOCKED // Harmonic sequence required. Consult the cognitive testing console for the four-node pattern.',
    4.5,
    -24.5,
    'floor-02',
  );
  makeSecurityDoor(
    'door-03',
    'B1 Data Center Security Door',
    'LOCKED // Evidence and ECHO interrogation required. Log two anomalies or photographs, then question ECHO over comms.',
    -4.5,
    -28.2,
    'basement-01',
  );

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
  securityTexture.anisotropy = 8;
  const securityScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.92, 0.46),
    new THREE.MeshBasicMaterial({ map: securityTexture }),
  );
  securityScreen.position.set(-2.5, 1.27, 10.52);
  securityScreen.rotation.x = -0.42;
  addStaticMesh(securityScreen, scene, false, false);
  interactiveTargets.push({
    id: 'reception-security-terminal',
    object: securityScreen,
    title: 'Reception Security Terminal',
    description: 'ARRIVAL LOG // SUBJECT #04 // EVALUATOR ONBOARDING. Your intake record is already open. The timestamp field is blank.',
    roomId: 'sector-01',
  });
  const secondSecurityCanvas = document.createElement('canvas');
  secondSecurityCanvas.width = 256;
  secondSecurityCanvas.height = 128;
  drawDisplay(secondSecurityCanvas, 'DIAGNOSTICS', ['CLEARANCE: ACTIVE', 'ARRIVAL HOUR: 09']);
  const secondSecurityTexture = new THREE.CanvasTexture(secondSecurityCanvas);
  secondSecurityTexture.colorSpace = THREE.SRGBColorSpace;
  secondSecurityTexture.anisotropy = 8;
  const secondSecurityScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.72, 0.42),
    new THREE.MeshBasicMaterial({ map: secondSecurityTexture }),
  );
  secondSecurityScreen.position.set(-1.45, 1.25, 10.52);
  secondSecurityScreen.rotation.x = -0.42;
  addStaticMesh(secondSecurityScreen, scene, false, false);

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
  const containmentGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(1.18, 1.18, 12.8, 16, 1, true),
    glassMaterial,
  );
  containmentGlass.position.set(0, 2.1, 2.12);
  addStaticMesh(containmentGlass, scene);
  for (let index = 0; index < 8; index += 1) {
    const angle = index * Math.PI / 4;
    const support = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 12.9, 6), elevatorFrame);
    support.position.set(Math.sin(angle) * 1.18, 2.1, 2.12 + Math.cos(angle) * 1.18);
    addStaticMesh(support, scene);
  }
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
  const containmentRings: THREE.Mesh[] = [];
  const goldRingMaterial = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    emissive: '#b45309',
    emissiveIntensity: 0.85,
    metalness: 0.86,
    roughness: 0.2,
  });
  for (const [index, y] of [-3.6, 0.2, 4.4, 6.4].entries()) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(index % 2 === 0 ? 1.25 : 1.33, 0.035, 8, 48),
      goldRingMaterial,
    );
    ring.position.set(0, y, 2.12);
    ring.rotation.set(Math.PI / 2 - (index % 2 ? 0.3 : -0.22), 0, index % 2 ? 0.3 : -0.2);
    scene.add(ring);
    containmentRings.push(ring);
  }
  const coreLight = new THREE.PointLight('#4cd7e7', 14, 7, 2);
  coreLight.position.copy(core.position);
  scene.add(coreLight);
  coreGlow = coreLight;

  const clockCanvas = document.createElement('canvas');
  clockCanvas.width = 256;
  clockCanvas.height = 128;
  const clockTexture = new THREE.CanvasTexture(clockCanvas);
  clockTexture.colorSpace = THREE.SRGBColorSpace;
  clockTexture.anisotropy = 8;
  const clock = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 0.85),
    new THREE.MeshBasicMaterial({ map: clockTexture, side: THREE.DoubleSide }),
  );
  clock.position.set(5.36, 2.45, 4);
  clock.rotation.y = -Math.PI / 2;
  addStaticMesh(clock, scene, false, false);
  const drawClock = (timeSeconds: number): void => {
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
    const hours = Math.floor(timeSeconds / 3600);
    const minutes = Math.floor((timeSeconds % 3600) / 60);
    const seconds = timeSeconds % 60;
    context.fillText(
      `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`,
      16,
      94,
    );
    clockTexture.needsUpdate = true;
  };
  drawClock(59);
  const clockHalos: Array<{ ring: THREE.Mesh; speed: number; opacity: number }> = [];
  for (const [index, color] of ['#38bdf8', '#f59e0b'].entries()) {
    const haloPlane = new THREE.Group();
    haloPlane.position.set(5.29 - index * 0.015, 2.45, 4);
    haloPlane.rotation.y = -Math.PI / 2;
    haloPlane.matrixAutoUpdate = false;
    haloPlane.updateMatrix();
    scene.add(haloPlane);
    const material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: index === 0 ? 0.28 : 0.21,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(index === 0 ? 0.68 : 0.86, 0.022, 6, 48),
      material,
    );
    ring.scale.y = 1.12;
    haloPlane.add(ring);
    clockHalos.push({
      ring,
      speed: index === 0 ? 0.38 : -0.29,
      opacity: index === 0 ? 0.28 : 0.21,
    });
  }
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

  const makeMezzanineMonitor = (
    id: string,
    title: string,
    x: number,
    heading: string,
    lines: string[],
    description: string,
  ): void => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    drawDisplay(canvas, heading, lines);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.25, 0.7),
      new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }),
    );
    screen.position.set(x, 6.05, -12.15);
    addStaticMesh(screen, scene, false, false);
    interactiveTargets.push({
      id,
      object: screen,
      title,
      description,
      roomId: 'floor-02',
    });
  };
  makeMezzanineMonitor(
    'participant-profile-terminal',
    'Participant Profile Terminal',
    -2.4,
    'PROFILE // SUBJECT 04',
    ['EVALUATOR: ACTIVE', 'MATCH: 99.7%'],
    'PARTICIPANT PROFILE // Subject #04. The evaluator record was created before recruitment, and its biometric match is listed as 99.7%.',
  );
  makeMezzanineMonitor(
    'mezzanine-surveillance-feed',
    'Mezzanine Surveillance Feed',
    2.4,
    'SURVEILLANCE // LIVE',
    ['CAMERA: 04', 'VIEWER: ECHO'],
    'SURVEILLANCE FEED // The monitor shows this mezzanine from an angle with no camera installed. A live status line reads: VIEWER: ECHO.',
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
  addStaticMesh(glassOverlay, scene, false, false);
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

  const basementArchiveCanvas = document.createElement('canvas');
  basementArchiveCanvas.width = 256;
  basementArchiveCanvas.height = 128;
  drawDisplay(basementArchiveCanvas, 'RESTRICTED // B1', ['ACCESS: DENIED', 'REVIEW REQUIRED']);
  const basementArchiveTexture = new THREE.CanvasTexture(basementArchiveCanvas);
  basementArchiveTexture.colorSpace = THREE.SRGBColorSpace;
  basementArchiveTexture.anisotropy = 8;
  const basementArchiveScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, 0.82),
    new THREE.MeshBasicMaterial({ map: basementArchiveTexture, side: THREE.DoubleSide }),
  );
  basementArchiveScreen.position.set(-7, -2.72, -46.78);
  addStaticMesh(basementArchiveScreen, scene, false, false);
  interactiveTargets.push({
    id: 'restricted-archive-terminal',
    object: basementArchiveScreen,
    title: 'Restricted B1 Archive Terminal',
    description: 'RESTRICTED ARCHIVE // The terminal refuses access. Its clearance field says the evidence log and ECHO interview are both incomplete.',
    roomId: 'basement-01',
    anomaly: true,
  });

  const monitorOverlay = makeHiddenMessage('WE HAVE BEEN WATCHING SINCE 2025');
  monitorOverlay.position.set(-2, 1.8, -46.74);
  addStaticMesh(monitorOverlay, scene, false, false);
  cameraRevealTargets.push({
    object: archiveScreen,
    overlay: monitorOverlay,
    evidenceId: 'observation-hidden-message',
    label: 'observation monitor',
  });

  const vaultDoor = new THREE.Group();
  vaultDoor.position.set(0, -2.35, -46.78);
  vaultDoor.matrixAutoUpdate = false;
  vaultDoor.updateMatrix();
  scene.add(vaultDoor);
  const vaultRings: THREE.Mesh[] = [];
  for (const [index, radius] of [2.05, 1.72, 1.38].entries()) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius, index === 1 ? 0.075 : 0.045, 8, 64),
      new THREE.MeshStandardMaterial({
        color: index === 1 ? '#475569' : index === 0 ? '#f59e0b' : '#38bdf8',
        emissive: index === 1 ? '#0f172a' : index === 0 ? '#b45309' : '#0369a1',
        emissiveIntensity: index === 1 ? 0.2 : 0.9,
        metalness: 0.82,
        roughness: 0.24,
      }),
    );
    ring.position.z = 0.04 + index * 0.035;
    ring.rotation.z = index * 0.24;
    vaultDoor.add(ring);
    vaultRings.push(ring);
  }
  const vaultFace = new THREE.Mesh(
    new THREE.CircleGeometry(1.32, 48),
    new THREE.MeshStandardMaterial({
      color: '#172554',
      metalness: 0.86,
      roughness: 0.3,
      emissive: '#082f49',
      emissiveIntensity: 0.3,
    }),
  );
  vaultFace.position.z = 0.02;
  vaultFace.matrixAutoUpdate = false;
  vaultFace.updateMatrix();
  vaultDoor.add(vaultFace);
  const irisMaterial = new THREE.MeshStandardMaterial({
    color: '#334155',
    metalness: 0.78,
    roughness: 0.3,
    side: THREE.DoubleSide,
  });
  for (let index = 0; index < 8; index += 1) {
    const leaf = new THREE.Mesh(
      new THREE.CircleGeometry(1.28, 1, index * Math.PI / 4, Math.PI / 4),
      irisMaterial,
    );
    leaf.position.z = 0.085;
    leaf.matrixAutoUpdate = false;
    leaf.updateMatrix();
    vaultDoor.add(leaf);
  }
  const vaultHub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.22, 0.12, 12),
    new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#d97706',
      emissiveIntensity: 1.3,
      metalness: 0.75,
      roughness: 0.25,
    }),
  );
  vaultHub.rotation.x = Math.PI / 2;
  vaultHub.position.z = 0.15;
  vaultHub.matrixAutoUpdate = false;
  vaultHub.updateMatrix();
  vaultDoor.add(vaultHub);
  interactiveTargets.push({
    id: 'vault-iris-door',
    object: vaultFace,
    title: 'Circular B1 Vault Iris',
    description: 'A sealed circular vault sits beyond the glass bridge. Three independent titanium rings surround an eight-segment iris mechanism.',
    roomId: 'basement-01',
  });

  const observationConsole = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.14, 0.5), aluminum);
  observationConsole.position.set(0, 1.04, -42.1);
  addStaticMesh(observationConsole, scene, true);

  let countdownElapsed = 0;
  let ledElapsed = 0;
  let effectElapsed = 0;
  let displayedTime = 9 * 3600 + 59;
  const updateTerminal = (delta: number): void => {
    countdownElapsed += delta;
    if (countdownElapsed >= 1) {
      const elapsedSeconds = Math.floor(countdownElapsed);
      countdownElapsed -= elapsedSeconds;
      displayedTime = (displayedTime - elapsedSeconds % 86400 + 86400) % 86400;
      drawClock(displayedTime);
    }
    ledElapsed += delta;
    if (ledElapsed >= 0.4) {
      ledElapsed = 0;
      const blink = (Math.floor(performance.now() / 400) % 2) === 0;
      serverLedMaterial.emissiveIntensity = blink ? 1.8 : 0.35;
      for (const [index, light] of serverLights.entries()) {
        light.intensity = (index + Math.floor(performance.now() / 400)) % 3 === 0 ? 0.15 : 0.7;
      }
    }
    effectElapsed += delta;
    for (const [index, halo] of clockHalos.entries()) {
      halo.ring.rotation.z += delta * halo.speed;
      const material = halo.ring.material;
      if (material instanceof THREE.MeshBasicMaterial) {
        material.opacity = halo.opacity * (0.72 + Math.sin(effectElapsed * 2.8 + index) * 0.28);
      }
    }
    for (const [index, ring] of vaultRings.entries()) {
      ring.rotation.z += delta * (index % 2 === 0 ? 0.045 : -0.032);
    }
    for (const [index, ring] of containmentRings.entries()) {
      ring.rotation.y += delta * (index % 2 === 0 ? 0.12 : -0.09);
      ring.rotation.z += delta * (index % 2 === 0 ? -0.025 : 0.035);
    }
    for (let index = 0; index < 300; index += 1) {
      const offset = index * 3;
      dustPositions[offset + 1] += delta * (0.04 + (index % 5) * 0.013);
      dustPositions[offset] += Math.sin(effectElapsed + index) * delta * 0.018;
      if (dustPositions[offset + 1] > 8.35) dustPositions[offset + 1] = 0.25;
    }
    dustAttribute.needsUpdate = true;
  };
  const setDoorUnlocked = (id: SecurityDoor['id']): void => {
    const door = securityDoors.find((entry) => entry.id === id);
    if (!door) throw new Error(`Unknown security door: ${id}`);
    door.unlocked = true;
    const statusMaterial = door.status.material;
    if (statusMaterial instanceof THREE.MeshStandardMaterial) {
      statusMaterial.color.set('#22c55e');
      statusMaterial.emissive.set('#16a34a');
    }
  };
  const updateDoors = (delta: number): void => {
    for (const door of securityDoors) {
      door.leaf.position.x = THREE.MathUtils.damp(
        door.leaf.position.x,
        door.unlocked ? 2.8 : 0,
        5,
        delta,
      );
    }
  };
  const updateElevator = (delta: number, floorY: number): void => {
    elevatorCab.position.y = THREE.MathUtils.damp(elevatorCab.position.y, floorY, 2.5, delta);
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
    fillLights: corridorFillLights,
    core,
    orbitalRing,
    containmentRings,
    rooms: ROOMS,
    walkableAreas: WALKABLE_AREAS,
    interactiveTargets,
    cameraRevealTargets,
    securityDoors,
    setRenderingTier,
    setReflectionMode,
    setReflectionEnabled,
    resizeReflector,
    setDoorUnlocked,
    updateDoors,
    updateElevator,
    updateTerminal,
    updateAnomalies,
  };
}
