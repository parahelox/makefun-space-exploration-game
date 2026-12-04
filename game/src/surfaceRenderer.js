// Atmospheric planetary surface renderer: alien horizon sky, parallax ridges, lander pod, relics, and 6-wheel rover.

import { clamp, fbm2D } from './prng.js';
import { sampleHeight } from './roverSurface.js';

export function renderSurfaceScene(ctx, width, height, state) {
  const surface = state.surface;
  if (!surface) return;

  const { planet, biome, heights, step, sites, hazards, props, rover, cameraX, time } = surface;
  const colors = planet.colors || {};
  const horizonY = height * 0.56;

  // 1. Alien atmospheric sky dome
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY + 140);
  sky.addColorStop(0, colors.skyTop || '#07142b');
  sky.addColorStop(0.62, colors.skyHorizon || '#1d5d7a');
  sky.addColorStop(1, colors.atmo || '#4ce8e0');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  // 2. High-altitude twilight stars
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 95; i++) {
    const sx = ((i * 197 + 43) % width);
    const sy = ((i * 89 + 19) % Math.floor(horizonY * 0.78));
    const tw = 0.35 + 0.55 * Math.sin(time * 1.8 + i);
    ctx.globalAlpha = tw * (1 - sy / (horizonY * 0.85));
    ctx.fillRect(sx, sy, (i % 3 === 0 ? 2 : 1.3), (i % 3 === 0 ? 2 : 1.3));
  }
  ctx.globalAlpha = 1;

  // 3. Dramatic orbital star / ringed parent body looming on the horizon + faint atmospheric rays
  drawHorizonCelestials(ctx, width, horizonY, planet, state.sector, cameraX, time);

  // Soft horizon atmospheric glow mist
  const hGlow = ctx.createLinearGradient(0, horizonY - 90, 0, horizonY + 80);
  hGlow.addColorStop(0, 'rgba(76, 232, 224, 0)');
  hGlow.addColorStop(0.55, `${colors.atmo || '#4ce8e0'}24`);
  hGlow.addColorStop(1, 'rgba(76, 232, 224, 0)');
  ctx.fillStyle = hGlow;
  ctx.fillRect(0, horizonY - 90, width, 170);

  // 4. Two parallax alien mountain ranges
  drawParallaxRidge(ctx, width, height, horizonY - 12, cameraX * 0.18, 0.0028, 72, planet.textureSeed + 11, colors.skyHorizon || '#163f59', 0.55);
  drawParallaxRidge(ctx, width, height, horizonY + 24, cameraX * 0.42, 0.0044, 58, planet.textureSeed + 27, colors.base || '#0e2842', 0.82);

  // 5. World-space camera transform for terrain & rover
  const baseGroundScreenY = height * 0.72;
  const offsetX = width * 0.44 - cameraX;

  ctx.save();
  ctx.translate(offsetX, baseGroundScreenY);

  // Background rock spires / crystal outcrops
  drawSurfaceProps(ctx, props, biome, colors, cameraX, width);

  // Foreground terrain cross-section
  drawTerrainMesh(ctx, heights, step, biome, colors, cameraX, width, height - baseGroundScreenY + 120);

  // Thermal / Cryo geyser hazards
  drawSurfaceHazards(ctx, hazards, biome, time);

  // Lander Shuttle Pad
  drawLanderPod(ctx, surface.padX, surface.padY, time);

  // Surface discovery specimens & ancient obelisks
  drawSurfaceSites(ctx, sites, biome, time);

  // Rover pulse waves & particles
  for (const w of rover.pulseWaves) {
    ctx.strokeStyle = `rgba(76, 232, 224, ${w.alpha * 0.75})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (const p of rover.particles) {
    const a = clamp(p.life / p.maxLife, 0, 1);
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Articulated 6-Wheel Calyx Surface Rover + core drill beam
  drawRover(ctx, rover, time);

  ctx.restore();

  // 6. Subtle surface atmospheric vignette & horizon mist
  const mist = ctx.createLinearGradient(0, height - 110, 0, height);
  mist.addColorStop(0, 'rgba(5, 10, 20, 0)');
  mist.addColorStop(1, 'rgba(4, 8, 16, 0.72)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, height - 110, width, 110);
}

function drawHorizonCelestials(ctx, width, horizonY, planet, sector, cameraX, time) {
  const starX = width * 0.72 - (cameraX * 0.03) % 120;
  const starY = horizonY * 0.42;

  // Sector star glow
  const sg = ctx.createRadialGradient(starX, starY, 10, starX, starY, 175);
  sg.addColorStop(0, sector.star.core);
  sg.addColorStop(0.22, sector.star.color);
  sg.addColorStop(0.55, `${sector.star.corona}44`);
  sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.arc(starX, starY, 175, 0, Math.PI * 2);
  ctx.fill();

  // If landing on moon Pell or a ringed/nebula world, show monumental ringed crescent in the sky
  const orbX = width * 0.28 - (cameraX * 0.02) % 90;
  const orbY = horizonY * 0.48;
  const orbR = planet.parentId ? 102 : 58;

  ctx.save();
  ctx.translate(orbX, orbY);
  // Tilted horizon rings
  ctx.save();
  ctx.rotate(-0.28);
  ctx.scale(1, 0.28);
  ctx.strokeStyle = 'rgba(244, 198, 128, 0.46)';
  ctx.lineWidth = planet.parentId ? 24 : 11;
  ctx.beginPath();
  ctx.arc(0, 0, orbR * 1.75, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Crescent globe
  const orbGrad = ctx.createRadialGradient(orbR * 0.45, -orbR * 0.35, 8, -orbR * 0.2, orbR * 0.2, orbR * 1.25);
  orbGrad.addColorStop(0, planet.parentId ? '#f7c57c' : '#8ef2ff');
  orbGrad.addColorStop(0.55, planet.parentId ? '#9c6233' : '#256c8a');
  orbGrad.addColorStop(1, 'rgba(8, 15, 32, 0.92)');
  ctx.fillStyle = orbGrad;
  ctx.beginPath();
  ctx.arc(0, 0, orbR, 0, Math.PI * 2);
  ctx.fill();

  // Front rings
  ctx.save();
  ctx.rotate(-0.28);
  ctx.scale(1, 0.28);
  ctx.strokeStyle = 'rgba(244, 198, 128, 0.56)';
  ctx.lineWidth = planet.parentId ? 24 : 11;
  ctx.beginPath();
  ctx.arc(0, 0, orbR * 1.75, 0, Math.PI);
  ctx.stroke();
  ctx.restore();

  // Orbiting survey cutter glint passing overhead
  const satX = Math.cos(time * 0.35) * (orbR * 1.9);
  const satY = Math.sin(time * 0.35) * (orbR * 0.5) - 24;
  ctx.fillStyle = '#96fff8';
  ctx.beginPath();
  ctx.arc(satX, satY, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawParallaxRidge(ctx, width, height, baseY, scrollX, freq, amp, seed, color, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, height);
  for (let x = 0; x <= width + 24; x += 24) {
    const n = fbm2D((x + scrollX) * freq, seed * 0.1, seed, 3);
    const y = baseY - (n - 0.35) * amp * 2;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawSurfaceProps(ctx, props, biome, colors, cameraX, width) {
  for (const p of props) {
    if (Math.abs(p.x - cameraX) > width * 0.85) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(p.scale, p.scale);
    if (biome === 'ocean' || biome === 'crystal') {
      // Bioluminescent coral/crystal spire
      ctx.fillStyle = colors.land || '#28c7b8';
      ctx.strokeStyle = colors.highlight || '#96fff8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-12, 4);
      ctx.lineTo(-5, -34);
      ctx.lineTo(3, -16);
      ctx.lineTo(9, -42);
      ctx.lineTo(15, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (biome === 'volcanic') {
      // Jagged basalt arch spire
      ctx.fillStyle = '#3a1d1c';
      ctx.strokeStyle = '#ff7e38';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-16, 4);
      ctx.lineTo(-4, -36);
      ctx.lineTo(14, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // Glacial frost prism
      ctx.fillStyle = '#537ea3';
      ctx.strokeStyle = '#d4f2ff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-14, 4);
      ctx.lineTo(0, -32);
      ctx.lineTo(14, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawTerrainMesh(ctx, heights, step, biome, colors, cameraX, width, depthY) {
  const minX = Math.max(0, Math.floor((cameraX - width * 0.7) / step));
  const maxX = Math.min(heights.length - 1, Math.ceil((cameraX + width * 0.8) / step));

  // Subsurface body fill
  const groundGrad = ctx.createLinearGradient(0, -110, 0, depthY);
  groundGrad.addColorStop(0, colors.land || '#235e7c');
  groundGrad.addColorStop(0.28, colors.base || '#0d2c47');
  groundGrad.addColorStop(1, '#050a14');
  ctx.fillStyle = groundGrad;

  ctx.beginPath();
  ctx.moveTo(minX * step, depthY);
  for (let i = minX; i <= maxX; i++) {
    ctx.lineTo(i * step, heights[i]);
  }
  ctx.lineTo(maxX * step, depthY);
  ctx.closePath();
  ctx.fill();

  // Glowing top crust highlight ridge
  ctx.strokeStyle = biome === 'volcanic' ? '#ff8b47' : colors.highlight || '#7effec';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = minX; i <= maxX; i++) {
    if (i === minX) ctx.moveTo(i * step, heights[i]);
    else ctx.lineTo(i * step, heights[i]);
  }
  ctx.stroke();

  // Subtle subsurface geological strata lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1.5;
  for (const offset of [28, 62]) {
    ctx.beginPath();
    for (let i = minX; i <= maxX; i++) {
      if (i === minX) ctx.moveTo(i * step, heights[i] + offset);
      else ctx.lineTo(i * step, heights[i] + offset);
    }
    ctx.stroke();
  }
}

function drawSurfaceHazards(ctx, hazards, biome, time) {
  for (const hz of hazards) {
    ctx.save();
    ctx.translate(hz.x, hz.y);
    ctx.fillStyle = '#1c1824';
    ctx.beginPath();
    ctx.ellipse(0, 2, 18, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    if (hz.erupting) {
      const col = biome === 'volcanic' ? 'rgba(255, 110, 48, 0.72)' : 'rgba(130, 240, 255, 0.65)';
      const g = ctx.createLinearGradient(0, 0, 0, -hz.activeHeight);
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.lineTo(-22 - Math.sin(time * 18) * 4, -hz.activeHeight);
      ctx.lineTo(22 + Math.cos(time * 18) * 4, -hz.activeHeight);
      ctx.lineTo(12, 0);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255, 196, 112, 0.35)';
      ctx.beginPath();
      ctx.arc(0, -6 - (time * 18 % 14), 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawLanderPod(ctx, x, y, time) {
  ctx.save();
  ctx.translate(x, y);

  // Landing struts
  ctx.strokeStyle = '#9bb6d4';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-16, -24);
  ctx.lineTo(-32, 2);
  ctx.moveTo(16, -24);
  ctx.lineTo(32, 2);
  ctx.stroke();

  // Lander hull
  ctx.fillStyle = '#d7e3f2';
  ctx.strokeStyle = '#2d4563';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-22, -22);
  ctx.lineTo(-14, -56);
  ctx.lineTo(14, -56);
  ctx.lineTo(22, -22);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Brass stripe & cockpit viewport
  ctx.fillStyle = '#f5b94c';
  ctx.fillRect(-19, -34, 38, 7);
  ctx.fillStyle = '#4ce8e0';
  ctx.fillRect(-8, -48, 16, 8);

  // Pulsing return beacon
  const pulse = 0.55 + 0.45 * Math.sin(time * 4.2);
  ctx.fillStyle = `rgba(78, 230, 154, ${pulse})`;
  ctx.shadowColor = '#4ee69a';
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.arc(0, -62, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.fillStyle = '#a7ffcf';
  ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('LANDER SHUTTLE · [E] LAUNCH', 0, -74);
  ctx.restore();
}

function drawSurfaceSites(ctx, sites, biome, time) {
  for (const site of sites) {
    ctx.save();
    ctx.translate(site.x, site.y);

    // Vertical signal light pillar for uncollected specimens
    if (!site.scanned) {
      const beam = ctx.createLinearGradient(0, 0, 0, -180);
      beam.addColorStop(0, site.kind === 'monolith' ? 'rgba(245, 185, 76, 0.48)' : 'rgba(76, 232, 224, 0.42)');
      beam.addColorStop(1, 'rgba(76, 232, 224, 0)');
      ctx.fillStyle = beam;
      ctx.fillRect(-14, -180, 28, 180);
    }

    if (site.kind === 'monolith') {
      // Ancient carved brass-and-obsidian obelisk
      ctx.fillStyle = '#1b2036';
      ctx.strokeStyle = site.scanned ? '#4ee69a' : '#f5b94c';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-16, 2);
      ctx.lineTo(-10, -58);
      ctx.lineTo(0, -72);
      ctx.lineTo(10, -58);
      ctx.lineTo(16, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing harmonic rings inside obelisk
      ctx.strokeStyle = site.scanned ? '#4ee69a' : '#ffe29a';
      ctx.beginPath();
      ctx.arc(0, -38, 8 + Math.sin(time * 3) * 1.5, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // Bioluminescent / crystalline specimen cluster
      ctx.fillStyle = site.scanned ? '#4ee69a' : biome === 'volcanic' ? '#ff9d4c' : '#4ce8e0';
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.moveTo(-14, 2);
      ctx.lineTo(-8, -32);
      ctx.lineTo(0, -16);
      ctx.lineTo(6, -42);
      ctx.lineTo(15, 2);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // Core scan progress ring
    if (site.progress > 0 && !site.scanned) {
      ctx.strokeStyle = '#ffe29a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, -34, 34, -Math.PI * 0.5, -Math.PI * 0.5 + site.progress * Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = site.scanned ? '#4ee69a' : '#edf4ff';
    ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(site.scanned ? 'ARCHIVED' : `${site.label} · [HOLD SPACE]`, 0, -82);
    ctx.restore();
  }
}

function drawRover(ctx, rover, time) {
  // Active harmonic core-drill laser beam
  if (rover.drilling && rover.drillTarget) {
    const t = rover.drillTarget;
    ctx.save();
    ctx.strokeStyle = '#ffe29a';
    ctx.lineWidth = 3.5;
    ctx.shadowColor = '#f5b94c';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.moveTo(rover.x + rover.facing * 14, rover.y - 24);
    ctx.lineTo(t.x, t.y - 26);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(76, 232, 224, 0.8)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(t.x, t.y - 26, 14 + Math.sin(time * 24) * 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(rover.x, rover.y - 10);
  ctx.rotate(rover.angle);
  ctx.scale(rover.facing * 1.24, 1.24);

  // Ventral jump-jet flame cones
  if (rover.jumping) {
    ctx.fillStyle = '#62f5ef';
    ctx.shadowColor = '#4ce8e0';
    ctx.shadowBlur = 14;
    for (const wx of [-12, 10]) {
      ctx.beginPath();
      ctx.moveTo(wx - 4, 2);
      ctx.lineTo(wx, 18 + Math.sin(time * 40) * 4);
      ctx.lineTo(wx + 4, 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.shadowBlur = 0;
  }

  // Forward terrain headlight cone
  const cone = ctx.createLinearGradient(18, -14, 140, 2);
  cone.addColorStop(0, 'rgba(150, 255, 248, 0.25)');
  cone.addColorStop(1, 'rgba(150, 255, 248, 0)');
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(18, -16);
  ctx.lineTo(145, -34);
  ctx.lineTo(145, 12);
  ctx.lineTo(18, -6);
  ctx.closePath();
  ctx.fill();

  // Chassis body
  ctx.fillStyle = '#dce7f5';
  ctx.strokeStyle = '#2d4563';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-22, -6);
  ctx.lineTo(-18, -21);
  ctx.lineTo(8, -21);
  ctx.lineTo(22, -12);
  ctx.lineTo(20, -4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Brass cargo trim & cyan pressurized dome visor
  ctx.fillStyle = '#f5b94c';
  ctx.fillRect(-16, -15, 16, 6);
  ctx.fillStyle = '#58f2ec';
  ctx.beginPath();
  ctx.moveTo(4, -20);
  ctx.lineTo(18, -12);
  ctx.lineTo(4, -10);
  ctx.closePath();
  ctx.fill();

  // Dorsal folding scanner mast
  ctx.strokeStyle = '#96fff8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-6, -21);
  ctx.lineTo(-10, -32);
  ctx.lineTo(-2, -35);
  ctx.stroke();

  // 3 visible articulated wheels (6-wheel rover profile)
  for (const wx of [-15, 0, 15]) {
    ctx.save();
    ctx.translate(wx, 1);
    ctx.rotate(rover.wheelPhase * rover.facing);
    ctx.fillStyle = '#182235';
    ctx.strokeStyle = '#9bb8d9';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#f5b94c';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-5, 0);
    ctx.lineTo(5, 0);
    ctx.moveTo(0, -5);
    ctx.lineTo(0, 5);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}
