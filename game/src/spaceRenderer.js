// Deep-space Canvas 2D renderer: painterly nebula backdrop, cast ring shadows, lensing & hero ship.

import { PALETTE, SIMULATION } from './config.js';
import { clamp } from './prng.js';
import { predictTrajectory } from './trajectory.js';

export function renderSpaceScene(ctx, width, height, state, textureCache, backdropCache) {
  const { sector, ship, scanner, camera, solarCycle, elapsed } = state;

  // 1. Painterly pre-baked nebula tapestry with slow parallax drift
  if (backdropCache) {
    const bgCanvas = backdropCache.getBackdrop(state.sectorIndex);
    const pad = 70;
    const ox = clamp(-camera.x * 0.015, -pad, pad);
    const oy = clamp(-camera.y * 0.015, -pad, pad);
    ctx.drawImage(bgCanvas, -pad + ox, -pad + oy, width + pad * 2, height + pad * 2);
  } else {
    ctx.fillStyle = '#070d1c';
    ctx.fillRect(0, 0, width, height);
  }

  // 2. Multi-layer parallax twinkling spectral starfield + 4-point diffraction spikes
  for (const s of sector.bgStars) {
    const sx = ((s.x - camera.x * s.parallax) % width + width) % width;
    const sy = ((s.y - camera.y * s.parallax) % height + height) % height;
    const tw = 0.72 + 0.28 * Math.sin(elapsed * s.twinkleSpeed + s.twinklePhase);
    ctx.globalAlpha = s.alpha * tw;
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(sx, sy, s.size, 0, Math.PI * 2);
    ctx.fill();
    if (s.size > 2.35) {
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = s.alpha * tw * 0.55;
      ctx.lineWidth = 0.9;
      const sp = s.size * 4.2;
      ctx.beginPath();
      ctx.moveTo(sx - sp, sy);
      ctx.lineTo(sx + sp, sy);
      ctx.moveTo(sx, sy - sp);
      ctx.lineTo(sx, sy + sp);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;

  // Apply world camera transform + subtle impact/boost micro-shake
  const shakeX = ship.shake > 0.1 ? (Math.random() - 0.5) * ship.shake * 2 : 0;
  const shakeY = ship.shake > 0.1 ? (Math.random() - 0.5) * ship.shake * 2 : 0;

  ctx.save();
  ctx.translate(width * 0.5 + shakeX, height * 0.5 + shakeY);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  // 3. Soft world-space volumetric nebula puffs
  for (const neb of sector.nebulae) {
    if (!isVisible(neb.x, neb.y, neb.radius * 1.5, camera, width, height)) continue;
    ctx.save();
    ctx.translate(neb.x, neb.y);
    ctx.rotate(neb.rotation);
    ctx.scale(neb.stretch, 1);
    const ng = ctx.createRadialGradient(0, 0, 12, 0, 0, neb.radius);
    ng.addColorStop(0, neb.color);
    ng.addColorStop(0.55, neb.color.replace(/[\d.]+\)$/, '0.07)'));
    ng.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ng;
    ctx.beginPath();
    ctx.arc(0, 0, neb.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 4. Orbital paths, triangulation rays & magnetic shadow cones
  drawCartographicGuides(ctx, sector);
  drawTriangulationLines(ctx, sector, elapsed);
  const flareAlert = solarCycle.waveActive || solarCycle.timer <= SIMULATION.flareWarningLead;
  drawPlanetShadows(ctx, sector, flareAlert);

  // 5. Blazing central star & fuel-scoop corona ring
  drawStar(ctx, sector.star, elapsed);

  // 6. Drifting speed-parallax dust motes
  ctx.fillStyle = 'rgba(220, 240, 255, 0.42)';
  for (const d of sector.dust) {
    if (!isVisible(d.x, d.y, 14, camera, width, height)) continue;
    ctx.globalAlpha = d.alpha;
    ctx.fillRect(d.x, d.y, d.size, d.size);
  }
  ctx.globalAlpha = 1;

  // 7. Asteroids, crystal veins & magnetized ore/fuel shards
  drawAsteroids(ctx, sector.asteroids, camera, width, height, elapsed);
  drawLootShards(ctx, ship.lootShards, elapsed);

  // 8. Timed SOS Distress Beacon
  if (sector.distress && !sector.distress.rescued && !sector.distress.expired) {
    drawDistressBeacon(ctx, sector.distress, elapsed);
  }

  // 9. Celestial bodies (planets, moons, stations, derelicts, singularities, jump gates)
  for (const body of sector.bodies) {
    if (!body.revealed) continue;
    if (!isVisible(body.x, body.y, body.radius * 3.4 + 140, camera, width, height)) continue;
    drawCelestialBody(ctx, body, sector, state, textureCache, elapsed);
  }

  // 10. Sweeping solar flare wavefront
  if (solarCycle.waveActive) drawSolarFlareWave(ctx, sector.star, solarCycle.waveRadius, elapsed);

  // 11. Spectrometer pulses, echo arcs, waypoint line & live gravity-slingshot arc
  drawScannerEffects(ctx, scanner, ship, elapsed);
  drawWaypointVector(ctx, state);
  drawPredictedTrajectory(ctx, ship, sector);

  // 12. Hero ship silhouette, drift ribbon & thruster shock diamonds
  drawShipAndTrail(ctx, ship, state, elapsed);

  // 13. Perimeter compass bearing chevrons & floating world-space telemetry popups
  drawPerimeterBearings(ctx, state, elapsed);
  drawFloaters(ctx, ship.floaters || []);

  ctx.restore();
}

function isVisible(wx, wy, pad, camera, width, height) {
  return (
    Math.abs(wx - camera.x) <= (width * 0.5) / camera.zoom + pad &&
    Math.abs(wy - camera.y) <= (height * 0.5) / camera.zoom + pad
  );
}

function drawCartographicGuides(ctx, sector) {
  ctx.save();
  for (const b of sector.bodies) {
    if (!b.revealed) continue;
    let cx = sector.star.x;
    let cy = sector.star.y;
    if (b.parentId) {
      const p = sector.bodies.find((x) => x.id === b.parentId);
      if (!p) continue;
      cx = p.x;
      cy = p.y;
    }
    ctx.strokeStyle = b.scanned ? 'rgba(78,230,154,0.16)' : 'rgba(245,198,118,0.12)';
    ctx.lineWidth = 1.1;
    ctx.setLineDash(b.kind === 'singularity' || b.kind === 'gate' ? [7, 8] : [3, 9]);
    ctx.beginPath();
    ctx.arc(cx, cy, b.orbitRadius, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(245,185,76,0.18)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, SIMULATION.sectorRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawTriangulationLines(ctx, sector, elapsed) {
  if (!sector.triangulationOrigins?.length) return;
  const target = sector.bodies.find((b) => b.kind === 'singularity');
  if (!target) return;
  ctx.save();
  ctx.strokeStyle = target.revealed ? 'rgba(198,148,255,0.42)' : 'rgba(245,185,76,0.34)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([10, 9]);
  ctx.lineDashOffset = -elapsed * 26;
  for (const o of sector.triangulationOrigins) {
    ctx.beginPath();
    ctx.moveTo(o.x, o.y);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();
}

function drawPlanetShadows(ctx, sector, flareAlert) {
  const star = sector.star;
  for (const b of sector.bodies) {
    if (!b.revealed || b.radius < 38 || b.kind === 'gate' || b.kind === 'singularity') continue;
    const ang = Math.atan2(b.y - star.y, b.x - star.x);
    const len = b.radius * 6.2;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(ang);
    const sg = ctx.createLinearGradient(0, 0, len, 0);
    sg.addColorStop(0, flareAlert ? 'rgba(62, 232, 186, 0.28)' : 'rgba(4, 8, 18, 0.48)');
    sg.addColorStop(1, 'rgba(4, 8, 18, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(0, -b.radius * 0.94);
    ctx.lineTo(len, -b.radius * 1.24);
    ctx.lineTo(len, b.radius * 1.24);
    ctx.lineTo(0, b.radius * 0.94);
    ctx.closePath();
    ctx.fill();
    if (flareAlert) {
      ctx.strokeStyle = 'rgba(78, 230, 154, 0.56)';
      ctx.setLineDash([7, 6]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(b.radius * 0.75, -b.radius * 0.95);
      ctx.lineTo(len * 0.75, -b.radius * 1.18);
      ctx.moveTo(b.radius * 0.75, b.radius * 0.95);
      ctx.lineTo(len * 0.75, b.radius * 1.18);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(130, 255, 198, 0.85)';
      ctx.font = '700 10px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('SHADOW SHELTER', b.radius * 2.2, 4);
    }
    ctx.restore();
  }
}

function drawStar(ctx, star, elapsed) {
  ctx.save();
  ctx.translate(star.x, star.y);

  // Volumetric sunbeam rays
  ctx.save();
  ctx.rotate(elapsed * 0.03);
  for (let i = 0; i < 12; i++) {
    ctx.rotate(Math.PI / 6);
    const ray = ctx.createLinearGradient(star.radius * 0.8, 0, star.coronaOuter * 1.9, 0);
    ray.addColorStop(0, `${star.color}36`);
    ray.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ray;
    ctx.beginPath();
    ctx.moveTo(star.radius * 0.8, -14);
    ctx.lineTo(star.coronaOuter * 1.9, -3);
    ctx.lineTo(star.coronaOuter * 1.9, 3);
    ctx.lineTo(star.radius * 0.8, 14);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Layered atmospheric corona bloom
  const bloom = ctx.createRadialGradient(0, 0, star.radius * 0.55, 0, 0, star.coronaOuter * 1.85);
  bloom.addColorStop(0, star.core);
  bloom.addColorStop(0.24, star.color);
  bloom.addColorStop(0.45, `${star.corona}77`);
  bloom.addColorStop(0.75, `${star.corona}22`);
  bloom.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bloom;
  ctx.beginPath();
  ctx.arc(0, 0, star.coronaOuter * 1.85, 0, Math.PI * 2);
  ctx.fill();

  // Corona fuel-scoop ring indicator
  ctx.strokeStyle = 'rgba(255, 222, 138, 0.42)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([8, 9]);
  ctx.beginPath();
  ctx.arc(0, 0, star.coronaOuter, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Animated plasma prominence loops
  ctx.strokeStyle = `${star.corona}cc`;
  ctx.lineWidth = 3.5;
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + elapsed * 0.08 * (i % 2 ? -1 : 1);
    const p = 1 + 0.16 * Math.sin(elapsed * 1.9 + i * 1.7);
    ctx.beginPath();
    ctx.arc(Math.cos(a) * star.radius * 0.92, Math.sin(a) * star.radius * 0.92, 28 * p, a - 1.15, a + 1.15);
    ctx.stroke();
  }

  // Luminous photosphere core
  const core = ctx.createRadialGradient(-star.radius * 0.15, -star.radius * 0.15, 8, 0, 0, star.radius);
  core.addColorStop(0, star.core);
  core.addColorStop(0.62, star.color);
  core.addColorStop(1, star.corona);
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, star.radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 236, 194, 0.9)';
  ctx.font = '700 11px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${star.name.toUpperCase()} · CORONA SCOOP ZONE`, 0, star.coronaOuter + 18);
  ctx.restore();
}

function drawAsteroids(ctx, asteroids, camera, width, height, elapsed) {
  for (const ast of asteroids) {
    if (!isVisible(ast.x, ast.y, ast.radius + 20, camera, width, height)) continue;
    ctx.save();
    ctx.translate(ast.x, ast.y);
    ctx.rotate(ast.rotation);
    const rich = ast.rich && !ast.mined;
    ctx.fillStyle = rich ? '#2c4159' : '#2d313d';
    ctx.strokeStyle = rich ? '#7cf7ff' : '#656e85';
    ctx.lineWidth = rich ? 1.6 : 1;
    ctx.beginPath();
    ast.verts.forEach((v, i) => (i === 0 ? ctx.moveTo(v.x, v.y) : ctx.lineTo(v.x, v.y)));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (rich) {
      const sh = 0.72 + 0.28 * Math.sin(elapsed * 4.5 + ast.orbitAngle * 6);
      ctx.fillStyle = ast.fuelYield > 0 ? `rgba(255,204,96,${sh})` : `rgba(116,248,255,${sh})`;
      ctx.shadowColor = ast.fuelYield > 0 ? '#f5b94c' : '#4ce8e0';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(0, -ast.radius * 0.52);
      ctx.lineTo(ast.radius * 0.34, 0);
      ctx.lineTo(-ast.radius * 0.08, ast.radius * 0.46);
      ctx.lineTo(-ast.radius * 0.35, -ast.radius * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }
}

function drawLootShards(ctx, shards, elapsed) {
  for (const sh of shards) {
    ctx.save();
    ctx.translate(sh.x, sh.y);
    ctx.rotate(elapsed * 3.8 + sh.x * 0.02);
    ctx.fillStyle = sh.color;
    ctx.shadowColor = sh.color;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(5.2, 0);
    ctx.lineTo(0, 6.5);
    ctx.lineTo(-5.2, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawDistressBeacon(ctx, sos, elapsed) {
  ctx.save();
  ctx.translate(sos.x, sos.y);
  const pulse = (elapsed * 0.9) % 1;
  ctx.strokeStyle = `rgba(255, 132, 92, ${1 - pulse})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 16 + pulse * 58, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#ff8b5e';
  ctx.shadowColor = '#ff6b4a';
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  const mins = Math.floor(sos.timer / 60);
  const secs = Math.floor(sos.timer % 60);
  ctx.fillStyle = '#ffd2bd';
  ctx.font = '700 10px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${sos.name.toUpperCase()} · ${mins}:${String(secs).padStart(2, '0')}`, 0, 26);
  ctx.restore();
}

function drawPlanetaryRingHalf(ctx, body, isFront, lightAng) {
  ctx.save();
  ctx.rotate(body.ringTilt);
  ctx.scale(1, 0.31);
  const start = isFront ? 0 : Math.PI;
  const end = isFront ? Math.PI : Math.PI * 2;
  const span = body.ringOuter - body.ringInner;

  const bands = [
    { r: body.ringOuter - span * 0.06, w: span * 0.14, a: 0.56, c: body.ringColor },
    { r: body.ringInner + span * 0.69, w: span * 0.22, a: 0.9, c: body.ringColor },
    { r: body.ringInner + span * 0.42, w: span * 0.15, a: 0.72, c: 'rgba(255,238,198,0.68)' },
    { r: body.ringInner + span * 0.2, w: span * 0.13, a: 0.46, c: 'rgba(182,218,242,0.44)' },
    { r: body.ringInner + span * 0.06, w: span * 0.07, a: 0.3, c: body.ringColor },
  ];
  for (const band of bands) {
    ctx.strokeStyle = band.c;
    ctx.globalAlpha = band.a;
    ctx.lineWidth = band.w;
    ctx.beginPath();
    ctx.arc(0, 0, band.r, start, end);
    ctx.stroke();
  }
  // Cassini & Encke dark gap divisions
  ctx.strokeStyle = 'rgba(5, 9, 20, 0.85)';
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.arc(0, 0, body.ringInner + span * 0.54, start, end);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, body.ringOuter - span * 0.17, start, end);
  ctx.stroke();

  // Crisp cast shadow of the planet globe across the back ring arc opposite the star!
  if (!isFront) {
    const antiSun = lightAng + Math.PI - body.ringTilt;
    ctx.globalAlpha = 0.78;
    ctx.strokeStyle = '#03060f';
    ctx.lineWidth = span * 1.15;
    ctx.beginPath();
    ctx.arc(0, 0, (body.ringInner + body.ringOuter) * 0.5, antiSun - 0.42, antiSun + 0.42);
    ctx.stroke();
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawCelestialBody(ctx, body, sector, state, textureCache, elapsed) {
  const lightAng = Math.atan2(sector.star.y - body.y, sector.star.x - body.x);
  ctx.save();
  ctx.translate(body.x, body.y);

  const shipDist = Math.hypot(state.ship.x - body.x, state.ship.y - body.y);
  if (shipDist < body.scanRadius + 340 || body.scanProgress > 0 || body.echoPulse > 0.02) {
    const ra = clamp(0.18 + body.echoPulse * 0.56 + (body.scanProgress > 0 ? 0.38 : 0), 0.14, 0.88);
    ctx.strokeStyle = body.scanned ? `rgba(78,230,154,${ra})` : `rgba(76,232,224,${ra})`;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 7]);
    ctx.beginPath();
    ctx.arc(0, 0, body.scanRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Gas giant upper-atmosphere fuel-skim ring glow
  if (body.canSkimFuel && shipDist < body.radius + 420) {
    ctx.strokeStyle = 'rgba(245, 198, 108, 0.34)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([3, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, body.radius + 42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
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
    drawJumpGate(ctx, body, sector.gateKeys >= sector.gateKeysRequired, elapsed);
  } else {
    if (body.hasRings) drawPlanetaryRingHalf(ctx, body, false, lightAng);

    // Rich sunlit atmospheric Rayleigh glow
    const atmo = body.colors?.atmo || '#53e5ff';
    const aura = ctx.createRadialGradient(
      Math.cos(lightAng) * body.radius * 0.18,
      Math.sin(lightAng) * body.radius * 0.18,
      body.radius * 0.82,
      0,
      0,
      body.radius * 1.44,
    );
    aura.addColorStop(0, `${atmo}88`);
    aura.addColorStop(0.5, `${atmo}2a`);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, body.radius * 1.44, 0, Math.PI * 2);
    ctx.fill();

    const tex = textureCache.getTexture(body);
    ctx.drawImage(tex.albedo, -tex.size * 0.5, -tex.size * 0.5);

    // Real-time directional terminator aligned to central star
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, body.radius, 0, Math.PI * 2);
    ctx.clip();

    const sx = Math.cos(lightAng) * body.radius * 0.66;
    const sy = Math.sin(lightAng) * body.radius * 0.66;
    const shade = ctx.createRadialGradient(sx, sy, body.radius * 0.12, -sx * 0.42, -sy * 0.42, body.radius * 1.54);
    shade.addColorStop(0, 'rgba(255, 248, 224, 0.24)');
    shade.addColorStop(0.46, 'rgba(14, 20, 38, 0.05)');
    shade.addColorStop(0.74, 'rgba(5, 9, 22, 0.72)');
    shade.addColorStop(1, 'rgba(2, 4, 12, 0.92)');
    ctx.fillStyle = shade;
    ctx.fillRect(-body.radius - 2, -body.radius - 2, body.radius * 2 + 4, body.radius * 2 + 4);

    // Nightside emissive magma / bioluminescent reef glow peeking cleanly through dark hemisphere!
    if (tex.glow) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.72;
      ctx.drawImage(tex.glow, -tex.size * 0.5, -tex.size * 0.5);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }

    // Crisp sunlit Fresnel atmospheric limb arc
    ctx.strokeStyle = atmo;
    ctx.shadowColor = atmo;
    ctx.shadowBlur = 10;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.arc(0, 0, body.radius - 1.5, lightAng - 1.25, lightAng + 1.25);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    ctx.restore();

    if (body.hasRings) drawPlanetaryRingHalf(ctx, body, true, lightAng);
  }

  // Engraved brass scan lock progress ring with degree ticks
  if (body.scanProgress > 0 && !body.scanned) {
    const pr = body.radius + 20;
    ctx.strokeStyle = 'rgba(255, 226, 154, 0.24)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, pr, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = PALETTE.amberBright;
    ctx.shadowColor = PALETTE.amber;
    ctx.shadowBlur = 12;
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.arc(0, 0, pr, -Math.PI * 0.5, -Math.PI * 0.5 + body.scanProgress * Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Floating telemetry lock readout pill beside arc
    const pct = Math.round(body.scanProgress * 100);
    ctx.fillStyle = 'rgba(8, 15, 30, 0.92)';
    ctx.strokeStyle = PALETTE.amberBright;
    ctx.lineWidth = 1.2;
    ctx.fillRect(pr * 0.52, -pr * 0.95 - 10, 114, 21);
    ctx.strokeRect(pr * 0.52, -pr * 0.95 - 10, 114, 21);
    ctx.fillStyle = PALETTE.amberBright;
    ctx.font = '700 10.5px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`SCAN LOCK ${pct}%`, pr * 0.52 + 8, -pr * 0.95 + 4);
  }

  // Bold high-contrast world callout tag
  const labelY = body.hasRings ? body.radius + 42 : body.radius + 24;
  ctx.textAlign = 'center';
  ctx.font = '800 13px ui-monospace, Menlo, monospace';
  ctx.fillStyle = 'rgba(4, 8, 18, 0.72)';
  ctx.fillText(body.name.toUpperCase(), 1, labelY + 1);
  ctx.fillStyle = body.scanned ? '#a7ffcf' : '#f4f8ff';
  ctx.fillText(body.name.toUpperCase(), 0, labelY);

  ctx.font = '700 10px ui-monospace, Menlo, monospace';
  let sub = body.scanned ? 'CHARTED' : 'UNCHARTED';
  if (body.kind === 'station') sub = 'WAYSTATION · REFUEL & BAY';
  else if (body.kind === 'gate') {
    sub = sector.gateKeys >= sector.gateKeysRequired
      ? 'GATE ACTIVE · [E] JUMP'
      : `LOCKED · ${sector.gateKeys}/${sector.gateKeysRequired} KEYS`;
  } else if (body.scanned && body.landable) {
    sub = `SAMPLES ${body.surfaceSamplesFound}/${body.surfaceSamplesTotal} · [E] ROVER`;
  } else if (body.canSkimFuel) {
    sub = body.scanned ? 'CHARTED · D2 FUEL SKIM' : 'D2 GAS · SKIM READY';
  }
  ctx.fillStyle = body.scanned ? '#4ee69a' : '#ffd074';
  ctx.fillText(sub, 0, labelY + 14);
  ctx.restore();
}

function drawWaystation(ctx, body, elapsed) {
  ctx.save();
  ctx.rotate(elapsed * 0.22);
  ctx.strokeStyle = '#dce8f6';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, body.radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#f5b94c';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, body.radius - 6, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((i / 4) * Math.PI * 2);
    ctx.strokeStyle = '#7ea1c6';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(body.radius * 1.5, 0);
    ctx.stroke();
    ctx.fillStyle = '#1f5b82';
    ctx.strokeStyle = '#5cf2eb';
    ctx.lineWidth = 1.1;
    ctx.fillRect(body.radius * 1.05, -8, 18, 16);
    ctx.strokeRect(body.radius * 1.05, -8, 18, 16);
    ctx.restore();
  }
  ctx.fillStyle = '#0e2238';
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4ee69a';
  ctx.shadowColor = '#4ee69a';
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.arc(0, 0, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawDerelictHulk(ctx, body, elapsed) {
  ctx.save();
  ctx.rotate(-0.36 + Math.sin(elapsed * 0.32) * 0.08);
  ctx.fillStyle = '#3f3542';
  ctx.strokeStyle = '#d4aa8c';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-30, -11);
  ctx.lineTo(15, -15);
  ctx.lineTo(28, -3);
  ctx.lineTo(19, 13);
  ctx.lineTo(-24, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#26202c';
  ctx.fillRect(30, 5, 14, 10);
  const blink = Math.sin(elapsed * 5) > 0.2 ? 1 : 0.2;
  ctx.fillStyle = `rgba(224,158,255,${blink})`;
  ctx.shadowColor = '#d89eff';
  ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.arc(-8, -2, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawRelaySpire(ctx, body, elapsed) {
  ctx.save();
  ctx.rotate(elapsed * 0.35);
  ctx.strokeStyle = '#f5b94c';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.arc(0, 0, 23, -1.15, 1.15);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-20, 0);
  ctx.lineTo(28, 0);
  ctx.stroke();
  ctx.fillStyle = '#5cf2eb';
  ctx.shadowColor = '#4ce8e0';
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.arc(28, 0, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSingularity(ctx, body, elapsed) {
  const r = body.radius;
  ctx.save();

  // Wide purple-magenta-gold relativistic nebula halo
  const halo = ctx.createRadialGradient(0, 0, r * 0.45, 0, 0, r * 2.7);
  halo.addColorStop(0, '#000000');
  halo.addColorStop(0.28, 'rgba(255, 224, 146, 0.92)');
  halo.addColorStop(0.45, 'rgba(218, 108, 196, 0.56)');
  halo.addColorStop(0.68, 'rgba(116, 68, 224, 0.25)');
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, r * 2.7, 0, Math.PI * 2);
  ctx.fill();

  // Back half of swirling tilted accretion disk (Doppler brighter on left)
  ctx.save();
  ctx.rotate(-0.28);
  ctx.scale(1, 0.29);
  for (let i = 0; i < 4; i++) {
    const dr = r * (1.2 + i * 0.28);
    ctx.strokeStyle = i === 0 ? '#fff2c4' : i === 1 ? '#ffc56b' : i === 2 ? '#e07cd8' : '#6be8ff';
    ctx.lineWidth = 7 - i * 1.3;
    ctx.globalAlpha = 0.85 - i * 0.12;
    ctx.beginPath();
    ctx.arc(0, 0, dr, Math.PI, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Upper & lower gravitational-lensed Einstein photon arches bent around the shadow!
  ctx.save();
  ctx.rotate(-0.28);
  for (const flip of [-1, 1]) {
    ctx.save();
    ctx.scale(1, flip);
    const ag = ctx.createLinearGradient(-r, 0, r, 0);
    ag.addColorStop(0, 'rgba(255, 245, 206, 0.95)');
    ag.addColorStop(0.55, 'rgba(245, 178, 92, 0.72)');
    ag.addColorStop(1, 'rgba(196, 118, 255, 0.45)');
    ctx.strokeStyle = ag;
    ctx.lineWidth = flip === -1 ? 8 : 5;
    ctx.shadowColor = '#ffd078';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.08, r * 0.84, r * 0.76, 0, Math.PI + 0.18, Math.PI * 2 - 0.18);
    ctx.stroke();
    ctx.restore();
  }
  ctx.shadowBlur = 0;
  ctx.restore();

  // Pitch-black event horizon with razor-sharp golden photon ring
  ctx.fillStyle = '#020107';
  ctx.strokeStyle = '#fff0c2';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Front half of Doppler-brightened accretion disk crossing before the horizon!
  ctx.save();
  ctx.rotate(-0.28);
  ctx.scale(1, 0.29);
  const dg = ctx.createLinearGradient(-r * 2.1, 0, r * 2.1, 0);
  dg.addColorStop(0, '#fff7dc');
  dg.addColorStop(0.42, '#ffc966');
  dg.addColorStop(0.75, '#e87ad0');
  dg.addColorStop(1, '#798dff');
  for (let i = 0; i < 4; i++) {
    const dr = r * (1.16 + i * 0.29);
    ctx.strokeStyle = dg;
    ctx.lineWidth = 8.5 - i * 1.6;
    ctx.globalAlpha = 0.94 - i * 0.14;
    ctx.beginPath();
    ctx.arc(0, 0, dr, 0, Math.PI);
    ctx.stroke();
  }
  ctx.restore();

  // Orbiting ionized plasma embers dragged into the well
  ctx.globalAlpha = 1;
  for (let i = 0; i < 18; i++) {
    const a = elapsed * (0.85 + (i % 3) * 0.35) + (i / 18) * Math.PI * 2;
    const rx = Math.cos(a) * r * (1.12 + (i % 4) * 0.28);
    const ry = Math.sin(a) * r * (0.34 + (i % 4) * 0.1);
    ctx.fillStyle = i % 3 === 0 ? '#fff1bf' : i % 3 === 1 ? '#7cf7ff' : '#f0a6ff';
    ctx.beginPath();
    ctx.arc(rx, ry, 1.8 + (i % 2) * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawJumpGate(ctx, body, unlocked, elapsed) {
  ctx.save();
  const r = body.radius;
  if (unlocked) {
    const vortex = ctx.createRadialGradient(0, 0, 4, 0, 0, r * 1.18);
    vortex.addColorStop(0, 'rgba(226, 255, 254, 0.95)');
    vortex.addColorStop(0.45, 'rgba(76, 232, 224, 0.52)');
    vortex.addColorStop(0.78, 'rgba(130, 148, 255, 0.2)');
    vortex.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = vortex;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.18, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.rotate(elapsed * (unlocked ? 0.9 : 0.2));
  ctx.strokeStyle = unlocked ? '#62f7f0' : '#8da3c4';
  ctx.lineWidth = 6.5;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(0, 0, r, a, a + 1.05);
    ctx.stroke();
    // Illuminated brass chevron pylon
    ctx.fillStyle = unlocked ? '#ffe29a' : '#657896';
    ctx.beginPath();
    ctx.arc(Math.cos(a - 0.22) * (r + 5), Math.sin(a - 0.22) * (r + 5), 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.rotate(-elapsed * (unlocked ? 1.8 : 0.35));
  ctx.strokeStyle = unlocked ? '#f5b94c' : '#586985';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawSolarFlareWave(ctx, star, radius, elapsed) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 132, 42, 0.34)';
  ctx.lineWidth = 42;
  ctx.beginPath();
  ctx.arc(star.x, star.y, radius - 14, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 178, 68, 0.85)';
  ctx.lineWidth = 12;
  ctx.shadowColor = '#ff7d26';
  ctx.shadowBlur = 28;
  ctx.beginPath();
  ctx.arc(star.x, star.y, radius + Math.sin(elapsed * 8) * 2, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 248, 212, 0.96)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(star.x, star.y, radius + 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawScannerEffects(ctx, scanner, ship, elapsed) {
  for (const p of scanner.pulses) {
    ctx.save();
    ctx.strokeStyle = `rgba(76, 232, 224, ${p.alpha * 0.88})`;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.stroke();
    if (p.radius > 26) {
      ctx.strokeStyle = `rgba(176, 255, 250, ${p.alpha * 0.36})`;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius - 16, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  for (const e of scanner.echoes) {
    const a = clamp(e.life / e.maxLife, 0, 1);
    ctx.save();
    ctx.strokeStyle = e.color;
    ctx.globalAlpha = a * 0.92;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
    ctx.stroke();

    const back = Math.atan2(ship.y - e.y, ship.x - e.x);
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.radius + 14, back - 0.58, back + 0.58);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.globalAlpha = a * 0.55;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.radius + 25, back - 0.42, back + 0.42);
    ctx.stroke();

    ctx.globalAlpha = a;
    ctx.fillStyle = e.color;
    ctx.font = '700 9.5px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`ECHO · ${Math.round(e.dist)} km`, e.x + Math.cos(back) * (e.radius + 36), e.y + Math.sin(back) * (e.radius + 36));
    ctx.restore();
  }

  if (scanner.activeBeamTarget) {
    const t = scanner.activeBeamTarget;
    const dx = t.x - ship.x;
    const dy = t.y - ship.y;
    const dist = Math.max(1, Math.hypot(dx, dy));
    const px = -dy / dist;
    const py = dx / dist;
    const spread = t.radius * 0.66;

    ctx.save();
    const bg = ctx.createLinearGradient(ship.x, ship.y, t.x, t.y);
    bg.addColorStop(0, 'rgba(76, 232, 224, 0.62)');
    bg.addColorStop(0.65, 'rgba(92, 240, 212, 0.24)');
    bg.addColorStop(1, 'rgba(245, 198, 108, 0.14)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(ship.x, ship.y);
    ctx.lineTo(t.x + px * spread, t.y + py * spread);
    ctx.lineTo(t.x - px * spread, t.y - py * spread);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(180, 255, 250, 0.88)';
    ctx.lineWidth = 1.8;
    for (let k = 0; k < 5; k++) {
      const f = (elapsed * 1.35 + k * 0.2) % 1;
      const bx = ship.x + dx * f;
      const by = ship.y + dy * f;
      const w = spread * f;
      ctx.beginPath();
      ctx.moveTo(bx - px * w, by - py * w);
      ctx.lineTo(bx + px * w, by + py * w);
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
  ctx.strokeStyle = 'rgba(245, 185, 76, 0.28)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([7, 11]);
  ctx.beginPath();
  ctx.moveTo(state.ship.x, state.ship.y);
  ctx.lineTo(target.x, target.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function drawPredictedTrajectory(ctx, ship, sector) {
  const pred = predictTrajectory(ship, sector, 38, 0.085);
  if (pred.points.length < 4) return;
  const col =
    pred.status === 'impact'
      ? 'rgba(255,107,107,0.72)'
      : pred.status === 'scoop'
        ? 'rgba(255,212,110,0.76)'
        : pred.status === 'slingshot'
          ? 'rgba(78,230,154,0.78)'
          : 'rgba(116,244,238,0.45)';

  ctx.save();
  for (let i = 0; i < pred.points.length; i += 2) {
    const pt = pred.points[i];
    const alpha = 1 - i / pred.points.length;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, i === pred.points.length - 1 ? 3.5 : 2.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (pred.tag) {
    const tip = pred.points[Math.min(pred.points.length - 1, 22)];
    ctx.fillStyle = col;
    ctx.font = '700 9.5px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(pred.tag, tip.x, tip.y - 10);
  }
  ctx.restore();
}

function drawShipAndTrail(ctx, ship, state, elapsed) {
  // Smooth iridescent orbital drift ribbon
  if (ship.trail.length > 2) {
    ctx.save();
    for (let i = 1; i < ship.trail.length; i++) {
      const a = ship.trail[i - 1];
      const b = ship.trail[i];
      const f = i / ship.trail.length;
      ctx.strokeStyle = b.boost
        ? `rgba(255, 214, 122, ${b.alpha * f * 0.85})`
        : `rgba(76, 232, 224, ${b.alpha * f * 0.72})`;
      ctx.lineWidth = 1.4 + f * 5.2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  for (const p of ship.particles) {
    const a = clamp(p.life / p.maxLife, 0, 1);
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  if (ship.scoopingSource) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 220, 120, 0.82)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, 32 + Math.sin(elapsed * 14) * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Hero silhouette: MSV Calyx-3 porcelain-and-brass twin-prong survey cutter
  ctx.save();
  ctx.translate(ship.x, ship.y);
  ctx.rotate(ship.angle);
  ctx.scale(1.36, 1.36);

  // Forward volumetric spotlight cone
  const spot = ctx.createLinearGradient(14, 0, 128, 0);
  spot.addColorStop(0, 'rgba(170, 255, 248, 0.2)');
  spot.addColorStop(1, 'rgba(170, 255, 248, 0)');
  ctx.fillStyle = spot;
  ctx.beginPath();
  ctx.moveTo(14, -4);
  ctx.lineTo(128, -28);
  ctx.lineTo(128, 28);
  ctx.lineTo(14, 4);
  ctx.closePath();
  ctx.fill();

  // Layered main plasma plumes with luminous shock diamonds
  if (ship.thrusting) {
    const len = (ship.boosting ? 34 : 22) + Math.sin(elapsed * 42) * 4;
    const outer = ship.boosting ? '#ffbe55' : '#4ce8e0';
    for (const ny of [-6.5, 6.5]) {
      ctx.fillStyle = outer;
      ctx.shadowColor = outer;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.moveTo(-14, ny - 3.6);
      ctx.lineTo(-14 - len, ny);
      ctx.lineTo(-14, ny + 3.6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-14, ny - 1.6);
      ctx.lineTo(-14 - len * 0.55, ny);
      ctx.lineTo(-14, ny + 1.6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.shadowBlur = 0;
  }

  // Swept porcelain-ivory delta wings + twin forward sensor prongs
  const hullGrad = ctx.createLinearGradient(0, -18, 0, 18);
  hullGrad.addColorStop(0, '#eef5ff');
  hullGrad.addColorStop(0.5, '#cddcf0');
  hullGrad.addColorStop(1, '#93aecb');
  ctx.fillStyle = hullGrad;
  ctx.strokeStyle = '#253c59';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(21, -3.5);
  ctx.lineTo(11, -6.5);
  ctx.lineTo(-9, -19);
  ctx.lineTo(-16, -15);
  ctx.lineTo(-11, -8);
  ctx.lineTo(-16, -4);
  ctx.lineTo(-16, 4);
  ctx.lineTo(-11, 8);
  ctx.lineTo(-16, 15);
  ctx.lineTo(-9, 19);
  ctx.lineTo(11, 6.5);
  ctx.lineTo(21, 3.5);
  ctx.lineTo(15, 1.8);
  ctx.lineTo(15, -1.8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Burnished brass cartographic stripes & engine nacelles
  ctx.fillStyle = '#f5b94c';
  ctx.fillRect(-12, -16, 6, 3.2);
  ctx.fillRect(-12, 12.8, 6, 3.2);
  ctx.fillRect(-9, -3.8, 12, 7.6);
  ctx.fillStyle = '#334863';
  ctx.fillRect(-16, -9, 5, 4.8);
  ctx.fillRect(-16, 4.2, 5, 4.8);

  // Illuminated cyan spectrometer lens cradled between forward prongs + canopy dome
  ctx.fillStyle = '#8efcf6';
  ctx.shadowColor = '#4ce8e0';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.arc(17.5, 0, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(5, 0, 5.5, 3.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Rotating dorsal brass/cyan astrolabe dish
  ctx.save();
  ctx.translate(-3.5, 0);
  ctx.rotate(ship.dishAngle);
  ctx.strokeStyle = state.upgrades.spectrometer > 0 ? '#ffe29a' : '#8efcf6';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 4.6 + state.upgrades.spectrometer * 0.7, -0.95, 0.95);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawPerimeterBearings(ctx, state, elapsed) {
  const { ship, sector, waypointBodyId } = state;
  const ringR = 72;
  for (const b of sector.bodies) {
    if (!b.revealed) continue;
    const dx = b.x - ship.x;
    const dy = b.y - ship.y;
    if (Math.hypot(dx, dy) < 300) continue;
    const isWp = b.id === waypointBodyId;
    if (!isWp && b.scanned && b.kind !== 'station' && b.kind !== 'gate') continue;
    const ang = Math.atan2(dy, dx);
    ctx.save();
    ctx.translate(ship.x + Math.cos(ang) * ringR, ship.y + Math.sin(ang) * ringR);
    ctx.rotate(ang);
    ctx.fillStyle = isWp ? '#ffe29a' : b.kind === 'station' ? '#4ee69a' : b.kind === 'singularity' ? '#cf9bff' : 'rgba(76,232,224,0.75)';
    const s = isWp ? 7 + Math.sin(elapsed * 5) * 1.2 : 4.4;
    ctx.beginPath();
    ctx.moveTo(s, 0);
    ctx.lineTo(-s * 0.65, -s * 0.55);
    ctx.lineTo(-s * 0.65, s * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawFloaters(ctx, floaters) {
  ctx.save();
  ctx.font = '800 11.5px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  for (const f of floaters) {
    ctx.globalAlpha = clamp(f.life / f.maxLife, 0, 1);
    ctx.fillStyle = 'rgba(4, 8, 18, 0.78)';
    ctx.fillText(f.text, f.x + 1, f.y + 1);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.restore();
}
