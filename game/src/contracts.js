// Sector expedition contracts and timed deep-space SOS distress probe tracking.

export function createSectorContracts(sectorIndex, sector) {
  const giant = sector.bodies.find((b) => b.kind === 'gas');
  const landable = sector.bodies.find((b) => b.landable);
  const relic = sector.bodies.find((b) => b.kind === 'derelict' || b.kind === 'singularity');

  return [
    {
      id: `c-scan-${sectorIndex}`,
      label: `Chart 3 ${sector.code} sites`,
      rewardData: 45,
      rewardOre: 15,
      rewardFuel: 20,
      done: false,
      progress: (s) => {
        const n = s.sector.bodies.filter((b) => b.kind !== 'gate' && b.scanned).length;
        return { cur: Math.min(3, n), target: 3 };
      },
    },
    {
      id: `c-rover-${sectorIndex}`,
      label: landable ? `Drill on ${landable.name}` : 'Surface survey',
      rewardData: 55,
      rewardOre: 20,
      rewardFuel: 25,
      done: false,
      progress: (s) => {
        const n = s.sector.bodies.reduce((sum, b) => sum + (b.surfaceSamplesFound || 0), 0);
        return { cur: Math.min(1, n), target: 1 };
      },
    },
    {
      id: `c-skim-${sectorIndex}`,
      label: giant ? `Skim ${giant.name}` : `Scan ${relic?.name || 'relic'}`,
      rewardData: 50,
      rewardOre: 18,
      rewardFuel: 30,
      done: false,
      progress: (s) => {
        const hit = giant ? (giant.scanned || s.ship.hasSkimmed) : Boolean(relic?.scanned);
        return { cur: hit ? 1 : 0, target: 1 };
      },
    },
  ];
}

export function createDistressBeacon(sector) {
  const angle = sector.index === 0 ? -1.15 : sector.index === 1 ? 0.92 : -2.1;
  const dist = 1620 + sector.index * 260;
  return {
    id: `sos-${sector.index}`,
    name: sector.index === 0 ? 'SOS Probe Lark-4' : sector.index === 1 ? 'SOS Capsule Vane-9' : 'SOS Pod Orin-2',
    x: Math.cos(angle) * dist,
    y: Math.sin(angle) * dist,
    timer: 145,
    maxTimer: 145,
    rescued: false,
    expired: false,
    rewardData: 65 + sector.index * 20,
    rewardFuel: 36,
    rewardOre: 16,
  };
}

export function stepContractsAndDistress(state, dt, onPopup, audio) {
  for (const c of state.contracts || []) {
    if (c.done) continue;
    const p = c.progress(state);
    if (p.cur >= p.target) {
      c.done = true;
      state.resources.data += c.rewardData;
      state.resources.ore += c.rewardOre;
      state.ship.fuel = Math.min(state.specs.maxFuel, state.ship.fuel + c.rewardFuel);
      if (onPopup) onPopup(state.ship.x, state.ship.y - 36, `CONTRACT +${c.rewardData} DATA`, '#4ee69a');
      if (audio) audio.playDiscoveryChord();
    }
  }

  const sos = state.sector.distress;
  if (!sos || sos.rescued || sos.expired) return;

  sos.timer = Math.max(0, sos.timer - dt);
  if (sos.timer <= 0) {
    sos.expired = true;
    return;
  }

  const d = Math.hypot(state.ship.x - sos.x, state.ship.y - sos.y);
  if (d < 85) {
    sos.rescued = true;
    state.resources.data += sos.rewardData;
    state.resources.ore += sos.rewardOre;
    state.ship.fuel = Math.min(state.specs.maxFuel, state.ship.fuel + sos.rewardFuel);
    state.expeditionLog.unshift({
      id: `sos-log-${Date.now()}`,
      sectorCode: state.sector.code,
      siteName: sos.name,
      title: `${sos.name} Telemetry Recovered`,
      category: 'DISTRESS SIGNAL',
      color: '#ff9466',
      icon: 'beacon',
      effectTag: `+${sos.rewardFuel} FUEL · +${sos.rewardData} DATA`,
      summary: 'Intercepted drifting beacon capsule before battery collapse and siphoned reserve tank.',
      data: sos.rewardData,
      ore: sos.rewardOre,
      cycle: state.solarCycle.cycleNumber,
    });
    if (onPopup) onPopup(sos.x, sos.y - 24, `SOS RESCUED +${sos.rewardFuel} FUEL`, '#ffe29a');
    if (audio) audio.playDiscoveryChord();
  }
}
