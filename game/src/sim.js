// VERMILION CANYON GP — flight simulation core.
//
// Deterministic: seeded weather/turbulence only, no Date, no
// Math.random. step(state, input, dt) advances the plane, resolves
// rings/thermals/stall/terrain, and returns the events it pushed
// (also left in state.events for the HUD/audio to drain):
//   'gate' 'golden' 'miss' 'stall' 'crash' 'landed' 'thermal'
// Score visibly increments on every ring (score += ...), combo grows
// the payout, the golden ring pays triple.
//
// Energy model (per contract):
//   dv/dt = (target - v) * 0.35 - 9.8 * sin(pitch) * 0.55
// Climbing bleeds speed, diving buys it back. Below aircraft.stall the
// nose drops, the plane sinks and turns go mushy until speed recovers.
// Heading convention: 0 = north (-z), forward = (sin h, -cos h),
// pitch > 0 climbs, input.turn > 0 turns right, input.pitch > 0 climbs.
(function () {
  'use strict';
  var VC = (window.VC = window.VC || {});

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function wrapAngle(a) {
    if (VC.util && VC.util.wrapAngle) return VC.util.wrapAngle(a);
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  var MAX_PITCH = 0.6;        // rad, hard clamp both ways
  var GATE_BASE = 100;        // points per ring before combo/golden

  function terrainY(state, x, z) {
    if (VC.terrain && VC.terrain.heightAt) {
      var h = VC.terrain.heightAt(x, z, state.seed);
      if (isFinite(h)) return h;
    }
    return 0;
  }

  // Local runway coordinates: along = metres from strip centre along
  // landing direction, lateral = metres right of centreline.
  function runwayLocal(state, x, z) {
    var rw = state.course.runway;
    var fx = Math.sin(rw.heading), fz = -Math.cos(rw.heading);
    var dx = x - rw.x, dz = z - rw.z;
    return {
      along: dx * fx + dz * fz,
      lateral: dx * (-fz) + dz * fx,
      fx: fx, fz: fz
    };
  }

  // Ground height the plane can touch: the graded strip inside its
  // rectangle, raw terrain everywhere else.
  function groundAt(state, x, z) {
    var rw = state.course.runway;
    var loc = runwayLocal(state, x, z);
    if (Math.abs(loc.along) <= rw.len / 2 + 4 &&
        Math.abs(loc.lateral) <= rw.wid / 2 + 4) {
      return { y: rw.y, onStrip: true, loc: loc };
    }
    return { y: terrainY(state, x, z), onStrip: false, loc: loc };
  }

  function setMsg(state, text, dur) {
    state.msg = text;
    state.msgT = dur == null ? 2.4 : dur;
  }

  // newFlight(contract, aircraft, seed) -> fresh state in 'play' mode.
  // The title attract sets state.mode = 'title' and feeds autopilot
  // input; the sim then loops rings instead of ending the flight.
  function newFlight(contract, aircraft, seed) {
    var useSeed = (seed == null ? contract.seed : seed) | 0;
    var course = VC.course.genCourse(contract, useSeed);

    var weather = { name: 'Clear Dawn', turb: 0.12, windMul: 1, vis: 1 };
    var weatherIdx = ((useSeed % 8) + 8) % 8;
    if (VC.data && VC.data.WEATHERS && VC.data.WEATHERS.length) {
      weather = VC.data.WEATHERS[weatherIdx % VC.data.WEATHERS.length];
    }
    var windMul = weather.windMul == null ? 1 : weather.windMul;

    var start = course.start;
    return {
      mode: 'play',
      contract: contract,
      aircraft: aircraft,
      course: course,
      seed: useSeed,
      plane: {
        x: start.x, y: start.y, z: start.z,
        heading: start.heading, pitch: 0, roll: 0,
        speed: aircraft.cruise, throttle: 0.72,
        fuel: contract.fuel, vy: 0, onGround: false
      },
      gateIdx: 0,
      score: 0,
      time: 0,
      combo: 0,
      stall: false,
      msg: contract.name + ' — thread the rings!',
      msgT: 3.2,
      events: [],
      wind: { x: contract.wind.x * windMul, z: contract.wind.z * windMul },
      weather: weather,
      weatherIdx: weatherIdx,
      landResult: null,
      crashReason: null,
      stats: {
        gatesHit: 0, golden: 0, maxCombo: 0, misses: 0,
        thermals: 0, stalled: false, bestGateScore: 0
      },
      // internals (underscore = not part of the public contract)
      _prevGateSide: null,
      _thermalCd: 0,
      _stallEventCd: 0,
      _turbPhase: (useSeed % 628) / 100
    };
  }

  function crash(state, reason, events) {
    if (state.mode === 'title') {
      // Attract mode must never end in a fireball on the title screen:
      // lift the plane clear and let the autopilot sort it out.
      var g = groundAt(state, state.plane.x, state.plane.z);
      state.plane.y = g.y + 60;
      state.plane.pitch = Math.max(state.plane.pitch, 0.15);
      state.plane.speed = Math.max(state.plane.speed, state.aircraft.cruise);
      return;
    }
    state.mode = 'crash';
    state.crashReason = reason;
    setMsg(state, 'CRASH — ' + reason, 5);
    events.push('crash');
  }

  function awardGate(state, gate, events) {
    state.combo += 1;
    state.stats.maxCombo = Math.max(state.stats.maxCombo, state.combo);
    state.stats.gatesHit += 1;
    var pts = GATE_BASE + Math.min(150, (state.combo - 1) * 15);
    if (gate.golden) {
      pts *= 3;
      state.stats.golden += 1;
      state.score += pts;
      setMsg(state, 'GOLDEN RING +' + pts + '  (combo x' + state.combo + ')');
      events.push('golden');
    } else {
      state.score += pts;
      setMsg(state, 'RING ' + (state.gateIdx + 1) + '/' +
        state.course.gates.length + ' +' + pts +
        (state.combo > 1 ? '  combo x' + state.combo : ''));
      events.push('gate');
    }
    state.stats.bestGateScore = Math.max(state.stats.bestGateScore, pts);
    advanceGate(state);
  }

  function missGate(state, events) {
    state.combo = 0;
    state.stats.misses += 1;
    setMsg(state, 'MISSED RING ' + (state.gateIdx + 1) + ' — combo lost');
    events.push('miss');
    advanceGate(state);
  }

  function advanceGate(state) {
    state.gateIdx += 1;
    state._prevGateSide = null;
    if (state.gateIdx >= state.course.gates.length) {
      if (state.mode === 'title') {
        // Attract loop: cut back to the start and fly it again, so the
        // title background never ends, lands, or racks up misses.
        var start = state.course.start;
        state.plane.x = start.x;
        state.plane.y = start.y;
        state.plane.z = start.z;
        state.plane.heading = start.heading;
        state.plane.pitch = 0;
        state.plane.roll = 0;
        state.plane.speed = state.aircraft.cruise;
        state.plane.fuel = state.contract.fuel;
        state.gateIdx = 0;
        state.score = 0;
        state.combo = 0;
        state.time = 0;
      } else {
        state.gateIdx = state.course.gates.length;
        state.mode = 'land';
        setMsg(state, 'ALL RINGS DONE — land on the mesa strip', 4);
      }
    }
  }

  function checkGate(state, prev, events) {
    if (state.mode !== 'play' && state.mode !== 'title') return;
    var gate = state.course.gates[state.gateIdx];
    if (!gate) return;
    var p = state.plane;
    // Signed distance along the ring's travel direction, before/after.
    var sidePrev = (prev.x - gate.x) * gate.nx + (prev.z - gate.z) * gate.nz;
    var sideNow = (p.x - gate.x) * gate.nx + (p.z - gate.z) * gate.nz;
    var dx = p.x - gate.x, dy = p.y - gate.y, dz = p.z - gate.z;
    var dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

    // Forgiving centre capture: threading the middle counts even if a
    // frame step straddles the plane test.
    if (dist <= gate.r * 0.62) { awardGate(state, gate, events); return; }

    if (sidePrev < 0 && sideNow >= 0) {
      // Crossed the ring plane in the racing direction: measure the
      // radial offset at the crossing point (interpolated).
      var t = sidePrev === sideNow ? 0 : -sidePrev / (sideNow - sidePrev);
      var cx = prev.x + (p.x - prev.x) * t;
      var cy = prev.y + (p.y - prev.y) * t;
      var cz = prev.z + (p.z - prev.z) * t;
      var rx = cx - gate.x, ry = cy - gate.y, rz = cz - gate.z;
      var radial = Math.sqrt(rx * rx + ry * ry + rz * rz);
      if (radial <= gate.r) awardGate(state, gate, events);
      else missGate(state, events);
      return;
    }
    // Flew well past the ring without crossing its plane (e.g. wide
    // around it): count the miss so the course can never soft-lock.
    if (sideNow > 340) missGate(state, events);
  }

  function stepOnce(state, input, dt, events) {
    var p = state.plane;
    var ac = state.aircraft;
    var prev = { x: p.x, y: p.y, z: p.z };

    state.time += dt;
    if (state.msgT > 0) state.msgT -= dt;
    if (state._thermalCd > 0) state._thermalCd -= dt;
    if (state._stallEventCd > 0) state._stallEventCd -= dt;

    // --- throttle -------------------------------------------------
    // input.throttle (absolute 0..1) wins when present (autopilot);
    // otherwise throttleDelta: small values are per-frame nudges,
    // larger values are a per-second rate (held key).
    if (input.throttle != null) {
      p.throttle = clamp(input.throttle, 0, 1);
    } else if (input.throttleDelta) {
      var td = input.throttleDelta;
      p.throttle = clamp(p.throttle + (Math.abs(td) < 0.12 ? td : td * dt), 0, 1);
    }
    var hasFuel = p.fuel > 0;
    var effThrottle = hasFuel ? p.throttle : 0;
    var boost = !!(input.boost && hasFuel);

    // --- stall state ----------------------------------------------
    var wasStalled = state.stall;
    if (!state.stall && p.speed < ac.stall) state.stall = true;
    if (state.stall && p.speed > ac.stall + 4) state.stall = false;
    if (state.stall && !wasStalled) {
      state.stats.stalled = true;
      if (state._stallEventCd <= 0) {
        events.push('stall');
        state._stallEventCd = 2.5;
      }
      setMsg(state, 'STALL — nose down, regain speed!', 2.2);
    }

    // --- pitch & turn ----------------------------------------------
    var pitchIn = clamp(input.pitch || 0, -1, 1);
    var turnIn = clamp(input.turn || 0, -1, 1);
    var wantPitch = pitchIn * MAX_PITCH;
    if (state.stall) wantPitch = Math.min(wantPitch, -0.32); // nose drops
    var pitchRate = state.stall ? 1.1 : 2.0;
    p.pitch += clamp(wantPitch - p.pitch, -pitchRate * dt, pitchRate * dt);
    p.pitch = clamp(p.pitch, -MAX_PITCH, MAX_PITCH);

    var authority = clamp(p.speed / ac.cruise, 0.45, 1.05);
    if (state.stall) authority *= 0.45; // mushy controls
    if (p.onGround) authority *= clamp(p.speed / 40, 0, 1);
    p.heading = wrapAngle(p.heading + turnIn * ac.turn * authority * dt);

    var wantRoll = turnIn * 0.95;
    p.roll += clamp(wantRoll - p.roll, -3.2 * dt, 3.2 * dt);

    // Deterministic turbulence: layered sines, scaled by weather.
    var turb = state.weather.turb == null ? 0.1 : state.weather.turb;
    var tt = state.time * 1.7 + state._turbPhase;
    var turbLift = Math.sin(tt * 2.3) * Math.sin(tt * 0.9 + 1.7) * turb * 3.2;
    p.roll += Math.sin(tt * 3.1) * turb * 0.012;

    // --- energy / speed ---------------------------------------------
    // Idle-throttle target sits BELOW stall (stall - 4), so chopping
    // the throttle in level flight really does mush into a stall;
    // recovery needs power and/or a proper dive. (Autopilot's
    // throttleFor inverts this same mapping.)
    var idleSpeed = ac.stall - 4;
    var target = lerp(idleSpeed, ac.cruise * 1.25, effThrottle) +
      (boost ? 18 : 0);
    if (!hasFuel) target = Math.max(40, ac.stall + 9); // dead-stick glide
    var dv = ((target - p.speed) * 0.35 -
      9.8 * Math.sin(p.pitch) * 0.55) * dt;
    p.speed = clamp(p.speed + dv, 10, 98);

    // --- thermals -----------------------------------------------------
    var lift = 0;
    var thermals = state.course.thermals || [];
    for (var i = 0; i < thermals.length; i++) {
      var th = thermals[i];
      var tdx = p.x - th.x, tdz = p.z - th.z;
      if (tdx * tdx + tdz * tdz < th.r * th.r && p.y < th.top) {
        lift = Math.max(lift, th.strength);
      }
    }
    if (lift > 0 && state._thermalCd <= 0) {
      state._thermalCd = 6;
      state.stats.thermals += 1;
      setMsg(state, 'THERMAL +LIFT', 2.0);
      events.push('thermal');
    }

    // --- integrate position ------------------------------------------
    var horiz = p.speed * Math.cos(p.pitch);
    var stallSink = state.stall ? 3 + (ac.stall - p.speed) * 0.55 : 0;
    p.vy = p.speed * Math.sin(p.pitch) + lift + turbLift - stallSink;
    if (p.onGround) p.vy = Math.max(0, p.vy);
    p.x += (Math.sin(p.heading) * horiz + state.wind.x) * dt;
    p.z += (-Math.cos(p.heading) * horiz + state.wind.z) * dt;
    p.y += p.vy * dt;

    // --- fuel ----------------------------------------------------------
    // Burn is tuned so a clean autopilot run lands with roughly a
    // quarter to two-fifths of the tank left: fuel actually binds.
    // Boost more than doubles the cruise burn rate, so holding it
    // down is a real decision, not a free speed button.
    if (hasFuel) {
      p.fuel = Math.max(0, p.fuel -
        (0.55 + 1.05 * effThrottle + (boost ? 1.7 : 0)) * dt);
      if (p.fuel === 0) setMsg(state, 'FUEL EMPTY — glide to the strip!', 3.5);
    }

    // --- rings ---------------------------------------------------------
    checkGate(state, prev, events);
    if (state.mode === 'crash' || state.mode === 'done') return;

    // --- ground contact --------------------------------------------------
    var ground = groundAt(state, p.x, p.z);
    var gearY = ground.y + 1.6;
    if (p.y <= gearY) {
      if (state.mode === 'land' && VC.landing) {
        p.y = gearY;
        VC.landing.touchdown(state, ground, events);
        return;
      }
      if (ground.onStrip && p.vy > -7 && !state.stall) {
        // Rolling on the strip (early touch-and-go or title safety):
        // stay on the gear, bleed speed, allow a climb-out.
        p.y = gearY;
        p.onGround = true;
        p.pitch = Math.max(p.pitch, 0);
        p.speed = Math.max(0, p.speed - 9 * dt);
        if (pitchIn > 0.25 && p.speed > ac.stall + 3) {
          p.onGround = false;
          p.y = gearY + 0.5;
        }
      } else if (state.mode === 'title') {
        crash(state, 'terrain', events); // title branch lifts clear
      } else {
        crash(state, ground.onStrip ? 'hard impact on the strip'
          : 'terrain impact', events);
      }
    } else if (p.y > gearY + 2.5) {
      p.onGround = false;
    }
  }

  // step(state, input, dt): substeps internally so a 30 Hz caller and
  // a 120 Hz caller fly the same plane. Returns events pushed.
  function step(state, input, dt) {
    var events = state.events;
    events.length = 0;
    if (!state || !(dt > 0)) return events;
    if (state.mode !== 'play' && state.mode !== 'land' &&
        state.mode !== 'title') {
      if (state.msgT > 0) state.msgT -= dt;
      return events;
    }
    input = input || {};
    var remaining = Math.min(dt, 0.25);
    while (remaining > 0) {
      var h = Math.min(remaining, 1 / 60);
      stepOnce(state, input, h, events);
      remaining -= h;
      if (state.mode === 'crash' || state.mode === 'done') break;
    }
    return events;
  }

  VC.sim = {
    newFlight: newFlight,
    step: step,
    // Exposed for landing/autopilot/selftest; stable helpers.
    runwayLocal: runwayLocal,
    groundAt: groundAt,
    terrainY: terrainY,
    setMsg: setMsg,
    crash: crash,
    MAX_PITCH: MAX_PITCH
  };
})();
