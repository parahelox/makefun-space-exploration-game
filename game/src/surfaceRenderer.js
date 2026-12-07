// Painterly planetary surface horizon renderer: aurora ribbons, giant ringed sky, ruins, lander & 6-wheel rover.

import { clamp, fbm2D } from './prng.js';

export function renderSurfaceScene(ctx, width, height, state) {
  const surface = state.surface;
  if (!surface) return;

  const { planet, biome, heights, step, sites, hazards, props, rover, cameraX, time } = surface;
  const c = planet.colors || {};
  const horizonY = height * 0.56;

  // 1. Rich jewel-toned twilight atmospheric sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY + 130);
  sky.addColorStop(0, c.skyTop || '#051226');
  sky.addColorStop(0.45, c.skyHorizon || '#124e6e');
  sky.addColorStop(0.84, biome === 'volcanic' ? '#b34725' : '#2694a8');
  sky.addColorStop(1, c.highlight || '#9effef');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  // 2. High-altitude twinkling stars
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 115; i++) {
    const sx = (i * 199 + 37) % width;
    const sy = (i * 83 + 17) % Math.floor(horizonY * 0.72);
    const tw = 0.4 + 0.6 * Math.sin(time * 1.9 + i);
    ctx.globalAlpha = tw * (1 - sy / (horizonY * 0.8));
    const sz = i % 7 === 0 ? 2.1 : 1.25;
    ctx.fillRect(sx, sy, sz, sz);
  }
  ctx.globalAlpha = 1;

  // 3. Undulating shimmering Aurora Borealis ribbons across the alien sky
  drawAuroraRibbons(ctx, width, horizonY, biome, time);

  // 4. Monumental ringed gas giant & blazing sector star on the horizon
  drawHorizonCelestials(ctx, width, horizonY, planet, state.sector, cameraX, time);

  // 5. Four atmospheric parallax mountain silhouettes with sunlit crest highlights
  drawParallaxRidge(ctx, width, height, horizonY - 46, cameraX * 0.1, 0.0022, 86, planet.textureSeed + 5, '#0f3652', 'rgba(146,248,255,0.22)', 0.46);
  drawParallaxRidge(ctx, width, height, horizonY - 12, cameraX * 0.22, 0.0031, 74, planet.textureSeed + 17, c.skyHorizon || '#104462', 'rgba(130,248,236,0.26)', 0.68);
  drawParallaxRidge(ctx, width, height, horizonY + 26, cameraX * 0.42, 0.0046, 56, planet.textureSeed + 31, c.base || '#0b2a44', 'rgba(255,226,154,0.24)', 0.88);

  // 6. Luminous reflective tide-pool / magma horizon basin mirroring the sky glow
  const basinY = horizonY + 52;
  const basin = ctx.createLinearGradient(0, basinY, 0, height * 0.78);
  basin.addColorStop(0, biome === 'volcanic' ? 'rgba(255,112,48,0.42)' : 'rgba(72,232,224,0.34)');
  basin.addColorStop(0.5, biome === 'volcanic' ? 'rgba(72,20,16,0.65)' : 'rgba(12,56,82,0.58)');
  basin.addColorStop(1, 'rgba(6,16,32,0.9)');
  ctx.fillStyle = basin;
  ctx.fillRect(0, basinY, width, height * 0.28);

  // Soft shimmering horizontal water reflections under the star
  const refX = width * 0.7 - (cameraX * 0.03) % 100;
  ctx.fillStyle = biome === 'volcanic' ? 'rgba(255,198,108,0.34)' : 'rgba(255,232,172,0.28)';
  for (let i = 0; i < 9; i++) {
    const ry = basinY + 8 + i * 9;
    const rw = (95 - i * 7) + Math.sin(time * 2.4 + i) * 14;
    ctx.fillRect(refX - rw * 0.5, ry, rw, 2.2);
  }

  // 7. World-space foreground terrain, ruins, lander, relics & rover
  const baseGroundY = height * 0.73;
  const offsetX = width * 0.46 - cameraX;
  ctx.save();
  ctx.translate(offsetX, baseGroundY);

  // Distant foreground ruin arch near first specimen
  drawAstrolabeRuin(ctx, surface.sites[0].x + 255, heights[clamp(Math.round((surface.sites[0].x + 255) / step), 0, heights.length - 1)], time);

  // Shaded beveled multi-faceted crystal clusters & coral ferns (no flat triangles!)
  drawSurfaceFloraAndCrystals(ctx, props, biome, c, cameraX, width, time);

  // Stratified foreground terrain cliff mesh
  drawTerrainMesh(ctx, heights, step, biome, c, cameraX, width, height - baseGroundY + 140);

  // Active cryo / thermal geyser hazards
  drawSurfaceHazards(ctx, hazards, biome, time);

  // Shaded hydraulic Lander Shuttle on pad
  drawLanderPod(ctx, surface.padX, surface.padY, time);

  // Ancient Prism Obelisk & Specimen sites
  drawSurfaceSites(ctx, sites, biome, time);

  // Rover sonar pulse waves & glowing sparks
  for (const w of rover.pulseWaves) {
    ctx.strokeStyle = `rgba(98, 248, 240, ${w.alpha * 0.72})`;
    ctx.lineWidth = 2.6;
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

  // Articulated 6-wheel Rocker-Bogie Rover + twin-helix core-drill beam
  drawRover(ctx, rover, time);

  // Floating atmospheric bioluminescent spores / volcanic embers
  for (let i = 0; i < 36; i++) {
    const sx = cameraX - width * 0.5 + ((i * 97 + time * 16 * (i % 2 ? 1 : -0.6)) % width + width) % width;
    const sy = -18 - ((i * 53 + time * 22) % 210);
    ctx.fillStyle = biome === 'volcanic' ? 'rgba(255,196,96,0.55)' : 'rgba(136,255,244,0.52)';
    ctx.beginPath();
    ctx.arc(sx, sy, 1.4 + (i % 3) * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  // Bottom vignette for crisp action-bar readability
  const vig = ctx.createLinearGradient(0, height - 96, 0, height);
  vig.addColorStop(0, 'rgba(4,8,16,0)');
  vig.addColorStop(1, 'rgba(3,7,15,0.78)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, height - 96, width, 96);
}

function drawAuroraRibbons(ctx, width, horizonY, biome, time) {
  const cols = biome === 'volcanic'
    ? ['rgba(255,136,68,0.22)', 'rgba(255,212,112,0.16)']
    : ['rgba(78,242,206,0.26)', 'rgba(132,164,255,0.18)', 'rgba(245,210,122,0.12)'];

  ctx.save();
  cols.forEach((col, idx) => {
    const yBase = horizonY * (0.28 + idx * 0.14);
    const ag = ctx.createLinearGradient(0, yBase - 85, 0, yBase + 40);
    ag.addColorStop(0, 'rgba(0,0,0,0)');
    ag.addColorStop(0.55, col);
    ag.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ag;
    ctx.beginPath();
    ctx.moveTo(0, yBase + 40);
    for (let x = 0; x <= width; x += 32) {
      const wave = Math.sin(x * 0.0055 + time * 0.35 + idx * 1.8) * 34 + Math.cos(x * 0.011 - idx) * 14;
      ctx.lineTo(x, yBase + wave - 72);
    }
    for (let x = width; x >= 0; x -= 32) {
      const wave = Math.sin(x * 0.0055 + time * 0.35 + idx * 1.8) * 28;
      ctx.lineTo(x, yBase + wave + 24);
    }
    ctx.closePath();
    ctx.fill();
  });
  ctx.restore();
}

function drawHorizonCelestials(ctx, width, horizonY, planet, sector, cameraX, time) {
  const starX = width * 0.7 - (cameraX * 0.03) % 100;
  const starY = horizonY * 0.56;
  const sg = ctx.createRadialGradient(starX, starY, 10, starX, starY, 210);
  sg.addColorStop(0, sector.star.core);
  sg.addColorStop(0.18, sector.star.color);
  sg.addColorStop(0.48, `${sector.star.corona}55`);
  sg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.arc(starX, starY, 210, 0, Math.PI * 2);
  ctx.fill();

  // Colossal ringed gas giant floating cleanly in the open sky between telemetry & surface ribbon
  const ox = width * 0.32 - (cameraX * 0.02) % 60;
  const oy = horizonY * 0.69;
  const or = planet.parentId ? 96 : 74;

  ctx.save();
  ctx.translate(ox, oy);
  // Back rings
  ctx.save();
  ctx.rotate(-0.26);
  ctx.scale(1, 0.25);
  ctx.strokeStyle = 'rgba(248, 206, 134, 0.44)';
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.arc(0, 0, or * 1.78, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(140, 232, 248, 0.28)';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(0, 0, or * 1.44, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Banded shaded crescent globe
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, or, 0, Math.PI * 2);
  ctx.clip();
  const gg = ctx.createRadialGradient(or * 0.52, -or * 0.22, 8, -or * 0.22, or * 0.25, or * 1.38);
  gg.addColorStop(0, '#ffe2a6');
  gg.addColorStop(0.4, '#c4834b');
  gg.addColorStop(0.75, '#1d3c5c');
  gg.addColorStop(1, 'rgba(5, 16, 36, 0.94)');
  ctx.fillStyle = gg;
  ctx.fillRect(-or, -or, or * 2, or * 2);
  ctx.fillStyle = 'rgba(255, 238, 198, 0.14)';
  for (let b = -4; b <= 4; b++) {
    ctx.fillRect(-or, b * 18 - 4, or * 2, 7);
  }
  ctx.restore();

  // Sunlit atmospheric crescent rim
  ctx.strokeStyle = 'rgba(255, 234, 178, 0.72)';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.arc(0, 0, or, -0.95, 0.75);
  ctx.stroke();

  // Front rings
  ctx.save();
  ctx.rotate(-0.26);
  ctx.scale(1, 0.25);
  ctx.strokeStyle = 'rgba(248, 206, 134, 0.56)';
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.arc(0, 0, or * 1.78, 0, Math.PI);
  ctx.stroke();
  ctx.restore();

  // Orbiting MSV Calyx-3 silhouette glint passing across the high sky
  const sx = Math.cos(time * 0.25) * or * 1.8;
  const sy = Math.sin(time * 0.25) * or * 0.42 - 36;
  ctx.fillStyle = '#c4fffb';
  ctx.beginPath();
  ctx.arc(sx, sy, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawParallaxRidge(ctx, width, height, baseY, scrollX, freq, amp, seed, fill, rim, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(0, height);
  const pts = [];
  for (let x = 0; x <= width + 20; x += 20) {
    const n = fbm2D((x + scrollX) * freq, seed * 0.1, seed, 4);
    const y = baseY - (n - 0.36) * amp * 2;
    pts.push([x, y]);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = rim;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
  ctx.restore();
}

function drawAstrolabeRuin(ctx, x, y, time) {
  ctx.save();
  ctx.translate(x, y + 4);
  // Broken carved brass ring arch standing in the mist
  ctx.strokeStyle = 'rgba(245, 198, 114, 0.55)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(0, -48, 52, Math.PI * 0.85, Math.PI * 2.08);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(116, 248, 240, 0.48)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, -48, 42, Math.PI * 0.95, Math.PI * 1.92);
  ctx.stroke();
  const pulse = 0.5 + 0.5 * Math.sin(time * 2.4);
  ctx.fillStyle = `rgba(255, 226, 154, ${0.4 + pulse * 0.4})`;
  ctx.beginPath();
  ctx.arc(0, -98, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBeveledShard(ctx, x, h, w, tilt, darkCol, lightCol, rimCol) {
  ctx.save();
  ctx.translate(x, 4);
  ctx.rotate(tilt);
  // Left shadowed bevel
  ctx.fillStyle = darkCol;
  ctx.beginPath();
  ctx.moveTo(-w, 0);
  ctx.lineTo(-w * 0.35, -h * 0.72);
  ctx.lineTo(0, -h);
  ctx.lineTo(0, 0);
  ctx.closePath();
  ctx.fill();
  // Right sunlit translucent bevel
  ctx.fillStyle = lightCol;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -h);
  ctx.lineTo(w * 0.55, -h * 0.68);
  ctx.lineTo(w, 0);
  ctx.closePath();
  ctx.fill();
  // Edge highlight
  ctx.strokeStyle = rimCol;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(0, -h);
  ctx.lineTo(w * 0.55, -h * 0.68);
  ctx.lineTo(0, 0);
  ctx.stroke();
  ctx.restore();
}

function drawSurfaceFloraAndCrystals(ctx, props, biome, c, cameraX, width, time) {
  for (const p of props) {
    if (Math.abs(p.x - cameraX) > width * 0.8) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(p.scale, p.scale);
    if (biome === 'volcanic') {
      drawBeveledShard(ctx, -8, 34, 8, -0.14, '#241214', '#4d2622', '#ff8c47');
      drawBeveledShard(ctx, 5, 46, 10, 0.12, '#1f0f12', '#5c2d24', '#ffc46b');
    } else if (biome === 'ocean' && p.variant === 0) {
      // Graceful curved bioluminescent kelp frond with glowing spore bulbs
      const sway = Math.sin(time * 1.6 + p.x * 0.02) * 5;
      ctx.strokeStyle = '#1ca8a8';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.quadraticCurveTo(sway - 8, -22, sway + 6, -42);
      ctx.stroke();
      ctx.fillStyle = '#9effef';
      ctx.shadowColor = '#4ce8e0';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(sway + 6, -42, 4, 0, Math.PI * 2);
      ctx.arc(sway - 2, -26, 2.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    } else {
      // Multi-faceted translucent crystal cluster with shaded bevels
      drawBeveledShard(ctx, -10, 30, 7, -0.26, '#0d4e66', '#24b4be', '#b8fff8');
      drawBeveledShard(ctx, 1, 44, 9, 0.04, '#125c78', '#38d8db', '#e2ffff');
      drawBeveledShard(ctx, 12, 24, 6, 0.3, '#0b4259', '#1fa1b2', '#9ef7f2');
    }
    ctx.restore();
  }
}

function drawTerrainMesh(ctx, heights, step, biome, c, cameraX, width, depthY) {
  const minI = Math.max(0, Math.floor((cameraX - width * 0.72) / step));
  const maxI = Math.min(heights.length - 1, Math.ceil((cameraX + width * 0.82) / step));

  const grad = ctx.createLinearGradient(0, -100, 0, depthY);
  grad.addColorStop(0, biome === 'volcanic' ? '#5e2c22' : '#1b5f7a');
  grad.addColorStop(0.24, c.base || '#0b2b44');
  grad.addColorStop(0.7, '#061324');
  grad.addColorStop(1, '#030812');
  ctx.fillStyle = grad;

  ctx.beginPath();
  ctx.moveTo(minI * step, depthY);
  for (let i = minI; i <= maxI; i++) ctx.lineTo(i * step, heights[i]);
  ctx.lineTo(maxI * step, depthY);
  ctx.closePath();
  ctx.fill();

  // Shaded upper rocky shelf bevel strip
  ctx.fillStyle = biome === 'volcanic' ? 'rgba(255,134,68,0.22)' : 'rgba(122,250,240,0.18)';
  ctx.beginPath();
  for (let i = minI; i <= maxI; i++) {
    if (i === minI) ctx.moveTo(i * step, heights[i]);
    else ctx.lineTo(i * step, heights[i]);
  }
  for (let i = maxI; i >= minI; i--) ctx.lineTo(i * step, heights[i] + 10);
  ctx.closePath();
  ctx.fill();

  // Luminous sunlit crust rim
  ctx.strokeStyle = biome === 'volcanic' ? '#ffa257' : '#a4fff4';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  for (let i = minI; i <= maxI; i++) {
    if (i === minI) ctx.moveTo(i * step, heights[i]);
    else ctx.lineTo(i * step, heights[i]);
  }
  ctx.stroke();

  // Stratified geological layers
  for (const [idx, off] of [26, 56, 92].entries()) {
    ctx.strokeStyle = idx === 0 ? 'rgba(130,248,240,0.12)' : 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = minI; i <= maxI; i++) {
      const w = Math.sin(i * 0.45 + idx) * 4;
      if (i === minI) ctx.moveTo(i * step, heights[i] + off + w);
      else ctx.lineTo(i * step, heights[i] + off + w);
    }
    ctx.stroke();
  }
}

function drawSurfaceHazards(ctx, hazards, biome, time) {
  for (const hz of hazards) {
    ctx.save();
    ctx.translate(hz.x, hz.y);
    ctx.fillStyle = '#0e1726';
    ctx.strokeStyle = biome === 'volcanic' ? '#ff7c3a' : '#6beeff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 2, 22, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (hz.erupting) {
      const g = ctx.createLinearGradient(0, 0, 0, -hz.activeHeight * 1.25);
      g.addColorStop(0, biome === 'volcanic' ? 'rgba(255,142,58,0.88)' : 'rgba(154,252,255,0.82)');
      g.addColorStop(0.55, biome === 'volcanic' ? 'rgba(255,82,42,0.42)' : 'rgba(76,220,245,0.34)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-13, 0);
      ctx.lineTo(-28 - Math.sin(time * 16) * 5, -hz.activeHeight * 1.25);
      ctx.lineTo(28 + Math.cos(time * 16) * 5, -hz.activeHeight * 1.25);
      ctx.lineTo(13, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawLanderPod(ctx, x, y, time) {
  ctx.save();
  ctx.translate(x, y);

  // Soft downward landing floodlight cone illuminating the ground shelf
  const flood = ctx.createLinearGradient(0, -24, 0, 12);
  flood.addColorStop(0, 'rgba(255, 226, 154, 0.36)');
  flood.addColorStop(1, 'rgba(255, 226, 154, 0)');
  ctx.fillStyle = flood;
  ctx.beginPath();
  ctx.moveTo(-18, -24);
  ctx.lineTo(-48, 8);
  ctx.lineTo(48, 8);
  ctx.lineTo(18, -24);
  ctx.closePath();
  ctx.fill();

  // Hydraulic tripod struts & wide snowshoe footpads
  ctx.strokeStyle = '#a9c2de';
  ctx.lineWidth = 3.6;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 18, -28);
    ctx.lineTo(s * 42, 2);
    ctx.moveTo(s * 14, -18);
    ctx.lineTo(s * 30, -10);
    ctx.stroke();
    ctx.fillStyle = '#f5b94c';
    ctx.fillRect(s * 42 - 8, -1, 16, 4.5);
  }

  // Shaded engine bell beneath descent stage
  ctx.fillStyle = '#2c3d55';
  ctx.beginPath();
  ctx.moveTo(-10, -22);
  ctx.lineTo(-14, -10);
  ctx.lineTo(14, -10);
  ctx.lineTo(10, -22);
  ctx.closePath();
  ctx.fill();

  // Gold-foil descent stage + porcelain ascent cabin
  ctx.fillStyle = '#d99c36';
  ctx.strokeStyle = '#5c3c12';
  ctx.lineWidth = 1.6;
  ctx.fillRect(-26, -34, 52, 13);
  ctx.strokeRect(-26, -34, 52, 13);

  const cabin = ctx.createLinearGradient(-22, -72, 22, -34);
  cabin.addColorStop(0, '#eef5ff');
  cabin.addColorStop(0.55, '#cad8ec');
  cabin.addColorStop(1, '#859ebc');
  ctx.fillStyle = cabin;
  ctx.strokeStyle = '#2a415e';
  ctx.beginPath();
  ctx.moveTo(-24, -34);
  ctx.lineTo(-17, -70);
  ctx.lineTo(17, -70);
  ctx.lineTo(24, -34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Warm illuminated cockpit viewports & roof comms mast
  ctx.fillStyle = '#72f8f2';
  ctx.shadowColor = '#4ce8e0';
  ctx.shadowBlur = 10;
  ctx.fillRect(-11, -58, 9, 9);
  ctx.fillRect(2, -58, 9, 9);
  ctx.shadowBlur = 0;

  ctx.strokeStyle = '#dce8f6';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -70);
  ctx.lineTo(0, -84);
  ctx.stroke();

  const blink = 0.55 + 0.45 * Math.sin(time * 4);
  ctx.fillStyle = `rgba(78, 230, 154, ${blink})`;
  ctx.shadowColor = '#4ee69a';
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.arc(0, -86, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.fillStyle = '#b7ffda';
  ctx.font = '800 10.5px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('CALYX LANDER · [E] ORBIT', 0, -98);
  ctx.restore();
}

function drawSurfaceSites(ctx, sites, biome, time) {
  for (const site of sites) {
    ctx.save();
    ctx.translate(site.x, site.y);
    if (!site.scanned) {
      const col = site.kind === 'monolith' ? 'rgba(255,210,108,0.42)' : 'rgba(90,250,242,0.38)';
      const beam = ctx.createLinearGradient(0, 0, 0, -210);
      beam.addColorStop(0, col);
      beam.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = beam;
      ctx.fillRect(-18, -210, 36, 210);
    }

    if (site.kind === 'monolith') {
      ctx.fillStyle = '#182238';
      ctx.strokeStyle = site.scanned ? '#4ee69a' : '#ffd27a';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-18, 4);
      ctx.lineTo(-11, -68);
      ctx.lineTo(0, -86);
      ctx.lineTo(11, -68);
      ctx.lineTo(18, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = site.scanned ? '#4ee69a' : '#8efcf6';
      ctx.beginPath();
      ctx.arc(0, -44, 10 + Math.sin(time * 3) * 1.8, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // Radiant beveled bioluminescent Prism Obelisk / Silica Spire
      ctx.shadowColor = site.scanned ? '#4ee69a' : '#6cfcf4';
      ctx.shadowBlur = 22;
      drawBeveledShard(ctx, -10, 42, 9, -0.18, '#105c70', '#48ebd8', '#e6ffff');
      drawBeveledShard(ctx, 2, 62, 12, 0.04, '#156d82', site.scanned ? '#4ee69a' : '#7efcf4', '#ffffff');
      drawBeveledShard(ctx, 14, 34, 8, 0.24, '#0f5164', '#38d2d2', '#d2ffff');
      ctx.shadowBlur = 0;
    }

    if (site.progress > 0 && !site.scanned) {
      ctx.strokeStyle = '#ffe29a';
      ctx.shadowColor = '#f5b94c';
      ctx.shadowBlur = 12;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, -38, 40, -Math.PI * 0.5, -Math.PI * 0.5 + site.progress * Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    ctx.fillStyle = site.scanned ? '#4ee69a' : '#f4f9ff';
    ctx.font = '800 10.5px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(site.scanned ? 'ARCHIVED ✓' : `${site.label} · ${Math.round(site.progress * 100)}%`, 0, -94);
    ctx.restore();
  }
}

function drawRover(ctx, rover, time) {
  // Twin-helix golden-cyan plasma core-drill beam + spark halo
  if (rover.drilling && rover.drillTarget) {
    const t = rover.drillTarget;
    const sx = rover.x + rover.facing * 22;
    const sy = rover.y - 31;
    const tx = t.x;
    const ty = t.y - 34;

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 224, 130, 0.42)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    ctx.strokeStyle = '#fff1be';
    ctx.shadowColor = '#f5b94c';
    ctx.shadowBlur = 18;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    // Helical harmonic oscillation coil wrapping laser
    ctx.strokeStyle = '#7cfcf6';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let k = 0; k <= 16; k++) {
      const f = k / 16;
      const hx = sx + (tx - sx) * f;
      const hy = sy + (ty - sy) * f + Math.sin(f * 14 - time * 22) * 5.5;
      if (k === 0) ctx.moveTo(hx, hy);
      else ctx.lineTo(hx, hy);
    }
    ctx.stroke();

    // Impact glow sparks at target crystal
    ctx.fillStyle = '#fff5cc';
    ctx.beginPath();
    ctx.arc(tx, ty, 7 + Math.sin(time * 28) * 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(rover.x, rover.y - 11);
  ctx.rotate(rover.angle);
  ctx.scale(rover.facing * 1.38, 1.38);

  if (rover.jumping) {
    ctx.fillStyle = '#62f5ef';
    ctx.shadowColor = '#4ce8e0';
    ctx.shadowBlur = 14;
    for (const wx of [-13, 11]) {
      ctx.beginPath();
      ctx.moveTo(wx - 4, 2);
      ctx.lineTo(wx, 20 + Math.sin(time * 40) * 4);
      ctx.lineTo(wx + 4, 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.shadowBlur = 0;
  }

  // Bright volumetric terrain headlight cone
  const cone = ctx.createLinearGradient(18, -15, 165, 4);
  cone.addColorStop(0, 'rgba(184, 255, 250, 0.34)');
  cone.addColorStop(1, 'rgba(184, 255, 250, 0)');
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(18, -17);
  ctx.lineTo(165, -42);
  ctx.lineTo(165, 16);
  ctx.lineTo(18, -6);
  ctx.closePath();
  ctx.fill();

  // Rear amber glowing sample canisters
  ctx.fillStyle = '#f5b94c';
  ctx.fillRect(-23, -19, 6, 10);
  ctx.fillStyle = '#6cfcf4';
  ctx.fillRect(-22, -17, 4, 5);

  // Shaded porcelain armored rover body
  const bodyGrad = ctx.createLinearGradient(0, -24, 0, -4);
  bodyGrad.addColorStop(0, '#f2f7ff');
  bodyGrad.addColorStop(0.55, '#cbd9ec');
  bodyGrad.addColorStop(1, '#849fbc');
  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = '#253c59';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-21, -6);
  ctx.lineTo(-17, -23);
  ctx.lineTo(10, -23);
  ctx.lineTo(24, -12);
  ctx.lineTo(22, -4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Brass stripe & panoramic cyan cockpit visor
  ctx.fillStyle = '#f5b94c';
  ctx.fillRect(-15, -14, 17, 5);
  ctx.fillStyle = '#6cfaf4';
  ctx.shadowColor = '#4ce8e0';
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.moveTo(6, -21);
  ctx.lineTo(21, -12);
  ctx.lineTo(6, -9);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;

  // Articulated dorsal scanner mast + laser turret
  ctx.strokeStyle = '#b4fffb';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-6, -23);
  ctx.lineTo(-11, -35);
  ctx.lineTo(-1, -38);
  ctx.stroke();
  ctx.fillStyle = '#ffe29a';
  ctx.beginPath();
  ctx.arc(0, -38, 2.8, 0, Math.PI * 2);
  ctx.fill();

  // Rocker-bogie suspension struts linking all 3 wheel pairs
  ctx.strokeStyle = '#8aa8c9';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-16, 2);
  ctx.lineTo(-8, -7);
  ctx.lineTo(0, 2);
  ctx.moveTo(0, -6);
  ctx.lineTo(16, 2);
  ctx.stroke();

  for (const wx of [-16, 0, 16]) {
    ctx.save();
    ctx.translate(wx, 2);
    ctx.rotate(rover.wheelPhase * rover.facing);
    ctx.fillStyle = '#151e30';
    ctx.strokeStyle = '#b6cde8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, 7.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#f5b94c';
    ctx.lineWidth = 1.5;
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
