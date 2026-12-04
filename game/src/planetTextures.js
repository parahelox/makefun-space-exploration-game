// Offscreen procedural spherical planet texture baker for distinct alien biomes.

import { clamp, fbm2D, lerp, ridgedNoise2D } from './prng.js';

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function mixRgb(c1, c2, t) {
  const k = clamp(t, 0, 1);
  return [
    Math.round(lerp(c1[0], c2[0], k)),
    Math.round(lerp(c1[1], c2[1], k)),
    Math.round(lerp(c1[2], c2[2], k)),
  ];
}

export class PlanetTextureCache {
  constructor() {
    this.map = new Map();
  }

  getTexture(body) {
    const key = `${body.id}:${body.textureSeed}:${body.radius}`;
    const cached = this.map.get(key);
    if (cached) return cached;

    const canvas = bakePlanetCanvas(body);
    this.map.set(key, canvas);
    return canvas;
  }

  clear() {
    this.map.clear();
  }
}

export function bakePlanetCanvas(body) {
  const r = Math.max(24, Math.round(body.radius));
  const size = r * 2 + 4;
  const cx = size / 2;
  const cy = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const baseRgb = hexToRgb(body.colors?.base || '#1d3c6a');
  const oceanRgb = hexToRgb(body.colors?.ocean || '#115e8a');
  const landRgb = hexToRgb(body.colors?.land || '#4ce8e0');
  const hiRgb = hexToRgb(body.colors?.highlight || '#ffffff');
  const seed = body.textureSeed || 101;
  const kind = body.kind;

  // Bake neutral albedo + surface micro-relief (directional sunlight is applied in real time)
  for (let py = 0; py < size; py++) {
    const ny = (py + 0.5 - cy) / r;
    for (let px = 0; px < size; px++) {
      const nx = (px + 0.5 - cx) / r;
      const distSq = nx * nx + ny * ny;
      if (distSq > 1.0) continue;

      const nz = Math.sqrt(Math.max(0, 1 - distSq));
      // Spherical UV warp for convincing curvature
      const u = Math.atan2(nx, nz) / Math.PI;
      const v = Math.asin(clamp(ny, -1, 1)) / (Math.PI * 0.5);

      let rgb = baseRgb;

      if (kind === 'gas') {
        const warp = fbm2D(u * 2.4 + 4.1, v * 3.8 + 1.2, seed, 4) * 0.32;
        const lat = v * 6.5 + warp * 3.2;
        const band = 0.5 + 0.5 * Math.sin(lat * Math.PI);
        const fine = fbm2D(u * 6.0 + warp, v * 12.0, seed + 29, 3);
        rgb = mixRgb(oceanRgb, baseRgb, band);
        rgb = mixRgb(rgb, landRgb, clamp((fine - 0.35) * 1.4, 0, 1));

        // Swirling anticyclone eye
        const ex = (u - 0.16) * 2.2;
        const ey = (v - 0.22) * 3.6;
        const ed = Math.hypot(ex, ey);
        if (ed < 0.42) {
          const swirl = clamp(1 - ed / 0.42, 0, 1);
          rgb = mixRgb(rgb, hiRgb, swirl * 0.78);
        }
      } else if (kind === 'ocean') {
        const cont = fbm2D(u * 2.6 + 2.3, v * 2.6 + 5.1, seed, 5);
        const reef = ridgedNoise2D(u * 5.2, v * 5.2, seed + 55, 3);
        const clouds = fbm2D(u * 3.4 - 1.1, v * 4.8 + 2.2, seed + 88, 4);

        if (cont < 0.52) {
          rgb = mixRgb(baseRgb, oceanRgb, cont / 0.52);
          if (reef > 0.72 && cont > 0.35) {
            rgb = mixRgb(rgb, hiRgb, (reef - 0.72) * 2.4);
          }
        } else {
          const elev = (cont - 0.52) / 0.48;
          rgb = mixRgb(landRgb, hiRgb, elev * 0.55);
        }
        // Polar ice caps
        if (Math.abs(v) > 0.78) {
          rgb = mixRgb(rgb, [226, 248, 255], clamp((Math.abs(v) - 0.78) / 0.18, 0, 1));
        }
        // Soft cloud veils
        if (clouds > 0.58) {
          rgb = mixRgb(rgb, [235, 250, 255], clamp((clouds - 0.58) * 1.85, 0, 0.72));
        }
      } else if (kind === 'volcanic') {
        const crust = fbm2D(u * 3.2, v * 3.2, seed, 4);
        const fissures = ridgedNoise2D(u * 4.8, v * 4.8, seed + 71, 3);
        rgb = mixRgb(baseRgb, landRgb, crust);
        if (fissures > 0.69) {
          const magma = clamp((fissures - 0.69) / 0.25, 0, 1);
          rgb = mixRgb(oceanRgb, hiRgb, magma);
        }
      } else if (kind === 'crystal') {
        const facet = ridgedNoise2D(u * 4.2, v * 4.2, seed, 4);
        const vein = fbm2D(u * 7.5, v * 7.5, seed + 19, 3);
        rgb = mixRgb(baseRgb, oceanRgb, facet);
        rgb = mixRgb(rgb, landRgb, clamp((facet - 0.45) * 1.6, 0, 1));
        if (facet > 0.74 || vein > 0.74) {
          rgb = mixRgb(rgb, hiRgb, 0.72);
        }
      } else {
        // Ice moon / rocky world
        const ridge = ridgedNoise2D(u * 3.8, v * 3.8, seed, 4);
        const frost = fbm2D(u * 5.2, v * 5.2, seed + 37, 4);
        rgb = mixRgb(oceanRgb, baseRgb, frost);
        rgb = mixRgb(rgb, landRgb, clamp(ridge * 0.9, 0, 1));
        if (ridge > 0.72) {
          rgb = mixRgb(rgb, hiRgb, (ridge - 0.72) * 2.5);
        }
      }

      // Subtle spherical limb darkening + anti-aliased silhouette edge
      const limb = 0.58 + 0.42 * Math.pow(nz, 0.45);
      const edgeAlpha = distSq > 0.94 ? clamp((1.0 - distSq) / 0.06, 0, 1) : 1;

      const idx = (py * size + px) * 4;
      data[idx] = Math.round(clamp(rgb[0] * limb, 0, 255));
      data[idx + 1] = Math.round(clamp(rgb[1] * limb, 0, 255));
      data[idx + 2] = Math.round(clamp(rgb[2] * limb, 0, 255));
      data[idx + 3] = Math.round(edgeAlpha * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}
