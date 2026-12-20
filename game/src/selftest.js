// VERMILION CANYON GP — pure-logic selftest (?selftest=1).
//
// run() -> {pass, fail, lines[]} where each line is "PASS name — detail"
// or "FAIL name — detail". Covers: catalogue sizes, course-generation
// bounds across contracts/seeds (leg length, heading-change cap,
// altitude band, exactly one golden ring), the autopilot actually
// clearing every ring and landing on several contracts/seeds (the
// core-loop proof), score visibly incrementing and never decreasing,
// stall entry + recovery, landing grade bands incl. crash cases,
// save roundtrip on a throwaway key, and compass wrap.
(function () {
  'use strict';
  var VC = (window.VC = window.VC || {});

  function wrapAngle(a) {
    if (VC.util && VC.util.wrapAngle) return VC.util.wrapAngle(a);
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function run() {
    var lines = [];
    var pass = 0, fail = 0;
    function check(name, ok, detail) {
      if (ok) { pass++; lines.push('PASS ' + name + ' — ' + detail); }
      else { fail++; lines.push('FAIL ' + name + ' — ' + detail); }
    }

    var contracts = VC.data.CONTRACTS;
    var aircraft = VC.data.AIRCRAFT;
    var sparrow = aircraft[0];

    check('catalogue',
      contracts.length === 16 && aircraft.length === 6 &&
        VC.data.ACHIEVEMENTS.length === 16,
      contracts.length + ' contracts, ' + aircraft.length +
        ' aircraft, ' + VC.data.ACHIEVEMENTS.length + ' achievements');

    // ---- course generation bounds -----------------------------------
    var boundsOk = true, boundsDetail = '';
    var seeds = [1, 7, 42, 2026];
    outer:
    for (var ci = 0; ci < contracts.length; ci++) {
      for (var si = 0; si < seeds.length; si++) {
        var c = contracts[ci];
        var courseSeed = seeds[si] * 31 + ci;
        var course = VC.course.genCourse(c, courseSeed);
        var golden = 0;
        for (var gi = 0; gi < course.gates.length; gi++) {
          var g = course.gates[gi];
          if (g.golden) golden++;
          if (g.y < 140 || g.y > 300) {
            boundsOk = false;
            boundsDetail = c.id + ' gate altitude ' + g.y.toFixed(0);
            break outer;
          }
          // Ring altitude floor vs real terrain: a ring must never
          // hang inside or just above a mesa shoulder (plateau
          // terrain reaches ~314 m, above the whole altitude band).
          if (VC.terrain && VC.terrain.heightAt) {
            var gateGround = VC.terrain.heightAt(g.x, g.z, courseSeed);
            if (g.y < gateGround + 50) {
              boundsOk = false;
              boundsDetail = c.id + ' gate ' + gi + ' only ' +
                (g.y - gateGround).toFixed(0) + 'm above terrain';
              break outer;
            }
          }
          if (gi > 0) {
            var prev = course.gates[gi - 1];
            var leg = Math.sqrt(Math.pow(g.x - prev.x, 2) +
              Math.pow(g.z - prev.z, 2));
            if (leg < Math.max(420, c.legMin) - 0.5) {
              boundsOk = false;
              boundsDetail = c.id + ' leg ' + leg.toFixed(0) + 'm too short';
              break outer;
            }
            var dh = Math.abs(wrapAngle(g.heading - prev.heading));
            if (dh > c.dMax + 0.001) {
              boundsOk = false;
              boundsDetail = c.id + ' heading change ' + dh.toFixed(3) +
                ' > dMax ' + c.dMax;
              break outer;
            }
          }
        }
        if (golden !== 1 || course.gates.length !== c.gates) {
          boundsOk = false;
          boundsDetail = c.id + ' golden=' + golden +
            ' gates=' + course.gates.length;
          break outer;
        }
        // Runway must sit on flat low ground, graded at/above the
        // terrain under it (never buried), with a clear approach.
        if (VC.terrain && VC.terrain.heightAt) {
          var rw = course.runway;
          var rfx = Math.sin(rw.heading), rfz = -Math.cos(rw.heading);
          var stripMin = Infinity, stripMax = -Infinity, approachMax = -Infinity;
          for (var sa = -rw.len / 2; sa <= rw.len / 2; sa += 22) {
            var sy = VC.terrain.heightAt(rw.x + rfx * sa, rw.z + rfz * sa,
              courseSeed);
            stripMin = Math.min(stripMin, sy);
            stripMax = Math.max(stripMax, sy);
          }
          for (var back = 880; back >= 0; back -= 80) {
            var aa = -rw.len / 2 - back;
            approachMax = Math.max(approachMax, VC.terrain.heightAt(
              rw.x + rfx * aa, rw.z + rfz * aa, courseSeed));
          }
          if (rw.y < stripMax - 0.5 || rw.y > 40 ||
              stripMax - stripMin > 20 || approachMax > rw.y + 30) {
            boundsOk = false;
            boundsDetail = c.id + ' runway y=' + rw.y.toFixed(0) +
              ' stripTerrain=' + stripMin.toFixed(0) + '..' +
              stripMax.toFixed(0) + ' approachMax=' +
              approachMax.toFixed(0);
            break outer;
          }
        }
      }
    }
    check('course-bounds', boundsOk,
      boundsOk ? 'legs >= legMin, heading change <= dMax, altitude ' +
        '140..300 and >=50m above terrain, one golden ring, runway ' +
        'flat/low/not buried with clear approach, ' +
        contracts.length + ' contracts x ' +
        seeds.length + ' seeds' : boundsDetail);

    // Determinism: same seed, same course, bit for bit.
    var a1 = VC.course.genCourse(contracts[9], 777);
    var a2 = VC.course.genCourse(contracts[9], 777);
    check('course-deterministic',
      JSON.stringify(a1.gates) === JSON.stringify(a2.gates) &&
        a1.runway.x === a2.runway.x,
      'seed 777 regenerates identical gates/runway');

    // ---- autopilot clears rings and lands ------------------------------
    // The core-loop proof: fly whole contracts hands-off at 30 Hz.
    // Score must strictly increase at ring events and never decrease.
    function flyContract(contract, ac, seed, maxSeconds) {
      var state = VC.sim.newFlight(contract, ac, seed);
      var dt = 1 / 30;
      var lastScore = 0, monotonic = true, sawIncrease = false;
      var steps = Math.floor(maxSeconds / dt);
      for (var i = 0; i < steps; i++) {
        var events = VC.sim.step(state, VC.autopilot.inputFor(state), dt);
        if (state.score < lastScore) monotonic = false;
        if (state.score > lastScore) sawIncrease = true;
        lastScore = state.score;
        if (events.indexOf('gate') >= 0 || events.indexOf('golden') >= 0) {
          if (!(state.score > 0)) monotonic = false;
        }
        if (state.mode === 'done' || state.mode === 'crash') break;
      }
      return { state: state, monotonic: monotonic, sawIncrease: sawIncrease };
    }

    var flights = [
      { c: contracts[0], ac: sparrow, seed: contracts[0].seed },
      { c: contracts[5], ac: sparrow, seed: 4242 },
      { c: contracts[10], ac: sparrow, seed: 9001 },
      { c: contracts[15], ac: sparrow, seed: contracts[15].seed },
      { c: contracts[7], ac: aircraft[3], seed: 31337 }
    ];
    flights.forEach(function (f) {
      var r = flyContract(f.c, f.ac, f.seed, f.c.par * 2.6);
      var s = r.state;
      // Fuel must bind (land with a minority of the tank, not most
      // of it, and not dry) and on-line thermals must actually fire.
      // Faster unlock airframes finish sooner and legitimately keep
      // more fuel, so their ceiling is looser than the Sparrow's.
      var fuelPct = 100 * s.plane.fuel / f.c.fuel;
      var fuelCeiling = f.ac === sparrow ? 45 : 55;
      check('autopilot-' + f.c.id,
        s.mode === 'done' && s.stats.gatesHit === f.c.gates &&
          s.stats.misses === 0 && r.monotonic && r.sawIncrease &&
          fuelPct > 12 && fuelPct < fuelCeiling &&
          s.stats.thermals >= 1,
        f.c.name + ': mode=' + s.mode + ' rings ' + s.stats.gatesHit +
          '/' + f.c.gates + ' misses=' + s.stats.misses +
          ' score=' + s.score + ' time=' + s.time.toFixed(0) +
          's par=' + f.c.par + ' fuelLeft=' + fuelPct.toFixed(0) +
          '% thermals=' + s.stats.thermals + ' grade=' +
          (s.landResult ? s.landResult.grade : 'none') +
          (s.crashReason ? ' crash=' + s.crashReason : ''));
    });

    // ---- stall entry and recovery --------------------------------------
    (function () {
      // Idle throttle in level flight must decay through the stall
      // (idle target speed is below stall), not cruise forever.
      var idle = VC.sim.newFlight(contracts[0], sparrow, 55);
      idle.plane.y = 340;
      idle.plane.speed = sparrow.cruise;
      idle.plane.pitch = 0;
      var idleStalled = false;
      for (var k = 0; k < 30 * 15 && !idleStalled; k++) {
        var evIdle = VC.sim.step(idle,
          { pitch: 0, turn: 0, throttleDelta: 0, throttle: 0, boost: false },
          1 / 30);
        if (evIdle.indexOf('stall') >= 0 || idle.stall) idleStalled = true;
      }
      var state = VC.sim.newFlight(contracts[0], sparrow, 55);
      state.plane.speed = sparrow.stall - 6;
      state.plane.pitch = 0.4;
      var sawStall = false;
      for (var i = 0; i < 30; i++) {
        var ev = VC.sim.step(state,
          { pitch: 1, turn: 0, throttleDelta: 0, throttle: 0.4, boost: false },
          1 / 30);
        if (ev.indexOf('stall') >= 0 || state.stall) sawStall = true;
      }
      // Recover: nose down, full power.
      for (var j = 0; j < 240 && state.plane.speed <= sparrow.stall + 4; j++) {
        VC.sim.step(state,
          { pitch: -0.7, turn: 0, throttleDelta: 0, throttle: 1, boost: false },
          1 / 30);
      }
      check('stall-recover',
        idleStalled && sawStall && !state.stall &&
          state.plane.speed > sparrow.stall + 4,
        'idle-throttle stall=' + idleStalled + ' stalled=' + sawStall +
          ' recovered speed=' +
          state.plane.speed.toFixed(0) + ' stall speed=' + sparrow.stall);
    })();

    // ---- landing grades ---------------------------------------------------
    (function () {
      function touchdownState(along, lateral, vy, headingOff, speed) {
        var state = VC.sim.newFlight(contracts[0], sparrow, 99);
        var rw = state.course.runway;
        var fx = Math.sin(rw.heading), fz = -Math.cos(rw.heading);
        state.mode = 'land';
        state.plane.x = rw.x + fx * along + (-fz) * lateral;
        state.plane.z = rw.z + fz * along + fx * lateral;
        state.plane.y = rw.y + 1.6;
        state.plane.vy = vy;
        state.plane.heading = rw.heading + headingOff;
        state.plane.speed = speed;
        return state;
      }
      var rwLen = VC.sim.newFlight(contracts[0], sparrow, 99).course.runway.len;
      var zone = -rwLen / 2 + 110;
      var greased = VC.landing.evaluate(touchdownState(zone, 2, -1.2, 0.03, 48));
      var firm = VC.landing.evaluate(touchdownState(zone + 150, 13, -5.5, 0.3, 58));
      var hardCrash = VC.landing.evaluate(touchdownState(zone, 0, -11, 0, 50));
      var sideCrash = VC.landing.evaluate(touchdownState(zone, 60, -2, 0, 50));
      check('landing-grades',
        greased.grade === 'GREASED' && greased.bonus > 0 &&
          (firm.grade === 'FIRM' || firm.grade === 'ROUGH' ||
           firm.grade === 'GOOD') &&
          hardCrash.crashed && sideCrash.crashed,
        'greased=' + greased.grade + ' (+' + greased.bonus + ') firm=' +
          firm.grade + ' hard=' + (hardCrash.crashed ? 'crash' : hardCrash.grade) +
          ' off-strip=' + (sideCrash.crashed ? 'crash' : sideCrash.grade));
    })();

    // ---- save roundtrip (throwaway key, never touches the real save) -----
    (function () {
      var key = 'vermilion-canyon-gp-selftest';
      var save = VC.save.defaultSave();
      save.stars.c01 = 3;
      save.best.c01 = 2400;
      save.totals.flights = 4;
      VC.save.store(save, key);
      var back = VC.save.load(key);
      VC.save.remove(key);
      check('save-roundtrip',
        back.stars.c01 === 3 && back.best.c01 === 2400 &&
          back.totals.flights === 4 &&
          back.unlocked.indexOf('sparrow') >= 0 &&
          VC.save.totalStars(back) === 3,
        'stars/best/totals/unlocked survive store+load');
    })();

    // ---- compass wrap -------------------------------------------------------
    (function () {
      var ok = Math.abs(wrapAngle(Math.PI * 3) + Math.PI) < 0.001 ||
               Math.abs(wrapAngle(Math.PI * 3) - Math.PI) < 0.001;
      ok = ok && Math.abs(wrapAngle(-Math.PI * 1.5) - Math.PI / 2) < 0.001;
      ok = ok && Math.abs(wrapAngle(0.3) - 0.3) < 0.001;
      check('compass-wrap', ok, 'wrapAngle maps to [-PI, PI]');
    })();

    lines.push((fail === 0 ? 'ALL PASS' : 'FAILURES PRESENT') +
      ' — ' + pass + ' passed, ' + fail + ' failed');
    return { pass: pass, fail: fail, lines: lines };
  }

  VC.selftest = { run: run };
})();
