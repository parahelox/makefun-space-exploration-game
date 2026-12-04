// Deep-space Canvas 2D renderer: parallax cosmos, lit worlds, two-pass rings, ship silhouette, and scan waves.

import { PALETTE, SIMULATION } from './config.js';
import { clamp } from './prng.js';

export function renderSpaceScene(ctx, width, height, state, textureCache) {
  const { sector, ship, scanner, camera, solarCycle, elapsed } = state;

  // 1. Deep void gradient backdrop with subtle cosmic warmth
  const bg = ctx.createRadialGradient(width * 0.48, height * 0.42, 30, width * 0.5, height * 0.5, Math.max(width, height) * 0.92);
  bg.addColorStop(0, '#132345');
  bg.addColorStop(0.5, '#091124');
  bg.addColorStop(1, '#03060f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle screen-space Milky Way / sector dust band for atmospheric depth
  ctx.save();
  ctx.translate(width * 0.5, height * 0.5);
  ctx.rotate(-0.38);
  const band = ctx.createLinearGradient(0, -height * 0.42, 0, height * 0.42);
  band.addColorStop(0, 'rgba(30, 86, 138, 0)');
  band.addColorStop(0.35, state.sectorIndex === 1 ? 'rgba(92, 68, 188, 0.12)' : 'rgba(38, 118, 152, 0.11)');
  band.addColorStop(0.55, state.sectorIndex === 1 ? 'rgba(54, 152, 198, 0.1)' : 'rgba(186, 112, 58, 0.08)');
  band.addColorStop(1, 'rgba(30, 86, 138, 0)');
  ctx.fillStyle = band;
  ctx.fillRect(-width, -height * 0.45, width * 2, height * 0.9);
  ctx.restore();

  // 2. Multi-layer parallax twinkling starfield with diffraction spikes on brightest stars
  for (let i = 0; i < sector.bgStars.length; i++) {
    const s = sector.bgStars[i];
    const sx = ((s.x - camera.x * s.parallax) % width + width) % width;
    const sy = ((s.y - camera.y * s.parallax) % height + height) % height;
    const twinkle = 0.72 + 0.28 * Math.sin(elapsed * s.twinkleSpeed + s.twinklePhase);
    ctx.globalAlpha = s.alpha * twinkle;
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(sx, sy, s.size, 0, Math.PI * 2);
    ctx.fill();

    if (s.size > 2.45) {
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = s.alpha * twinkle * 0.45;
      ctx.lineWidth = 0.9;
      const sp = s.size * 3.4;
      ctx.beginPath();
      ctx.moveTo(sx - sp, sy);
      ctx.lineTo(sx + sp, sy);
      ctx.moveTo(sx, sy - sp);
      ctx.lineTo(sx, sy + sp);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;

  // Apply camera transform with micro-shake
  const shakeX = ship.shake > 0.1 ? (Math.random() - 0.5) * ship.shake * 2 : 0;
  const shakeY = ship.shake > 0.1 ? (Math.random() - 0.5) * ship.shake * 2 : 0;

  ctx.save();
  ctx.translate(width * 0.5 + shakeX, height * 0.5 + shakeY);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  // 3. World-space luminous nebula clouds
  for (const neb of sector.nebulae) {
    if (!isVisible(neb.x, neb.y, neb.radius * 1.6, camera, width, height)) continue;
    ctx.save();
    ctx.translate(neb.x, neb.y);
    ctx.rotate(neb.rotation);
    ctx.scale(neb.stretch, 1);
    const ng = ctx.createRadialGradient(0, 0, 10, 0, 0, neb.radius);
    ng.addColorStop(0, neb.color);
    ng.addColorStop(0.55, neb.color.replace(/[\d.]+\)$/, '0.07)'));
    ng.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = ng;
    ctx.beginPath();
    ctx.arc(0, 0, neb.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 4. Cartographic polar distance rings & orbital paths
  drawCartographicGuides(ctx, sector);

  // 5. Triangulation rays toward outer anomaly once clues are collected
  drawTriangulationLines(ctx, sector, elapsed);

  // 6. Planetary magnetic shadow cones (solar flare shelters)
  const flareImminent = solarCycle.waveActive || solarCycle.timer <= SIMULATION.flareWarningLead;
  drawPlanetShadows(ctx, sector, flareImminent);

  // 7. Central star + fuel-scoop corona ring
  drawStar(ctx, sector.star, elapsed);

  // 8. World-space drifting speed dust motes
  ctx.fillStyle = 'rgba(205, 232, 255, 0.35)';
  for (const d of sector.dust) {
    if (!isVisible(d.x, d.y, 12, camera, width, height)) continue;
    ctx.globalAlpha = d.alpha;
    ctx.fillRect(d.x, d.y, d.size, d.size);
  }
  ctx.globalAlpha = 1;

  // 9. Asteroid belt & crystal veins
  drawAsteroids(ctx, sector.asteroids, camera, width, height, elapsed);

  // 10. Magnetized ore/fuel shards
  for (const shard of ship.lootShards) {
    ctx.save();
    ctx.translate(shard.x, shard.y);
    ctx.rotate(elapsed * 3.5);
    ctx.fillStyle = shard.color;
    ctx.shadowColor = shard.color;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(4.5, 0);
    ctx.lineTo(0, 5);
    ctx.lineTo(-4.5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 11. Celestial bodies (planets, moons, waystation, derelict, singularity, jump gate)
  for (const body of sector.bodies) {
    if (!body.revealed) continue;
    if (!isVisible(body.x, body.y, body.radius * 3.2 + 120, camera, width, height)) continue;
    drawCelestialBody(ctx, body, sector, state, textureCache, elapsed);
  }

  // 12. Sweeping Solar Flare Wavefront
  if (solarCycle.waveActive) {
    drawSolarFlareWave(ctx, sector.star, solarCycle.waveRadius);
  }

  // 13. Expanding spectrometer pulses & echo answer arcs
  drawScannerEffects(ctx, scanner, ship, elapsed);

  // 14. Active waypoint course line from ship to selected target
  drawWaypointVector(ctx, state);

  // 15. Ship drift ribbon, thruster particles, velocity vector & MSV Calyx-3 silhouette
  drawShipAndTrail(ctx, ship, state, elapsed);

  // 16. Off-screen directional bearing chevrons around ship perimeter
  drawPerimeterBearings(ctx, state, elapsed);

  ctx.restore();
}

function isVisible(wx, wy, pad, camera, width, height) {
  const halfW = (width * 0.5) / camera.zoom + pad;
  const halfH = (height * 0.5) / camera.zoom + pad;
  return Math.abs(wx - camera.x) <= halfW && Math.abs(wy - camera.y) <= halfH;
}

function drawCartographicGuides(ctx, sector) {
  ctx.save();
  // Faint orbital ellipses for each primary body
  for (const body of sector.bodies) {
    if (!body.revealed) continue;
    let cx = sector.star.x;
    let cy = sector.star.y;
    if (body.parentId) {
      const parent = sector.bodies.find((p) => p.id === body.parentId);
      if (!parent) continue;
      cx = parent.x;
      cy = parent.y;
    }
    ctx.strokeStyle = body.scanned ? 'rgba(78, 230, 154, 0.14)' : 'rgba(126, 178, 224, 0.11)';
    ctx.lineWidth = 1;
    ctx.setLineDash(body.kind === 'singularity' || body.kind === 'gate' ? [6, 8] : [3, 9]);
    ctx.beginPath();
    ctx.arc(cx, cy, body.orbitRadius, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Sector boundary meridian ticks
  ctx.strokeStyle = 'rgba(245, 185, 76, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, SIMULATION.sectorRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawTriangulationLines(ctx, sector, elapsed) {
  if (!sector.triangulationOrigins || sector.triangulationOrigins.length === 0) return;
  const target = sector.bodies.find((b) => b.kind === 'singularity');
  if (!target) return;

  ctx.save();
  ctx.strokeStyle = target.revealed ? 'rgba(186, 140, 255, 0.36)' : 'rgba(245, 185, 76, 0.28)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([10, 10]);
  ctx.lineDashOffset = -elapsed * 24;
  for (const origin of sector.triangulationOrigins) {
    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();
}

function drawPlanetShadows(ctx, sector, flareImminent) {
  const star = sector.star;
  for (const body of sector.bodies) {
    if (!body.revealed || body.radius < 38 || body.kind === 'gate') continue;
    const ang = Math.atan2(body.y - star.y, body.x - star.x);
    const len = body.radius * 6.5;

    ctx.save();
    ctx.translate(body.x, body.y);
    ctx.rotate(ang);
    const sg = ctx.createLinearGradient(0, 0, len, 0);
    sg.addColorStop(0, flareImminent ? 'rgba(54, 178, 224, 0.22)' : 'rgba(4, 9, 20, 0.38)');
    sg.addColorStop(1, 'rgba(4, 9, 20, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(0, -body.radius * 0.94);
    ctx.lineTo(len, -body.radius * 1.25);
    ctx.lineTo(len, body.radius * 1.25);
    ctx.lineTo(0, body.radius * 0.94);
    ctx.closePath();
    ctx.fill();

    if (flareImminent) {
      ctx.strokeStyle = 'rgba(76, 232, 224, 0.34)';
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(body.radius * 0.7, -body.radius * 0.96);
      ctx.lineTo(len * 0.8, -body.radius * 1.18);
      ctx.moveTo(body.radius * 0.7, body.radius * 0.96);
      ctx.lineTo(len * 0.8, body.radius * 1.18);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }
}

function drawStar(ctx, star, elapsed) {
  ctx.save();
  ctx.translate(star.x, star.y);

  // Outer atmospheric glow bloom
  const bloom = ctx.createRadialGradient(0, 0, star.radius * 0.65, 0, 0, star.coronaOuter * 1.65);
  bloom.addColorStop(0, star.color);
  bloom.addColorStop(0.28, `${star.corona}66`);
  bloom.addColorStop(0.62, `${star.corona}22`);
  bloom.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = bloom;
  ctx.beginPath();
  ctx.arc(0, 0, star.coronaOuter * 1.65, 0, Math.PI * 2);
  ctx.fill();

  // Corona fuel-scoop ring indicator
  ctx.strokeStyle = 'rgba(255, 208, 112, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([8, 10]);
  ctx.beginPath();
  ctx.arc(0, 0, star.coronaOuter, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Animated solar plasma prominence arcs
  ctx.strokeStyle = `${star.corona}aa`;
  ctx.lineWidth = 3;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + elapsed * 0.08 * (i % 2 === 0 ? 1 : -1);
    const pulse = 1 + 0.14 * Math.sin(elapsed * 1.7 + i * 1.9);
    ctx.beginPath();
    ctx.arc(
      Math.cos(a) * (star.radius * 0.92),
      Math.sin(a) * (star.radius * 0.92),
      26 * pulse,
      a - 1.2,
      a + 1.2,
    );
    ctx.stroke();
  }

  // Luminous photosphere core
  const core = ctx.createRadialGradient(-star.radius * 0.16, -star.radius * 0.16, 10, 0, 0, star.radius);
  core.addColorStop(0, star.core);
  core.addColorStop(0.55, star.color);
  core.addColorStop(1, star.corona);
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, star.radius, 0, Math.PI * 2);
  ctx.fill();

  // Subtle star label
  ctx.fillStyle = 'rgba(255, 232, 185, 0.82)';
  ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${star.name.toUpperCase()} · CORONA SCOOP ZONE`, 0, star.coronaOuter + 20);
  ctx.restore();
}

function drawAsteroids(ctx, asteroids, camera, width, height, elapsed) {
  for (const ast of asteroids) {
    if (!isVisible(ast.x, ast.y, ast.radius + 20, camera, width, height)) continue;
    ctx.save();
    ctx.translate(ast.x, ast.y);
    ctx.rotate(ast.rotation);

    ctx.fillStyle = ast.rich && !ast.mined ? '#2c3d52' : '#2a2f3d';
    ctx.strokeStyle = ast.rich && !ast.mined ? '#68dce8' : '#535e75';
    ctx.lineWidth = ast.rich && !ast.mined ? 1.5 : 1;
    ctx.beginPath();
    for (let i = 0; i < ast.verts.length; i++) {
      const v = ast.verts[i];
      if (i === 0) ctx.moveTo(v.x, v.y);
      else ctx.lineTo(v.x, v.y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing crystal vein on unmined rich asteroids
    if (ast.rich && !ast.mined) {
      const shimmer = 0.65 + 0.35 * Math.sin(elapsed * 4 + ast.orbitAngle * 5);
      ctx.fillStyle = ast.fuelYield > 0 ? `rgba(245, 185, 76, ${shimmer})` : `rgba(111, 242, 255, ${shimmer})`;
      ctx.beginPath();
      ctx.moveTo(0, -ast.radius * 0.45);
      ctx.lineTo(ast.radius * 0.3, 0);
      ctx.lineTo(-ast.radius * 0.1, ast.radius * 0.42);
      ctx.lineTo(-ast.radius * 0.32, -ast.radius * 0.08);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawPlanetaryRingHalf(ctx, body, isFront) {
  ctx.save();
  ctx.rotate(body.ringTilt);
  ctx.scale(1, 0.32);

  const startAng = isFront ? 0 : Math.PI;
  const endAng = isFront ? Math.PI : Math.PI * 2;
  const span = body.ringOuter - body.ringInner;
  const bands = [
    { r: body.ringOuter - span * 0.08, w: span * 0.16, alpha: 0.48, color: body.ringColor },
    { r: body.ringInner + span * 0.64, w: span * 0.22, alpha: 0.84, color: body.ringColor },
    { r: body.ringInner + span * 0.36, w: span * 0.15, alpha: 0.58, color: 'rgba(255, 232, 184, 0.56)' },
    { r: body.ringInner + span * 0.12, w: span * 0.11, alpha: 0.36, color: body.ringColor },
  ];

  for (const band of bands) {
    ctx.strokeStyle = band.color;
    ctx.globalAlpha = band.alpha;
    ctx.lineWidth = band.w;
    ctx.beginPath();
    ctx.arc(0, 0, band.r, startAng, endAng);
    ctx.stroke();
  }

  // Subtle Cassini-style fine ring division hairline
  ctx.strokeStyle = 'rgba(6, 10, 22, 0.65)';
  ctx.globalAlpha = 0.7;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(0, 0, body.ringInner + span * 0.48, startAng, endAng);
  ctx.stroke();

  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawCelestialBody(ctx, body, sector, state, textureCache, elapsed) {
  const star = sector.star;
  const lightAng = Math.atan2(star.y - body.y, star.x - body.x);

  ctx.save();
  ctx.translate(body.x, body.y);

  // Orbital scan perimeter ring (visible when approaching or scanning)
  const shipDist = Math.hypot(state.ship.x - body.x, state.ship.y - body.y);
  if (shipDist < body.scanRadius + 320 || body.scanProgress > 0 || body.echoPulse > 0.02) {
    const ringAlpha = clamp(0.16 + body.echoPulse * 0.55 + (body.scanProgress > 0 ? 0.38 : 0), 0.12, 0.85);
    ctx.strokeStyle = body.scanned ? `rgba(78, 230, 154, ${ringAlpha})` : `rgba(76, 232, 224, ${ringAlpha})`;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([6, 7]);
    ctx.beginPath();
    ctx.arc(0, 0, body.scanRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Active orbital scan progress arc
  if (body.scanProgress > 0 && !body.scanned) {
    ctx.strokeStyle = PALETTE.amberBright;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, body.radius + 18, -Math.PI * 0.5, -Math.PI * 0.5 + body.scanProgress * Math.PI * 2);
    ctx.stroke();
  }

  if (body.kind === 'station') {
    drawWaystation(ctx, body, elapsed);
  } else if (body.kind === 'derelict') {
    drawDerelictHulk(ctx, body, elapsed);
  } else if (body.kind === 'relay') {
    drawRelaySpire(ctx, body, elapsed);
  } else if (body.kind === 'singularity') {
    drawSingularity(ctx, body, elapsed);
  } else if (body.kind === 'gate') {
    const unlocked = sector.gateKeys >= sector.gateKeysRequired;
    drawJumpGate(ctx, body, unlocked, elapsed);
  } else {
    // Back half of planetary rings
    if (body.hasRings) {
      drawPlanetaryRingHalf(ctx, body, false);
    }

    // Outer atmospheric scattering aura
    const atmoColor = body.colors?.atmo || '#53e5ff';
    const aura = ctx.createRadialGradient(0, 0, body.radius * 0.85, 0, 0, body.radius * 1.36);
    aura.addColorStop(0, `${atmoColor}66`);
    aura.addColorStop(0.55, `${atmoColor}22`);
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, body.radius * 1.36, 0, Math.PI * 2);
    ctx.fill();

    // Baked procedural spherical planet surface
    const tex = textureCache.getTexture(body);
    ctx.drawImage(tex, -tex.width * 0.5, -tex.height * 0.5);

    // Real-time directional day/night terminator aligned to central star
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, body.radius, 0, Math.PI * 2);
    ctx.clip();

    const sunX = Math.cos(lightAng) * body.radius * 0.62;
    const sunY = Math.sin(lightAng) * body.radius * 0.62;
    const shade = ctx.createRadialGradient(sunX, sunY, body.radius * 0.16, -sunX * 0.45, -sunY * 0.45, body.radius * 1.48);
    shade.addColorStop(0, 'rgba(255, 248, 224, 0.18)');
    shade.addColorStop(0.52, 'rgba(12, 18, 34, 0.08)');
    shade.addColorStop(0.78, 'rgba(5, 9, 20, 0.68)');
    shade.addColorStop(1, 'rgba(2, 5, 14, 0.88)');
    ctx.fillStyle = shade;
    ctx.fillRect(-body.radius - 2, -body.radius - 2, body.radius * 2 + 4, body.radius * 2 + 4);

    // Sunlit atmospheric Fresnel crescent rim
    ctx.strokeStyle = atmoColor;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(0, 0, body.radius - 1.5, lightAng - 1.15, lightAng + 1.15);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.restore();

    // Front half of planetary rings
    if (body.hasRings) {
      drawPlanetaryRingHalf(ctx, body, true);
    }
  }

  // Diegetic world callout tag beneath body
  const labelY = body.hasRings ? body.radius + 36 : body.radius + 24;
  ctx.textAlign = 'center';
  ctx.font = '700 12px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = body.scanned ? '#a7ffcf' : '#edf4ff';
  ctx.fillText(body.name.toUpperCase(), 0, labelY);

  ctx.font = '500 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  let subLabel = body.scanned ? 'CHARTED' : 'UNCHARTED';
  if (body.kind === 'station') subLabel = 'WAYSTATION · REFUEL & UPGRADE';
  else if (body.kind === 'gate') {
    subLabel = sector.gateKeys >= sector.gateKeysRequired
      ? 'GATE ACTIVE · PRESS E TO JUMP'
      : `LOCKED · ${sector.gateKeys}/${sector.gateKeysRequired} KEYS`;
  } else if (body.scanned && body.landable) {
    subLabel = `ROVER SAMPLES ${body.surfaceSamplesFound}/${body.surfaceSamplesTotal} · [E] LAND`;
  } else if (body.canSkimFuel) {
    subLabel = body.scanned ? 'CHARTED · FUEL SKIM ZONE' : 'UNCHARTED · FUEL SKIM';
  }
  ctx.fillStyle = body.scanned ? '#4ee69a' : '#f5b94c';
  ctx.fillText(subLabel, 0, labelY + 14);

  ctx.restore();
}

function drawWaystation(ctx, body, elapsed) {
  ctx.save();
  ctx.rotate(elapsed * 0.22);
  // Outer docking ring
  ctx.strokeStyle = '#d4e6f8';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, body.radius, 0, Math.PI * 2);
  ctx.stroke();

  // Four spokes & solar wings
  ctx.strokeStyle = '#6b8eb5';
  ctx.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * body.radius * 1.45, Math.sin(a) * body.radius * 1.45);
    ctx.stroke();

    ctx.fillStyle = '#255c82';
    ctx.save();
    ctx.rotate(a);
    ctx.fillRect(body.radius * 1.05, -7, 16, 14);
    ctx.strokeStyle = '#4ce8e0';
    ctx.lineWidth = 1;
    ctx.strokeRect(body.radius * 1.05, -7, 16, 14);
    ctx.restore();
  }

  // Central green beacon core
  ctx.fillStyle = '#11253a';
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4ee69a';
  ctx.shadowColor = '#4ee69a';
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawDerelictHulk(ctx, body, elapsed) {
  ctx.save();
  ctx.rotate(-0.4 + Math.sin(elapsed * 0.3) * 0.08);
  // Broken survey barge hull
  ctx.fillStyle = '#3b333d';
  ctx.strokeStyle = '#b49788';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-28, -10);
  ctx.lineTo(14, -14);
  ctx.lineTo(26, -3);
  ctx.lineTo(18, 12);
  ctx.lineTo(-22, 11);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Detached stern fragment
  ctx.fillStyle = '#2b2530';
  ctx.fillRect(28, 6, 14, 10);

  // Blinking distress strobe
  const blink = Math.sin(elapsed * 5.2) > 0.25 ? 1 : 0.2;
  ctx.fillStyle = `rgba(216, 158, 255, ${blink})`;
  ctx.shadowColor = '#d89eff';
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.arc(-8, -2, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawRelaySpire(ctx, body, elapsed) {
  ctx.save();
  ctx.rotate(elapsed * 0.35);
  ctx.strokeStyle = '#f5b94c';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 22, -1.1, 1.1);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-18, 0);
  ctx.lineTo(26, 0);
  ctx.stroke();
  ctx.fillStyle = '#4ce8e0';
  ctx.shadowColor = '#4ce8e0';
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.arc(26, 0, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSingularity(ctx, body, elapsed) {
  ctx.save();
  // Warped gravitational accretion halo
  const glow = ctx.createRadialGradient(0, 0, body.radius * 0.45, 0, 0, body.radius * 2.2);
  glow.addColorStop(0, '#000000');
  glow.addColorStop(0.36, 'rgba(255, 203, 116, 0.85)');
  glow.addColorStop(0.54, 'rgba(169, 124, 255, 0.55)');
  glow.addColorStop(0.8, 'rgba(105, 62, 198, 0.16)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, body.radius * 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Tilted swirling relativistic photon disk
  ctx.save();
  ctx.rotate(-0.35);
  ctx.scale(1, 0.34);
  for (let i = 0; i < 3; i++) {
    ctx.strokeStyle = i === 0 ? '#ffe29a' : i === 1 ? '#c796ff' : '#58f2ec';
    ctx.lineWidth = 4 - i;
    ctx.beginPath();
    ctx.arc(0, 0, body.radius * (1.28 + i * 0.24), elapsed * (1.2 + i * 0.3), elapsed * (1.2 + i * 0.3) + Math.PI * 1.45);
    ctx.stroke();
  }
  ctx.restore();

  // Event horizon void + inner relativistic Einstein ring sparkles
  ctx.fillStyle = '#04020a';
  ctx.strokeStyle = '#ffdf9e';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, 0, body.radius * 0.56, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Orbiting plasma sparks dragged around the gravitational well
  for (let i = 0; i < 14; i++) {
    const a = elapsed * (0.9 + (i % 3) * 0.35) + (i / 14) * Math.PI * 2;
    const rx = Math.cos(a) * body.radius * (1.05 + (i % 4) * 0.24);
    const ry = Math.sin(a) * body.radius * (0.38 + (i % 4) * 0.12);
    ctx.fillStyle = i % 2 === 0 ? '#ffe29a' : '#8ef9f4';
    ctx.beginPath();
    ctx.arc(rx, ry, 1.8 + (i % 2), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawJumpGate(ctx, body, unlocked, elapsed) {
  ctx.save();
  const color = unlocked ? '#4ce8e0' : '#8da3c4';
  if (unlocked) {
    const vortex = ctx.createRadialGradient(0, 0, 4, 0, 0, body.radius * 0.92);
    vortex.addColorStop(0, 'rgba(195, 255, 252, 0.85)');
    vortex.addColorStop(0.55, 'rgba(76, 232, 224, 0.35)');
    vortex.addColorStop(1, 'rgba(76, 232, 224, 0)');
    ctx.fillStyle = vortex;
    ctx.beginPath();
    ctx.arc(0, 0, body.radius * 0.92, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.rotate(elapsed * (unlocked ? 0.9 : 0.2));
  ctx.strokeStyle = color;
  ctx.lineWidth = 5;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(0, 0, body.radius, a, a + 1.1);
    ctx.stroke();
  }

  ctx.rotate(-elapsed * (unlocked ? 1.7 : 0.35));
  ctx.strokeStyle = unlocked ? '#f5b94c' : '#586985';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, body.radius * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawSolarFlareWave(ctx, star, radius) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 168, 62, 0.72)';
  ctx.lineWidth = 14;
  ctx.shadowColor = '#ff8a30';
  ctx.shadowBlur = 24;
  ctx.beginPath();
  ctx.arc(star.x, star.y, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 240, 190, 0.9)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(star.x, star.y, radius + 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawScannerEffects(ctx, scanner, ship, elapsed) {
  // Expanding sonar pulse rings
  for (const p of scanner.pulses) {
    ctx.save();
    ctx.strokeStyle = `rgba(76, 232, 224, ${p.alpha * 0.82})`;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.stroke();

    if (p.radius > 26) {
      ctx.strokeStyle = `rgba(150, 255, 248, ${p.alpha * 0.32})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius - 16, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Returning echo answer arcs around pinged bodies
  for (const e of scanner.echoes) {
    const a = clamp(e.life / e.maxLife, 0, 1);
    ctx.save();
    ctx.strokeStyle = e.color;
    ctx.globalAlpha = a * 0.9;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
    ctx.stroke();

    // Directional answer arc facing back toward ship
    const backAng = Math.atan2(ship.y - e.y, ship.x - e.x);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.radius + 14, backAng - 0.55, backAng + 0.55);
    ctx.stroke();
    ctx.restore();
  }

  // Active harmonic orbital scan beam locked onto target body
  if (scanner.activeBeamTarget) {
    const t = scanner.activeBeamTarget;
    const dx = t.x - ship.x;
    const dy = t.y - ship.y;
    const dist = Math.hypot(dx, dy);
    const perpX = -dy / Math.max(1, dist);
    const perpY = dx / Math.max(1, dist);
    const spread = t.radius * 0.65;

    ctx.save();
    const beamGrad = ctx.createLinearGradient(ship.x, ship.y, t.x, t.y);
    beamGrad.addColorStop(0, 'rgba(76, 232, 224, 0.58)');
    beamGrad.addColorStop(1, 'rgba(245, 185, 76, 0.16)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(ship.x, ship.y);
    ctx.lineTo(t.x + perpX * spread, t.y + perpY * spread);
    ctx.lineTo(t.x - perpX * spread, t.y - perpY * spread);
    ctx.closePath();
    ctx.fill();

    // Harmonic scanline rings traveling from ship to planet
    ctx.strokeStyle = 'rgba(150, 255, 248, 0.78)';
    ctx.lineWidth = 1.6;
    for (let k = 0; k < 4; k++) {
      const f = ((elapsed * 1.4 + k * 0.25) % 1);
      const bx = ship.x + dx * f;
      const by = ship.y + dy * f;
      const w = spread * f;
      ctx.beginPath();
      ctx.moveTo(bx - perpX * w, by - perpY * w);
      ctx.lineTo(bx + perpX * w, by + perpY * w);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawWaypointVector(ctx, state) {
  if (!state.waypointBodyId) return;
  const target = state.sector.bodies.find((b) => b.id === state.waypointBodyId && b.revealed);
  if (!target) return;

  ctx.save();
  ctx.strokeStyle = 'rgba(245, 185, 76, 0.26)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([7, 11]);
  ctx.beginPath();
  ctx.moveTo(state.ship.x, state.ship.y);
  ctx.lineTo(target.x, target.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function drawShipAndTrail(ctx, ship, state, elapsed) {
  // Smooth luminous drift ribbon
  if (ship.trail.length > 2) {
    ctx.save();
    for (let i = 1; i < ship.trail.length; i++) {
      const prev = ship.trail[i - 1];
      const cur = ship.trail[i];
      const frac = i / ship.trail.length;
      ctx.strokeStyle = cur.boost
        ? `rgba(255, 210, 122, ${cur.alpha * frac * 0.72})`
        : `rgba(76, 232, 224, ${cur.alpha * frac * 0.62})`;
      ctx.lineWidth = 1.2 + frac * 4.2;
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(cur.x, cur.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Thruster & spark particles
  for (const p of ship.particles) {
    const a = clamp(p.life / p.maxLife, 0, 1);
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Drift velocity vector indicator (shows true Newtonian drift vs nose heading!)
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > 18) {
    const vxLen = clamp(speed * 0.42, 24, 96);
    const velAng = Math.atan2(ship.vy, ship.vx);
    const tipX = ship.x + Math.cos(velAng) * vxLen;
    const tipY = ship.y + Math.sin(velAng) * vxLen;
    ctx.save();
    ctx.strokeStyle = 'rgba(76, 232, 224, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(ship.x, ship.y);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#4ce8e0';
    ctx.beginPath();
    ctx.arc(tipX, tipY, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Corona scoop energy siphon visual
  if (ship.scoopingSource) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 216, 118, 0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, 26 + Math.sin(elapsed * 14) * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // MSV Calyx-3 iconic custom starship silhouette (slightly enlarged for crisp silhouette legibility)
  ctx.save();
  ctx.translate(ship.x, ship.y);
  ctx.rotate(ship.angle);
  ctx.scale(1.18, 1.18);

  // Subtle nose spotlight beam
  const spot = ctx.createLinearGradient(14, 0, 125, 0);
  spot.addColorStop(0, 'rgba(150, 255, 248, 0.16)');
  spot.addColorStop(1, 'rgba(150, 255, 248, 0)');
  ctx.fillStyle = spot;
  ctx.beginPath();
  ctx.moveTo(14, -4);
  ctx.lineTo(125, -28);
  ctx.lineTo(125, 28);
  ctx.lineTo(14, 4);
  ctx.closePath();
  ctx.fill();

  // Main thruster flame cones
  if (ship.thrusting) {
    const flameLen = (ship.boosting ? 30 : 19) + Math.sin(elapsed * 42) * 4;
    const flameColor = ship.boosting ? '#ffd57a' : '#52f4ec';
    for (const ny of [-6, 6]) {
      ctx.fillStyle = flameColor;
      ctx.shadowColor = flameColor;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(-14, ny - 3);
      ctx.lineTo(-14 - flameLen, ny);
      ctx.lineTo(-14, ny + 3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.shadowBlur = 0;
  }

  // Swept brass-and-ivory survey wings
  ctx.fillStyle = '#d4dfec';
  ctx.strokeStyle = '#334d6e';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(19, 0);
  ctx.lineTo(5, -7);
  ctx.lineTo(-10, -18);
  ctx.lineTo(-16, -14);
  ctx.lineTo(-12, -5);
  ctx.lineTo(-16, -3);
  ctx.lineTo(-16, 3);
  ctx.lineTo(-12, 5);
  ctx.lineTo(-16, 14);
  ctx.lineTo(-10, 18);
  ctx.lineTo(5, 7);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Brass cartographic trim accents on wings
  ctx.fillStyle = '#f5b94c';
  ctx.fillRect(-11, -15, 5, 3);
  ctx.fillRect(-11, 12, 5, 3);
  ctx.fillRect(-8, -3.5, 11, 7);

  // Illuminated cyan cockpit canopy
  ctx.fillStyle = '#62f5ef';
  ctx.shadowColor = '#4ce8e0';
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.ellipse(6, 0, 5.5, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Rotating dorsal spectrometer dish
  ctx.save();
  ctx.translate(-3, 0);
  ctx.rotate(ship.dishAngle);
  ctx.strokeStyle = state.upgrades.spectrometer > 0 ? '#ffe29a' : '#8ef9f4';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, 4.5 + state.upgrades.spectrometer * 0.7, -0.9, 0.9);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawPerimeterBearings(ctx, state, elapsed) {
  const { ship, sector, waypointBodyId } = state;
  const ringR = 64;

  for (const body of sector.bodies) {
    if (!body.revealed) continue;
    const dx = body.x - ship.x;
    const dy = body.y - ship.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 280) continue;

    const isWaypoint = body.id === waypointBodyId;
    if (!isWaypoint && body.scanned && body.kind !== 'station' && body.kind !== 'gate') continue;

    const ang = Math.atan2(dy, dx);
    const px = ship.x + Math.cos(ang) * ringR;
    const py = ship.y + Math.sin(ang) * ringR;

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(ang);
    ctx.fillStyle = isWaypoint
      ? '#f5b94c'
      : body.kind === 'station'
        ? '#4ee69a'
        : body.kind === 'singularity'
          ? '#c792ff'
          : 'rgba(76, 232, 224, 0.7)';
    const s = isWaypoint ? 6.5 + Math.sin(elapsed * 5) * 1.2 : 4.2;
    ctx.beginPath();
    ctx.moveTo(s, 0);
    ctx.lineTo(-s * 0.65, -s * 0.55);
    ctx.lineTo(-s * 0.65, s * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
