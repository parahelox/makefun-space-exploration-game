// Brass-bezel Celestial Astrolabe / Tactical Star Chart renderer with real miniature planets & multi-hop routes.

import { SIMULATION, UPGRADE_CATALOG } from './config.js';
import { createRng } from './prng.js';
import { estimateFuelRange, estimateRouteFuelCost, estimateSafeReturnRange } from './upgrades.js';

export function renderOrreryChart(canvas, state, textureCache, backdropCache) {
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const tw = Math.max(320, Math.round(rect.width * dpr));
  const th = Math.max(280, Math.round(rect.height * dpr));
  if (canvas.width !== tw || canvas.height !== th) {
    canvas.width = tw;
    canvas.height = th;
  }

  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(dpr, dpr);
  const w = rect.width;
  const h = rect.height;
  const cx = w * 0.5;
  const cy = h * 0.5;
  const radiusPx = Math.min(w, h) * 0.43;
  const scale = radiusPx / SIMULATION.sectorRadius;

  // 1. Painterly nebula backdrop dimmed slightly beneath the brass chart
  if (backdropCache) {
    ctx.drawImage(backdropCache.getBackdrop(state.sectorIndex), 0, 0, w, h);
    ctx.fillStyle = 'rgba(5, 10, 22, 0.46)';
    ctx.fillRect(0, 0, w, h);
  } else {
    ctx.fillStyle = '#060c1a';
    ctx.fillRect(0, 0, w, h);
  }

  // 2. Engraved circular brass astrolabe bezel with degree ticks
  ctx.strokeStyle = 'rgba(245, 198, 114, 0.52)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, radiusPx + 10, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(245, 198, 114, 0.24)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, radiusPx + 4, 0, Math.PI * 2);
  ctx.stroke();

  for (let deg = 0; deg < 360; deg += 15) {
    const a = (deg * Math.PI) / 180;
    const major = deg % 45 === 0;
    const r0 = radiusPx + (major ? 1 : 4);
    const r1 = radiusPx + 10;
    ctx.strokeStyle = major ? 'rgba(255, 226, 154, 0.72)' : 'rgba(245, 185, 76, 0.32)';
    ctx.lineWidth = major ? 1.5 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
    if (deg % 90 === 0) {
      ctx.fillStyle = 'rgba(255, 226, 154, 0.75)';
      ctx.font = '700 9px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${String(deg).padStart(3, '0')}°`, cx + Math.cos(a - Math.PI * 0.5) * (radiusPx + 22), cy + Math.sin(a - Math.PI * 0.5) * (radiusPx + 22) + 3);
    }
  }

  // 3. Concentric Frontier Zone rings & stippled procedural asteroid belt
  const zones = [
    { r: 1050, name: 'INNER CORE', col: 'rgba(78,230,154,0.2)', ang: -2.28 },
    { r: 2050, name: 'AMBER BELT', col: 'rgba(245,185,76,0.18)', ang: 2.38 },
    { r: 2750, name: 'NEBULA DRIFT', col: 'rgba(182,138,255,0.17)', ang: -2.02 },
    { r: 3500, name: 'OUTER RIM', col: 'rgba(76,232,224,0.2)', ang: -1.57 },
  ];
  for (const z of zones) {
    const zr = z.r * scale;
    ctx.strokeStyle = z.col;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy, zr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(186, 208, 236, 0.65)';
    ctx.font = '700 8.5px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(z.name, cx + Math.cos(z.ang) * (zr - 10), cy + Math.sin(z.ang) * (zr - 10));
  }

  const rng = createRng(state.sector.seed + 55);
  ctx.fillStyle = 'rgba(245, 206, 146, 0.28)';
  for (let i = 0; i < 190; i++) {
    const a = rng() * Math.PI * 2;
    const rr = (1580 + rng() * 440) * scale;
    ctx.fillRect(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 1.4, 1.4);
  }

  // Crosshair meridians
  ctx.strokeStyle = 'rgba(245, 198, 114, 0.1)';
  ctx.beginPath();
  ctx.moveTo(cx - radiusPx, cy);
  ctx.lineTo(cx + radiusPx, cy);
  ctx.moveTo(cx, cy - radiusPx);
  ctx.lineTo(cx, cy + radiusPx);
  ctx.stroke();

  // 4. Dual Fuel Range Envelopes (amber ONE-WAY MAX + emerald SAFE RETURN)
  const sx = cx + state.ship.x * scale;
  const sy = cy + state.ship.y * scale;
  const maxR = estimateFuelRange(state.ship, state.specs) * scale;
  const safeR = estimateSafeReturnRange(state.ship, state.specs) * scale;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radiusPx + 4, 0, Math.PI * 2);
  ctx.clip();

  ctx.fillStyle = 'rgba(245, 185, 76, 0.08)';
  ctx.strokeStyle = 'rgba(245, 185, 76, 0.78)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.arc(sx, sy, maxR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = 'rgba(78, 230, 154, 0.07)';
  ctx.strokeStyle = 'rgba(78, 230, 154, 0.72)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.arc(sx, sy, safeR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  ctx.font = '700 9px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffe29a';
  ctx.fillText(`ONE-WAY MAX (${Math.round(state.ship.fuel)} FUEL)`, clampLabel(sx + 58, cx + 28, w - 150), Math.max(20, sy - maxR + 12));
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7dffbe';
  ctx.fillText('SAFE RETURN', clampLabel(sx + 38, 70, w - 70), Math.min(h - 14, sy + safeR + 13));

  // 5. Violet triangulation rays converging on outer singularity
  const sing = state.sector.bodies.find((b) => b.kind === 'singularity');
  if (sing && state.sector.triangulationOrigins.length > 0) {
    ctx.strokeStyle = 'rgba(198, 148, 255, 0.75)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);
    for (const o of state.sector.triangulationOrigins) {
      ctx.beginPath();
      ctx.moveTo(cx + o.x * scale, cy + o.y * scale);
      ctx.lineTo(cx + sing.x * scale, cy + sing.y * scale);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  // 6. Multi-hop planned curved slingshot route chain (draw curves behind planets, pills cleanly on top)
  const chainIds = state.routeChain?.length ? state.routeChain : (state.waypointBodyId ? [state.waypointBodyId] : []);
  let prevPos = { x: state.ship.x, y: state.ship.y };
  let simFuel = state.ship.fuel;
  const legPills = [];

  chainIds.forEach((id, idx) => {
    const leg = state.sector.bodies.find((b) => b.id === id && b.revealed);
    if (!leg) return;
    const x0 = cx + prevPos.x * scale;
    const y0 = cy + prevPos.y * scale;
    const x1 = cx + leg.x * scale;
    const y1 = cy + leg.y * scale;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const bend = idx === 0 ? 0.42 : idx === 1 ? -0.24 : 0.24;
    const ctrlX = (x0 + x1) * 0.5 - dy * bend;
    const ctrlY = (y0 + y1) * 0.5 + dx * bend;
    const midX = 0.25 * x0 + 0.5 * ctrlX + 0.25 * x1;
    const midY = 0.25 * y0 + 0.5 * ctrlY + 0.25 * y1 + (idx === 0 ? 18 : idx === 2 ? -8 : 0);

    const cost = estimateRouteFuelCost(prevPos, leg, state.specs);
    simFuel = Math.max(0, simFuel - cost);
    const skimBonus = leg.canSkimFuel ? 45 : leg.kind === 'station' ? 60 : 0;
    const ok = simFuel > 0;

    ctx.strokeStyle = ok ? (idx === 0 ? '#5cf7f0' : '#ffe29a') : '#ff6b6b';
    ctx.lineWidth = idx === 0 ? 2.6 : 2.1;
    ctx.setLineDash([7, 4]);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(ctrlX, ctrlY, x1, y1);
    ctx.stroke();
    ctx.setLineDash([]);

    const pill = skimBonus > 0 ? `LEG ${idx + 1}: -${cost} (+${skimBonus} SKIM)` : `LEG ${idx + 1}: -${cost} FUEL`;
    legPills.push({ midX, midY, pill, ok });

    simFuel = Math.min(state.specs.maxFuel, simFuel + skimBonus);
    prevPos = { x: leg.x, y: leg.y };
  });

  // 7. Blazing central star
  const sg = ctx.createRadialGradient(cx, cy, 3, cx, cy, 24);
  sg.addColorStop(0, state.sector.star.core);
  sg.addColorStop(0.45, state.sector.star.color);
  sg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.arc(cx, cy, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffe6a8';
  ctx.font = '800 9.5px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(state.sector.star.name.toUpperCase(), cx, cy + 25);

  // 8. Timed SOS distress probe marker on chart
  const sos = state.sector.distress;
  if (sos && !sos.rescued && !sos.expired) {
    const dx = cx + sos.x * scale;
    const dy = cy + sos.y * scale;
    ctx.strokeStyle = '#ff8b5e';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(dx, dy, 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ff8b5e';
    ctx.beginPath();
    ctx.arc(dx, dy, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '800 8.5px ui-monospace, Menlo, monospace';
    ctx.fillText('SOS PROBE', dx, dy - 12);
  }

  // 9. Clickable real textured miniature planets!
  state._chartHits = [];
  for (const b of state.sector.bodies) {
    if (!b.revealed) continue;
    const bx = cx + b.x * scale;
    const by = cy + b.y * scale;
    const rd = b.kind === 'gas' ? 15 : b.kind === 'singularity' ? 13 : b.kind === 'ocean' || b.kind === 'crystal' ? 10 : 8.5;
    state._chartHits.push({ bodyId: b.id, x: bx, y: by, r: rd + 12 });

    if (b.hasRings) {
      ctx.strokeStyle = 'rgba(248, 206, 134, 0.8)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(bx, by, rd * 1.9, rd * 0.52, -0.32, Math.PI, Math.PI * 2);
      ctx.stroke();
    }

    if (textureCache && ['gas', 'ocean', 'volcanic', 'crystal', 'ice'].includes(b.kind)) {
      const tex = textureCache.getTexture(b);
      ctx.drawImage(tex.albedo, bx - rd, by - rd, rd * 2, rd * 2);
    } else if (b.kind === 'singularity') {
      const hg = ctx.createRadialGradient(bx, by, 3, bx, by, rd * 1.6);
      hg.addColorStop(0, '#000');
      hg.addColorStop(0.55, '#ffc966');
      hg.addColorStop(0.85, '#b78cff');
      hg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(bx, by, rd * 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#030109';
      ctx.beginPath();
      ctx.arc(bx, by, rd * 0.55, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = b.kind === 'station' ? '#4ee69a' : b.kind === 'gate' ? '#4ce8e0' : '#f5b94c';
      ctx.beginPath();
      ctx.arc(bx, by, rd * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }

    if (b.hasRings) {
      ctx.strokeStyle = 'rgba(248, 206, 134, 0.88)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(bx, by, rd * 1.9, rd * 0.52, -0.32, 0, Math.PI);
      ctx.stroke();
    }

    const inChain = chainIds.includes(b.id);
    if (b.id === state.waypointBodyId || inChain) {
      ctx.strokeStyle = '#ffe29a';
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.arc(bx, by, rd + 5.5, 0, Math.PI * 2);
      ctx.stroke();
    } else if (b.scanned) {
      ctx.strokeStyle = '#4ee69a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(bx, by, rd + 3.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Smart collision-free label positioning
    ctx.fillStyle = inChain ? '#ffe6a3' : '#edf4ff';
    ctx.font = '800 9.5px ui-monospace, Menlo, monospace';
    let lx = bx;
    let ly = by + rd + 15;
    let align = 'center';
    if (b.id === 'oakhaven') {
      lx = bx - rd - 8;
      ly = by + 3;
      align = 'right';
    } else if (b.id === 'thalassa') {
      ly = by - rd - 9;
    } else if (b.id === 'saffron') {
      lx = bx + rd + 16;
      ly = by + 4;
      align = 'left';
    } else if (b.id === 'pell') {
      lx = bx - rd - 7;
      ly = by + 16;
      align = 'right';
    }
    ctx.textAlign = align;
    ctx.fillText(b.name.toUpperCase(), lx, ly);
  }

  // 10. Foreground route leg pills (guaranteed readable above planets)
  ctx.font = '800 9.2px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  for (const lp of legPills) {
    const pw = ctx.measureText(lp.pill).width + 12;
    ctx.fillStyle = 'rgba(6, 12, 26, 0.95)';
    ctx.strokeStyle = lp.ok ? '#5cf7f0' : '#ff6b6b';
    ctx.lineWidth = 1.2;
    ctx.fillRect(lp.midX - pw * 0.5, lp.midY - 9, pw, 18);
    ctx.strokeRect(lp.midX - pw * 0.5, lp.midY - 9, pw, 18);
    ctx.fillStyle = lp.ok ? '#befffb' : '#ffb0b0';
    ctx.fillText(lp.pill, lp.midX, lp.midY + 3);
  }

  // 11. Hero ship position triangle
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(state.ship.angle);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#4ce8e0';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(10, 0);
  ctx.lineTo(-6.5, -5.8);
  ctx.lineTo(-6.5, 5.8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

export function renderOrrerySidebar(container, state, callbacks) {
  const wp = state.sector.bodies.find((b) => b.id === state.waypointBodyId && b.revealed) ?? state.sector.bodies[0];
  if (!wp) return;

  const dist = Math.round(Math.hypot(wp.x - state.ship.x, wp.y - state.ship.y));
  const estFuel = estimateRouteFuelCost(state.ship, wp, state.specs);
  const canReach = state.ship.fuel >= estFuel;

  const contractsHtml = (state.contracts || [])
    .map((c) => {
      const p = c.progress(state);
      return `<div class="contract-row ${c.done ? 'done' : ''}"><span>${c.done ? '✓' : '▸'} ${c.label}</span><strong>${p.cur}/${p.target}</strong></div>`;
    })
    .join('');

  const upHtml = UPGRADE_CATALOG.map((u) => {
    const lvl = state.upgrades[u.id] || 0;
    return `<div class="mini-up-row"><span>${u.shortName}</span><span class="pips">${'●'.repeat(lvl)}${'○'.repeat(u.maxLevel - lvl)}</span></div>`;
  }).join('');

  container.innerHTML = `
    <div class="chart-card-head">
      <span class="chart-zone">${wp.zone} · ${wp.hazard}</span>
      <h3>${wp.name}</h3>
      <p class="chart-sub">${wp.subtitle}</p>
    </div>
    <div class="chart-metrics">
      <div><span>DISTANCE</span><strong>${dist} km</strong></div>
      <div><span>EST. FUEL</span><strong class="${canReach ? 'tag-ok' : 'tag-warn'}">${estFuel} / ${Math.round(state.ship.fuel)}</strong></div>
      <div><span>ORBITAL SCAN</span><strong>${wp.scanned ? 'COMPLETE' : 'PENDING'}</strong></div>
      <div><span>SURFACE ROVER</span><strong>${wp.landable ? `${wp.surfaceSamplesFound}/${wp.surfaceSamplesTotal}` : 'ORBITAL'}</strong></div>
    </div>
    <div class="chart-section-label">ROUTE LIST (SHIFT+CLICK TO CHAIN)</div>
    <div class="chart-body-list">
      ${state.sector.bodies
        .filter((b) => b.revealed)
        .map(
          (b) => `<button class="chart-body-btn ${b.id === wp.id ? 'active' : ''}" data-body-id="${b.id}"><span>${b.name}</span><span class="${b.scanned ? 'tag-ok' : 'tag-warn'}">${b.kind === 'gate' ? `${state.sector.gateKeys}/${state.sector.gateKeysRequired}` : b.scanned ? '✓' : '○'}</span></button>`,
        )
        .join('')}
    </div>
    <div class="chart-section-label">EXPEDITION CONTRACTS</div>
    <div class="contract-list">${contractsHtml}</div>
    <div class="chart-section-label">SUBSYSTEMS [U TO FABRICATE]</div>
    <div class="mini-up-list">${upHtml}</div>
  `;

  container.querySelectorAll('.chart-body-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      callbacks.onSelectWaypoint?.(btn.dataset.bodyId, e.shiftKey);
    });
  });
}

function clampLabel(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
