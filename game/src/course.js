// VERMILION CANYON GP — procedural course generation.
//
// Heading convention (whole game): heading 0 = north = -z, heading
// increases clockwise seen from above (east = +x at heading PI/2).
// Forward vector = (sin h, -cos h); bearing to a target =
// atan2(dx, -dz). Pitch > 0 climbs. Input turn > 0 turns right.
//
// The course follows the canyon itself. Real terrain rises to ~314 m
// on the plateau while the ring altitude band tops out at 300 m, so a
// free random-walk heading drifts over the mesas and hangs rings
// inside (or barely above) rock, and any strip laid on that heading
// ends up buried under plateau terrain. Instead each ring is placed
// over the canyon floor (terrain.canyonCenter plus a smoothed lateral
// offset), the leg heading is the geometric bearing to that ring
// clamped so the heading change never exceeds contract.dMax, and the
// runway is searched along the canyon for flat, low ground with a
// clear approach corridor. Ring altitude additionally respects a
// terrain floor: no ring sits less than ~55 m above the highest
// ground sampled along its neighbouring legs.
//
// Legs: the northward step is at least contract.legMin, so the
// geometric leg length is too. With the reference turn rate
// (0.55 rad/s at ~62 m/s, turn radius ~113 m) a competent pilot (and
// the autopilot) can always make the next ring. Generation is fully
// deterministic from the seed: mulberry32 only, no Date, no
// Math.random.
(function () {
  'use strict';
  var VC = (window.VC = window.VC || {});

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  function rngFor(seed) {
    if (VC.util && VC.util.mulberry32) return VC.util.mulberry32(seed | 0);
    var a = seed | 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function groundY(x, z, seed) {
    if (VC.terrain && VC.terrain.heightAt) {
      var h = VC.terrain.heightAt(x, z, seed);
      if (isFinite(h)) return h;
    }
    return 0;
  }

  // Canyon centre line x at depth z, or null when terrain.js (which
  // owns the channel shape) is not loaded.
  function canyonX(z, seed) {
    if (VC.terrain && VC.terrain.canyonCenter) {
      var cx = VC.terrain.canyonCenter(z, seed);
      if (isFinite(cx)) return cx;
    }
    return null;
  }

  // Highest terrain sampled along the straight leg a -> b.
  function legGroundMax(a, b, seed) {
    var m = -Infinity;
    for (var t = 0; t <= 1.0001; t += 0.2) {
      m = Math.max(m, groundY(lerp(a.x, b.x, t), lerp(a.z, b.z, t), seed));
    }
    return m;
  }

  var FALLBACK_KINDS = ['mesa', 'arch', 'spire', 'butte', 'cactus',
    'ruin', 'tower', 'bridge', 'falls', 'camp', 'shrine', 'wreck'];

  // genCourse(contract, seed) -> {gates, runway, landmarks, thermals,
  // start, seed}. Gates: {x,y,z,r,nx,nz,golden,heading}; (nx,nz) is the
  // unit direction of travel through the ring. Exactly one golden gate
  // (3x score), placed about 60% through the course.
  function genCourse(contract, seed) {
    var useSeed = (seed == null ? contract.seed : seed) | 0;
    var rng = rngFor(useSeed * 2654435761 + 97);
    var n = Math.max(3, contract.gates | 0);
    var dMax = clamp(contract.dMax || 0.6, 0.1, 1.0);
    var legMin = Math.max(420, contract.legMin || 440);
    var goldenIdx = clamp(Math.floor(n * 0.6), 1, n - 2);

    // ---- ring positions over the canyon floor ----------------------
    // Lateral offset from the channel centre random-walks smoothly
    // (never jumps bank to bank), so the desired heading changes
    // gently and the dMax clamp below rarely has to bite; when it
    // does, the ring simply sits a little closer to one wall for a
    // leg and the next desired heading pulls it back to the channel.
    var offset = (rng() * 2 - 1) * 40;
    var alt = 168 + rng() * 42;              // first ring altitude
    var gates = [];
    var cx0 = canyonX(0, useSeed);
    var x = (cx0 == null ? 0 : cx0) + offset;
    var z = 0;
    var heading = 0;                         // set from leg 0 -> 1 below
    var prevHeading = null;

    for (var i = 0; i < n; i++) {
      if (i > 0) {
        var step = legMin + rng() * 190;     // northward metres
        z -= step;
        offset = clamp(offset + (rng() * 2 - 1) * 50, -68, 68);
        var cx = canyonX(z, useSeed);
        var desiredX;
        if (cx != null) {
          desiredX = cx + offset;
        } else {
          // No terrain channel to follow: mean-reverting random walk.
          var want = heading * 0.78 + (rng() * 2 - 1) * dMax;
          desiredX = x + Math.tan(clamp(want, -1.0, 1.0)) * step;
        }
        heading = Math.atan2(desiredX - x, step);
        if (prevHeading != null) {
          heading = clamp(heading,
            prevHeading - dMax * 0.88, prevHeading + dMax * 0.88);
        }
        heading = clamp(heading, -1.0, 1.0);
        x = x + Math.tan(heading) * step;
        prevHeading = heading;
        // Altitude drifts gently (mean-reverting so it does not pin
        // against a bound); slope per leg stays climbable. The band
        // sits inside the canyon (floor ~15 m, rim 165-260 m) rather
        // than up on the plateau.
        alt = clamp(alt + (196 - alt) * 0.16 + (rng() * 2 - 1) * 38,
          148, 248);
      }
      var t = n === 1 ? 0 : i / (n - 1);
      gates.push({
        x: x, y: alt, z: z,
        r: lerp(contract.r0 || 34, contract.r1 || 24, t),
        nx: Math.sin(heading), nz: -Math.cos(heading),
        heading: heading,
        golden: i === goldenIdx
      });
    }
    // Ring 0 is flown on the first leg's heading.
    if (n > 1) {
      gates[0].heading = gates[1].heading;
      gates[0].nx = gates[1].nx;
      gates[0].nz = gates[1].nz;
    }

    // Spawn point: one short leg behind the first ring, on its
    // heading, at ring altitude and clear of the ground.
    var start = {
      x: gates[0].x - gates[0].nx * 380,
      y: gates[0].y,
      z: gates[0].z - gates[0].nz * 380,
      heading: gates[0].heading
    };
    start.y = clamp(Math.max(start.y, groundY(start.x, start.z, useSeed) + 58),
      140, 300);

    // ---- ring altitude floor vs terrain ----------------------------
    // Raise any ring that would hang too close to the highest ground
    // on the legs either side of it (a shoulder mid-leg counts, not
    // just the ground under the ring centre). The 140..300 band is
    // respected whenever the terrain allows it; a ring is never left
    // buried in rock to satisfy the band.
    for (var gi = 0; gi < n; gi++) {
      var g = gates[gi];
      var floor = groundY(g.x, g.z, useSeed);
      var before = gi > 0 ? gates[gi - 1] : start;
      floor = Math.max(floor, legGroundMax(before, g, useSeed));
      if (gi < n - 1) floor = Math.max(floor, legGroundMax(g, gates[gi + 1], useSeed));
      g.y = clamp(Math.max(g.y, floor + 55), 140, 300);
      if (g.y < floor + 42) g.y = floor + 42;
    }
    start.y = clamp(Math.max(start.y, gates[0].y - 12), 140, 300);

    // ---- runway: flat low ground, clear approach -------------------
    // Search gaps past the last ring (and small lateral shifts off
    // the channel centre) for the strip whose centreline sits lowest
    // and flattest, with the approach corridor back toward the last
    // ring clear of shoulders. The strip is graded at the highest
    // sampled centreline point, so terrain never pokes through it,
    // and its height is NOT clamped down into the ground.
    var rwLen = 440, rwWid = 38;
    var last = gates[n - 1];
    var best = null;
    [760, 920, 1080, 1240, 1400, 1580, 1760, 1960].forEach(function (gap) {
      [-45, 0, 45].forEach(function (shift) {
        var cz = last.z - gap - rwLen / 2;
        var ccx = canyonX(cz, useSeed);
        var cx, czz, rwHeading;
        if (ccx != null) {
          cx = ccx + shift;
          czz = cz;
          // Strip aligned with the channel direction there.
          rwHeading = Math.atan2(
            canyonX(cz - 160, useSeed) - canyonX(cz + 160, useSeed), 320);
        } else {
          rwHeading = last.heading;
          cx = last.x + Math.sin(rwHeading) * (gap + rwLen / 2);
          czz = last.z - Math.cos(rwHeading) * (gap + rwLen / 2);
        }
        var fx = Math.sin(rwHeading), fz = -Math.cos(rwHeading);
        var stripMax = -Infinity, stripMin = Infinity;
        for (var s = -1; s <= 1.0001; s += 0.1) {
          var sy = groundY(cx + fx * s * rwLen / 2,
            czz + fz * s * rwLen / 2, useSeed);
          stripMax = Math.max(stripMax, sy);
          stripMin = Math.min(stripMin, sy);
        }
        // Approach corridor: centreline from 880 m short of the
        // threshold to the threshold itself.
        var approachMax = -Infinity;
        for (var back = 880; back >= 0; back -= 80) {
          var along = -rwLen / 2 - back;
          approachMax = Math.max(approachMax,
            groundY(cx + fx * along, czz + fz * along, useSeed));
        }
        // Ground beside the strip: a wall hard against the edge is a
        // lateral hazard and looks wrong, so penalise it.
        var sideMax = -Infinity;
        [-0.8, 0, 0.8].forEach(function (sf) {
          [-1, 1].forEach(function (side) {
            sideMax = Math.max(sideMax, groundY(
              cx + fx * sf * rwLen / 2 - fz * side * (rwWid / 2 + 26),
              czz + fz * sf * rwLen / 2 + fx * side * (rwWid / 2 + 26),
              useSeed));
          });
        });
        // Descent room: from the last ring's altitude to the strip at
        // a comfortable glide slope needs roughly this much distance.
        var neededGap = clamp((last.y - stripMax - 12) / 0.16, 760, 1760);
        var score = stripMax +
          0.9 * (stripMax - stripMin) +
          1.2 * Math.max(0, approachMax - stripMax) +
          0.4 * Math.max(0, sideMax - stripMax - 30) +
          Math.max(0, neededGap - gap) * 0.08 +
          // Prefer the shortest adequate final: a needlessly distant
          // strip just adds a long, empty glide after the last ring.
          Math.max(0, gap - neededGap) * 0.006;
        if (!best || score < best.score) {
          best = {
            cx: cx, cz: czz, heading: rwHeading,
            stripMax: stripMax, score: score
          };
        }
      });
    });
    var runway = {
      x: best.cx,
      // Small grading margin so unsampled bumps between centreline
      // samples never poke through the strip surface.
      y: isFinite(best.stripMax) ? best.stripMax + 0.6 : 0,
      z: best.cz,
      heading: best.heading, len: rwLen, wid: rwWid
    };

    // Thermals: rising columns ON the racing line, centred just past
    // roughly every third ring (18-32 m beyond it, <=16 m lateral,
    // so <=36 m from the ring centre). Threading the ring on line
    // carries you into the column and the lift actually triggers;
    // the boost of altitude is there to spend on the next leg.
    var thermals = [];
    for (var ti = 1; ti < n; ti += 3) {
      var tg = gates[ti];
      var along = 18 + rng() * 14;
      var lateral = (rng() * 2 - 1) * 16;
      thermals.push({
        x: tg.x + tg.nx * along - tg.nz * lateral,
        z: tg.z + tg.nz * along + tg.nx * lateral,
        r: 46 + rng() * 18,
        strength: 6.5 + rng() * 3.5,
        top: tg.y + 130
      });
    }

    // Landmarks: scattered beside random rings. Kind strings are taken
    // from VC.data.LANDMARKS when available (palettes.js owns the list)
    // so the renderer always recognises them.
    var kinds = FALLBACK_KINDS;
    if (VC.data && VC.data.LANDMARKS && VC.data.LANDMARKS.length) {
      kinds = VC.data.LANDMARKS.map(function (L) { return L.kind; });
    }
    var landmarks = [];
    var lmCount = 26;
    for (var li = 0; li < lmCount; li++) {
      var anchor = gates[Math.floor(rng() * n)];
      var lside = rng() < 0.5 ? -1 : 1;
      var loff = 190 + rng() * 420;
      var along = (rng() * 2 - 1) * 260;
      var lx = anchor.x + anchor.nx * along - anchor.nz * lside * loff;
      var lz = anchor.z + anchor.nz * along + anchor.nx * lside * loff;
      landmarks.push({
        kind: kinds[li % kinds.length],
        x: lx, z: lz,
        y: groundY(lx, lz, useSeed),
        rot: rng() * Math.PI * 2,
        scale: 0.8 + rng() * 0.9
      });
    }

    return {
      gates: gates,
      runway: runway,
      landmarks: landmarks,
      thermals: thermals,
      start: start,
      seed: useSeed
    };
  }

  VC.course = {
    genCourse: genCourse,
    // Shared geometry helpers (single source of the heading convention).
    forward: function (h) { return { x: Math.sin(h), z: -Math.cos(h) }; },
    bearing: function (dx, dz) { return Math.atan2(dx, -dz); }
  };
})();
