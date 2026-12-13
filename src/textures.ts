import * as THREE from 'three';

export interface ProceduralTextures {
  wallColor: THREE.CanvasTexture;
  wallBump: THREE.CanvasTexture;
  terrazzoColor: THREE.CanvasTexture;
  terrazzoRoughness: THREE.CanvasTexture;
  oakColor: THREE.CanvasTexture;
  oakBump: THREE.CanvasTexture;
  aluminumColor: THREE.CanvasTexture;
  aluminumBump: THREE.CanvasTexture;
}

function createTexture(
  draw: (context: CanvasRenderingContext2D) => void,
  colorMap = false,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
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
    context.fillRect(Math.random() * context.canvas.width, Math.random() * context.canvas.height, size, size);
  }
  context.globalAlpha = 1;
}

export function createProceduralTextures(): ProceduralTextures {
  const wallColor = createTexture((context) => {
    context.fillStyle = '#263244';
    context.fillRect(0, 0, 1024, 1024);
    context.strokeStyle = '#141b29';
    context.lineWidth = 2;
    for (let y = 0; y <= 1024; y += 128) {
      context.beginPath();
      context.moveTo(0, y + 1);
      context.lineTo(1024, y + 1);
      context.stroke();
    }
    for (let x = 0; x <= 1024; x += 256) {
      context.beginPath();
      context.moveTo(x + 1, 0);
      context.lineTo(x + 1, 1024);
      context.stroke();
    }
    context.fillStyle = 'rgb(148 163 184 / 12%)';
    for (let y = 0; y < 1024; y += 128) context.fillRect(3, y + 3, 250, 1);
  }, true);

  const wallBump = createTexture((context) => {
    context.fillStyle = '#808080';
    context.fillRect(0, 0, 1024, 1024);
    context.strokeStyle = '#777777';
    context.lineWidth = 2;
    for (let y = 0; y <= 1024; y += 128) {
      context.beginPath();
      context.moveTo(0, y + 1);
      context.lineTo(1024, y + 1);
      context.stroke();
    }
    for (let x = 0; x <= 1024; x += 256) {
      context.beginPath();
      context.moveTo(x + 1, 0);
      context.lineTo(x + 1, 1024);
      context.stroke();
    }
  });

  const terrazzoColor = createTexture((context) => {
    context.fillStyle = '#111827';
    context.fillRect(0, 0, 1024, 1024);
    flecks(context, 6200, ['#1e293b', '#334155', '#475569', '#0ea5e9', '#b45309'], 0.8, 4.2);
    context.strokeStyle = 'rgb(71 85 105 / 25%)';
    context.lineWidth = 1;
    for (let x = 0; x <= 1024; x += 128) {
      context.beginPath();
      context.moveTo(x + 0.5, 0);
      context.lineTo(x + 0.5, 1024);
      context.stroke();
    }
  }, true);

  const terrazzoRoughness = createTexture((context) => {
    context.fillStyle = '#292929';
    context.fillRect(0, 0, 1024, 1024);
    flecks(context, 7500, ['#1e293b', '#64748b', '#475569'], 0.8, 3.8);
  });

  const oakColor = createTexture((context) => {
    const gradient = context.createLinearGradient(0, 0, 1024, 0);
    gradient.addColorStop(0, '#92400e');
    gradient.addColorStop(0.45, '#b45309');
    gradient.addColorStop(1, '#92400e');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 1024, 1024);
    for (let x = 0; x < 1024; x += 12) {
      context.globalAlpha = 0.06 + Math.random() * 0.14;
      context.strokeStyle = x % 48 === 0 ? '#451a03' : '#fbbf24';
      context.lineWidth = x % 48 === 0 ? 2 : 1;
      context.beginPath();
      context.moveTo(x, 0);
      context.bezierCurveTo(x + 5, 280, x - 4, 690, x + 2, 1024);
      context.stroke();
    }
    context.globalAlpha = 1;
    flecks(context, 900, ['#f59e0b', '#92400e', '#fbbf24'], 1, 10);
  }, true);

  const oakBump = createTexture((context) => {
    context.fillStyle = '#808080';
    context.fillRect(0, 0, 1024, 1024);
    for (let x = 0; x < 1024; x += 10) {
      const shade = 112 + Math.floor(Math.random() * 42);
      context.strokeStyle = `rgb(${shade}, ${shade}, ${shade})`;
      context.lineWidth = 1 + Math.random() * 2;
      context.beginPath();
      context.moveTo(x, 0);
      context.bezierCurveTo(x + 4, 320, x - 3, 680, x + 1, 1024);
      context.stroke();
    }
  });

  const aluminumColor = createTexture((context) => {
    context.fillStyle = '#475569';
    context.fillRect(0, 0, 1024, 1024);
    for (let y = 0; y < 1024; y += 3) {
      const shade = 68 + Math.floor(Math.random() * 34);
      context.globalAlpha = 0.2;
      context.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 13})`;
      context.fillRect(0, y, 1024, 1);
    }
    context.globalAlpha = 1;
  }, true);

  const aluminumBump = createTexture((context) => {
    context.fillStyle = '#808080';
    context.fillRect(0, 0, 1024, 1024);
    for (let y = 0; y < 1024; y += 2) {
      const shade = 112 + Math.floor(Math.random() * 32);
      context.fillStyle = `rgb(${shade}, ${shade}, ${shade})`;
      context.fillRect(0, y, 1024, 1);
    }
  });

  return {
    wallColor,
    wallBump,
    terrazzoColor,
    terrazzoRoughness,
    oakColor,
    oakBump,
    aluminumColor,
    aluminumBump,
  };
}
