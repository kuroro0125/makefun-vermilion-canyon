// VERMILION CANYON GP — terrain.js
// Deterministic canyon-country heightfield. The course wanders far from
// any single channel, so the canyon is a NETWORK: parallel meandering
// channels (one every ~1020 m, each with a river on its floor) crossed
// by shallower east-west gullies. Wherever the pilot flies there is a
// dark floor, terraced vermilion walls and a rim within a few hundred
// metres. heightAt is a pure function of (x, z, seed) so sim collision,
// course gen and rendering always agree.
(function () {
  'use strict';
  var VC = (window.VC = window.VC || {});
  var U = VC.util;

  var CHANNEL_SPACING = 1020; // metres between neighbouring channels
  var GULLY_SPACING = 2400;   // metres between cross gullies

  // Smooth value noise in [0,1) at world scale `cell` metres.
  function vnoise(x, z, cell, seed) {
    var gx = x / cell, gz = z / cell;
    var ix = Math.floor(gx), iz = Math.floor(gz);
    var fx = gx - ix, fz = gz - iz;
    var sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
    var a = U.hash2(ix, iz, seed), b = U.hash2(ix + 1, iz, seed);
    var c = U.hash2(ix, iz + 1, seed), d = U.hash2(ix + 1, iz + 1, seed);
    return U.lerp(U.lerp(a, b, sx), U.lerp(c, d, sx), sz);
  }
  function fbm(x, z, cell, seed, oct) {
    var sum = 0, amp = 0.55, tot = 0, i;
    for (i = 0; i < oct; i++) {
      sum += vnoise(x, z, cell, seed + i * 101) * amp;
      tot += amp; amp *= 0.5; cell *= 0.47;
    }
    return sum / tot; // 0..1
  }

  function phase(seed) { return ((seed | 0) % 997) * 0.6180339; }

  // Shared meander of the channel family at depth z. Every channel uses
  // the same meander, so channels stay parallel and never merge.
  function meander(z, seed) {
    var p = phase(seed);
    return Math.sin(z * 0.0011 + p) * 150 +
           Math.sin(z * 0.00037 + p * 2.7) * 190 +
           Math.sin(z * 0.0031 + p * 0.5) * 42;
  }
  // Centre line of channel k (k = 0 is the original home channel).
  function canyonCenter(z, seed, k) {
    return meander(z, seed) + (k || 0) * CHANNEL_SPACING;
  }
  // Index of the channel nearest to a world point.
  function channelIndexAt(x, z, seed) {
    return Math.round((x - meander(z, seed)) / CHANNEL_SPACING);
  }
  // River meanders inside the floor of channel k.
  function riverCenter(z, seed, k) {
    var p = phase(seed);
    return canyonCenter(z, seed, k) +
           Math.sin(z * 0.0042 + p * 1.9) * 40 +
           Math.sin(z * 0.011 + p) * 13;
  }

  // One channel cross-section: flat floor, steep terraced wall, rim.
  function profile(d, floorH, rimH, floorHalf, wallRun) {
    var t = U.smoothstep(floorHalf, floorHalf + wallRun, d);
    return { h: U.lerp(floorH, rimH, Math.pow(t, 1.38)), t: t };
  }

  function heightAt(x, z, seed) {
    seed = (seed | 0) || 1;
    var k = channelIndexAt(x, z, seed);
    var d = Math.abs(x - canyonCenter(z, seed, k));
    // Canyon floor: gentle sand undulation, dipped at the river.
    var floor = 7 + fbm(x, z, 260, seed + 7, 2) * 15;
    var rd = Math.abs(x - riverCenter(z, seed, k));
    floor -= (1 - U.smoothstep(0, 38, rd)) * 5;
    // Wall geometry varies per channel and along z: some stretches are
    // slot-narrow, others open amphitheatres.
    var floorHalf = 88 + vnoise(z, k * 431, 850, seed + 31) * 58;
    var wallRun = 205 + vnoise(z, k * 431, 1200, seed + 47) * 105;
    var rim = 178 + fbm(x, z, 700, seed + 13, 2) * 62;
    var main = profile(d, floor, rim, floorHalf, wallRun);

    // Cross gullies: shallower east-west cuts so the plateau between
    // channels is broken country, not a billiard table. The lower of
    // the two profiles wins; the crease where they meet reads as a
    // side canyon joining the main channel.
    var p = phase(seed);
    var gMeander = Math.sin(x * 0.0009 + p * 1.3) * 170 +
                   Math.sin(x * 0.00031 + p) * 210;
    var gj = Math.round((z - gMeander) / GULLY_SPACING);
    var gd = Math.abs(z - (gMeander + gj * GULLY_SPACING));
    var gFloor = 56 + vnoise(x, z, 300, seed + 17) * 22;
    var cross = profile(gd, gFloor, rim,
                        62 + vnoise(x, gj * 389, 900, seed + 37) * 42, 245);

    var h, t;
    if (main.h <= cross.h) { h = main.h; t = main.t; }
    else { h = cross.h; t = cross.t; }

    // Rock detail: craggy on the walls, calmer on floor and plateau.
    var crag = (fbm(x, z, 150, seed + 23, 2) - 0.5) * (7 + t * (1 - t) * 84);
    h += crag;
    // Strata terracing on the walls: pull height part-way to 20 m
    // benches so each sedimentary band gets a tread that catches light.
    if (t > 0.03 && t < 0.97) {
      var step = Math.round(h / 20) * 20;
      h = U.lerp(h, step, 0.5 * Math.sin(t * Math.PI));
    }
    // Mesa bumps on the plateau: broad flat-topped rises.
    if (t > 0.82) {
      var m = vnoise(x, z, 820, seed + 59);
      h += U.smoothstep(0.58, 0.78, m) * 40 * U.smoothstep(0.82, 1, t);
    }
    // Side gullies carving into the walls.
    var gully = Math.pow(1 - Math.abs(vnoise(x, z, 340, seed + 71) * 2 - 1), 6);
    h -= gully * 52 * t * (1 - t);
    // Soft cap: mesa tops flatten instead of spiking into the flight
    // band (gates top out at 298 m).
    if (h > 248) h = 248 + (h - 248) * 0.3;
    return Math.max(1.5, h);
  }

  // Slope estimate (rise over run) via central differences.
  function slopeAt(x, z, seed) {
    var e = 9;
    var dx = heightAt(x + e, z, seed) - heightAt(x - e, z, seed);
    var dz = heightAt(x, z + e, seed) - heightAt(x, z - e, seed);
    return Math.sqrt(dx * dx + dz * dz) / (2 * e);
  }

  // Ground colour for a height/slope under a palette. Dark shadowed
  // floor, strongly banded vermilion strata on the walls, dusty
  // rock-and-sand plateau, pale caprock only on the highest tops.
  // Optional (x, z, seed) adds patchy desert-varnish variation so big
  // flat quads never read as one uniform fill. Returns [r,g,b]; the
  // terrain painter adds fog + sun lighting.
  // Derived palette tones, cached per palette object (groundColor is
  // called ~1,700 times a frame; hex parsing there would add up).
  var toneCache = { palette: null };
  function tones(palette) {
    if (toneCache.palette === palette) return toneCache;
    var sand = U.hexRgb(palette.sand), rock = U.hexRgb(palette.rock);
    var dark = U.hexRgb(palette.rockDark);
    toneCache = {
      palette: palette,
      // Four sedimentary bands (see groundColor).
      strata: [
        rock,
        U.shade(U.mixRgb(rock, sand, 0.56), 1.1),  // pale sandstone band
        U.mixRgb(rock, dark, 0.68),                // deep chocolate band
        U.shade(U.mixRgb(rock, dark, 0.22), 0.9)   // rust band
      ],
      floorCol: U.shade(U.mixRgb(sand, dark, 0.34), 0.74),
      topCol: U.shade(U.mixRgb(sand, rock, 0.44), 0.93),
      cliffCol: U.shade(dark, 0.82),
      capCol: U.shade(sand, 1.05)
    };
    return toneCache;
  }

  function groundColor(h, slope, palette, x, z, seed) {
    var tone = tones(palette);
    var strata = tone.strata;

    // Four sedimentary bands cycled by height, but the band line is
    // warped by world noise (dip/fold + pinch-outs) so strata undulate
    // and vary in thickness instead of ruler-straight drape stripes.
    var warp = 0;
    if (x !== undefined && z !== undefined) {
      warp = (vnoise(x, z, 210, (seed | 0) + 131) - 0.5) * 26 +
             (vnoise(x, z, 64, (seed | 0) + 137) - 0.5) * 11;
    }
    var bandPos = (h + warp) / 20;
    var idx = Math.floor(bandPos);
    var frac = bandPos - idx;
    var i0 = ((idx % 4) + 4) % 4, i1 = (i0 + 1) % 4;
    var cStrata = U.mixRgb(strata[i0], strata[i1],
                           U.smoothstep(0.62, 0.97, frac));

    // Base tones: floor much darker than rim (valley shade), plateau
    // a dusty rock/sand mix rather than pale sand.
    var c = U.mixRgb(tone.floorCol, tone.topCol, U.smoothstep(16, 150, h));

    // Strata dominate on walls and benches; flat tops keep a hint.
    var wallAmt = U.smoothstep(22, 52, h) *
                  (0.36 + 0.64 * U.smoothstep(0.08, 0.38, slope));
    c = U.mixRgb(c, cStrata, wallAmt * 0.94);

    // Near-vertical cliff faces fall to dark varnished rock.
    c = U.mixRgb(c, tone.cliffCol,
                 U.smoothstep(0.55, 1.25, slope) * 0.62);
    // Pale caprock only on the highest mesa tops.
    c = U.mixRgb(c, tone.capCol, U.smoothstep(234, 264, h) * 0.38);

    // Patchy variation (desert pavement / varnish / scree aprons).
    if (x !== undefined && z !== undefined) {
      var patch = vnoise(x, z, 130, (seed | 0) + 91);
      // Stronger mottling on the floor (dry washes, gravel bars).
      var patchAmt = h < 45 ? 0.34 : 0.18;
      c = U.shade(c, 1 - patchAmt / 2 + patch * patchAmt);
      var scree = vnoise(x, z, 46, (seed | 0) + 103);
      c = U.shade(c, 0.96 + scree * 0.08);
      // Broken facet mottling at two scales kills column banding.
      var facet = vnoise(x, z, 27, (seed | 0) + 149) * 0.6 +
                  vnoise(x, z, 95, (seed | 0) + 151) * 0.4;
      c = U.shade(c, 0.9 + facet * 0.2);
      // Talus streaks: darker runs bleeding downhill, noise-gated.
      var streak = vnoise(x * 0.35, z * 0.35, 38, (seed | 0) + 157);
      if (slope > 0.3) c = U.shade(c, 1 - U.smoothstep(0.62, 0.92, streak) * 0.16);
    }
    // Valley ambient occlusion: low ground sits in its own shade.
    c = U.shade(c, 0.8 + 0.2 * U.smoothstep(0, 110, h));
    return c;
  }

  VC.terrain = {
    heightAt: heightAt,
    slopeAt: slopeAt,
    groundColor: groundColor,
    canyonCenter: canyonCenter,
    channelIndexAt: channelIndexAt,
    riverCenter: riverCenter,
    channelSpacing: CHANNEL_SPACING,
    vnoise: vnoise,
    fbm: fbm
  };
})();
