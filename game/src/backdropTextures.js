// Offscreen painterly cosmic nebula, dust-lane, and distant spiral galaxy backdrop generator.

import { clamp, createRng, fbm2D, ridgedNoise2D } from './prng.js';

export class BackdropCache {
  constructor() {
    this.map = new Map();
  }

  getBackdrop(sectorIndex) {
    const cached = this.map.get(sectorIndex);
    if (cached) return cached;
    const canvas = bakeSectorBackdrop(sectorIndex);
    this.map.set(sectorIndex, canvas);
    return canvas;
  }
}

export function bakeSectorBackdrop(sectorIndex) {
  // Low-frequency smooth painterly canvas scaled smoothly across the viewport for zero banding & fast startup
  const w = 480;
  const h = 270;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const px = img.data;

  const palettes = [
    // Sector I: The Ochre Meridian — rich Prussian teal, deep indigo, warm sienna-gold & rose dust lanes
    { base: [6, 12, 26], a: [22, 92, 126], b: [192, 114, 52], c: [118, 48, 108], seed: 411 },
    // Sector II: The Indigo Filament — deep cobalt, violet-magenta ionized filaments, cyan ridges
    { base: [7, 8, 28], a: [62, 52, 168], b: [196, 62, 138], c: [38, 164, 198], seed: 829 },
    // Sector III: The Pale Crown — obsidian-plum, luminous lavender, champagne gold, aquamarine
    { base: [8, 7, 22], a: [112, 62, 172], b: [228, 174, 88], c: [52, 158, 170], seed: 1207 },
  ];
  const pal = palettes[sectorIndex % palettes.length];

  for (let y = 0; y < h; y++) {
    const ny = y / h;
    for (let x = 0; x < w; x++) {
      const nx = x / w;
      // Diagonal galactic ridge envelope
      const diag = (nx * 0.72 + (1 - ny) * 0.68) - 0.68;
      const band = Math.exp(-diag * diag * 7.5);

      const wx = fbm2D(nx * 2.8, ny * 2.8, pal.seed, 3) * 0.65;
      const wy = fbm2D(nx * 2.8 + 4.3, ny * 2.8 - 2.1, pal.seed + 19, 3) * 0.65;
      const cloudA = fbm2D(nx * 3.2 + wx, ny * 3.2 + wy, pal.seed + 37, 4);
      const cloudB = fbm2D(nx * 2.6 - wy * 0.8, ny * 2.6 + wx * 0.8, pal.seed + 71, 4);
      const filament = ridgedNoise2D(nx * 4.5 + wx * 0.7, ny * 4.5 + wy * 0.7, pal.seed + 113, 3);

      const mA = clamp((cloudA - 0.34) * 1.45, 0, 1) * (0.42 + band * 0.78);
      const mB = clamp((cloudB - 0.44) * 1.65, 0, 1) * (0.28 + band * 0.85);
      const mC = clamp((filament - 0.56) * 2.0, 0, 1) * (0.22 + band * 0.68);
      // Dark silhouetted cosmic dust rift splitting the bright ridge
      const dustRift = clamp((fbm2D(nx * 5.2 + wx, ny * 5.2, pal.seed + 157, 3) - 0.57) * 2.3, 0, 0.6) * band;

      let r = pal.base[0] + pal.a[0] * mA * 0.52 + pal.b[0] * mB * 0.44 + pal.c[0] * mC * 0.36;
      let g = pal.base[1] + pal.a[1] * mA * 0.52 + pal.b[1] * mB * 0.42 + pal.c[1] * mC * 0.34;
      let b = pal.base[2] + pal.a[2] * mA * 0.56 + pal.b[2] * mB * 0.38 + pal.c[2] * mC * 0.44;

      const keep = 1 - dustRift * 0.62;
      const idx = (y * w + x) * 4;
      px[idx] = Math.round(clamp(r * keep, 0, 255));
      px[idx + 1] = Math.round(clamp(g * keep, 0, 255));
      px[idx + 2] = Math.round(clamp(b * keep, 0, 255));
      px[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Paint 2 subtle distant tilted spiral galaxies and faint stardust clusters
  const rng = createRng(pal.seed * 7);
  for (let i = 0; i < 2; i++) {
    const gx = i === 0 ? w * 0.78 : w * 0.22;
    const gy = i === 0 ? h * 0.24 : h * 0.78;
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(i === 0 ? -0.45 : 0.62);
    ctx.scale(1, 0.34);
    const gg = ctx.createRadialGradient(0, 0, 1, 0, 0, 28);
    gg.addColorStop(0, 'rgba(255, 240, 210, 0.46)');
    gg.addColorStop(0.35, i === 0 ? 'rgba(130, 198, 255, 0.2)' : 'rgba(220, 148, 255, 0.18)');
    gg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Delicate baked background micro-star mist along the nebula band
  for (let i = 0; i < 240; i++) {
    const sx = rng() * w;
    const sy = rng() * h;
    ctx.fillStyle = i % 5 === 0 ? 'rgba(255, 224, 178, 0.38)' : 'rgba(205, 232, 255, 0.28)';
    ctx.fillRect(sx, sy, 0.9, 0.9);
  }

  return canvas;
}
