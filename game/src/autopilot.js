// VERMILION CANYON GP — autopilot.
//
// Aim-through pursuit: the steering target is a point beyond the next
// ring along its travel direction, so the plane crosses the ring
// centre instead of arriving at it and then turning. Heading control
// compensates for wind (desired ground track minus wind vector),
// pitch control tracks a desired climb angle with speed protection,
// and throttle is set from the inverse of the sim's speed model.
// Landing flies a profile to the touchdown zone with a flare, and
// goes around if it arrives too high or too fast over the strip.
//
// This drives the title attract mode and is the proof in the selftest
// that every course is actually clearable at the reference turn rate.
(function () {
  'use strict';
  var VC = (window.VC = window.VC || {});

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function wrapAngle(a) {
    if (VC.util && VC.util.wrapAngle) return VC.util.wrapAngle(a);
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  // Throttle that makes the sim's target speed equal `desired`,
  // plus a proportional correction on the current speed error.
  function throttleFor(state, desired) {
    var ac = state.aircraft;
    // Inverse of sim.js: target = lerp(stall - 4, cruise * 1.25, thr).
    var idleSpeed = ac.stall - 4;
    var span = ac.cruise * 1.25 - idleSpeed;
    var base = span > 0 ? (desired - idleSpeed) / span : 0.7;
    return clamp(base + (desired - state.plane.speed) * 0.014, 0, 1);
  }

  // Heading input to fly the ground track toward (tx,tz), wind-aware.
  function turnToward(state, tx, tz) {
    var p = state.plane;
    var dx = tx - p.x, dz = tz - p.z;
    var dist = Math.sqrt(dx * dx + dz * dz) || 1;
    var vx = dx / dist * p.speed - state.wind.x;
    var vz = dz / dist * p.speed - state.wind.z;
    var desired = Math.atan2(vx, -vz);
    var err = wrapAngle(desired - p.heading);
    return { turn: clamp(err * 2.6, -1, 1), err: err, dist: dist };
  }

  // Pitch input to reach altitude ty over horizontal distance dist.
  function pitchToward(state, ty, dist, maxSink) {
    var p = state.plane;
    var dy = ty - p.y;
    var vyWant = clamp(dy * 0.28, -(maxSink || 14), 12);
    var angleVy = Math.asin(clamp(vyWant / Math.max(20, p.speed), -0.55, 0.55));
    var angleGeo = Math.atan2(dy, Math.max(60, dist)) * 0.9;
    var desired = Math.abs(angleVy) > Math.abs(angleGeo) ? angleVy : angleGeo;
    desired = clamp(desired, -0.48, 0.48);
    return clamp(desired / 0.6 + (desired - p.pitch) * 1.4, -1, 1);
  }

  // Altitude needed NOW so that, climbing at `grad`, the plane clears
  // every sampled terrain point ahead by `clearance`. Samples along
  // the current heading (where the plane is actually going while it
  // turns), discounted by distance: a ridge 500 m out does not demand
  // an immediate climb, a shoulder 120 m out does. Returns -Infinity
  // when no terrain function is available.
  function terrainClearY(state, clearance, grad) {
    if (!VC.sim || !VC.sim.terrainY) return -Infinity;
    var p = state.plane;
    var fx = Math.sin(p.heading), fz = -Math.cos(p.heading);
    var need = VC.sim.terrainY(state, p.x, p.z) + clearance * 0.75;
    var dists = [110, 220, 340, 470, 610];
    for (var i = 0; i < dists.length; i++) {
      var d = dists[i];
      var g = VC.sim.terrainY(state, p.x + fx * d, p.z + fz * d);
      need = Math.max(need, g + clearance - d * grad);
    }
    return need;
  }

  function gateInput(state) {
    var p = state.plane;
    var ac = state.aircraft;
    var gate = state.course.gates[state.gateIdx];
    if (!gate) return landingInput(state);

    var dx = gate.x - p.x, dz = gate.z - p.z;
    var dist = Math.sqrt(dx * dx + dz * dz);
    // Aim through the ring: target beyond the centre along its normal.
    var through = clamp(dist * 0.4, 0, 120);
    var tx = gate.x + gate.nx * through;
    var tz = gate.z + gate.nz * through;
    var ty = gate.y;

    // Terrain-avoidance lookahead: climb early over a shoulder on the
    // way to the ring, then settle back onto ring altitude. Capped
    // relative to the ring so avoidance never balloons the plane far
    // above the course, and disabled on short final to the ring
    // (course gen guarantees the ring itself clears its terrain, so
    // committing to the centre is the safe line there).
    var imminent = false;
    if (dist > 240) {
      var clearY = terrainClearY(state, 44, 0.20);
      if (clearY > ty) ty = Math.min(clearY, gate.y + 85);
      imminent = p.y < clearY - 6;
    }

    var steer = turnToward(state, tx, tz);
    var pitch = pitchToward(state, ty, dist, 14);
    var desiredSpeed = ac.cruise;
    // Slow a little for very tight rings so the line stays precise.
    if (gate.r < 23) desiredSpeed = Math.max(ac.stall + 20, ac.cruise - 6);

    var boost = false;
    if (p.speed < ac.stall + 9) {
      // Speed protection beats altitude: flatten out and pour it on.
      pitch = Math.min(pitch, -0.05);
      desiredSpeed = ac.cruise + 8;
      boost = p.speed < ac.stall + 5;
    } else if (p.speed > desiredSpeed + 16) {
      pitch = clamp(pitch + 0.18, -1, 1); // trade speed for height
    }
    // Shoulder truly imminent and speed is healthy: clearance beats
    // ring-centre accuracy, climb decisively now.
    if (imminent && p.speed > ac.stall + 9) {
      pitch = Math.max(pitch, 0.42);
    }

    return {
      pitch: pitch,
      turn: steer.turn,
      throttleDelta: 0,
      throttle: throttleFor(state, desiredSpeed),
      boost: boost
    };
  }

  function landingInput(state) {
    var p = state.plane;
    var ac = state.aircraft;
    var rw = state.course.runway;
    var loc = VC.sim.runwayLocal(state, p.x, p.z);
    var fx = Math.sin(rw.heading), fz = -Math.cos(rw.heading);
    var touchAlong = -rw.len / 2 + 110;
    var fixAlong = -rw.len / 2 - 620;
    var fixX = rw.x + fx * fixAlong;
    var fixZ = rw.z + fz * fixAlong;
    var fixY = rw.y + 128;
    var approachSpeed = Math.max(46, ac.stall + 15);
    var headingDiff = Math.abs(wrapAngle(p.heading - rw.heading));

    if (p.onGround) {
      return { pitch: -0.2, turn: clamp(wrapAngle(rw.heading - p.heading) * 2, -1, 1),
        throttleDelta: 0, throttle: 0, boost: false };
    }

    // Phase management: 'fix' = reposition to the approach fix,
    // 'final' = fly the profile. Stored on the state (underscore =
    // internal), reset whenever a fresh flight starts.
    if (!state._apPhase) {
      state._apPhase = (Math.abs(loc.lateral) > 130 || headingDiff > 0.85)
        ? 'fix' : 'final';
    }
    // Too high/fast over the strip, floated deep past the zone, or
    // sailed past the far end: go around rather than force it.
    if (state._apPhase === 'final' &&
        ((loc.along > touchAlong + 170 && p.y > rw.y + 30) ||
         (loc.along > touchAlong + 240 && p.y > rw.y + 7) ||
         (loc.along > rw.len / 2 + 140 && p.y > rw.y + 18))) {
      state._apPhase = 'fix';
    }

    if (state._apPhase === 'fix') {
      var toFix = turnToward(state, fixX, fixZ);
      // Repositioning (especially a go-around turn back) can swing
      // the nose across a canyon wall: the fix altitude is a floor,
      // terrain lookahead can raise it.
      var fixTargetY = Math.max(fixY, terrainClearY(state, 50, 0.20));
      var pitchFix = pitchToward(state, fixTargetY, toFix.dist, 12);
      var spdFix = Math.max(52, ac.stall + 20);
      if (p.speed < ac.stall + 9) pitchFix = Math.min(pitchFix, -0.05);
      if (toFix.dist < 240 && headingDiff < 0.75) state._apPhase = 'final';
      return {
        pitch: pitchFix, turn: toFix.turn, throttleDelta: 0,
        throttle: throttleFor(state, spdFix), boost: false
      };
    }

    // Final: steer at a point on the centreline ahead of the plane
    // (never behind it, or the pursuit would circle), fly the profile.
    var aimAlong = clamp(loc.along + 280, touchAlong, rw.len / 2 - 30);
    var aimX = rw.x + fx * aimAlong;
    var aimZ = rw.z + fz * aimAlong;
    var steer = turnToward(state, aimX, aimZ);
    var profileY = rw.y + clamp((touchAlong - loc.along) * 0.15, 1.6, 110);
    // Terrain-aware profile: never descend into a shoulder short of
    // the strip — stay above the ground ahead, then drop in after it.
    var clearProfileY = null;
    if (VC.sim && VC.sim.terrainY && loc.along < touchAlong - 30) {
      var ahead1 = VC.sim.terrainY(state,
        p.x + Math.sin(p.heading) * 130, p.z - Math.cos(p.heading) * 130);
      var ahead2 = VC.sim.terrainY(state,
        p.x + Math.sin(p.heading) * 260, p.z - Math.cos(p.heading) * 260);
      var ahead3 = VC.sim.terrainY(state,
        p.x + Math.sin(p.heading) * 400, p.z - Math.cos(p.heading) * 400);
      var below = VC.sim.terrainY(state, p.x, p.z);
      var clearY = Math.max(ahead1, ahead2, ahead3, below) + 17;
      if (clearY > profileY) {
        // No artificial cap: capping the profile below a real
        // shoulder just flies the plane into it. If the shoulder
        // keeps the plane too high over the strip, the go-around
        // logic above sends it back to the fix instead.
        profileY = clearY;
        clearProfileY = profileY;
      }
    }
    var heightAbove = p.y - (rw.y + 1.6);
    var vyWant;
    if (loc.along > touchAlong - 160) {
      // Short final: sink rate from height vs distance left to the
      // touchdown window, so the plane arrives instead of floating
      // the length of the strip. Gentle once truly low (the flare).
      var remaining = Math.max(90, (touchAlong + 130) - loc.along);
      vyWant = clamp(-(heightAbove / remaining) * p.speed, -7.5, -1.3);
      if (heightAbove < 3) vyWant = clamp(vyWant, -2.2, -0.9);
    } else {
      vyWant = clamp(-0.15 * p.speed + (profileY - p.y) * 0.30, -9.5, 3.5);
      if (clearProfileY != null && p.y < clearProfileY + 8) {
        // Shoulder ahead: clearance beats the glide profile.
        vyWant = Math.max(vyWant,
          clamp((clearProfileY - p.y) * 0.4, -1, 6));
      }
    }
    var desiredPitch = Math.asin(clamp(vyWant / Math.max(20, p.speed), -0.5, 0.5));
    var pitch = clamp(desiredPitch / 0.6 + (desiredPitch - p.pitch) * 1.4, -1, 1);

    var desiredSpeed = loc.along < -rw.len / 2 - 480
      ? Math.max(54, ac.stall + 22) : approachSpeed;
    if (p.speed < ac.stall + 7) {
      // Never stall on final: nose down, power up, accept the sink.
      pitch = Math.min(pitch, -0.08);
      desiredSpeed = ac.stall + 18;
    }

    return {
      pitch: pitch, turn: steer.turn, throttleDelta: 0,
      throttle: throttleFor(state, desiredSpeed), boost: false
    };
  }

  // inputFor(state) -> input for VC.sim.step.
  function inputFor(state) {
    if (!state || !state.plane) {
      return { pitch: 0, turn: 0, throttleDelta: 0, throttle: 0.7, boost: false };
    }
    if (state.mode === 'land' || state.gateIdx >= state.course.gates.length) {
      return landingInput(state);
    }
    return gateInput(state);
  }

  VC.autopilot = { inputFor: inputFor };
})();
