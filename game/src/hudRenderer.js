// Diegetic HUD controller: telemetry gauges, corner dual-ring radar, oscilloscope & encounter cards.

import { PALETTE, SIMULATION, UPGRADE_CATALOG } from './config.js';
import { renderOrreryChart, renderOrrerySidebar } from './orreryRenderer.js';
import { clamp } from './prng.js';
import { estimateFuelRange, estimateRouteFuelCost, estimateSafeReturnRange, getUpgradeCost } from './upgrades.js';

const GLYPHS = {
  WAYSTATION: '◎',
  'OCEAN WORLD': '≈',
  'VOLCANIC WORLD': '▲',
  'GAS GIANT': '⊝',
  'ICE MOON': '✶',
  'CRYSTAL WORLD': '◆',
  'DERELICT HULK': '▣',
  'SINGULARITY ANOMALY': '◉',
  'SURFACE SPECIMEN': '✦',
  RELIC: '❖',
  'DISTRESS SIGNAL': '◈',
  'ANCIENT STATION': '☼',
  'NEBULA WORLD': '◌',
};

export class HudRenderer {
  constructor(doc) {
    this.el = {};
    const ids = [
      'hud', 'title-overlay', 'chart-overlay', 'upgrade-overlay', 'end-overlay',
      'end-title', 'end-subtitle', 'end-stats', 'sector-code', 'sector-name',
      'charted-count', 'gate-keys-badge', 'waypoint-label', 'fuel-fill', 'fuel-value',
      'fuel-label', 'hull-fill', 'hull-value', 'hull-label', 'heat-fill', 'heat-value',
      'data-value', 'ore-value', 'cycle-clock', 'cycle-badge', 'shelter-badge',
      'context-prompt', 'log-list', 'log-count', 'scanner-readout', 'discovery-toast',
      'toast-category', 'toast-title', 'toast-effect', 'toast-summary', 'radar-canvas',
      'osc-canvas', 'chart-canvas', 'chart-sidebar', 'upgrade-grid', 'upgrade-resources',
      'surface-bar', 'surface-planet-name', 'surface-status', 'screen-reader-status',
      'btn-mute', 'action-bar', 'contract-chip', 'encounter-card', 'encounter-badge',
      'encounter-title', 'encounter-prompt', 'encounter-options',
    ];
    for (const id of ids) this.el[id] = doc.getElementById(id);
    this.lastLogSig = '';
    this.lastUpSig = '';
    this.lastEncId = '';
    this.lastAnn = '';
  }

  sync(state, callbacks, textureCache, backdropCache) {
    const e = this.el;
    const isTitle = state.mode === 'title';
    const isSurface = state.mode === 'surface';
    const isChart = state.mode === 'chart';
    const isUp = state.mode === 'upgrades';
    const isEnd = state.mode === 'victory' || state.mode === 'stranded';

    e['title-overlay'].classList.toggle('hidden', !isTitle);
    e.hud.classList.toggle('hidden', isTitle);
    e['chart-overlay'].classList.toggle('hidden', !isChart);
    e['upgrade-overlay'].classList.toggle('hidden', !isUp);
    e['end-overlay'].classList.toggle('hidden', !isEnd);
    e['surface-bar'].classList.toggle('hidden', !isSurface);
    e['action-bar'].classList.toggle('hidden', isTitle || isEnd);

    if (state.announcement && state.announcement !== this.lastAnn) {
      this.lastAnn = state.announcement;
      e['screen-reader-status'].textContent = state.announcement;
    }
    if (isTitle) return;

    const scannable = state.sector.bodies.filter((b) => b.kind !== 'gate');
    const charted = scannable.filter((b) => b.scanned).length;
    e['sector-code'].textContent = state.sector.code;
    e['sector-name'].textContent = state.sector.name.toUpperCase();
    e['charted-count'].textContent = `${charted}/${scannable.length} CHARTED`;
    e['gate-keys-badge'].textContent = `KEYS ${state.sector.gateKeys}/${state.sector.gateKeysRequired}`;
    e['gate-keys-badge'].classList.toggle('ready', state.sector.gateKeys >= state.sector.gateKeysRequired);

    if (isSurface && state.surface) {
      const r = state.surface.rover;
      const bp = clamp((r.battery / r.maxBattery) * 100, 0, 100);
      e['fuel-label'].textContent = 'ROVER CELL';
      e['fuel-fill'].style.width = `${bp}%`;
      e['fuel-value'].textContent = `${Math.round(r.battery)}/${Math.round(r.maxBattery)}`;
      e['fuel-fill'].classList.toggle('low', bp < 24);
      e['hull-label'].textContent = 'CHASSIS';
      e['hull-fill'].style.width = `${clamp(r.integrity, 0, 100)}%`;
      e['hull-value'].textContent = `${Math.round(r.integrity)}%`;
      e['heat-fill'].style.width = '14%';
      e['heat-value'].textContent = 'NOMINAL';
      e['surface-planet-name'].textContent = `${state.surface.planet.name.toUpperCase()} · ${state.surface.biome.toUpperCase()}`;
      e['surface-status'].textContent = state.surface.statusMessage;
    } else {
      const { ship, specs } = state;
      const fp = clamp((ship.fuel / specs.maxFuel) * 100, 0, 100);
      const hp = clamp((ship.hull / specs.maxHull) * 100, 0, 100);
      const tp = clamp((ship.heat / specs.maxHeat) * 100, 0, 100);
      e['fuel-label'].textContent = ship.scoopingSource ? 'FUEL · SCOOPING' : 'PROPELLANT';
      e['fuel-fill'].style.width = `${fp}%`;
      e['fuel-value'].textContent = `${Math.round(ship.fuel)}/${Math.round(specs.maxFuel)}`;
      e['fuel-fill'].classList.toggle('low', fp < 24);
      e['fuel-fill'].classList.toggle('scooping', Boolean(ship.scoopingSource));
      e['hull-label'].textContent = 'HULL';
      e['hull-fill'].style.width = `${hp}%`;
      e['hull-value'].textContent = `${Math.round(ship.hull)}/${Math.round(specs.maxHull)}`;
      e['hull-fill'].classList.toggle('low', hp < 30);
      e['heat-fill'].style.width = `${tp}%`;
      e['heat-value'].textContent = `${Math.round(tp)}%`;
      e['heat-fill'].classList.toggle('hot', tp > 65);
    }

    e['data-value'].textContent = `${state.resources.data}`;
    e['ore-value'].textContent = `${state.resources.ore}`;

    // Active expedition contract chip in telemetry cluster
    const nextContract = (state.contracts || []).find((c) => !c.done);
    if (nextContract) {
      const p = nextContract.progress(state);
      e['contract-chip'].innerHTML = `<span class="c-tag">GOAL</span><span class="c-text">${nextContract.label}</span><strong>${p.cur}/${p.target}</strong>`;
    } else {
      e['contract-chip'].innerHTML = `<span class="c-tag ok">GOALS</span><span class="c-text">ALL CLEARED</span><strong>✓</strong>`;
    }

    const sc = state.solarCycle;
    const mins = Math.floor(sc.timer / 60);
    const secs = Math.floor(sc.timer % 60);
    e['cycle-clock'].textContent = sc.waveActive ? 'FLARE WAVE ACTIVE' : `CYCLE ${sc.cycleNumber} · FLARE ${mins}:${String(secs).padStart(2, '0')}`;
    const warn = sc.waveActive || sc.timer <= SIMULATION.flareWarningLead;
    e['cycle-badge'].classList.toggle('warning', warn);

    if (isSurface) {
      e['shelter-badge'].textContent = 'SURFACE SHELTER';
      e['shelter-badge'].className = 'shelter-pill safe';
    } else if (state.ship.inShadow) {
      e['shelter-badge'].textContent = `SHELTER: ${state.ship.shadowBodyName.toUpperCase()}`;
      e['shelter-badge'].className = 'shelter-pill safe';
    } else if (warn) {
      e['shelter-badge'].textContent = 'EXPOSED — SEEK SHADOW';
      e['shelter-badge'].className = 'shelter-pill danger';
    } else {
      e['shelter-badge'].textContent = 'OPEN SPACE';
      e['shelter-badge'].className = 'shelter-pill';
    }

    const wp = state.sector.bodies.find((b) => b.id === state.waypointBodyId && b.revealed);
    if (wp) {
      const dist = Math.round(Math.hypot(wp.x - state.ship.x, wp.y - state.ship.y));
      const est = estimateRouteFuelCost(state.ship, wp, state.specs);
      const ok = state.ship.fuel >= est;
      e['waypoint-label'].innerHTML = `<span class="wp-name">${wp.name.toUpperCase()}</span> · ${dist} km · EST ${est} FUEL <span class="${ok ? 'tag-ok' : 'tag-warn'}">${ok ? 'IN RANGE' : 'LOW FUEL'}</span>`;
    } else {
      e['waypoint-label'].textContent = 'OPEN STAR CHART [TAB] TO PLOT MULTI-HOP ROUTE';
    }

    const prompt = buildContextPrompt(state);
    e['context-prompt'].textContent = prompt;
    e['context-prompt'].classList.toggle('hidden', !prompt || Boolean(state.activeEncounter));

    e['scanner-readout'].textContent = isSurface ? 'SURFACE CORE SPECTROMETER' : state.scanner.lastPingSummary;

    // Show either interactive Anomaly Encounter Choice card OR sleek Discovery Toast (never overlapping!)
    if (state.activeEncounter && !isChart && !isUp) {
      e['encounter-card'].classList.remove('hidden');
      e['discovery-toast'].classList.add('hidden');
      if (this.lastEncId !== state.activeEncounter.id) {
        this.lastEncId = state.activeEncounter.id;
        e['encounter-badge'].textContent = state.activeEncounter.badge;
        e['encounter-title'].textContent = state.activeEncounter.title;
        e['encounter-prompt'].textContent = state.activeEncounter.prompt;
        e['encounter-options'].innerHTML = state.activeEncounter.options
          .map(
            (opt, idx) => `<button class="enc-btn" data-enc-idx="${idx}"><span>[${opt.key}] ${opt.label}</span><strong>${opt.delta}</strong></button>`,
          )
          .join('');
        e['encounter-options'].querySelectorAll('.enc-btn').forEach((btn) => {
          btn.addEventListener('click', () => callbacks.onChooseEncounter?.(Number(btn.dataset.encIdx)));
        });
      }
    } else {
      e['encounter-card'].classList.add('hidden');
      this.lastEncId = '';
      e['discovery-toast'].classList.toggle('in-surface', isSurface);
      if (state.activeToast && state.activeToast.life > 0 && !isChart && !isUp) {
        e['discovery-toast'].classList.remove('hidden');
        e['toast-category'].textContent = `${state.activeToast.category} · ${state.activeToast.siteName.toUpperCase()}`;
        e['toast-title'].textContent = state.activeToast.title;
        e['toast-effect'].textContent = state.activeToast.effectTag;
        e['toast-effect'].style.color = state.activeToast.color || PALETTE.cyan;
        e['toast-summary'].textContent = state.activeToast.summary;
      } else {
        e['discovery-toast'].classList.add('hidden');
      }
    }

    // Expedition Discovery Log with specimen glyphs
    const logSig = state.expeditionLog.map((x) => x.id).join(',');
    if (logSig !== this.lastLogSig) {
      this.lastLogSig = logSig;
      e['log-count'].textContent = `${state.expeditionLog.length} LOGGED`;
      e['log-list'].innerHTML = state.expeditionLog.length === 0
        ? '<div class="log-empty">Emit a Pulse [SPACE] and hold to scan nearby worlds into your Celestial Atlas.</div>'
        : state.expeditionLog
            .slice(0, 6)
            .map((it) => {
              const g = GLYPHS[it.category] || '✦';
              return `<article class="log-entry" style="border-left-color:${it.color}">
                <div class="log-entry-head"><span class="log-cat" style="color:${it.color}">${g} ${it.category}</span><span class="log-yield">+${it.data} DATA</span></div>
                <div class="log-title">${it.title}</div>
                <div class="log-tag">${it.effectTag}</div>
              </article>`;
            })
            .join('');
    }

    e['btn-mute'].textContent = state.muted ? 'AUDIO OFF [M]' : 'AUDIO ON [M]';
    this.renderRadar(state);
    this.renderOscilloscope(state);

    if (isChart) {
      renderOrreryChart(e['chart-canvas'], state, textureCache, backdropCache);
      renderOrrerySidebar(e['chart-sidebar'], state, callbacks);
    }
    if (isUp) this.renderUpgradeModal(state, callbacks);

    if (isEnd) {
      const won = state.mode === 'victory';
      e['end-title'].textContent = won ? 'THE QUIET REACH CHARTED' : 'VESSEL ADRIFT';
      e['end-subtitle'].textContent = won
        ? 'MSV Calyx-3 synchronized the Grand Meridian Spire across all three frontier sectors.'
        : state.ship.hull <= 0
          ? 'Hull breach sustained during deep frontier transit.'
          : 'Propellant reserves exhausted beyond recovery orbit.';
      e['end-stats'].innerHTML = `
        <div><span>DISCOVERIES</span><strong>${state.resources.totalDiscoveries}</strong></div>
        <div><span>DATA ARCHIVED</span><strong>${state.resources.data}</strong></div>
        <div><span>ORE REFINED</span><strong>${state.resources.ore}</strong></div>
        <div><span>SOLAR CYCLES</span><strong>${state.solarCycle.cycleNumber}</strong></div>`;
    }
  }

  renderRadar(state) {
    const canvas = this.el['radar-canvas'];
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const r = Math.min(cx, cy) - 7;
    const scale = r / SIMULATION.sectorRadius;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(5, 11, 24, 0.94)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(245, 198, 114, 0.28)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(76, 232, 224, 0.16)';
    ctx.lineWidth = 1;
    for (const f of [0.33, 0.66]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * f, 0, Math.PI * 2);
      ctx.stroke();
    }

    const sx = cx + state.ship.x * scale;
    const sy = cy + state.ship.y * scale;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r - 1, 0, Math.PI * 2);
    ctx.clip();

    // Amber max range + emerald safe-return range
    ctx.strokeStyle = 'rgba(245, 185, 76, 0.68)';
    ctx.fillStyle = 'rgba(245, 185, 76, 0.06)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(sx, sy, estimateFuelRange(state.ship, state.specs) * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(78, 230, 154, 0.6)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(sx, sy, estimateSafeReturnRange(state.ship, state.specs) * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (state.solarCycle.waveActive) {
      ctx.strokeStyle = 'rgba(255, 142, 58, 0.9)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, state.solarCycle.waveRadius * scale, 0, Math.PI * 2);
      ctx.stroke();
    }

    const wp = state.sector.bodies.find((b) => b.id === state.waypointBodyId && b.revealed);
    if (wp) {
      ctx.strokeStyle = 'rgba(245, 198, 108, 0.78)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(cx + wp.x * scale, cy + wp.y * scale);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    ctx.fillStyle = state.sector.star.color;
    ctx.beginPath();
    ctx.arc(cx, cy, 4.8, 0, Math.PI * 2);
    ctx.fill();

    for (const b of state.sector.bodies) {
      if (!b.revealed) continue;
      const bx = cx + b.x * scale;
      const by = cy + b.y * scale;
      ctx.fillStyle = b.kind === 'station' ? '#4ee69a' : b.kind === 'singularity' ? '#cf9bff' : b.kind === 'gate' ? '#5cf7f0' : b.scanned ? '#6ff4b0' : '#f5b94c';
      const dr = b.kind === 'gas' ? 4.4 : 2.9;
      ctx.beginPath();
      ctx.arc(bx, by, dr, 0, Math.PI * 2);
      ctx.fill();
      if (b.id === state.waypointBodyId) {
        ctx.strokeStyle = '#ffe29a';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(bx, by, dr + 3.4, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    const sos = state.sector.distress;
    if (sos && !sos.rescued && !sos.expired) {
      ctx.fillStyle = '#ff7b54';
      ctx.beginPath();
      ctx.arc(cx + sos.x * scale, cy + sos.y * scale, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(state.ship.angle);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(5.8, 0);
    ctx.lineTo(-4.2, -3.5);
    ctx.lineTo(-4.2, 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  renderOscilloscope(state) {
    const canvas = this.el['osc-canvas'];
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(76, 232, 224, 0.16)';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.5);
    ctx.lineTo(w, h * 0.5);
    ctx.stroke();

    const energy = state.mode === 'surface' ? 0.72 : state.scanner.oscilloscopeEnergy;
    const phase = state.scanner.oscilloscopePhase;
    ctx.strokeStyle = energy > 0.65 ? '#ffe29a' : '#5cf7f0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 3) {
      const t = x / w;
      const env = Math.sin(t * Math.PI);
      const y = h * 0.5 + (Math.sin(t * 22 + phase) * 0.55 + Math.sin(t * 47 - phase * 1.6) * 0.3 + Math.cos(t * 9 + phase * 0.7) * 0.15) * (h * 0.4) * energy * env;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  renderUpgradeModal(state, callbacks) {
    const sig = `${state.resources.data}:${state.resources.ore}:${JSON.stringify(state.upgrades)}`;
    if (sig === this.lastUpSig) return;
    this.lastUpSig = sig;

    this.el['upgrade-resources'].innerHTML = `
      <span>DATA: <strong class="cyan">${state.resources.data}</strong></span>
      <span>ORE: <strong class="amber">${state.resources.ore}</strong></span>
      <span>MAX RANGE: <strong>${Math.round(estimateFuelRange(state.ship, state.specs))} km</strong></span>
      <span>SAFE RETURN: <strong class="tag-ok">${Math.round(estimateSafeReturnRange(state.ship, state.specs))} km</strong></span>`;

    this.el['upgrade-grid'].innerHTML = UPGRADE_CATALOG.map((u) => {
      const lvl = state.upgrades[u.id] || 0;
      const cost = getUpgradeCost(u.id, lvl);
      const ok = Boolean(cost && state.resources.data >= cost.data && state.resources.ore >= cost.ore);
      return `<div class="upgrade-card ${lvl >= u.maxLevel ? 'maxed' : ''}">
        <div class="up-top"><span class="up-title">${u.name}</span><span class="pips">${'●'.repeat(lvl)}${'○'.repeat(u.maxLevel - lvl)}</span></div>
        <p class="up-desc">${u.summary}</p>
        <div class="up-foot">${
          cost
            ? `<span class="up-cost">${cost.data} DATA · ${cost.ore} ORE</span><button class="btn-fab ${ok ? 'ready' : ''}" data-upgrade-id="${u.id}" ${ok ? '' : 'disabled'}>FABRICATE T${lvl + 1}</button>`
            : '<span class="tag-ok">MAX TIER INSTALLED</span>'
        }</div></div>`;
    }).join('');

    this.el['upgrade-grid'].querySelectorAll('.btn-fab').forEach((btn) => {
      btn.addEventListener('click', () => callbacks.onBuyUpgrade?.(btn.dataset.upgradeId));
    });
  }
}

function buildContextPrompt(state) {
  if (state.mode === 'surface' && state.surface) {
    const s = state.surface;
    if (Math.abs(s.rover.x - s.padX) < 95) return '[E] LAUNCH LANDER TO ORBIT · ROVER RECHARGING';
    const near = s.sites.find((x) => !x.scanned && Math.abs(s.rover.x - x.x) < 105);
    return near ? `[HOLD SPACE] CORE-DRILL ${near.label}` : '';
  }
  if (state.mode !== 'space') return '';
  const near = state.ship.nearestBody;
  if (!near) return '';
  const d = Math.hypot(near.x - state.ship.x, near.y - state.ship.y);
  if (near.kind === 'station' && d < near.radius + 115) return `[DOCKED: ${near.name.toUpperCase()}] REFUELING · [U] UPGRADE BAY`;
  if (near.kind === 'gate' && d < near.scanRadius) {
    return state.sector.gateKeys >= state.sector.gateKeysRequired
      ? `[E] ACTIVATE ${near.name.toUpperCase()} — JUMP TO NEXT SECTOR`
      : `${near.name.toUpperCase()} LOCKED · NEED ${state.sector.gateKeysRequired - state.sector.gateKeys} KEY(S)`;
  }
  if (!near.scanned && d <= near.scanRadius + 40) return `[HOLD SPACE / E] LOCK ORBITAL SCAN ON ${near.name.toUpperCase()}`;
  if (near.scanned && near.landable && d <= near.scanRadius + 24) return `[E] DEPLOY SURFACE ROVER ON ${near.name.toUpperCase()} (${near.surfaceSamplesFound}/${near.surfaceSamplesTotal})`;
  if (state.ship.scoopingSource) return `SCOOPING PROPELLANT: ${state.ship.scoopingSource.toUpperCase()} — MONITOR HEAT`;
  return '';
}
