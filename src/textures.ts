import * as THREE from 'three';

export interface ProceduralTextures {
  concreteColor: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  floorColor: THREE.CanvasTexture;
  floorRoughness: THREE.CanvasTexture;
  steelBump: THREE.CanvasTexture;
}

function makeCanvasTexture(
  draw: (context: CanvasRenderingContext2D) => void,
  colorMap = false,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Canvas 2D context is unavailable for procedural textures.');
  }

  draw(context);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  if (colorMap) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function addNoise(
  context: CanvasRenderingContext2D,
  count: number,
  color: string,
  minSize: number,
  maxSize: number,
): void {
  context.fillStyle = color;
  for (let i = 0; i < count; i += 1) {
    const size = minSize + Math.random() * (maxSize - minSize);
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    context.globalAlpha = 0.12 + Math.random() * 0.3;
    context.fillRect(x, y, size, size);
  }
  context.globalAlpha = 1;
}

export function createProceduralTextures(): ProceduralTextures {
  const concreteColor = makeCanvasTexture((context) => {
    context.fillStyle = '#777a78';
    context.fillRect(0, 0, 512, 512);
    const gradient = context.createLinearGradient(0, 0, 512, 512);
    gradient.addColorStop(0, '#858784');
    gradient.addColorStop(0.52, '#6d706f');
    gradient.addColorStop(1, '#7b7e7b');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 512, 512);
    addNoise(context, 7200, '#303536', 0.5, 2.4);
    addNoise(context, 1400, '#c2c1b8', 0.5, 1.8);
    context.strokeStyle = 'rgb(35 41 41 / 24%)';
    context.lineWidth = 1;
    for (let y = 0; y < 512; y += 128) {
      context.beginPath();
      context.moveTo(0, y + 0.5);
      context.lineTo(512, y + 0.5);
      context.stroke();
    }
  }, true);

  const concreteBump = makeCanvasTexture((context) => {
    context.fillStyle = '#808080';
    context.fillRect(0, 0, 512, 512);
    addNoise(context, 10000, '#343434', 0.5, 2);
    addNoise(context, 6500, '#c6c6c6', 0.5, 1.6);
    context.strokeStyle = '#5c5c5c';
    context.lineWidth = 2;
    for (let i = 0; i < 32; i += 1) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + Math.random() * 28, y + Math.random() * 10);
      context.stroke();
    }
  });

  const floorColor = makeCanvasTexture((context) => {
    context.fillStyle = '#252b30';
    context.fillRect(0, 0, 512, 512);
    const gradient = context.createLinearGradient(0, 0, 0, 512);
    gradient.addColorStop(0, '#343a3e');
    gradient.addColorStop(0.48, '#20262b');
    gradient.addColorStop(1, '#30363a');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 512, 512);
    addNoise(context, 3000, '#bac2c4', 0.3, 1.1);
    context.strokeStyle = 'rgb(143 166 171 / 15%)';
    context.lineWidth = 2;
    for (let x = 0; x <= 512; x += 128) {
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, 512);
      context.stroke();
    }
  }, true);

  const floorRoughness = makeCanvasTexture((context) => {
    context.fillStyle = '#343434';
    context.fillRect(0, 0, 512, 512);
    addNoise(context, 14500, '#858585', 0.4, 2.3);
    addNoise(context, 1800, '#1b1b1b', 0.7, 3.2);
    context.strokeStyle = 'rgb(210 210 210 / 32%)';
    context.lineWidth = 1;
    for (let i = 0; i < 110; i += 1) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + 4 + Math.random() * 28, y + (Math.random() - 0.5) * 2);
      context.stroke();
    }
  });

  const steelBump = makeCanvasTexture((context) => {
    context.fillStyle = '#808080';
    context.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 2) {
      const shade = 92 + Math.floor(Math.random() * 30);
      context.fillStyle = `rgb(${shade}, ${shade}, ${shade})`;
      context.fillRect(0, y, 512, 1);
    }
    addNoise(context, 3400, '#d0d0d0', 0.4, 1.2);
  });

  return { concreteColor, concreteBump, floorColor, floorRoughness, steelBump };
}
