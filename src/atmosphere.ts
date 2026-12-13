import * as THREE from 'three';

interface AtmosphereKeyframe {
  degradation: number;
  fogColor: THREE.Color;
  fogDensity: number;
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
  fogDensity: number,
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
    fogDensity,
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
  keyframe(0, '#080d16', 0.016, '#27384b', '#080d16', 0.48, '#ffdda8', 1.55, 1.05, 0.2, '#56d9e8'),
  keyframe(0.35, '#10202d', 0.017, '#294655', '#09121d', 0.42, '#e9bd89', 1.35, 0.98, 0.24, '#53c6d9'),
  keyframe(0.7, '#18212b', 0.02, '#384956', '#10121c', 0.36, '#a75548', 1.2, 0.88, 0.3, '#f15b62'),
  keyframe(1, '#170f19', 0.024, '#40333c', '#100b13', 0.3, '#8f263b', 1.05, 0.78, 0.38, '#ff354f'),
];

function interpolate(from: number, to: number, amount: number): number {
  return THREE.MathUtils.lerp(from, to, amount);
}

export class AtmosphereController {
  private readonly scene: THREE.Scene;
  private readonly renderer: ExposureRenderer;
  private readonly fog: THREE.FogExp2;
  private readonly hemisphere: THREE.HemisphereLight;
  private readonly ceilingLights: THREE.Mesh[];
  private readonly fillLights: THREE.PointLight[];
  private readonly coreMaterial: THREE.MeshStandardMaterial;
  private readonly setVignette: (strength: number) => void;
  private readonly fogColor = new THREE.Color();
  private readonly skyColor = new THREE.Color();
  private readonly groundColor = new THREE.Color();
  private readonly ceilingColor = new THREE.Color();
  private readonly coreColor = new THREE.Color();
  private readonly fillColorA = new THREE.Color();
  private readonly fillColorB = new THREE.Color();
  private readonly normalFillColorA = new THREE.Color('#8ba8bb');
  private readonly normalFillColorB = new THREE.Color('#9cabb7');
  private readonly cyanAccent = new THREE.Color('#38bdf8');
  private readonly lockdownAccent = new THREE.Color('#f43f5e');
  private currentDegradation = 0;
  private rangeIndex = 0;
  private startFrame = KEYFRAMES[0];
  private endFrame = KEYFRAMES[1];
  private rangeAmount = 0;

  constructor(
    scene: THREE.Scene,
    renderer: ExposureRenderer,
    hemisphere: THREE.HemisphereLight,
    ceilingLights: THREE.Mesh[],
    fillLights: THREE.PointLight[],
    core: THREE.Mesh,
    initialDegradation: number,
    setVignette: (strength: number) => void,
  ) {
    if (!(scene.fog instanceof THREE.FogExp2)) {
      throw new Error('Atmosphere requires exponential scene fog.');
    }
    if (!(core.material instanceof THREE.MeshStandardMaterial)) {
      throw new Error('ECHO core requires a standard material for atmosphere changes.');
    }

    this.scene = scene;
    this.renderer = renderer;
    this.fog = scene.fog;
    this.hemisphere = hemisphere;
    this.ceilingLights = ceilingLights;
    this.fillLights = fillLights;
    this.coreMaterial = core.material;
    this.setVignette = setVignette;
    this.currentDegradation = THREE.MathUtils.clamp(initialDegradation, 0, 1);
    this.apply(this.currentDegradation);
  }

  update(delta: number, targetDegradation: number): void {
    const target = THREE.MathUtils.clamp(targetDegradation, 0, 1);
    this.currentDegradation = THREE.MathUtils.damp(
      this.currentDegradation,
      target,
      0.8,
      delta,
    );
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
    this.fog.color.copy(this.fogColor);
    this.fog.density = interpolate(start.fogDensity, end.fogDensity, amount);
    (this.scene.background as THREE.Color).copy(this.fogColor);
    this.hemisphere.color.copy(this.skyColor);
    this.hemisphere.groundColor.copy(this.groundColor);
    this.hemisphere.intensity = interpolate(start.hemisphereIntensity, end.hemisphereIntensity, amount);
    const ceilingMaterial = this.ceilingLights[0]?.material;
    if (ceilingMaterial instanceof THREE.MeshStandardMaterial) {
      ceilingMaterial.color.copy(this.ceilingColor);
      ceilingMaterial.emissive.copy(this.ceilingColor);
      ceilingMaterial.emissiveIntensity = interpolate(start.ceilingIntensity, end.ceilingIntensity, amount);
    }
    this.renderer.toneMappingExposure = interpolate(start.exposure, end.exposure, amount);
    this.setVignette(interpolate(start.vignette, end.vignette, amount));
    const accentAmount = THREE.MathUtils.smoothstep(degradation, 0.55, 1);
    if (this.fillLights[0]) {
      this.fillColorA.lerpColors(this.normalFillColorA, this.cyanAccent, accentAmount);
      this.fillLights[0].color.copy(this.fillColorA);
    }
    if (this.fillLights[1]) {
      this.fillColorB.lerpColors(this.normalFillColorB, this.lockdownAccent, accentAmount);
      this.fillLights[1].color.copy(this.fillColorB);
    }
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
