// VERMILION CANYON GP — render-sky.js
// Shared render plumbing (camera + projection) and the sky painter:
// gradient, sun, clouds, stars and distant mesa silhouettes.
// Heading convention (whole game): 0 = north (-z), PI/2 = east (+x),
// forward = (sin h, -cos h). Roll > 0 banks right.
(function () {
  'use strict';
  var VC = (window.VC = window.VC || {});
  var U = VC.util;
  var R = (VC.r = VC.r || {});

  // ---- state accessors, tolerant of how other systems store things ----
  R.planeOf = function (state) {
    var p = (state && state.plane) || {};
    return {
      x: p.x || 0, y: (p.y === undefined ? 180 : p.y), z: p.z || 0,
      heading: p.heading || 0, pitch: p.pitch || 0, roll: p.roll || 0,
      speed: p.speed || 0, throttle: p.throttle || 0, fuel: p.fuel
    };
  };
  R.seedOf = function (state) {
    if (!state) return 1;
    if (state.course && state.course.seed) return state.course.seed;
    if (state.contract && state.contract.seed) return state.contract.seed;
    return state.seed || 1;
  };
  R.paletteOf = function (state) {
    var pals = VC.data.PALETTES, ref = null;
    if (state) {
      if (state.palette !== undefined) ref = state.palette;
      else if (state.contract) ref = state.contract.palette;
    }
    if (ref && typeof ref === 'object' && ref.skyTop) return ref;
    if (typeof ref === 'number') return pals[((ref % pals.length) + pals.length) % pals.length];
    if (typeof ref === 'string') {
      for (var i = 0; i < pals.length; i++) if (pals[i].name === ref) return pals[i];
    }
    return pals[0];
  };
  R.weatherOf = function (state) {
    var list = VC.data.WEATHERS, ref = state && state.weather;
    if (ref && typeof ref === 'object' && ref.name) return ref;
    if (typeof ref === 'number') return list[((ref % list.length) + list.length) % list.length];
    if (typeof ref === 'string') {
      for (var i = 0; i < list.length; i++) if (list[i].name === ref) return list[i];
    }
    return list[1];
  };
  R.timeOf = function (state, view) {
    if (view && typeof view.t === 'number') return view.t;
    if (state && typeof state.time === 'number') return state.time;
    return 0;
  };

  // ---- camera ---------------------------------------------------------
  // Chase camera: behind and above the plane, looking past it along the
  // heading so the plane sits low-centre and the course fills the frame.
  R.makeCamera = function (state, view, weather) {
    var w = (view && view.w) || 1280, h = (view && view.h) || 720;
    var p = R.planeOf(state);
    var t = R.timeOf(state, view);
    var fx = Math.sin(p.heading), fz = -Math.cos(p.heading);
    var back = 44, up = 15;
    var cam = {
      w: w, h: h, t: t, plane: p,
      x: p.x - fx * back, y: p.y + up, z: p.z - fz * back,
      focal: (h / 2) / Math.tan(0.54) // ~62 deg vertical FOV
    };
    // Buffet: turbulence + stall shake, seeded by time (no Math.random).
    var turb = weather ? weather.turb : 0;
    var shake = turb * 0.55 + (state && state.stall ? 0.9 : 0);
    if (shake > 0.01) {
      cam.x += Math.sin(t * 31.7) * shake;
      cam.y += Math.sin(t * 43.1 + 1.7) * shake * 0.8;
    }
    // Look target: ahead of the plane, lifted by pitch so climbs and
    // dives swing the horizon the way a pilot expects.
    var tx = p.x + fx * 150, tz = p.z + fz * 150;
    var ty = p.y + 2 + Math.sin(p.pitch) * 85;
    var dx = tx - cam.x, dy = ty - cam.y, dz = tz - cam.z;
    var len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    cam.f = [dx / len, dy / len, dz / len];
    // right = f x worldUp ; up = right x f
    var rx = -cam.f[2], rz = cam.f[0];
    var rl = Math.sqrt(rx * rx + rz * rz) || 1;
    rx /= rl; rz /= rl;
    var r = [rx, 0, rz];
    var u = [r[1] * cam.f[2] - r[2] * cam.f[1],
             r[2] * cam.f[0] - r[0] * cam.f[2],
             r[0] * cam.f[1] - r[1] * cam.f[0]];
    // Partial camera roll: horizon tilts against the bank, but not fully,
    // so the world stays readable while the plane does the banking.
    var a = p.roll * 0.38, ca = Math.cos(a), sa = Math.sin(a);
    cam.r = [r[0] * ca - u[0] * sa, r[1] * ca - u[1] * sa, r[2] * ca - u[2] * sa];
    cam.u = [r[0] * sa + u[0] * ca, r[1] * sa + u[1] * ca, r[2] * sa + u[2] * ca];
    cam.horizonY = h / 2 + cam.f[1] * cam.focal;
    return cam;
  };

  // Project a world point. Returns null when behind the camera.
  R.proj = function (cam, x, y, z) {
    var dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    var depth = dx * cam.f[0] + dy * cam.f[1] + dz * cam.f[2];
    if (depth < 2) return null;
    var inv = cam.focal / depth;
    return {
      x: cam.w / 2 + (dx * cam.r[0] + dy * cam.r[1] + dz * cam.r[2]) * inv,
      y: cam.h / 2 - (dx * cam.u[0] + dy * cam.u[1] + dz * cam.u[2]) * inv,
      depth: depth, scale: inv // pixels per metre at this depth
    };
  };

  R.poly = function (ctx, pts, fill) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };

  // 1D wrapping value noise for mesa ridgelines, keyed by bearing.
  function ridge(bearing, freq, seed) {
    var x = (bearing / U.TAU + 0.5) * freq;
    var ix = Math.floor(x), fx = x - ix;
    var s = fx * fx * (3 - 2 * fx);
    var a = U.hash2(((ix % freq) + freq) % freq, seed, 991);
    var b = U.hash2((((ix + 1) % freq) + freq) % freq, seed, 991);
    return U.lerp(a, b, s);
  }

  R.drawSky = function (ctx, cam, state, palette, weather) {
    var w = cam.w, h = cam.h, t = cam.t;
    var top = U.hexRgb(palette.skyTop), bot = U.hexRgb(palette.skyBot);
    var fog = U.hexRgb(palette.fog), sunC = U.hexRgb(palette.sun);
    var horizon = U.clamp(cam.horizonY, h * 0.12, h * 0.92);

    // Low sun = dawn/dusk: indigo zenith -> mauve -> saturated orange
    // horizon with a pale gold lip, so the hour reads at a glance.
    var lowSun = U.clamp(1 - (palette.sunEl || 0.3) / 0.45, 0, 1);
    var g = ctx.createLinearGradient(0, 0, 0, Math.max(horizon, 1));
    g.addColorStop(0, U.rgbStr(top));
    g.addColorStop(0.42, U.rgbStr(U.mixRgb(top, bot, 0.32 + lowSun * 0.1)));
    g.addColorStop(0.72, U.rgbStr(U.mixRgb(top, bot, 0.68)));
    g.addColorStop(0.92, U.rgbStr(bot));
    g.addColorStop(1, U.rgbStr(U.mixRgb(bot, [255, 224, 160], lowSun * 0.55)));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // Below-horizon base (terrain paints over almost all of it). Kept
    // dark and rocky so any gap at the terrain's far edge reads as
    // distant canyon country, not pale fog.
    ctx.fillStyle = U.rgbStr(U.mixRgb(fog, U.hexRgb(palette.rockDark), 0.42));
    ctx.fillRect(0, horizon, w, h - horizon);

    // Stars on the night palette.
    if (palette.name.indexOf('Night') >= 0) {
      var rng = U.mulberry32(4242);
      ctx.fillStyle = 'rgba(235,240,255,0.85)';
      for (var i = 0; i < 130; i++) {
        var sx = rng() * w, sy = rng() * horizon * 0.85, sr = rng() * 1.4 + 0.4;
        ctx.globalAlpha = 0.35 + rng() * 0.6;
        ctx.fillRect(sx, sy, sr, sr);
      }
      ctx.globalAlpha = 1;
    }

    // Sun (or moon) disc + glow, placed by world bearing.
    var rel = U.wrapAngle((palette.sunAz || 0) - cam.plane.heading);
    if (Math.abs(rel) < 1.25) {
      var sunX = w / 2 + Math.tan(rel) * cam.focal;
      var sunY = horizon - Math.tan(palette.sunEl || 0.3) * cam.focal;
      var glowR = h * (palette.name.indexOf('Night') >= 0 ? 0.16 : 0.55 + lowSun * 0.35);
      var rg = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, glowR);
      rg.addColorStop(0, U.rgbStr(sunC, 0.85));
      rg.addColorStop(0.25, U.rgbStr(U.mixRgb(sunC, bot, 0.4), 0.38));
      rg.addColorStop(1, U.rgbStr(bot, 0));
      ctx.fillStyle = rg;
      ctx.fillRect(sunX - glowR, sunY - glowR, glowR * 2, glowR * 2);
      ctx.beginPath();
      ctx.arc(sunX, sunY, h * (0.032 + lowSun * 0.02), 0, U.TAU);
      ctx.fillStyle = U.rgbStr(sunC);
      ctx.fill();
      cam.sunScreen = { x: sunX, y: sunY };
    } else {
      cam.sunScreen = null;
    }

    // Dawn band hugging the horizon (visible even with sun off-frame).
    if (lowSun > 0.25) {
      var dg = ctx.createLinearGradient(0, horizon - h * 0.22, 0, horizon + h * 0.02);
      dg.addColorStop(0, U.rgbStr(bot, 0));
      dg.addColorStop(0.75, U.rgbStr(bot, 0.34 * lowSun));
      dg.addColorStop(1, U.rgbStr(U.mixRgb(bot, [255, 214, 140], 0.5), 0.5 * lowSun));
      ctx.fillStyle = dg;
      ctx.fillRect(0, horizon - h * 0.22, w, h * 0.24);
    }
    // Clouds: seeded puffs in bearing/elevation space, slow drift.
    var cover = palette.cloud === undefined ? 0.25 : palette.cloud;
    var cloudCol = U.mixRgb(bot, [255, 255, 255], 0.45 - lowSun * 0.28);
    var cloudDark = U.mixRgb(U.mixRgb(top, bot, 0.35), [122, 62, 92], lowSun * 0.45);
    var crng = U.mulberry32(777);
    var nCloud = Math.round(10 + cover * 26);
    for (var c = 0; c < nCloud; c++) {
      var az = crng() * U.TAU + t * 0.0022;
      var el = 0.06 + crng() * 0.52;
      var size = 40 + crng() * 130;
      var puffSeed = crng();
      var crel = U.wrapAngle(az - cam.plane.heading);
      if (Math.abs(crel) > 1.15) continue;
      var cx = w / 2 + Math.tan(crel) * cam.focal;
      var cy = horizon - Math.tan(el) * cam.focal;
      var prng = U.mulberry32(1000 + Math.floor(puffSeed * 9999));
      ctx.fillStyle = U.rgbStr(cloudDark, 0.16 + cover * 0.3);
      for (var k = 0; k < 5; k++) {
        var px = cx + (prng() - 0.5) * size * 1.7;
        var py = cy + (prng() - 0.5) * size * 0.32 + size * 0.06;
        ctx.beginPath();
        ctx.ellipse(px, py, size * (0.42 + prng() * 0.4), size * 0.16, 0, 0, U.TAU);
        ctx.fill();
      }
      ctx.fillStyle = U.rgbStr(cloudCol, 0.2 + cover * 0.42);
      for (var k2 = 0; k2 < 5; k2++) {
        var qx = cx + (prng() - 0.5) * size * 1.6;
        var qy = cy + (prng() - 0.5) * size * 0.28;
        ctx.beginPath();
        ctx.ellipse(qx, qy, size * (0.4 + prng() * 0.38), size * 0.15, 0, 0, U.TAU);
        ctx.fill();
      }
    }

    // Distant mesa silhouettes, three parallax layers over the horizon.
    // Dark enough to read as solid rock against the sky — the near
    // layer is barely fogged at all.
    var rockDark = U.hexRgb(palette.rockDark);
    var layers = [
      { freq: 26, amp: h * 0.1, col: U.mixRgb(rockDark, fog, 0.46), seed: 5 },
      { freq: 17, amp: h * 0.145, col: U.mixRgb(rockDark, fog, 0.24), seed: 9 },
      { freq: 11, amp: h * 0.165, col: U.shade(U.mixRgb(rockDark, fog, 0.1), 0.92), seed: 13 }
    ];
    for (var L = 0; L < layers.length; L++) {
      var lay = layers[L];
      ctx.beginPath();
      ctx.moveTo(-4, horizon + h * 0.06);
      for (var x = -4; x <= w + 16; x += 16) {
        var bearing = cam.plane.heading + Math.atan((x - w / 2) / cam.focal);
        var prof = ridge(bearing, lay.freq, lay.seed) * 0.7 +
                   ridge(bearing, lay.freq * 3, lay.seed + 40) * 0.3;
        // Flat-topped mesas: quantise the profile part-way.
        prof = U.lerp(prof, Math.round(prof * 5) / 5, 0.68);
        ctx.lineTo(x, horizon + h * 0.015 - prof * lay.amp);
      }
      ctx.lineTo(w + 4, horizon + h * 0.06);
      ctx.closePath();
      ctx.fillStyle = U.rgbStr(lay.col, 0.9);
      ctx.fill();
    }

    // Horizon haze band.
    var hg = ctx.createLinearGradient(0, horizon - h * 0.1, 0, horizon + h * 0.08);
    hg.addColorStop(0, U.rgbStr(fog, 0));
    hg.addColorStop(0.55, U.rgbStr(fog, 0.3));
    hg.addColorStop(1, U.rgbStr(fog, 0));
    ctx.fillStyle = hg;
    ctx.fillRect(0, horizon - h * 0.1, w, h * 0.18);
  };
})();
