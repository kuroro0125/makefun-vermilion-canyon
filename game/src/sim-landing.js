// VERMILION CANYON GP — landing evaluation (mesa strip + PAPI zone).
//
// Touchdown is judged on four things a pilot can actually control:
// lateral offset from centreline, sink rate at contact, heading
// alignment with the strip, and where in the touchdown zone the wheels
// meet the ground. Grades: GREASED / GOOD / FIRM / ROUGH, or a crash
// with a plain-language reason. Score bonus = grade points + remaining
// fuel + time under par, added to state.score at touchdown.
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

  var GRADE_POINTS = { GREASED: 500, GOOD: 350, FIRM: 220, ROUGH: 120 };

  // evaluate(state) -> result object, pure: reads the plane/runway and
  // judges the touchdown that would happen right now. Used by the sim
  // at contact and directly by the selftest for grade coverage.
  function evaluate(state) {
    var p = state.plane;
    var rw = state.course.runway;
    var loc = VC.sim.runwayLocal(state, p.x, p.z);
    var sink = Math.max(0, -p.vy);
    var headingDiff = Math.abs(wrapAngle(p.heading - rw.heading));
    // Touchdown zone: first third of the strip past the threshold.
    var zoneStart = -rw.len / 2 + 30;
    var zoneEnd = -rw.len / 2 + rw.len / 3;
    var inZone = loc.along >= zoneStart && loc.along <= zoneEnd;
    var onStrip = Math.abs(loc.along) <= rw.len / 2 &&
      Math.abs(loc.lateral) <= rw.wid / 2;

    var result = {
      grade: null, bonus: 0, crashed: false, reason: null,
      sink: sink, lateral: loc.lateral, along: loc.along,
      headingDiff: headingDiff, inZone: inZone, onStrip: onStrip,
      speed: p.speed
    };

    if (!onStrip) {
      result.crashed = true;
      result.reason = Math.abs(loc.lateral) > rw.wid / 2
        ? 'touched down off the side of the strip'
        : 'ran out of strip';
      return result;
    }
    if (sink > 9) {
      result.crashed = true;
      result.reason = 'sank at ' + sink.toFixed(1) + ' m/s — gear collapsed';
      return result;
    }
    if (headingDiff > 0.65) {
      result.crashed = true;
      result.reason = 'landed across the strip, not along it';
      return result;
    }
    if (p.speed > 92) {
      result.crashed = true;
      result.reason = 'touched down far too fast';
      return result;
    }

    // Quality score 0..100, then grade bands. Each factor is forgiving
    // in the middle and steep at the edges, like a check pilot.
    var q = 100;
    q -= clamp(Math.abs(loc.lateral) / (rw.wid / 2), 0, 1) * 30;
    q -= clamp(sink / 9, 0, 1) * 34;
    q -= clamp(headingDiff / 0.65, 0, 1) * 20;
    if (!inZone) {
      var over = loc.along < zoneStart
        ? (zoneStart - loc.along) : (loc.along - zoneEnd);
      q -= clamp(over / 220, 0, 1) * 16;
    }
    if (p.speed > 62) q -= clamp((p.speed - 62) / 30, 0, 1) * 8;
    result.quality = Math.round(clamp(q, 0, 100));

    if (sink <= 2.2 && Math.abs(loc.lateral) <= 6 &&
        headingDiff <= 0.12 && inZone) {
      result.grade = 'GREASED';
    } else if (result.quality >= 72) {
      result.grade = 'GOOD';
    } else if (result.quality >= 50) {
      result.grade = 'FIRM';
    } else {
      result.grade = 'ROUGH';
    }

    var fuelBonus = Math.round(p.fuel) * 2;
    var timeBonus = Math.max(0, Math.round(state.contract.par - state.time)) * 5;
    result.fuelBonus = fuelBonus;
    result.timeBonus = timeBonus;
    result.bonus = GRADE_POINTS[result.grade] + fuelBonus + timeBonus;
    return result;
  }

  // touchdown(state, ground, events): called by the sim the step the
  // gear meets the ground in 'land' mode. Settles mode/score/message.
  function touchdown(state, ground, events) {
    var result = evaluate(state);
    // Off-strip ground contact is a terrain crash even if the numbers
    // above (judged against the strip rectangle) said otherwise.
    if (!ground.onStrip && !result.crashed) {
      result.crashed = true;
      result.reason = 'terrain impact short of the strip';
      result.grade = null;
      result.bonus = 0;
    }
    state.landResult = result;
    if (result.crashed) {
      VC.sim.crash(state, result.reason, events);
      return result;
    }
    state.score += result.bonus;
    state.mode = 'done';
    state.plane.onGround = true;
    VC.sim.setMsg(state, result.grade + ' LANDING +' + result.bonus, 5);
    events.push('landed');
    return result;
  }

  VC.landing = {
    evaluate: evaluate,
    touchdown: touchdown,
    GRADE_POINTS: GRADE_POINTS
  };
  // Also reachable through the sim namespace for callers that only
  // know the contract-level API.
  if (VC.sim) VC.sim.evaluateLanding = evaluate;
})();
