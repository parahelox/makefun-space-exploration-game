// High-detail domain-warped spherical procedural planet texture baker with clouds, nightglow & storms.

import { clamp, fbm2D, lerp, ridgedNoise2D } from './prng.js';

function hexToRgb(hex) {
  const num = parseInt(hex.replace('#', ''), 16);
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
    const hit = this.map.get(key);
    if (hit) return hit;
    const built = bakePlanetTextures(body);
    this.map.set(key, built);
    return built;
  }

  clear() {
    this.map.clear();
  }
}

export function bakePlanetTextures(body) {
  const r = Math.max(26, Math.round(body.radius));
  const size = r * 2 + 4;
  const cx = size * 0.5;
  const cy = size * 0.5;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d');
  const aImg = aCtx.createImageData(size, size);
  const ad = aImg.data;

  // Separate emissive map for magma fissures & ocean bioluminescent reefs glowing across the nightside!
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = size;
  glowCanvas.height = size;
  const gCtx = glowCanvas.getContext('2d');
  const gImg = gCtx.createImageData(size, size);
  const gd = gImg.data;
  let hasGlow = false;

  const baseRgb = hexToRgb(body.colors?.base || '#1d3c6a');
  const oceanRgb = hexToRgb(body.colors?.ocean || '#115e8a');
  const landRgb = hexToRgb(body.colors?.land || '#4ce8e0');
  const hiRgb = hexToRgb(body.colors?.highlight || '#ffffff');
  const seed = body.textureSeed || 101;
  const kind = body.kind;

  for (let py = 0; py < size; py++) {
    const ny = (py + 0.5 - cy) / r;
    for (let px = 0; px < size; px++) {
      const nx = (px + 0.5 - cx) / r;
      const d2 = nx * nx + ny * ny;
      if (d2 > 1) continue;

      const nz = Math.sqrt(Math.max(0, 1 - d2));
      const u = Math.atan2(nx, nz) / Math.PI;
      const v = Math.asin(clamp(ny, -1, 1)) / (Math.PI * 0.5);
      let rgb = baseRgb;
      let glow = null;

      if (kind === 'gas') {
        // Double domain-warped turbulent atmospheric jet streams + swirling anticyclone vortex
        const wx = fbm2D(u * 3.1 + 1.4, v * 5.2, seed, 4) * 0.42;
        const wy = fbm2D(u * 2.4 - 2.2, v * 6.8, seed + 17, 4) * 0.26;
        const eddy = ridgedNoise2D(u * 5.8 + wx * 2.1, v * 11.5 + wy * 1.9, seed + 43, 3);
        const lat = v * 8.2 + wy * 4.2 + Math.sin(u * 5.5 + wx * 4.0) * 0.35;
        const band1 = 0.5 + 0.5 * Math.sin(lat * Math.PI);
        const band2 = 0.5 + 0.5 * Math.cos(lat * Math.PI * 1.85 + eddy * 1.8);
        const polarDark = clamp((Math.abs(v) - 0.64) * 2.1, 0, 0.65);

        rgb = mixRgb(oceanRgb, baseRgb, band1);
        rgb = mixRgb(rgb, landRgb, clamp(band2 * 0.72 + (eddy - 0.42) * 0.65, 0, 1));
        rgb = mixRgb(rgb, hiRgb, clamp((eddy - 0.68) * 1.9, 0, 0.78));
        rgb = mixRgb(rgb, [46, 36, 54], polarDark);

        // Iconic oval anticyclone storm eye with spiral halo
        const ex = (u - 0.14) * 2.35;
        const ey = (v - 0.18) * 3.9;
        const ed = Math.hypot(ex, ey);
        if (ed < 0.46) {
          const ang = Math.atan2(ey, ex) + (0.46 - ed) * 9.5;
          const swirl = clamp(1 - ed / 0.46, 0, 1);
          const ring = 0.5 + 0.5 * Math.sin(ang * 2);
          rgb = mixRgb(rgb, mixRgb([214, 92, 48], hiRgb, swirl * 0.55 + ring * 0.35), swirl * 0.88);
        }
      } else if (kind === 'ocean') {
        const warp = fbm2D(u * 2.5, v * 2.5, seed + 13, 3) * 0.36;
        const cont = fbm2D(u * 2.9 + warp, v * 2.9 - warp * 0.7, seed, 5);
        const ridge = ridgedNoise2D(u * 6.4 + warp, v * 6.4, seed + 55, 3);
        const cloudShadow = fbm2D(u * 3.6 - 0.08 + warp * 0.5, v * 4.8 + 0.06, seed + 88, 4);
        const clouds = fbm2D(u * 3.6 + warp * 0.5, v * 4.8, seed + 88, 4);

        if (cont < 0.51) {
          const depth = clamp(cont / 0.51, 0, 1);
          rgb = mixRgb(baseRgb, oceanRgb, Math.pow(depth, 1.35));
          // Glowing coastal shoals & bioluminescent reef arcs
          if (cont > 0.44) {
            rgb = mixRgb(rgb, [48, 224, 214], (cont - 0.44) / 0.07 * 0.65);
          }
          if (ridge > 0.72 && cont > 0.31) {
            const biolum = clamp((ridge - 0.72) * 3.1, 0, 1);
            rgb = mixRgb(rgb, hiRgb, biolum * 0.85);
            glow = [90, 255, 240, Math.round(biolum * 210)];
            hasGlow = true;
          }
        } else {
          const elev = clamp((cont - 0.51) / 0.49, 0, 1);
          rgb = mixRgb(landRgb, [224, 246, 210], clamp(elev * 0.65 + (ridge - 0.5) * 0.5, 0, 1));
        }

        if (Math.abs(v) > 0.76) {
          rgb = mixRgb(rgb, [232, 249, 255], clamp((Math.abs(v) - 0.76) / 0.16, 0, 1));
        }
        if (cloudShadow > 0.58) {
          rgb = mixRgb(rgb, [6, 16, 32], clamp((cloudShadow - 0.58) * 1.1, 0, 0.35));
        }
        if (clouds > 0.56) {
          rgb = mixRgb(rgb, [242, 252, 255], clamp((clouds - 0.56) * 2.1, 0, 0.84));
        }
      } else if (kind === 'volcanic') {
        const warp = fbm2D(u * 3.0, v * 3.0, seed + 9, 3) * 0.32;
        const crust = fbm2D(u * 3.6 + warp, v * 3.6, seed, 4);
        const fissures = ridgedNoise2D(u * 5.4 + warp, v * 5.4 - warp, seed + 71, 3);
        rgb = mixRgb(baseRgb, landRgb, crust);
        if (fissures > 0.64) {
          const magma = clamp((fissures - 0.64) / 0.28, 0, 1);
          const mCol = mixRgb(oceanRgb, hiRgb, magma);
          rgb = mCol;
          glow = [mCol[0], mCol[1], mCol[2], Math.round(magma * 245)];
          hasGlow = true;
        }
      } else if (kind === 'crystal') {
        const facet = ridgedNoise2D(u * 4.8, v * 4.8, seed, 4);
        const vein = ridgedNoise2D(u * 8.2 + 2.1, v * 8.2, seed + 19, 3);
        rgb = mixRgb(baseRgb, oceanRgb, facet);
        rgb = mixRgb(rgb, landRgb, clamp((facet - 0.4) * 1.75, 0, 1));
        if (vein > 0.73 || facet > 0.78) {
          rgb = mixRgb(rgb, hiRgb, 0.85);
          glow = [148, 248, 255, 165];
          hasGlow = true;
        }
      } else {
        // Cryo-frost moon with crisp craters & blue chasms
        const ridge = ridgedNoise2D(u * 4.4, v * 4.4, seed, 4);
        const frost = fbm2D(u * 6.0, v * 6.0, seed + 37, 4);
        const chasm = ridgedNoise2D(u * 3.2 - 1.5, v * 3.2 + 0.8, seed + 91, 2);
        rgb = mixRgb(oceanRgb, baseRgb, frost);
        rgb = mixRgb(rgb, landRgb, clamp(ridge * 0.95, 0, 1));
        if (chasm > 0.82) rgb = mixRgb(rgb, [34, 72, 118], 0.72);
        if (ridge > 0.71) rgb = mixRgb(rgb, hiRgb, (ridge - 0.71) * 2.8);
      }

      const limb = 0.62 + 0.38 * Math.pow(nz, 0.42);
      const edgeAlpha = d2 > 0.94 ? clamp((1 - d2) / 0.06, 0, 1) : 1;
      const idx = (py * size + px) * 4;
      ad[idx] = Math.round(clamp(rgb[0] * limb, 0, 255));
      ad[idx + 1] = Math.round(clamp(rgb[1] * limb, 0, 255));
      ad[idx + 2] = Math.round(clamp(rgb[2] * limb, 0, 255));
      ad[idx + 3] = Math.round(edgeAlpha * 255);

      if (glow) {
        gd[idx] = glow[0];
        gd[idx + 1] = glow[1];
        gd[idx + 2] = glow[2];
        gd[idx + 3] = Math.round(glow[3] * edgeAlpha);
      }
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  if (hasGlow) gCtx.putImageData(gImg, 0, 0);
  return { albedo: albedoCanvas, glow: hasGlow ? glowCanvas : null, size };
}
