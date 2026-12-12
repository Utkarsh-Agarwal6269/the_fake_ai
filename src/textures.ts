import * as THREE from 'three';

export interface ProceduralTextures {
  wallColor: THREE.CanvasTexture;
  wallBump: THREE.CanvasTexture;
  terrazzoColor: THREE.CanvasTexture;
  terrazzoRoughness: THREE.CanvasTexture;
  aluminumColor: THREE.CanvasTexture;
  aluminumBump: THREE.CanvasTexture;
}

function createTexture(
  draw: (context: CanvasRenderingContext2D) => void,
  colorMap = false,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D context is unavailable for procedural textures.');

  draw(context);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  if (colorMap) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function flecks(
  context: CanvasRenderingContext2D,
  amount: number,
  palette: readonly string[],
  minSize: number,
  maxSize: number,
): void {
  for (let i = 0; i < amount; i += 1) {
    const size = minSize + Math.random() * (maxSize - minSize);
    context.globalAlpha = 0.1 + Math.random() * 0.24;
    context.fillStyle = palette[Math.floor(Math.random() * palette.length)];
    context.fillRect(Math.random() * 512, Math.random() * 512, size, size);
  }
  context.globalAlpha = 1;
}

export function createProceduralTextures(): ProceduralTextures {
  const wallColor = createTexture((context) => {
    context.fillStyle = '#e2e8f0';
    context.fillRect(0, 0, 512, 512);
    context.strokeStyle = '#cbd5e1';
    context.lineWidth = 2;
    for (let y = 0; y <= 512; y += 128) {
      context.beginPath();
      context.moveTo(0, y + 1);
      context.lineTo(512, y + 1);
      context.stroke();
    }
    for (let x = 0; x <= 512; x += 256) {
      context.beginPath();
      context.moveTo(x + 1, 0);
      context.lineTo(x + 1, 512);
      context.stroke();
    }
    context.fillStyle = 'rgb(255 255 255 / 32%)';
    for (let y = 0; y < 512; y += 128) context.fillRect(3, y + 3, 250, 1);
  }, true);

  const wallBump = createTexture((context) => {
    context.fillStyle = '#808080';
    context.fillRect(0, 0, 512, 512);
    context.strokeStyle = '#777777';
    context.lineWidth = 2;
    for (let y = 0; y <= 512; y += 128) {
      context.beginPath();
      context.moveTo(0, y + 1);
      context.lineTo(512, y + 1);
      context.stroke();
    }
    for (let x = 0; x <= 512; x += 256) {
      context.beginPath();
      context.moveTo(x + 1, 0);
      context.lineTo(x + 1, 512);
      context.stroke();
    }
  });

  const terrazzoColor = createTexture((context) => {
    context.fillStyle = '#cfd8e3';
    context.fillRect(0, 0, 512, 512);
    flecks(context, 1800, ['#f8fafc', '#9eabb9', '#b0bdcb', '#e9eef3'], 0.6, 3.2);
    context.strokeStyle = 'rgb(148 163 184 / 25%)';
    context.lineWidth = 1;
    for (let x = 0; x <= 512; x += 128) {
      context.beginPath();
      context.moveTo(x + 0.5, 0);
      context.lineTo(x + 0.5, 512);
      context.stroke();
    }
  }, true);

  const terrazzoRoughness = createTexture((context) => {
    context.fillStyle = '#363636';
    context.fillRect(0, 0, 512, 512);
    flecks(context, 2400, ['#6b6b6b', '#a0a0a0', '#4b4b4b'], 0.5, 2.4);
  });

  const aluminumColor = createTexture((context) => {
    context.fillStyle = '#94a3b8';
    context.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 3) {
      const shade = 132 + Math.floor(Math.random() * 29);
      context.globalAlpha = 0.2;
      context.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 13})`;
      context.fillRect(0, y, 512, 1);
    }
    context.globalAlpha = 1;
  }, true);

  const aluminumBump = createTexture((context) => {
    context.fillStyle = '#808080';
    context.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 2) {
      const shade = 112 + Math.floor(Math.random() * 32);
      context.fillStyle = `rgb(${shade}, ${shade}, ${shade})`;
      context.fillRect(0, y, 512, 1);
    }
  });

  return { wallColor, wallBump, terrazzoColor, terrazzoRoughness, aluminumColor, aluminumBump };
}
