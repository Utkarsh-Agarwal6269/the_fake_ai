import * as THREE from 'three/webgpu';
import * as THREE_WEBGL from 'three';
import {
  length,
  mix,
  pass,
  renderOutput,
  screenUV,
  smoothstep,
  sub,
  uniform,
  vec2,
} from 'three/tsl';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { AtmosphereController } from './atmosphere';
import { FacilityAudio } from './audio';
import { FirstPersonController } from './controls';
import { EchoDialogueTerminal } from './echo';
import { InteractionSystem } from './interaction';
import { SecurityPuzzles } from './puzzles';
import { createFacilityScene } from './scene';
import { adjustMetric, loadGameState, saveGameState } from './state';
import { InvestigationTools } from './tools';
import { EchoVoice } from './voice';

type Renderer = THREE.WebGPURenderer | THREE_WEBGL.WebGLRenderer;

function requireElement(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element) throw new Error(`Required Milestone 1 UI element is missing: ${selector}`);
  return element;
}

const app = requireElement('#app');
const fpsElement = requireElement('#fps');
const frameTimeElement = requireElement('#frame-time');
const rendererElement = requireElement('#renderer-name');
const qualityElement = requireElement('#quality-name');
const audioBadge = requireElement('#audio-badge');
const subtitleElement = requireElement('#subtitle');
const gameState = loadGameState();

function increaseDegradation(amount: number): void {
  gameState.degradation = THREE.MathUtils.clamp(gameState.degradation + amount, 0, 1);
  saveGameState(gameState);
}

const facility = createFacilityScene(window.innerWidth / window.innerHeight);
const controller = new FirstPersonController(facility.camera, app, facility.walkableAreas, facility.scene);
for (const door of facility.securityDoors) {
  controller.addDoorBarrier(door.id, door.leaf.position.z, door.floorY);
}
const audio = new FacilityAudio(gameState.audio);
const voice = new EchoVoice();
const elevatorPanel = requireElement('#elevator-panel');
let activeQuality = gameState.quality;
let basePixelRatio = 1;
let currentPixelRatio = 1;
let scaleAdjustmentElapsed = 0;
let adaptiveFallback = false;

let renderer: Renderer;
let webgpuRenderer: THREE.WebGPURenderer | undefined;
let usingWebGPU = true;
try {
  webgpuRenderer = new THREE.WebGPURenderer({
    antialias: false,
    powerPreference: 'high-performance',
  });
  await webgpuRenderer.init();
  renderer = webgpuRenderer;
} catch (error) {
  console.warn('WebGPU initialization failed; using the WebGL 2 fallback.', error);
  usingWebGPU = false;
  webgpuRenderer = undefined;
  renderer = new THREE_WEBGL.WebGLRenderer({
    antialias: false,
    powerPreference: 'high-performance',
  });
}

renderer.setSize(window.innerWidth, window.innerHeight);
facility.setReflectionMode(usingWebGPU);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
if (renderer instanceof THREE_WEBGL.WebGLRenderer) {
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
}
app.prepend(renderer.domElement);
rendererElement.textContent = usingWebGPU ? 'WEBGPU' : 'WEBGL 2';

if (webgpuRenderer) {
  const pmrem = new THREE.PMREMGenerator(webgpuRenderer);
  facility.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
} else if (renderer instanceof THREE_WEBGL.WebGLRenderer) {
  const pmrem = new THREE_WEBGL.PMREMGenerator(renderer);
  facility.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
}
const environmentMap = facility.scene.environment;
facility.scene.environmentIntensity = 0.22;

const vignetteStrength = uniform(0.2);
const degradationPreviewStages = [0, 0.35, 0.7, 1] as const;
let degradationPreviewIndex = -1;
let pipeline: THREE.RenderPipeline | undefined;
let bloomPass: ReturnType<typeof bloom> | undefined;
if (webgpuRenderer) {
  const scenePass = pass(facility.scene, facility.camera);
  bloomPass = bloom(scenePass, 0.28, 0.25, 1.15);
  bloomPass.threshold.value = 1.15;
  bloomPass.strength.value = 0.28;
  bloomPass.radius.value = 0.25;
  const uvDistance = length(sub(screenUV, vec2(0.5, 0.5)));
  const vignette = smoothstep(0.3, 0.92, uvDistance).mul(vignetteStrength);
  const renderedOutput = renderOutput(scenePass);
  const color = mix(renderedOutput.add(bloomPass), renderedOutput.mul(0.56), vignette);
  pipeline = new THREE.RenderPipeline(webgpuRenderer);
  pipeline.outputNode = fxaa(color);
  pipeline.outputColorTransform = false;
}

const atmosphere = new AtmosphereController(
  facility.scene,
  renderer,
  facility.hemisphere,
  facility.ceilingLights,
  facility.fillLights,
  facility.core,
  gameState.degradation,
  (strength) => {
    vignetteStrength.value = strength;
  },
);

const tools = new InvestigationTools(
  app,
  facility.camera,
  renderer.domElement,
  gameState,
  facility.rooms.map(({ id, name }) => ({ id, name })),
  facility.cameraRevealTargets,
  () => controller.getCurrentRoomId(),
  (_id, firstDiscovery) => {
    if (firstDiscovery) {
      adjustMetric(gameState, 'fear', 0.6);
      increaseDegradation(0.12);
    }
    saveGameState(gameState);
  },
  () => controller.getMapPose(),
);

const puzzles = new SecurityPuzzles(gameState, (id) => {
  facility.setDoorUnlocked(id);
  controller.setDoorUnlocked(id);
  audio.play(740, 0.2);
});

const roomNames = new Map(facility.rooms.map((room) => [room.id, room.name]));
const evidenceNames = new Map([
  ['anomalous-clock', 'reverse-running clock'],
  ['reception-security-terminal', 'arrival log'],
  ['pattern-memory-terminal', 'cognitive memory sequence'],
  ['pattern-shape-terminal', 'cognitive pattern response'],
  ['archived-subject-file', 'archived participant file'],
  ['glass-hidden-message', 'hidden message on testing glass'],
  ['observation-hidden-message', 'hidden observation message'],
]);

const echo = new EchoDialogueTerminal(
  gameState,
  () => ({
    roomName: roomNames.get(controller.getCurrentRoomId()) ?? 'the facility',
    visitedRooms: facility.rooms
      .filter((room) => gameState.visitedRooms.includes(room.id))
      .map(({ id, name }) => ({ id, name })),
    evidenceNames: gameState.discoveredEvidenceIds.map((id) => evidenceNames.get(id) ?? id),
    photographedLabels: gameState.photoEvidence.map((photo) => photo.label),
  }),
  (line) => {
    subtitleElement.textContent = line;
  },
  () => {
    increaseDegradation(0.05);
  },
  undefined,
  (line) => voice.speak(line),
);

const interaction = new InteractionSystem(
  facility.camera,
  app,
  facility.interactiveTargets,
  gameState,
  (id, firstDiscovery) => {
    controller.reach();
    audio.play(firstDiscovery ? 620 : 420);
    const target = facility.interactiveTargets.find((entry) => entry.id === id);
    if (firstDiscovery && target?.anomaly) {
      adjustMetric(gameState, 'fear', 0.6);
      increaseDegradation(0.09);
    }
    if (id === 'echo-optical-core') echo.open();
    if (id === 'door-01' || id === 'door-02' || id === 'door-03') {
      puzzles.open(id);
    }
    if (id.startsWith('elevator-call-')) elevatorPanel.hidden = false;
    if (id === 'elevator-floor-b1') controller.moveToFloor(-4.5);
    if (id === 'elevator-floor-f01') controller.moveToFloor(0);
    if (id === 'elevator-floor-f02') controller.moveToFloor(4.5);
    if (id.startsWith('elevator-floor-')) elevatorPanel.hidden = true;
    tools.refresh();
  },
);

const qualityElementText = (quality: 1 | 2 | 3): string => {
  if (quality === 1) return 'ANDROID / LOW';
  if (quality === 2) return 'LAPTOP BALANCED';
  return 'PC ULTRA';
};

function setAdaptiveFallback(enabled: boolean): void {
  if (adaptiveFallback === enabled) return;
  adaptiveFallback = enabled;
  const tier = enabled ? 1 : activeQuality;
  facility.setRenderingTier(tier);
  facility.setReflectionEnabled(!enabled && activeQuality !== 1);
  facility.scene.environment = tier === 1 ? null : environmentMap;
  renderer.shadowMap.enabled = tier !== 1;
}

function setQualityPreset(preset: 1 | 2 | 3): void {
  gameState.quality = preset;
  activeQuality = preset;
  adaptiveFallback = false;
  saveGameState(gameState);
  if (preset === 1) {
    basePixelRatio = 0.8;
    renderer.shadowMap.enabled = false;
    if (bloomPass) bloomPass.strength.value = 0.28;
  } else if (preset === 2) {
    basePixelRatio = 1;
    renderer.shadowMap.enabled = true;
    if (bloomPass) bloomPass.strength.value = 0.28;
  } else {
    basePixelRatio = Math.min(window.devicePixelRatio, 1.5);
    renderer.shadowMap.enabled = true;
    if (bloomPass) bloomPass.strength.value = 0.28;
  }
  facility.setReflectionEnabled(preset !== 1 && !adaptiveFallback);
  facility.setRenderingTier(preset);
  facility.scene.environment = preset === 1 ? null : environmentMap;
  currentPixelRatio = basePixelRatio;
  scaleAdjustmentElapsed = 0;
  renderer.setPixelRatio(currentPixelRatio);
  qualityElement.textContent = qualityElementText(preset);
  if (renderer instanceof THREE_WEBGL.WebGLRenderer) {
    renderer.shadowMap.needsUpdate = true;
  }
  renderer.setSize(window.innerWidth, window.innerHeight);
}

function toggleAudio(): void {
  gameState.audio.muted = !gameState.audio.muted;
  audio.setSettings(gameState.audio);
  audioBadge.textContent = gameState.audio.muted ? '[M] Audio Off' : '[M] Audio On';
  saveGameState(gameState);
}

audioBadge.textContent = gameState.audio.muted ? '[M] Audio Off' : '[M] Audio On';
audioBadge.addEventListener('click', toggleAudio);
const welcomeLine = "Good morning. Welcome to the facility. I have been informed that you're expected. I've been looking forward to meeting you.";
app.addEventListener('pointerdown', () => {
  audio.start();
  voice.speak(welcomeLine);
}, { once: true });

const elevatorLevel = requireElement('#elevator-level');
requireElement('#elevator-badge').addEventListener('click', () => {
  elevatorPanel.hidden = false;
});
requireElement('#elevator-close').addEventListener('click', () => {
  elevatorPanel.hidden = true;
});
elevatorPanel.addEventListener('click', (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const button = target.closest<HTMLButtonElement>('[data-elevator-floor]');
  if (!button) return;
  const floor = Number(button.dataset.elevatorFloor);
  if (!Number.isFinite(floor)) return;
  controller.moveToFloor(floor);
  elevatorPanel.hidden = true;
  audio.play(330, 0.3);
});

document.addEventListener('keydown', (event) => {
  if (event.code === 'Digit1' || event.code === 'Numpad1') setQualityPreset(1);
  if (event.code === 'Digit2' || event.code === 'Numpad2') setQualityPreset(2);
  if (event.code === 'Digit3' || event.code === 'Numpad3') setQualityPreset(3);
  if (event.code === 'KeyM' && !event.repeat) toggleAudio();
  if (
    event.code === 'KeyT'
    && !event.repeat
    && !(event.target instanceof HTMLInputElement)
    && !(event.target instanceof HTMLTextAreaElement)
  ) {
    degradationPreviewIndex += 1;
    if (degradationPreviewIndex >= degradationPreviewStages.length) degradationPreviewIndex = -1;
  }
});

window.addEventListener('resize', () => {
  facility.camera.aspect = window.innerWidth / window.innerHeight;
  facility.camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  facility.resizeReflector(window.innerWidth, window.innerHeight);
});

setQualityPreset(gameState.quality);

let previousTime = performance.now();
let telemetryElapsed = 0;
let frames = 0;
let lastRoomId = '';
function animate(now: number): void {
  requestAnimationFrame(animate);
  const delta = Math.min((now - previousTime) / 1000, 0.05);
  previousTime = now;
  telemetryElapsed += delta;
  scaleAdjustmentElapsed += delta;
  frames += 1;

  controller.update(delta);
  facility.updateElevator(delta, controller.getFloorY());
  facility.updateDoors(delta);
  const currentFloorY = controller.getFloorY();
  elevatorLevel.textContent = `CURRENT LEVEL: ${currentFloorY < 0 ? 'B1' : currentFloorY > 0 ? 'F02' : 'F01'}`;
  const roomId = controller.getCurrentRoomId();
  tools.update(roomId);
  if (roomId !== lastRoomId) {
    lastRoomId = roomId;
    if (!gameState.visitedRooms.includes(roomId)) {
      gameState.visitedRooms.push(roomId);
      saveGameState(gameState);
    }
  }
  interaction.update(delta);
  facility.core.rotation.y += delta * 0.72;
  facility.core.rotation.x += delta * 0.38;
  facility.orbitalRing.rotation.y -= delta * 0.42;
  facility.orbitalRing.rotation.z += delta * 0.18;
  facility.updateTerminal(delta);
  if (facility.updateAnomalies(delta, facility.camera)) {
    if (!gameState.discoveredAnomalyIds.includes('shifted-chair')) {
      gameState.discoveredAnomalyIds.push('shifted-chair');
      gameState.discoveredEvidenceIds.push('shifted-chair');
      adjustMetric(gameState, 'fear', 0.4);
      increaseDegradation(0.06);
      tools.refresh();
    }
  }
  atmosphere.update(
    delta,
    degradationPreviewIndex < 0
      ? gameState.degradation
      : degradationPreviewStages[degradationPreviewIndex],
  );

  if (telemetryElapsed >= 0.5) {
    const measuredFps = frames / telemetryElapsed;
    fpsElement.textContent = String(Math.round(measuredFps));
    frameTimeElement.textContent = `${(telemetryElapsed * 1000 / frames).toFixed(1)} ms`;
    if (scaleAdjustmentElapsed >= 1.25) {
      const minimumPixelRatio = activeQuality === 1 ? 0.45 : activeQuality === 2 ? 0.5 : 0.6;
      if (measuredFps < 55 && currentPixelRatio > minimumPixelRatio) {
        currentPixelRatio = Math.max(minimumPixelRatio, currentPixelRatio - 0.1);
        renderer.setPixelRatio(currentPixelRatio);
        renderer.setSize(window.innerWidth, window.innerHeight);
        if (activeQuality !== 1 && currentPixelRatio <= 0.7) setAdaptiveFallback(true);
        scaleAdjustmentElapsed = 0;
      } else if (measuredFps > 59 && currentPixelRatio < basePixelRatio) {
        currentPixelRatio = Math.min(basePixelRatio, currentPixelRatio + 0.05);
        renderer.setPixelRatio(currentPixelRatio);
        renderer.setSize(window.innerWidth, window.innerHeight);
        if (adaptiveFallback && currentPixelRatio > 0.8) setAdaptiveFallback(false);
        scaleAdjustmentElapsed = 0;
      }
    }
    telemetryElapsed = 0;
    frames = 0;
  }

  if (pipeline && gameState.quality !== 1 && !adaptiveFallback) pipeline.render();
  else renderer.render(facility.scene, facility.camera);
}

requestAnimationFrame(animate);
