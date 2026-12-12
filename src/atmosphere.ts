import * as THREE from 'three';

interface AtmosphereKeyframe {
  degradation: number;
  fogColor: THREE.Color;
  fogNear: number;
  fogFar: number;
  skyColor: THREE.Color;
  groundColor: THREE.Color;
  hemisphereIntensity: number;
  ceilingColor: THREE.Color;
  ceilingIntensity: number;
  exposure: number;
  vignette: number;
  coreColor: THREE.Color;
}

interface ExposureRenderer {
  toneMappingExposure: number;
}

function keyframe(
  degradation: number,
  fogColor: string,
  fogNear: number,
  fogFar: number,
  skyColor: string,
  groundColor: string,
  hemisphereIntensity: number,
  ceilingColor: string,
  ceilingIntensity: number,
  exposure: number,
  vignette: number,
  coreColor: string,
): AtmosphereKeyframe {
  return {
    degradation,
    fogColor: new THREE.Color(fogColor),
    fogNear,
    fogFar,
    skyColor: new THREE.Color(skyColor),
    groundColor: new THREE.Color(groundColor),
    hemisphereIntensity,
    ceilingColor: new THREE.Color(ceilingColor),
    ceilingIntensity,
    exposure,
    vignette,
    coreColor: new THREE.Color(coreColor),
  };
}

const KEYFRAMES = [
  keyframe(0, '#e8eef5', 22, 72, '#f8fafc', '#9aa8b8', 1.28, '#fffdf5', 1.75, 1.18, 0.2, '#56d9e8'),
  keyframe(0.35, '#aebdcb', 15, 48, '#d6e4f1', '#667486', 0.92, '#dcecf2', 1.25, 1.02, 0.34, '#53c6d9'),
  keyframe(0.7, '#454c5a', 8, 29, '#8391a4', '#292e38', 0.55, '#f0a568', 0.82, 0.78, 0.54, '#f19a58'),
  keyframe(1, '#10131c', 3, 17, '#354050', '#080a10', 0.24, '#c63143', 0.5, 0.56, 0.78, '#ff354f'),
];

function interpolate(from: number, to: number, amount: number): number {
  return THREE.MathUtils.lerp(from, to, amount);
}

export class AtmosphereController {
  private readonly scene: THREE.Scene;
  private readonly renderer: ExposureRenderer;
  private readonly fog: THREE.Fog;
  private readonly hemisphere: THREE.HemisphereLight;
  private readonly ceilingLights: THREE.Mesh[];
  private readonly coreMaterial: THREE.MeshStandardMaterial;
  private readonly setVignette: (strength: number) => void;
  private readonly fogColor = new THREE.Color();
  private readonly skyColor = new THREE.Color();
  private readonly groundColor = new THREE.Color();
  private readonly ceilingColor = new THREE.Color();
  private readonly coreColor = new THREE.Color();
  private currentDegradation = 0;
  private elapsed = 0;
  private rangeIndex = 0;
  private startFrame = KEYFRAMES[0];
  private endFrame = KEYFRAMES[1];
  private rangeAmount = 0;

  constructor(
    scene: THREE.Scene,
    renderer: ExposureRenderer,
    hemisphere: THREE.HemisphereLight,
    ceilingLights: THREE.Mesh[],
    core: THREE.Mesh,
    setVignette: (strength: number) => void,
  ) {
    if (!(scene.fog instanceof THREE.Fog)) {
      throw new Error('Atmosphere requires linear scene fog.');
    }
    if (!(core.material instanceof THREE.MeshStandardMaterial)) {
      throw new Error('ECHO core requires a standard material for atmosphere changes.');
    }

    this.scene = scene;
    this.renderer = renderer;
    this.fog = scene.fog;
    this.hemisphere = hemisphere;
    this.ceilingLights = ceilingLights;
    this.coreMaterial = core.material;
    this.setVignette = setVignette;
    this.apply(0);
  }

  update(delta: number, targetDegradation: number): void {
    const target = THREE.MathUtils.clamp(targetDegradation, 0, 1);
    this.currentDegradation = THREE.MathUtils.damp(
      this.currentDegradation,
      target,
      0.8,
      delta,
    );
    this.elapsed += delta;
    this.apply(this.currentDegradation);
  }

  private apply(degradation: number): void {
    this.findRange(degradation);
    const { startFrame: start, endFrame: end, rangeAmount: amount } = this;
    this.fogColor.lerpColors(start.fogColor, end.fogColor, amount);
    this.skyColor.lerpColors(start.skyColor, end.skyColor, amount);
    this.groundColor.lerpColors(start.groundColor, end.groundColor, amount);
    this.ceilingColor.lerpColors(start.ceilingColor, end.ceilingColor, amount);
    this.coreColor.lerpColors(start.coreColor, end.coreColor, amount);
    const powerFlicker = degradation >= 0.62 && degradation < 0.92
      ? 0.9 + Math.max(0, Math.sin(this.elapsed * 17)) * 0.1
      : 1;

    this.fog.color.copy(this.fogColor);
    this.fog.near = interpolate(start.fogNear, end.fogNear, amount);
    this.fog.far = interpolate(start.fogFar, end.fogFar, amount);
    (this.scene.background as THREE.Color).copy(this.fogColor);
    this.hemisphere.color.copy(this.skyColor);
    this.hemisphere.groundColor.copy(this.groundColor);
    this.hemisphere.intensity = interpolate(start.hemisphereIntensity, end.hemisphereIntensity, amount);
    const ceilingMaterial = this.ceilingLights[0]?.material;
    if (ceilingMaterial instanceof THREE.MeshStandardMaterial) {
      ceilingMaterial.color.copy(this.ceilingColor);
      ceilingMaterial.emissive.copy(this.ceilingColor);
      ceilingMaterial.emissiveIntensity = interpolate(start.ceilingIntensity, end.ceilingIntensity, amount) * powerFlicker;
    }
    this.renderer.toneMappingExposure = interpolate(start.exposure, end.exposure, amount);
    this.setVignette(interpolate(start.vignette, end.vignette, amount));
    this.coreMaterial.color.copy(this.coreColor);
    this.coreMaterial.emissive.copy(this.coreColor);
    this.coreMaterial.emissiveIntensity = interpolate(2.6, 5.2, degradation);
  }

  private findRange(degradation: number): void {
    while (
      this.rangeIndex < KEYFRAMES.length - 2
      && degradation > KEYFRAMES[this.rangeIndex + 1].degradation
    ) {
      this.rangeIndex += 1;
    }
    while (this.rangeIndex > 0 && degradation < KEYFRAMES[this.rangeIndex].degradation) {
      this.rangeIndex -= 1;
    }
    this.startFrame = KEYFRAMES[this.rangeIndex];
    this.endFrame = KEYFRAMES[this.rangeIndex + 1];
    this.rangeAmount = THREE.MathUtils.clamp(
      (degradation - this.startFrame.degradation)
        / (this.endFrame.degradation - this.startFrame.degradation),
      0,
      1,
    );
  }
}
