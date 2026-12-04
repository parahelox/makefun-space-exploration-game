// Active spectrometer pulse scanner, returning echo arcs, orbital resonance lock, and triangulation.

export function createScannerState() {
  return {
    cooldown: 0,
    pulses: [],
    echoes: [],
    activeBeamTarget: null,
    oscilloscopePhase: 0,
    oscilloscopeEnergy: 0.14,
    lastPingSummary: 'SCANNER STANDBY',
  };
}

export function triggerScanPulse(state, audio) {
  const { ship, scanner, specs } = state;
  if (scanner.cooldown > 0) return false;

  scanner.cooldown = specs.scanCooldown;
  scanner.pulses.push({
    x: ship.x,
    y: ship.y,
    radius: 26,
    maxRadius: specs.scanRange,
    speed: 860,
    hitIds: new Set(),
    alpha: 1,
  });
  scanner.oscilloscopeEnergy = 1.0;
  scanner.lastPingSummary = `PULSE EMITTED · ${Math.round(specs.scanRange)} km RANGE`;
  if (audio) audio.playScanPulse();
  return true;
}

export function stepScanner(state, input, dt, onDiscovery, audio) {
  const { ship, sector, scanner, specs } = state;
  scanner.cooldown = Math.max(0, scanner.cooldown - dt);
  scanner.oscilloscopePhase += dt * (4.2 + scanner.oscilloscopeEnergy * 10);
  scanner.oscilloscopeEnergy = Math.max(0.14, scanner.oscilloscopeEnergy - dt * 0.58);

  // Expand active radar/spectrometer pulses and trigger answering echoes
  for (let i = scanner.pulses.length - 1; i >= 0; i--) {
    const pulse = scanner.pulses[i];
    const prevR = pulse.radius;
    pulse.radius += pulse.speed * dt;
    pulse.alpha = Math.max(0, 1 - pulse.radius / pulse.maxRadius);

    // Check sector bodies for answering echo
    for (const body of sector.bodies) {
      if (pulse.hitIds.has(body.id)) continue;
      const dist = Math.hypot(body.x - pulse.x, body.y - pulse.y);
      if (dist >= prevR - body.radius && dist <= pulse.radius + body.radius) {
        pulse.hitIds.add(body.id);

        // Reveal hidden outer-rim singularities if pinged directly
        if (!body.revealed) {
          body.revealed = true;
          scanner.lastPingSummary = `ANOMALY DETECTED: ${body.name.toUpperCase()}`;
        } else if (!body.scanned) {
          scanner.lastPingSummary = `ECHO RETURN: ${body.name.toUpperCase()} (${Math.round(dist)} km)`;
        }

        body.echoPulse = 1.0;
        scanner.echoes.push({
          bodyId: body.id,
          name: body.name,
          x: body.x,
          y: body.y,
          angle: Math.atan2(body.y - ship.y, body.x - ship.x),
          dist,
          color: body.scanned ? '#4ee69a' : body.kind === 'singularity' ? '#c28fff' : '#f5b94c',
          life: 2.6,
          maxLife: 2.6,
          radius: body.radius + 16,
        });
        scanner.oscilloscopeEnergy = Math.min(1.2, scanner.oscilloscopeEnergy + 0.45);
        if (audio) audio.playEchoAnswer(body.scanned);
      }
    }

    // Check rich crystal asteroids to fracture ore & fuel shards
    for (const ast of sector.asteroids) {
      if (!ast.rich || ast.mined || pulse.hitIds.has(ast.id)) continue;
      const dist = Math.hypot(ast.x - pulse.x, ast.y - pulse.y);
      if (dist <= pulse.radius + ast.radius && dist <= 520) {
        pulse.hitIds.add(ast.id);
        ast.mined = true;
        const count = 3;
        for (let k = 0; k < count; k++) {
          const ang = (k / count) * Math.PI * 2 + Math.random();
          ship.lootShards.push({
            x: ast.x + Math.cos(ang) * 14,
            y: ast.y + Math.sin(ang) * 14,
            vx: Math.cos(ang) * 52,
            vy: Math.sin(ang) * 52,
            ore: Math.max(2, Math.round(ast.oreYield / count)),
            fuel: k === 0 ? ast.fuelYield : 0,
            color: ast.fuelYield > 0 && k === 0 ? '#f5b94c' : '#6ff2ff',
            life: 16,
          });
        }
        scanner.lastPingSummary = `ORE CRYSTALS FRACTURED (+${ast.oreYield} ORE)`;
      }
    }

    if (pulse.radius >= pulse.maxRadius) {
      scanner.pulses.splice(i, 1);
    }
  }

  // Decay echo markers and body rings
  for (let i = scanner.echoes.length - 1; i >= 0; i--) {
    const e = scanner.echoes[i];
    e.life -= dt;
    e.radius += 28 * dt;
    if (e.life <= 0) scanner.echoes.splice(i, 1);
  }
  for (const body of sector.bodies) {
    if (body.echoPulse > 0) body.echoPulse = Math.max(0, body.echoPulse - dt * 0.7);
  }

  // Orbital resonance lock-on scan when close to an unscanned body
  let lockCandidate = null;
  for (const body of sector.bodies) {
    if (!body.revealed || body.scanned || body.kind === 'gate') continue;
    const dist = Math.hypot(body.x - ship.x, body.y - ship.y);
    if (dist <= body.scanRadius + 42) {
      lockCandidate = body;
      break;
    }
  }

  const wantsLock = Boolean(lockCandidate && (input.scanHold || input.interactHold || input.autoLock));
  if (lockCandidate && wantsLock) {
    scanner.activeBeamTarget = lockCandidate;
    lockCandidate.scanProgress = Math.min(1, lockCandidate.scanProgress + dt / specs.orbitalLockTime);
    scanner.oscilloscopeEnergy = 0.85;
    scanner.lastPingSummary = `ORBITAL SCAN: ${lockCandidate.name.toUpperCase()} ${Math.round(lockCandidate.scanProgress * 100)}%`;

    if (audio) audio.playLockTick(lockCandidate.scanProgress);

    if (lockCandidate.scanProgress >= 1) {
      lockCandidate.scanned = true;
      lockCandidate.echoPulse = 1.0;
      scanner.activeBeamTarget = null;
      if (onDiscovery) {
        onDiscovery(lockCandidate.orbitalDiscoveryKey, lockCandidate);
      }
    }
  } else {
    scanner.activeBeamTarget = null;
    // Gently decay incomplete scans so player keeps partial progress briefly
    for (const body of sector.bodies) {
      if (!body.scanned && body.scanProgress > 0) {
        body.scanProgress = Math.max(0, body.scanProgress - dt * 0.14);
      }
    }
  }
}
