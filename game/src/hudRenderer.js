// Diegetic cockpit HUD sync, live corner tactical radar, signal oscilloscope, and interactive Star Chart renderer.

import { PALETTE, SIMULATION, UPGRADE_CATALOG } from './config.js';
import { clamp } from './prng.js';
import { estimateFuelRange, estimateRouteFuelCost, getUpgradeCost } from './upgrades.js';

export class HudRenderer {
  constructor(doc) {
    this.doc = doc;
    this.el = {
      hudRoot: doc.getElementById('hud'),
      titleOverlay: doc.getElementById('title-overlay'),
      chartOverlay: doc.getElementById('chart-overlay'),
      upgradeOverlay: doc.getElementById('upgrade-overlay'),
      endOverlay: doc.getElementById('end-overlay'),
      endTitle: doc.getElementById('end-title'),
      endSubtitle: doc.getElementById('end-subtitle'),
      endStats: doc.getElementById('end-stats'),
      sectorCode: doc.getElementById('sector-code'),
      sectorName: doc.getElementById('sector-name'),
      chartedCount: doc.getElementById('charted-count'),
      gateKeysBadge: doc.getElementById('gate-keys-badge'),
      waypointLabel: doc.getElementById('waypoint-label'),
      fuelFill: doc.getElementById('fuel-fill'),
      fuelValue: doc.getElementById('fuel-value'),
      fuelLabel: doc.getElementById('fuel-label'),
      hullFill: doc.getElementById('hull-fill'),
      hullValue: doc.getElementById('hull-value'),
      hullLabel: doc.getElementById('hull-label'),
      heatFill: doc.getElementById('heat-fill'),
      heatValue: doc.getElementById('heat-value'),
      dataValue: doc.getElementById('data-value'),
      oreValue: doc.getElementById('ore-value'),
      cycleClock: doc.getElementById('cycle-clock'),
      cycleBadge: doc.getElementById('cycle-badge'),
      shelterBadge: doc.getElementById('shelter-badge'),
      contextPrompt: doc.getElementById('context-prompt'),
      logList: doc.getElementById('log-list'),
      logCount: doc.getElementById('log-count'),
      scannerReadout: doc.getElementById('scanner-readout'),
      toastCard: doc.getElementById('discovery-toast'),
      toastCategory: doc.getElementById('toast-category'),
      toastTitle: doc.getElementById('toast-title'),
      toastEffect: doc.getElementById('toast-effect'),
      toastSummary: doc.getElementById('toast-summary'),
      radarCanvas: doc.getElementById('radar-canvas'),
      oscCanvas: doc.getElementById('osc-canvas'),
      chartCanvas: doc.getElementById('chart-canvas'),
      chartSidebar: doc.getElementById('chart-sidebar'),
      upgradeGrid: doc.getElementById('upgrade-grid'),
      upgradeResources: doc.getElementById('upgrade-resources'),
      surfaceBar: doc.getElementById('surface-bar'),
      surfacePlanetName: doc.getElementById('surface-planet-name'),
      surfaceStatus: doc.getElementById('surface-status'),
      srStatus: doc.getElementById('screen-reader-status'),
      muteBtn: doc.getElementById('btn-mute'),
      actionBar: doc.getElementById('action-bar'),
    };
    this.lastLogSignature = '';
    this.lastUpgradeSignature = '';
    this.lastAnnouncement = '';
  }

  sync(state, callbacks) {
    const { el } = this;
    const isTitle = state.mode === 'title';
    const isSurface = state.mode === 'surface';
    const isChart = state.mode === 'chart';
    const isUpgrades = state.mode === 'upgrades';
    const isEnd = state.mode === 'victory' || state.mode === 'stranded';

    el.titleOverlay.classList.toggle('hidden', !isTitle);
    el.hudRoot.classList.toggle('hidden', isTitle);
    el.chartOverlay.classList.toggle('hidden', !isChart);
    el.upgradeOverlay.classList.toggle('hidden', !isUpgrades);
    el.endOverlay.classList.toggle('hidden', !isEnd);
    el.surfaceBar.classList.toggle('hidden', !isSurface);
    el.actionBar.classList.toggle('hidden', isTitle || isEnd);

    if (state.announcement && state.announcement !== this.lastAnnouncement) {
      this.lastAnnouncement = state.announcement;
      el.srStatus.textContent = state.announcement;
    }

    if (isTitle) return;

    // Sector header & charted progress
    const scannable = state.sector.bodies.filter((b) => b.kind !== 'gate');
    const charted = scannable.filter((b) => b.scanned).length;
    el.sectorCode.textContent = state.sector.code;
    el.sectorName.textContent = state.sector.name.toUpperCase();
    el.chartedCount.textContent = `${charted}/${scannable.length} SITES CHARTED`;
    el.gateKeysBadge.textContent = `GATE KEYS ${state.sector.gateKeys}/${state.sector.gateKeysRequired}`;
    el.gateKeysBadge.classList.toggle('ready', state.sector.gateKeys >= state.sector.gateKeysRequired);

    // Primary gauges (Space ship telemetry OR Rover telemetry in Surface mode)
    if (isSurface && state.surface) {
      const r = state.surface.rover;
      const batPct = clamp((r.battery / r.maxBattery) * 100, 0, 100);
      el.fuelLabel.textContent = 'ROVER CELL';
      el.fuelFill.style.width = `${batPct}%`;
      el.fuelValue.textContent = `${Math.round(r.battery)}/${Math.round(r.maxBattery)}`;
      el.fuelFill.classList.toggle('low', batPct < 24);

      el.hullLabel.textContent = 'CHASSIS';
      el.hullFill.style.width = `${clamp(r.integrity, 0, 100)}%`;
      el.hullValue.textContent = `${Math.round(r.integrity)}%`;
      el.hullFill.classList.toggle('low', r.integrity < 30);

      el.heatFill.style.width = '12%';
      el.heatValue.textContent = 'AMBIENT';
      el.surfacePlanetName.textContent = `${state.surface.planet.name.toUpperCase()} · ${state.surface.biome.toUpperCase()} SURFACE`;
      el.surfaceStatus.textContent = state.surface.statusMessage;
    } else {
      const { ship, specs } = state;
      const fuelPct = clamp((ship.fuel / specs.maxFuel) * 100, 0, 100);
      const hullPct = clamp((ship.hull / specs.maxHull) * 100, 0, 100);
      const heatPct = clamp((ship.heat / specs.maxHeat) * 100, 0, 100);

      el.fuelLabel.textContent = ship.scoopingSource ? 'FUEL · SCOOPING' : 'PROPELLANT';
      el.fuelFill.style.width = `${fuelPct}%`;
      el.fuelValue.textContent = `${Math.round(ship.fuel)}/${Math.round(specs.maxFuel)}`;
      el.fuelFill.classList.toggle('low', fuelPct < 24);
      el.fuelFill.classList.toggle('scooping', Boolean(ship.scoopingSource));

      el.hullLabel.textContent = 'HULL';
      el.hullFill.style.width = `${hullPct}%`;
      el.hullValue.textContent = `${Math.round(ship.hull)}/${Math.round(specs.maxHull)}`;
      el.hullFill.classList.toggle('low', hullPct < 30);

      el.heatFill.style.width = `${heatPct}%`;
      el.heatValue.textContent = `${Math.round(heatPct)}%`;
      el.heatFill.classList.toggle('hot', heatPct > 65);
    }

    el.dataValue.textContent = `${state.resources.data}`;
    el.oreValue.textContent = `${state.resources.ore}`;

    // Solar flare cycle clock & shelter status
    const sc = state.solarCycle;
    const mins = Math.floor(sc.timer / 60);
    const secs = Math.floor(sc.timer % 60);
    el.cycleClock.textContent = sc.waveActive
      ? 'FLARE WAVE ACTIVE'
      : `FLARE IN ${mins}:${String(secs).padStart(2, '0')}`;
    const warning = sc.waveActive || sc.timer <= SIMULATION.flareWarningLead;
    el.cycleBadge.classList.toggle('warning', warning);

    if (isSurface) {
      el.shelterBadge.textContent = 'SURFACE SHELTER';
      el.shelterBadge.className = 'shelter-pill safe';
    } else if (state.ship.inShadow) {
      el.shelterBadge.textContent = `SHADOW: ${state.ship.shadowBodyName.toUpperCase()}`;
      el.shelterBadge.className = 'shelter-pill safe';
    } else if (warning) {
      el.shelterBadge.textContent = 'EXPOSED — SEEK PLANET SHADOW';
      el.shelterBadge.className = 'shelter-pill danger';
    } else {
      el.shelterBadge.textContent = 'OPEN SPACE';
      el.shelterBadge.className = 'shelter-pill';
    }

    // Active waypoint telemetry
    const wp = state.sector.bodies.find((b) => b.id === state.waypointBodyId && b.revealed);
    if (wp) {
      const dist = Math.round(Math.hypot(wp.x - state.ship.x, wp.y - state.ship.y));
      const estFuel = estimateRouteFuelCost(state.ship, wp, state.specs);
      const ok = state.ship.fuel >= estFuel;
      el.waypointLabel.innerHTML = `<span class="wp-name">${wp.name.toUpperCase()}</span> · ${dist} km · EST ${estFuel} FUEL <span class="${ok ? 'tag-ok' : 'tag-warn'}">${ok ? 'IN RANGE' : 'LOW FUEL'}</span>`;
    } else {
      el.waypointLabel.textContent = 'CLICK ANY SITE ON STAR CHART [TAB] TO PLOT ROUTE';
    }

    // Contextual orbital/surface prompt
    el.contextPrompt.textContent = buildContextPrompt(state);
    el.contextPrompt.classList.toggle('hidden', !el.contextPrompt.textContent);

    // Scanner status readout
    el.scannerReadout.textContent = isSurface ? 'SURFACE SPECTROMETER ACTIVE' : state.scanner.lastPingSummary;

    // Discovery toast banner (automatically drops cleanly beneath surface-bar during Rover mode)
    el.toastCard.classList.toggle('in-surface', isSurface);
    if (state.activeToast && state.activeToast.life > 0) {
      el.toastCard.classList.remove('hidden');
      el.toastCategory.textContent = `${state.activeToast.category} · ${state.activeToast.siteName.toUpperCase()}`;
      el.toastTitle.textContent = state.activeToast.title;
      el.toastEffect.textContent = state.activeToast.effectTag;
      el.toastEffect.style.color = state.activeToast.color || PALETTE.cyan;
      el.toastSummary.textContent = state.activeToast.summary;
    } else {
      el.toastCard.classList.add('hidden');
    }

    // Expedition Log cards (update DOM only when entries change)
    const logSig = state.expeditionLog.map((x) => x.id).join(',');
    if (logSig !== this.lastLogSignature) {
      this.lastLogSignature = logSig;
      el.logCount.textContent = `${state.expeditionLog.length} LOGGED`;
      if (state.expeditionLog.length === 0) {
        el.logList.innerHTML = '<div class="log-empty">Emit a Pulse [SPACE] and lock onto nearby worlds to build your Atlas.</div>';
      } else {
        el.logList.innerHTML = state.expeditionLog
          .slice(0, 6)
          .map(
            (item) => `
            <article class="log-entry" style="border-left-color:${item.color}">
              <div class="log-entry-head">
                <span class="log-cat" style="color:${item.color}">${item.category}</span>
                <span class="log-yield">+${item.data} DATA</span>
              </div>
              <div class="log-title">${item.title}</div>
              <div class="log-tag">${item.effectTag}</div>
            </article>`,
          )
          .join('');
      }
    }

    // Mute button icon state
    el.muteBtn.textContent = state.muted ? 'AUDIO OFF [M]' : 'AUDIO ON [M]';

    // Draw corner radar & oscilloscope canvases
    this.renderRadar(state);
    this.renderOscilloscope(state);

    // Draw interactive Star Chart modal if open
    if (isChart) {
      this.renderStarChart(state);
      this.renderChartSidebar(state, callbacks);
    }

    // Render Engineering Bay upgrades modal if open
    if (isUpgrades) {
      this.renderUpgradeModal(state, callbacks);
    }

    // Render Victory / Stranded end screen
    if (isEnd) {
      const won = state.mode === 'victory';
      el.endTitle.textContent = won ? 'THE QUIET REACH CHARTED' : 'VESSEL ADRIFT';
      el.endSubtitle.textContent = won
        ? 'MSV Calyx-3 synchronized the Grand Meridian Spire across all three frontier sectors.'
        : state.ship.hull <= 0
          ? 'Hull breach sustained during deep frontier transit.'
          : 'Propellant reserves exhausted beyond recovery orbit.';
      el.endStats.innerHTML = `
        <div><span>DISCOVERIES</span><strong>${state.resources.totalDiscoveries}</strong></div>
        <div><span>DATA ARCHIVED</span><strong>${state.resources.data}</strong></div>
        <div><span>ORE REFINED</span><strong>${state.resources.ore}</strong></div>
        <div><span>SOLAR CYCLES</span><strong>${state.solarCycle.cycleNumber}</strong></div>
      `;
    }
  }

  renderRadar(state) {
    const canvas = this.el.radarCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(cx, cy) - 8;
    const scale = r / SIMULATION.sectorRadius;

    ctx.clearRect(0, 0, w, h);

    // Radar dish backdrop
    ctx.fillStyle = 'rgba(5, 11, 22, 0.92)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // Concentric range rings & crosshairs
    ctx.strokeStyle = 'rgba(76, 232, 224, 0.16)';
    ctx.lineWidth = 1;
    for (const frac of [0.33, 0.66, 1]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * frac, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy + r);
    ctx.stroke();

    // Fuel Range Envelope around ship (dashed amber circle!)
    const sx = cx + state.ship.x * scale;
    const sy = cy + state.ship.y * scale;
    const fuelRangePx = estimateFuelRange(state.ship, state.specs) * scale;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r - 1, 0, Math.PI * 2);
    ctx.clip();

    ctx.strokeStyle = 'rgba(245, 185, 76, 0.55)';
    ctx.fillStyle = 'rgba(245, 185, 76, 0.06)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(sx, sy, fuelRangePx, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    // Active Solar Flare Wave ring
    if (state.solarCycle.waveActive) {
      ctx.strokeStyle = 'rgba(255, 130, 56, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, state.solarCycle.waveRadius * scale, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Plotted waypoint line
    const wp = state.sector.bodies.find((b) => b.id === state.waypointBodyId && b.revealed);
    if (wp) {
      ctx.strokeStyle = 'rgba(245, 185, 76, 0.72)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(cx + wp.x * scale, cy + wp.y * scale);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    // Central star dot
    ctx.fillStyle = state.sector.star.color;
    ctx.beginPath();
    ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Sector bodies
    for (const b of state.sector.bodies) {
      if (!b.revealed) continue;
      const bx = cx + b.x * scale;
      const by = cy + b.y * scale;
      ctx.fillStyle = b.kind === 'station'
        ? '#4ee69a'
        : b.kind === 'singularity'
          ? '#c792ff'
          : b.kind === 'gate'
            ? '#4ce8e0'
            : b.scanned
              ? '#6cf0aa'
              : '#f5b94c';
      const dotR = b.kind === 'gas' ? 4.2 : b.kind === 'singularity' ? 3.8 : 2.8;
      ctx.beginPath();
      ctx.arc(bx, by, dotR, 0, Math.PI * 2);
      ctx.fill();
      if (b.id === state.waypointBodyId) {
        ctx.strokeStyle = '#ffe29a';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(bx, by, dotR + 3.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Player ship triangle on radar
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(state.ship.angle);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(5.5, 0);
    ctx.lineTo(-4, -3.4);
    ctx.lineTo(-4, 3.4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  renderOscilloscope(state) {
    const canvas = this.el.oscCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Grid baseline
    ctx.strokeStyle = 'rgba(76, 232, 224, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    const energy = state.mode === 'surface' ? 0.65 : state.scanner.oscilloscopeEnergy;
    const phase = state.scanner.oscilloscopePhase;
    ctx.strokeStyle = energy > 0.65 ? '#ffe29a' : '#4ce8e0';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 3) {
      const t = x / w;
      const env = Math.sin(t * Math.PI);
      const wave =
        Math.sin(t * 22 + phase) * 0.55 +
        Math.sin(t * 47 - phase * 1.6) * 0.3 +
        Math.cos(t * 9 + phase * 0.7) * 0.15;
      const y = h * 0.5 + wave * (h * 0.39) * energy * env;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  renderStarChart(state) {
    const canvas = this.el.chartCanvas;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.max(320, Math.round(rect.width * dpr));
    const targetH = Math.max(280, Math.round(rect.height * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);
    const w = rect.width;
    const h = rect.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const radiusPx = Math.min(w, h) * 0.44;
    const scale = radiusPx / SIMULATION.sectorRadius;

    ctx.fillStyle = '#060c1a';
    ctx.fillRect(0, 0, w, h);

    // Concentric Frontier Zone rings with crisp cartography labels positioned clear of planets
    const zones = [
      { r: 1050, name: 'INNER CORE', col: 'rgba(78, 230, 154, 0.14)', ang: -Math.PI * 0.72 },
      { r: 2050, name: 'AMBER BELT', col: 'rgba(245, 185, 76, 0.13)', ang: Math.PI * 0.74 },
      { r: 2750, name: 'NEBULA DRIFT', col: 'rgba(169, 124, 255, 0.12)', ang: -Math.PI * 0.62 },
      { r: 3500, name: 'OUTER RIM', col: 'rgba(76, 232, 224, 0.15)', ang: -Math.PI * 0.5 },
    ];
    for (const z of zones) {
      const zr = z.r * scale;
      ctx.strokeStyle = z.col;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, zr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(141, 163, 196, 0.62)';
      ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(z.name, cx + Math.cos(z.ang) * (zr - 11), cy + Math.sin(z.ang) * (zr - 11));
    }

    // Crosshair meridian lines
    ctx.strokeStyle = 'rgba(126, 178, 224, 0.08)';
    ctx.beginPath();
    ctx.moveTo(cx - radiusPx - 16, cy);
    ctx.lineTo(cx + radiusPx + 16, cy);
    ctx.moveTo(cx, cy - radiusPx - 16);
    ctx.lineTo(cx, cy + radiusPx + 16);
    ctx.stroke();

    // Ship position & Fuel Range Envelope
    const sx = cx + state.ship.x * scale;
    const sy = cy + state.ship.y * scale;
    const fuelR = estimateFuelRange(state.ship, state.specs) * scale;
    ctx.fillStyle = 'rgba(245, 185, 76, 0.08)';
    ctx.strokeStyle = 'rgba(245, 185, 76, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.arc(sx, sy, fuelR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#ffe29a';
    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`FUEL ENVELOPE (${Math.round(state.ship.fuel)} FUEL)`, sx, sy - fuelR - 6);

    // Triangulation vectors pointing to outer singularity
    const sing = state.sector.bodies.find((b) => b.kind === 'singularity');
    if (sing && state.sector.triangulationOrigins.length > 0) {
      ctx.strokeStyle = 'rgba(186, 140, 255, 0.65)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 5]);
      for (const o of state.sector.triangulationOrigins) {
        ctx.beginPath();
        ctx.moveTo(cx + o.x * scale, cy + o.y * scale);
        ctx.lineTo(cx + sing.x * scale, cy + sing.y * scale);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // Plotted slingshot route curve from ship to selected waypoint with estimated fuel cost badge
    const wp = state.sector.bodies.find((b) => b.id === state.waypointBodyId && b.revealed);
    if (wp) {
      const tx = cx + wp.x * scale;
      const ty = cy + wp.y * scale;
      const dx = tx - sx;
      const dy = ty - sy;
      const ctrlX = (sx + tx) * 0.5 - dy * 0.16;
      const ctrlY = (sy + ty) * 0.5 + dx * 0.16;
      const midX = 0.25 * sx + 0.5 * ctrlX + 0.25 * tx;
      const midY = 0.25 * sy + 0.5 * ctrlY + 0.25 * ty;
      const cost = estimateRouteFuelCost(state.ship, wp, state.specs);

      ctx.strokeStyle = state.ship.fuel >= cost ? '#4ce8e0' : '#ff6b6b';
      ctx.lineWidth = 2.3;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(ctrlX, ctrlY, tx, ty);
      ctx.stroke();
      ctx.setLineDash([]);

      // Route cost pill at curve apex
      const pill = `ROUTE: ${cost} FUEL · ${Math.round(Math.hypot(wp.x - state.ship.x, wp.y - state.ship.y))} km`;
      ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      const tw = ctx.measureText(pill).width + 16;
      ctx.fillStyle = 'rgba(7, 13, 28, 0.95)';
      ctx.strokeStyle = state.ship.fuel >= cost ? '#4ce8e0' : '#ff6b6b';
      ctx.lineWidth = 1.2;
      ctx.fillRect(midX - tw * 0.5, midY - 12, tw, 22);
      ctx.strokeRect(midX - tw * 0.5, midY - 12, tw, 22);
      ctx.fillStyle = state.ship.fuel >= cost ? '#96fff8' : '#ff9898';
      ctx.textAlign = 'center';
      ctx.fillText(pill, midX, midY + 3);
    }

    // Central star
    const starGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 18);
    starGrad.addColorStop(0, state.sector.star.core);
    starGrad.addColorStop(0.5, state.sector.star.color);
    starGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = starGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe29a';
    ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(state.sector.star.name.toUpperCase(), cx, cy + 22);

    // Draw clickable bodies & store hit coordinates for mouse clicks
    state._chartHits = [];
    for (const b of state.sector.bodies) {
      if (!b.revealed) continue;
      const bx = cx + b.x * scale;
      const by = cy + b.y * scale;
      const rDot = b.kind === 'gas' ? 11 : b.kind === 'singularity' ? 9.5 : b.kind === 'station' ? 7.5 : 7;
      state._chartHits.push({ bodyId: b.id, x: bx, y: by, r: rDot + 12 });

      ctx.fillStyle = b.kind === 'station'
        ? '#4ee69a'
        : b.kind === 'singularity'
          ? '#b78cff'
          : b.kind === 'gate'
            ? '#4ce8e0'
            : b.colors?.atmo || '#f5b94c';
      ctx.beginPath();
      ctx.arc(bx, by, rDot, 0, Math.PI * 2);
      ctx.fill();

      if (b.hasRings) {
        ctx.strokeStyle = 'rgba(244, 198, 122, 0.72)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(bx, by, rDot * 1.9, rDot * 0.55, -0.32, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Selection halo or scanned ring
      if (b.id === state.waypointBodyId) {
        ctx.strokeStyle = '#ffe29a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(bx, by, rDot + 6, 0, Math.PI * 2);
        ctx.stroke();
      } else if (b.scanned) {
        ctx.strokeStyle = '#4ee69a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(bx, by, rDot + 3.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = b.id === state.waypointBodyId ? '#ffe29a' : '#edf4ff';
      ctx.font = '700 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      let lx = bx;
      let ly = by + rDot + 14;
      let align = 'center';
      if (b.id === 'oakhaven') {
        lx = bx - rDot - 8;
        ly = by + 3;
        align = 'right';
      } else if (b.id === 'thalassa') {
        ly = by - rDot - 9;
      } else if (b.id === 'saffron') {
        lx = bx + rDot + 12;
        ly = by + 4;
        align = 'left';
      } else if (b.id === 'pell') {
        lx = bx - rDot - 6;
        ly = by + 15;
        align = 'right';
      }
      ctx.textAlign = align;
      ctx.fillText(b.name.toUpperCase(), lx, ly);
    }

    // Player ship icon
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(state.ship.angle);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#4ce8e0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-6, -5.5);
    ctx.lineTo(-6, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  renderChartSidebar(state, callbacks) {
    const wp = state.sector.bodies.find((b) => b.id === state.waypointBodyId && b.revealed) ?? state.sector.bodies[0];
    if (!wp) return;

    const dist = Math.round(Math.hypot(wp.x - state.ship.x, wp.y - state.ship.y));
    const estFuel = estimateRouteFuelCost(state.ship, wp, state.specs);
    const canReach = state.ship.fuel >= estFuel;

    const upgradesSummary = UPGRADE_CATALOG.map((u) => {
      const lvl = state.upgrades[u.id] || 0;
      const pips = '●'.repeat(lvl) + '○'.repeat(u.maxLevel - lvl);
      return `<div class="mini-up-row"><span>${u.shortName}</span><span class="pips">${pips}</span></div>`;
    }).join('');

    this.el.chartSidebar.innerHTML = `
      <div class="chart-card-head">
        <span class="chart-zone">${wp.zone} · ${wp.hazard}</span>
        <h3>${wp.name}</h3>
        <p class="chart-sub">${wp.subtitle}</p>
      </div>
      <div class="chart-metrics">
        <div><span>DISTANCE</span><strong>${dist} km</strong></div>
        <div><span>EST. FUEL</span><strong class="${canReach ? 'tag-ok' : 'tag-warn'}">${estFuel} / ${Math.round(state.ship.fuel)}</strong></div>
        <div><span>ORBITAL SCAN</span><strong>${wp.scanned ? 'COMPLETE' : 'PENDING'}</strong></div>
        <div><span>SURFACE ROVER</span><strong>${wp.landable ? `${wp.surfaceSamplesFound}/${wp.surfaceSamplesTotal} SAMPLES` : 'ORBITAL ONLY'}</strong></div>
      </div>
      <div class="chart-section-label">SECTOR ROUTE LIST (CLICK TO PLOT)</div>
      <div class="chart-body-list">
        ${state.sector.bodies
          .filter((b) => b.revealed)
          .map(
            (b) => `
          <button class="chart-body-btn ${b.id === wp.id ? 'active' : ''}" data-body-id="${b.id}">
            <span>${b.name}</span>
            <span class="${b.scanned ? 'tag-ok' : 'tag-warn'}">${b.kind === 'gate' ? `${state.sector.gateKeys}/${state.sector.gateKeysRequired}` : b.scanned ? '✓' : '○'}</span>
          </button>`,
          )
          .join('')}
      </div>
      <div class="chart-section-label">SHIP SUBSYSTEMS [PRESS U TO FABRICATE]</div>
      <div class="mini-up-list">${upgradesSummary}</div>
    `;

    this.el.chartSidebar.querySelectorAll('.chart-body-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (callbacks.onSelectWaypoint) callbacks.onSelectWaypoint(btn.dataset.bodyId);
      });
    });
  }

  renderUpgradeModal(state, callbacks) {
    const sig = `${state.resources.data}:${state.resources.ore}:${JSON.stringify(state.upgrades)}`;
    if (sig === this.lastUpgradeSignature) return;
    this.lastUpgradeSignature = sig;

    this.el.upgradeResources.innerHTML = `
      <span>AVAILABLE DATA: <strong class="cyan">${state.resources.data}</strong></span>
      <span>REFINED ORE: <strong class="amber">${state.resources.ore}</strong></span>
      <span>FUEL RANGE: <strong>${Math.round(estimateFuelRange(state.ship, state.specs))} km</strong></span>
    `;

    this.el.upgradeGrid.innerHTML = UPGRADE_CATALOG.map((u) => {
      const lvl = state.upgrades[u.id] || 0;
      const cost = getUpgradeCost(u.id, lvl);
      const affordable = Boolean(cost && state.resources.data >= cost.data && state.resources.ore >= cost.ore);
      const pips = '●'.repeat(lvl) + '○'.repeat(u.maxLevel - lvl);
      return `
        <div class="upgrade-card ${lvl >= u.maxLevel ? 'maxed' : ''}">
          <div class="up-top">
            <span class="up-title">${u.name}</span>
            <span class="pips">${pips}</span>
          </div>
          <p class="up-desc">${u.summary}</p>
          <div class="up-foot">
            ${
              cost
                ? `<span class="up-cost">${cost.data} DATA · ${cost.ore} ORE</span>
                   <button class="btn-fab ${affordable ? 'ready' : ''}" data-upgrade-id="${u.id}" ${affordable ? '' : 'disabled'}>FABRICATE TIER ${lvl + 1}</button>`
                : `<span class="tag-ok">MAX TIER INSTALLED</span>`
            }
          </div>
        </div>
      `;
    }).join('');

    this.el.upgradeGrid.querySelectorAll('.btn-fab').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (callbacks.onBuyUpgrade) callbacks.onBuyUpgrade(btn.dataset.upgradeId);
      });
    });
  }
}

function buildContextPrompt(state) {
  if (state.mode === 'surface' && state.surface) {
    const s = state.surface;
    if (Math.abs(s.rover.x - s.padX) < 95) {
      return '[E] LAUNCH LANDER BACK TO ORBIT · ROVER RECHARGING';
    }
    const nearSite = s.sites.find((site) => !site.scanned && Math.abs(s.rover.x - site.x) < 105);
    if (nearSite) {
      return `[HOLD SPACE] CORE-DRILL ${nearSite.label}`;
    }
    return '';
  }

  if (state.mode !== 'space') return '';
  const near = state.ship.nearestBody;
  if (!near) return '';
  const dist = Math.hypot(near.x - state.ship.x, near.y - state.ship.y);

  if (near.kind === 'station' && dist < near.radius + 115) {
    return `[DOCKED AT ${near.name.toUpperCase()}] REFUELING & REPAIRING · [U] UPGRADE BAY`;
  }
  if (near.kind === 'gate' && dist < near.scanRadius) {
    return state.sector.gateKeys >= state.sector.gateKeysRequired
      ? `[E] ENGAGE ${near.name.toUpperCase()} — JUMP TO NEXT SECTOR`
      : `${near.name.toUpperCase()} LOCKED — NEED ${state.sector.gateKeysRequired - state.sector.gateKeys} MORE GATE KEY(S)`;
  }
  if (!near.scanned && dist <= near.scanRadius + 40) {
    return `[HOLD SPACE / E] LOCK ORBITAL SCAN ON ${near.name.toUpperCase()}`;
  }
  if (near.scanned && near.landable && dist <= near.scanRadius + 20) {
    return `[E] DEPLOY SURFACE ROVER ON ${near.name.toUpperCase()} (${near.surfaceSamplesFound}/${near.surfaceSamplesTotal} SAMPLES)`;
  }
  if (state.ship.scoopingSource) {
    return `SCOOPING PROPELLANT FROM ${state.ship.scoopingSource.toUpperCase()} — WATCH HULL HEAT`;
  }
  return '';
}
