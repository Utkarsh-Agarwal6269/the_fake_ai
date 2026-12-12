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
  vec2,
} from 'three/tsl';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { FirstPersonController } from './controls';
import { createFacilityScene } from './scene';

type QualityPreset = 1 | 2 | 3;
type Renderer = THREE.WebGPURenderer | THREE_WEBGL.WebGLRenderer;

function requireElement(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element) throw new Error(`Required Phase 0 UI element is missing: ${selector}`);
  return element;
}

const app = requireElement('#app');
const fpsElement = requireElement('#fps');
const frameTimeElement = requireElement('#frame-time');
const rendererElement = requireElement('#renderer-name');
const qualityElement = requireElement('#quality-name');

const { scene, camera, core, orbitalRing, updateTerminal } =
  createFacilityScene(window.innerWidth / window.innerHeight);
const controller = new FirstPersonController(camera, app);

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
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
if (renderer instanceof THREE_WEBGL.WebGLRenderer) {
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
}
app.prepend(renderer.domElement);
rendererElement.textContent = usingWebGPU ? 'WEBGPU' : 'WEBGL 2 FALLBACK';

if (webgpuRenderer) {
  const pmrem = new THREE.PMREMGenerator(webgpuRenderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
} else if (renderer instanceof THREE_WEBGL.WebGLRenderer) {
  const pmrem = new THREE_WEBGL.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
}
scene.environmentIntensity = 0.42;

let pipeline: THREE.RenderPipeline | undefined;
let bloomEffect: ReturnType<typeof bloom> | undefined;
if (webgpuRenderer) {
  const scenePass = pass(scene, camera);
  bloomEffect = bloom(scenePass, 0.3, 0.12, 0.78);
  const uvDistance = length(sub(screenUV, vec2(0.5, 0.5)));
  const vignette = smoothstep(0.3, 0.92, uvDistance);
  const renderedOutput = renderOutput(scenePass);
  const color = mix(renderedOutput.add(bloomEffect), renderedOutput.mul(0.56), vignette);
  pipeline = new THREE.RenderPipeline(webgpuRenderer);
  pipeline.outputNode = fxaa(color);
  pipeline.outputColorTransform = false;
}

let activePreset: QualityPreset = 2;

function setQualityPreset(preset: QualityPreset): void {
  activePreset = preset;
  if (preset === 1) {
    renderer.setPixelRatio(0.8);
    renderer.shadowMap.enabled = false;
    if (bloomEffect) bloomEffect.strength.value = 0;
    qualityElement.textContent = '1 — ANDROID / LOW';
  } else if (preset === 2) {
    renderer.setPixelRatio(1);
    renderer.shadowMap.enabled = true;
    if (bloomEffect) bloomEffect.strength.value = 0.3;
    qualityElement.textContent = '2 — LAPTOP BALANCED';
  } else {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.shadowMap.enabled = true;
    if (bloomEffect) bloomEffect.strength.value = 0.48;
    qualityElement.textContent = '3 — PC ULTRA';
  }
  if (renderer instanceof THREE_WEBGL.WebGLRenderer) {
    renderer.shadowMap.needsUpdate = true;
  }
  renderer.setSize(window.innerWidth, window.innerHeight);
}

document.addEventListener('keydown', (event) => {
  if (event.code === 'Digit1' || event.code === 'Numpad1') setQualityPreset(1);
  if (event.code === 'Digit2' || event.code === 'Numpad2') setQualityPreset(2);
  if (event.code === 'Digit3' || event.code === 'Numpad3') setQualityPreset(3);
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

setQualityPreset(activePreset);

let previousTime = performance.now();
let telemetryElapsed = 0;
let frames = 0;
function animate(now: number): void {
  requestAnimationFrame(animate);
  const delta = Math.min((now - previousTime) / 1000, 0.05);
  previousTime = now;
  telemetryElapsed += delta;
  frames += 1;

  controller.update(delta);
  core.rotation.y += delta * 0.72;
  core.rotation.x += delta * 0.38;
  orbitalRing.rotation.y -= delta * 0.42;
  orbitalRing.rotation.z += delta * 0.18;
  updateTerminal(delta);

  if (telemetryElapsed >= 0.5) {
    fpsElement.textContent = String(Math.round(frames / telemetryElapsed));
    frameTimeElement.textContent = `${(telemetryElapsed * 1000 / frames).toFixed(1)} ms`;
    telemetryElapsed = 0;
    frames = 0;
  }

  if (pipeline) pipeline.render();
  else renderer.render(scene, camera);
}

requestAnimationFrame(animate);
