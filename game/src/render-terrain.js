// VERMILION CANYON GP — render-terrain.js
// Projected terrain mesh (camera-aligned grid, far rows fogged), the
// river ribbons, deterministic cactus/rock scatter and landmark
// silhouettes. Grid is 56 x 32 samples: ~1,700 quads, comfortably
// 60 fps at 1280x720. Shading is true normal-vs-sun diffuse so one
// canyon wall blazes vermilion while the opposite wall falls dark.
(function () {
  'use strict';
  var VC = (window.VC = window.VC || {});
  var U = VC.util, R = VC.r, T = VC.terrain;
  var COLS = 56, ROWS = 32;

  R.drawTerrain = function (ctx, cam, state, palette, weather) {
    var seed = R.seedOf(state);
    var p = cam.plane;
    var fx = Math.sin(p.heading), fz = -Math.cos(p.heading);
    var rx = -fz, rz = fx; // camera-right on the ground plane
    var vis = weather ? weather.vis : 1;
    var far = 420 + 1250 * vis;
    var fog = U.hexRgb(palette.fog);
    var sunR = Math.sin((palette.sunAz || 0) - p.heading); // sun vs camera
    var sunF = Math.cos((palette.sunAz || 0) - p.heading);
    // Sun elevation for diffuse shading; floored so dawn flats still
    // read, while wall faces keep the full low-sun contrast.
    var lowSun = U.clamp(1 - (palette.sunEl || 0.3) / 0.45, 0, 1);
    var sunSin = Math.max(Math.sin(palette.sunEl || 0.3), 0.34 - lowSun * 0.16);
    var sunCos = Math.sqrt(Math.max(0, 1 - sunSin * sunSin));

    // Build the sample grid: exponential row spacing puts detail nearby.
    var grid = new Array(ROWS);
    var i, j;
    for (i = 0; i < ROWS; i++) {
      var frac = i / (ROWS - 1);
      var d = -20 + Math.pow(frac, 1.9) * (far + 20);
      var halfW = 60 + Math.max(0, d) * 1.04;
      var row = new Array(COLS);
      for (j = 0; j < COLS; j++) {
        var lat = (j / (COLS - 1) * 2 - 1) * halfW;
        var wx = p.x + fx * d + rx * lat;
        var wz = p.z + fz * d + rz * lat;
        var h = T.heightAt(wx, wz, seed);
        var pr = R.proj(cam, wx, h, wz);
        row[j] = { wx: wx, wz: wz, h: h, d: d, lat: lat,
                   x: pr ? pr.x : 0, y: pr ? pr.y : 0,
                   depth: pr ? pr.depth : -1 };
      }
      grid[i] = row;
    }

    // Paint far to near so nearer ridges overlap correctly.
    for (i = ROWS - 2; i >= 0; i--) {
      var rowA = grid[i], rowB = grid[i + 1];
      var rowDepth = Math.max(1, (rowA[COLS >> 1].depth + rowB[COLS >> 1].depth) / 2);
      // Gentle fog: the far rim stays rock-coloured, not washed pink.
      var fogF = 1 - Math.exp(-rowDepth / (1350 * vis + 260));
      for (j = 0; j < COLS - 1; j++) {
        var a = rowA[j], b = rowA[j + 1], c = rowB[j + 1], e = rowB[j];
        if (a.depth < 0 || b.depth < 0 || c.depth < 0 || e.depth < 0) continue;
        // Cheap off-screen reject using the quad's screen bounds.
        var minX = Math.min(a.x, b.x, c.x, e.x), maxX = Math.max(a.x, b.x, c.x, e.x);
        if (maxX < -30 || minX > cam.w + 30) continue;
        var minY = Math.min(a.y, b.y, c.y, e.y), maxY = Math.max(a.y, b.y, c.y, e.y);
        if (maxY < -30 || minY > cam.h + 30) continue;

        var hAvg = (a.h + b.h + c.h + e.h) * 0.25;
        var cellW = Math.max(8, Math.abs(b.lat - a.lat));
        var cellD = Math.max(8, Math.abs(e.d - a.d));
        var gx = ((b.h + c.h) - (a.h + e.h)) * 0.5 / cellW; // rise to the right
        var gz = ((e.h + c.h) - (a.h + b.h)) * 0.5 / cellD; // rise ahead
        var slope = Math.sqrt(gx * gx + gz * gz);
        var wcx = (a.wx + c.wx) * 0.5, wcz = (a.wz + c.wz) * 0.5;
        var col = T.groundColor(hAvg, slope, palette, wcx, wcz, seed);
        // Sun shading from the surface normal: n = (-gx, 1, -gz).
        // Sun-facing walls blaze, back walls fall to deep shade —
        // this is what makes the canyon read as a canyon.
        var ndots = (sunSin - sunCos * (gx * sunR + gz * sunF)) /
                    Math.sqrt(1 + slope * slope);
        // Low sun: wider contrast = long-shadow feel; lit faces warm,
        // shadow faces cool toward indigo (dawn colour split).
        var bright = U.clamp(0.5 + (0.72 + lowSun * 0.34) * ndots,
                             0.4 - lowSun * 0.14, 1.24 + lowSun * 0.14);
        var jit = T.vnoise ? T.vnoise(wcx, wcz, 53, seed + 555)
                           : U.hash2(Math.round(wcx / 37), Math.round(wcz / 37), seed + 555);
        col = U.shade(col, bright * (0.94 + jit * 0.12));
        if (lowSun > 0.05) {
          var lit = U.clamp(ndots * 1.6, 0, 1), shd = U.clamp(-ndots * 1.6, 0, 1);
          col = U.mixRgb(col, [255, 150, 84], lit * lowSun * 0.16);
          col = U.mixRgb(col, [52, 48, 92], shd * lowSun * 0.22);
        }
        // Valley haze: low ground picks up a little extra fog colour.
        var f = U.clamp(fogF + (1 - U.smoothstep(0, 120, hAvg)) * fogF * 0.12, 0, 0.9);
        col = U.mixRgb(col, fog, f);

        // Expand 0.8 px from the centroid to hide antialias seams.
        var cx = (a.x + b.x + c.x + e.x) * 0.25, cy = (a.y + b.y + c.y + e.y) * 0.25;
        var pts = [a, b, c, e], ep = [];
        for (var k = 0; k < 4; k++) {
          var vx = pts[k].x - cx, vy = pts[k].y - cy;
          var vl = Math.sqrt(vx * vx + vy * vy) || 1;
          ep.push({ x: pts[k].x + vx / vl * 0.8, y: pts[k].y + vy / vl * 0.8 });
        }
        if (slope > 0.22) {
          // Steep wall quad -> two noise-shaded triangular facets with
          // alternating diagonal: breaks the vertical striped-drape look.
          var fh = U.hash2(Math.round(wcx / 41), Math.round(wcz / 41), seed + 777);
          var f1 = 0.9 + fh * 0.18, f2 = 1.08 - fh * 0.18;
          var tri = fh < 0.5 ? [[0,1,2],[0,2,3]] : [[0,1,3],[1,2,3]];
          for (var ti = 0; ti < 2; ti++) {
            ctx.beginPath();
            ctx.moveTo(ep[tri[ti][0]].x, ep[tri[ti][0]].y);
            ctx.lineTo(ep[tri[ti][1]].x, ep[tri[ti][1]].y);
            ctx.lineTo(ep[tri[ti][2]].x, ep[tri[ti][2]].y);
            ctx.closePath();
            ctx.fillStyle = U.rgbStr(U.shade(col, ti ? f2 : f1));
            ctx.fill();
          }
        } else {
          ctx.beginPath();
          ctx.moveTo(ep[0].x, ep[0].y);
          for (var k2 = 1; k2 < 4; k2++) ctx.lineTo(ep[k2].x, ep[k2].y);
          ctx.closePath();
          ctx.fillStyle = U.rgbStr(col);
          ctx.fill();
        }
      }
    }

    drawRiver(ctx, cam, state, palette, weather);
  };

  // Line-of-sight check so a river in the next channel over is not
  // painted across the plateau strip that hides it. Samples the ray
  // from camera to point; any terrain poking above it occludes.
  function losClear(cam, x, y, z, seed) {
    var fr = [0.45, 0.75];
    for (var i = 0; i < fr.length; i++) {
      var f = fr[i];
      var sx = cam.x + (x - cam.x) * f;
      var sy = cam.y + (y - cam.y) * f;
      var sz = cam.z + (z - cam.z) * f;
      if (T.heightAt(sx, sz, seed) > sy + 7) return false;
    }
    return true;
  }

  // Turquoise ribbons on the floors of the three nearest channels:
  // dark wet banks, saturated water, foam edges and a sun-glint core.
  // Drawing the neighbouring channels too means a river is in frame
  // even when the pilot is up over the rim.
  function drawRiver(ctx, cam, state, palette, weather) {
    var seed = R.seedOf(state), p = cam.plane;
    var vis = weather ? weather.vis : 1;
    var river = U.hexRgb(palette.river);
    var deep = U.shade(U.mixRgb(river, U.hexRgb(palette.rockDark), 0.35), 0.75);
    var glint = U.mixRgb(river, U.hexRgb(palette.skyBot), 0.5);
    var bank = U.mixRgb(U.hexRgb(palette.rockDark), river, 0.3);
    var fog = U.hexRgb(palette.fog);
    var k0 = T.channelIndexAt ? T.channelIndexAt(p.x, p.z, seed) : 0;
    var hfx = Math.sin(p.heading), hfz = -Math.cos(p.heading);
    for (var dk = -1; dk <= 1; dk++) {
      var k = k0 + dk, prev = null;
      for (var z = p.z - 1400; z <= p.z + 1900; z += 55) {
        var cx = T.riverCenter(z, seed, k);
        if ((cx - p.x) * hfx + (z - p.z) * hfz < -160) { prev = null; continue; }
        var y = T.heightAt(cx, z, seed) + 1.2;
        var bl = R.proj(cam, cx - 28, y, z), br = R.proj(cam, cx + 28, y, z);
        var l = R.proj(cam, cx - 19, y, z), r = R.proj(cam, cx + 19, y, z);
        var mid = R.proj(cam, cx, y, z);
        var cur = (bl && br && l && r && mid) ?
          { bl: bl, br: br, l: l, r: r, mid: mid, cx: cx, y: y, z: z } : null;
        if (prev && cur && cur.mid.depth < 500 + 1400 * vis &&
            cur.mid.x > -240 && cur.mid.x < cam.w + 240 &&
            losClear(cam, cur.cx, cur.y, cur.z, seed)) {
          var fogF = (1 - Math.exp(-cur.mid.depth / (1350 * vis + 260))) * 0.55;
          // Wet banks first, wider than the water.
          R.poly(ctx, [prev.bl, prev.br, cur.br, cur.bl],
                 U.rgbStr(U.mixRgb(bank, fog, fogF), 0.85));
          var sparkle = 0.5 + 0.5 * Math.sin(z * 0.045 + cam.t * 2.2);
          var col = U.mixRgb(U.mixRgb(deep, river, 0.65 + sparkle * 0.3), fog, fogF);
          R.poly(ctx, [prev.l, prev.r, cur.r, cur.l], U.rgbStr(col, 0.97));
          // Foam edges where water meets bank.
          ctx.strokeStyle = U.rgbStr(U.mixRgb(glint, fog, fogF), 0.4);
          ctx.lineWidth = Math.max(1, cur.mid.scale * 1.6);
          ctx.beginPath();
          ctx.moveTo(prev.l.x, prev.l.y); ctx.lineTo(cur.l.x, cur.l.y);
          ctx.moveTo(prev.r.x, prev.r.y); ctx.lineTo(cur.r.x, cur.r.y);
          ctx.stroke();
          // Bright glinting centre thread.
          ctx.beginPath();
          ctx.moveTo(prev.mid.x, prev.mid.y);
          ctx.lineTo(cur.mid.x, cur.mid.y);
          ctx.strokeStyle = U.rgbStr(U.mixRgb(glint, fog, fogF), 0.6);
          ctx.lineWidth = Math.max(1, cur.mid.scale * 3.1);
          ctx.stroke();
        }
        prev = cur;
      }
    }
  }

  // ---- scatter + landmarks ---------------------------------------------
  function drawCactus(ctx, x, y, ppm, rng, dark) {
    var hgt = (8.5 + rng() * 5.5) * ppm;
    var wdt = Math.max(1.8, 1.05 * ppm);
    ctx.strokeStyle = dark ? '#234d31' : '#2c633c';
    ctx.lineCap = 'round';
    ctx.lineWidth = wdt;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - hgt); ctx.stroke();
    // Arms: classic saguaro elbows, side chosen by rng.
    var side = rng() < 0.5 ? -1 : 1;
    ctx.lineWidth = wdt * 0.72;
    ctx.beginPath();
    ctx.moveTo(x, y - hgt * 0.55);
    ctx.lineTo(x + side * hgt * 0.3, y - hgt * 0.55);
    ctx.lineTo(x + side * hgt * 0.3, y - hgt * 0.82);
    ctx.stroke();
    if (rng() < 0.6) {
      ctx.beginPath();
      ctx.moveTo(x, y - hgt * 0.42);
      ctx.lineTo(x - side * hgt * 0.26, y - hgt * 0.42);
      ctx.lineTo(x - side * hgt * 0.26, y - hgt * 0.66);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(190,230,180,0.5)';
    ctx.lineWidth = Math.max(1, wdt * 0.3);
    ctx.beginPath();
    ctx.moveTo(x - wdt * 0.22, y - 2); ctx.lineTo(x - wdt * 0.22, y - hgt + 2);
    ctx.stroke();
  }
  function drawRock(ctx, x, y, ppm, rng, palette) {
    var wdt = (4.5 + rng() * 5.5) * ppm, hgt = wdt * (0.5 + rng() * 0.45);
    var base = U.mixRgb(U.hexRgb(palette.rock), U.hexRgb(palette.rockDark), 0.45);
    R.poly(ctx, [
      { x: x - wdt / 2, y: y }, { x: x - wdt * 0.18, y: y - hgt },
      { x: x + wdt * 0.3, y: y - hgt * 0.8 }, { x: x + wdt / 2, y: y }
    ], U.rgbStr(U.shade(base, 0.82)));
    R.poly(ctx, [
      { x: x - wdt * 0.18, y: y - hgt }, { x: x + wdt * 0.3, y: y - hgt * 0.8 },
      { x: x + wdt * 0.08, y: y }
    ], U.rgbStr(U.shade(base, 1.28)));
    // Strata stripe across the boulder.
    ctx.strokeStyle = U.rgbStr(U.shade(base, 0.6), 0.7);
    ctx.lineWidth = Math.max(1, ppm * 0.7);
    ctx.beginPath();
    ctx.moveTo(x - wdt * 0.34, y - hgt * 0.45);
    ctx.lineTo(x + wdt * 0.38, y - hgt * 0.38);
    ctx.stroke();
  }
  function drawShrub(ctx, x, y, ppm, rng) {
    var wdt = (3 + rng() * 2.6) * ppm;
    ctx.fillStyle = 'rgba(74,88,42,0.95)';
    for (var i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.ellipse(x + (rng() - 0.5) * wdt * 0.7, y - wdt * 0.24,
        wdt * 0.36, wdt * 0.26, 0, 0, U.TAU);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(120,134,70,0.8)';
    ctx.beginPath();
    ctx.ellipse(x - wdt * 0.12, y - wdt * 0.38, wdt * 0.22, wdt * 0.15, 0, 0, U.TAU);
    ctx.fill();
  }
  // Pinyon-juniper for the plateau: gnarled trunk, dark layered crown.
  function drawJuniper(ctx, x, y, ppm, rng) {
    var hgt = (7 + rng() * 4) * ppm;
    ctx.strokeStyle = '#4e3423';
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.2, 0.55 * ppm);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + hgt * 0.08, y - hgt * 0.3, x, y - hgt * 0.52);
    ctx.stroke();
    var tiers = [[0.52, 0.42], [0.72, 0.34], [0.9, 0.24]];
    for (var i = 0; i < tiers.length; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(43,74,44,0.96)' : 'rgba(34,62,38,0.96)';
      ctx.beginPath();
      ctx.ellipse(x + (rng() - 0.5) * hgt * 0.1, y - hgt * tiers[i][0],
        hgt * tiers[i][1], hgt * 0.17, 0, 0, U.TAU);
      ctx.fill();
    }
  }

  R.drawScatter = function (ctx, cam, state, palette, weather) {
    var seed = R.seedOf(state), p = cam.plane;
    var items = [];
    // Two density passes: a dense near ring so the foreground always
    // has cacti/rocks sweeping past, plus a sparser far field.
    function collect(cell, rad, seedOff, keep, extraAt) {
      var gx0 = Math.floor((p.x - rad) / cell), gx1 = Math.floor((p.x + rad) / cell);
      var gz0 = Math.floor((p.z - rad) / cell), gz1 = Math.floor((p.z + rad) / cell);
      for (var gx = gx0; gx <= gx1; gx++) {
        for (var gz = gz0; gz <= gz1; gz++) {
          var r0 = U.hash2(gx, gz, seed + seedOff);
          if (r0 > keep) continue;
          var rng = U.mulberry32((gx * 73856093) ^ (gz * 19349663) ^ seed ^ seedOff);
          var n = r0 < extraAt ? 2 : 1;
          for (var k = 0; k < n; k++) {
            var wx = (gx + rng()) * cell, wz = (gz + rng()) * cell;
            var kindR = rng();
            var h = T.heightAt(wx, wz, seed);
            var pr = R.proj(cam, wx, h, wz);
            if (!pr || pr.depth > rad + 300) continue;
            if (pr.x < -60 || pr.x > cam.w + 60 || pr.y < -40 || pr.y > cam.h + 40) continue;
            if (pr.scale < 0.4) continue; // too small to read
            items.push({ x: pr.x, y: pr.y, depth: pr.depth, ppm: pr.scale,
                         wx: wx, wz: wz, h: h, kindR: kindR, rng: rng });
          }
        }
      }
    }
    collect(54, 340, 31337, 0.82, 0.34);   // near ring, dense
    collect(140, 830, 71717, 0.68, 0.22);  // far field
    // Keep the NEAREST items (the old far-first cap starved the
    // foreground), then paint far to near.
    items.sort(function (a, b) { return a.depth - b.depth; });
    if (items.length > 190) items.length = 190;
    items.sort(function (a, b) { return b.depth - a.depth; });
    var vis = weather ? weather.vis : 1;
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var sdx = T.heightAt(it.wx + 9, it.wz, seed) - it.h;
      var sdz = T.heightAt(it.wx, it.wz + 9, seed) - it.h;
      var slope = Math.sqrt(sdx * sdx + sdz * sdz) / 9;
      // Steep walls carry only the occasional boulder, not a sprinkle.
      if (slope > 0.8 && it.kindR >= 0.45) continue;
      // Soft contact shadow.
      ctx.fillStyle = 'rgba(46,20,14,0.36)';
      ctx.beginPath();
      var scLow = U.clamp(1 - (palette.sunEl || 0.3) / 0.45, 0, 1);
      ctx.ellipse(it.x + it.ppm * (1.8 + scLow * 5), it.y,
        it.ppm * (4 + scLow * 5), it.ppm * 0.95, 0, 0, U.TAU);
      ctx.fill();
      if (slope > 0.8) drawRock(ctx, it.x, it.y, it.ppm, it.rng, palette);
      else if (it.h < 125) {
        if (it.kindR < 0.5) drawCactus(ctx, it.x, it.y, it.ppm, it.rng, it.depth > 420 * vis);
        else if (it.kindR < 0.76) drawRock(ctx, it.x, it.y, it.ppm, it.rng, palette);
        else drawShrub(ctx, it.x, it.y, it.ppm, it.rng);
      } else {
        if (it.kindR < 0.4) drawJuniper(ctx, it.x, it.y, it.ppm, it.rng);
        else if (it.kindR < 0.72) drawRock(ctx, it.x, it.y, it.ppm, it.rng, palette);
        else if (it.kindR < 0.92) drawShrub(ctx, it.x, it.y, it.ppm, it.rng);
        else drawCactus(ctx, it.x, it.y, it.ppm, it.rng, it.depth > 420 * vis);
      }
    }
  };

  // Landmark silhouettes. Local coords: X(m) right, Y(m) up from base.
  R.drawLandmarks = function (ctx, cam, state, palette, weather) {
    var course = state && state.course;
    if (!course || !course.landmarks) return;
    var seed = R.seedOf(state);
    var vis = weather ? weather.vis : 1;
    var rock = U.hexRgb(palette.rock), dark = U.hexRgb(palette.rockDark);
    var sand = U.hexRgb(palette.sand), fog = U.hexRgb(palette.fog);
    var list = [];
    for (var i = 0; i < course.landmarks.length; i++) {
      var lm = course.landmarks[i];
      var baseH = T.heightAt(lm.x, lm.z, seed);
      var pr = R.proj(cam, lm.x, baseH, lm.z);
      if (!pr || pr.depth > 650 + 1700 * vis) continue;
      if (pr.x < -380 || pr.x > cam.w + 380) continue;
      list.push({ lm: lm, x: pr.x, y: pr.y, depth: pr.depth, ppm: pr.scale });
    }
    list.sort(function (a, b) { return b.depth - a.depth; });

    for (var n = 0; n < list.length; n++) {
      var it = list[n], lm2 = it.lm;
      // Render-side scale-up (positions untouched): landmarks must
      // read as navigation marks from the course line, not pebbles.
      var s = (lm2.scale || 1) * 1.5;
      var ppm = it.ppm * s;
      var fogF = (1 - Math.exp(-it.depth / (1350 * vis + 260))) * 0.72;
      var cRock = U.rgbStr(U.mixRgb(U.shade(rock, 0.94), fog, fogF * 0.55));
      var cDark = U.rgbStr(U.mixRgb(U.shade(dark, 0.85), fog, fogF * 0.55));
      var cLite = U.rgbStr(U.mixRgb(U.shade(rock, 1.3), fog, fogF * 0.55));
      var cSand = U.rgbStr(U.mixRgb(U.shade(sand, 0.92), fog, fogF * 0.55));
      var cTimber = U.rgbStr(U.mixRgb(U.hexRgb('#6b4630'), fog, fogF * 0.55));
      var cTimberDark = U.rgbStr(U.mixRgb(U.hexRgb('#472c1d'), fog, fogF * 0.55));
      var cPlank = U.rgbStr(U.mixRgb(U.hexRgb('#8a623f'), fog, fogF * 0.55));
      var X = function (m) { return it.x + m * ppm; };
      var Y = function (m) { return it.y - m * ppm; };
      var P = function (mx, my) { return { x: X(mx), y: Y(my) }; };

      // Ground shadow.
      ctx.fillStyle = 'rgba(46,20,14,0.38)';
      ctx.beginPath();
      var lmLow = U.clamp(1 - (palette.sunEl || 0.3) / 0.45, 0, 1);
      ctx.ellipse(X(4 + lmLow * 16), Y(0), (20 + lmLow * 26) * ppm, 3.2 * ppm, 0, 0, U.TAU);
      ctx.fill();

      switch (lm2.kind) {
        case 'arch':
          R.poly(ctx, [P(-20, 0), P(-13, 0), P(-12, 24), P(-19, 26)], cDark);
          R.poly(ctx, [P(13, 0), P(20, 0), P(19, 26), P(12, 24)], cRock);
          ctx.beginPath();
          ctx.moveTo(X(-19), Y(24));
          ctx.quadraticCurveTo(X(0), Y(40), X(19), Y(24));
          ctx.lineTo(X(12), Y(23));
          ctx.quadraticCurveTo(X(0), Y(31), X(-12), Y(23));
          ctx.closePath(); ctx.fillStyle = cRock; ctx.fill();
          ctx.beginPath();
          ctx.moveTo(X(-19), Y(24));
          ctx.quadraticCurveTo(X(0), Y(40), X(19), Y(24));
          ctx.strokeStyle = cLite; ctx.lineWidth = Math.max(1, 1.6 * ppm); ctx.stroke();
          break;
        case 'spire':
          R.poly(ctx, [P(-9, 0), P(-2.5, 44), P(1.5, 52), P(5, 30), P(10, 0)], cRock);
          R.poly(ctx, [P(1.5, 52), P(5, 30), P(10, 0), P(2, 0)], cDark);
          break;
        case 'hoodoo': {
          var widths = [11, 7.5, 9.5, 6, 8], yy = 0;
          for (var hi = 0; hi < widths.length; hi++) {
            var hh = 7.5;
            R.poly(ctx, [P(-widths[hi], yy), P(widths[hi], yy),
                         P(widths[hi] * 0.82, yy + hh), P(-widths[hi] * 0.82, yy + hh)],
                   hi % 2 ? cDark : cRock);
            yy += hh;
          }
          R.poly(ctx, [P(-7, yy), P(7, yy), P(4, yy + 5), P(-4, yy + 5)], cLite);
          break;
        }
        case 'butte':
          R.poly(ctx, [P(-34, 0), P(-24, 34), P(24, 34), P(34, 0)], cRock);
          R.poly(ctx, [P(6, 34), P(24, 34), P(34, 0), P(10, 0)], cDark);
          // Sedimentary stripes across the cliff face.
          R.poly(ctx, [P(-30.5, 11), P(30.5, 11), P(29, 15.5), P(-29, 15.5)], cLite);
          R.poly(ctx, [P(-27.5, 21), P(27.5, 21), P(26.2, 25), P(-26.2, 25)], cDark);
          R.poly(ctx, [P(-24, 34), P(24, 34), P(21, 38), P(-21, 38)], cLite);
          break;
        case 'obelisk':
          R.poly(ctx, [P(-6, 0), P(6, 0), P(4, 6), P(-4, 6)], cDark);
          R.poly(ctx, [P(-3.4, 6), P(0, 6), P(0, 42), P(-2.2, 38)], cLite);
          R.poly(ctx, [P(0, 6), P(3.4, 6), P(2.2, 38), P(0, 42)], cRock);
          break;
        case 'bridge':
          R.poly(ctx, [P(-30, 0), P(-30, 15), P(30, 15), P(30, 0), P(14, 0),
                       P(10, 9), P(-10, 9), P(-14, 0)], cRock);
          R.poly(ctx, [P(-30, 15), P(30, 15), P(30, 18), P(-30, 18)], cLite);
          break;
        case 'ruin':
          R.poly(ctx, [P(-16, 0), P(16, 0), P(16, 13), P(-16, 13)], cSand);
          R.poly(ctx, [P(-16, 13), P(-4, 13), P(-4, 20), P(-16, 20)], cSand);
          R.poly(ctx, [P(4, 13), P(13, 13), P(13, 18), P(4, 18)], U.rgbStr(U.mixRgb(U.shade(sand, 0.85), fog, fogF * 0.85)));
          ctx.fillStyle = cDark;
          var wins = [[-11, 8], [-5, 8], [2, 8], [9, 8], [-10, 15.5]];
          for (var wi = 0; wi < wins.length; wi++) {
            ctx.fillRect(X(wins[wi][0]), Y(wins[wi][1] + 3.4), 3 * ppm, 3.4 * ppm);
          }
          break;
        case 'windmill': {
          ctx.strokeStyle = cDark;
          ctx.lineWidth = Math.max(1, 0.8 * ppm);
          ctx.beginPath();
          ctx.moveTo(X(-6), Y(0)); ctx.lineTo(X(0), Y(30));
          ctx.moveTo(X(6), Y(0)); ctx.lineTo(X(0), Y(30));
          ctx.moveTo(X(-4), Y(12)); ctx.lineTo(X(4), Y(12));
          ctx.stroke();
          var ang = cam.t * 1.6 + (lm2.rot || 0);
          ctx.strokeStyle = cLite;
          ctx.lineWidth = Math.max(1, 1.1 * ppm);
          for (var bl = 0; bl < 8; bl++) {
            var ba = ang + bl * Math.PI / 4;
            ctx.beginPath();
            ctx.moveTo(X(0), Y(30));
            ctx.lineTo(X(Math.cos(ba) * 9), Y(30 + Math.sin(ba) * 9));
            ctx.stroke();
          }
          ctx.beginPath(); ctx.arc(X(0), Y(30), Math.max(1.5, 1.4 * ppm), 0, U.TAU);
          ctx.fillStyle = cDark; ctx.fill();
          break;
        }
        case 'waterTower':
          ctx.strokeStyle = cDark; ctx.lineWidth = Math.max(1, 0.9 * ppm);
          ctx.beginPath();
          ctx.moveTo(X(-7), Y(0)); ctx.lineTo(X(-5), Y(24));
          ctx.moveTo(X(7), Y(0)); ctx.lineTo(X(5), Y(24));
          ctx.moveTo(X(-6), Y(10)); ctx.lineTo(X(6), Y(18));
          ctx.moveTo(X(6), Y(10)); ctx.lineTo(X(-6), Y(18));
          ctx.stroke();
          R.poly(ctx, [P(-9, 24), P(9, 24), P(9, 33), P(-9, 33)], cRock);
          R.poly(ctx, [P(-10, 33), P(10, 33), P(0, 39)], cDark);
          break;
        case 'cactusCluster': {
          var crng = U.mulberry32(500 + Math.floor(Math.abs(lm2.x + lm2.z)));
          for (var ci = 0; ci < 5; ci++) {
            drawCactus(ctx, X(-14 + ci * 7 + crng() * 3), Y(crng() * 2),
                       ppm * (1.1 + crng() * 0.5), crng, false);
          }
          break;
        }
        case 'boneYard':
          ctx.strokeStyle = U.rgbStr(U.mixRgb([238, 228, 205], fog, fogF * 0.8));
          ctx.lineCap = 'round';
          for (var rib = 0; rib < 5; rib++) {
            var rr = 15 - rib * 1.6;
            ctx.lineWidth = Math.max(1, 1.5 * ppm);
            ctx.beginPath();
            ctx.arc(X(-12 + rib * 6), Y(0), rr * ppm, Math.PI * 1.08, Math.PI * 1.92);
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.moveTo(X(-20), Y(1)); ctx.lineTo(X(20), Y(3));
          ctx.lineWidth = Math.max(1, 2 * ppm); ctx.stroke();
          break;
        case 'shrine':
          // Timber ranch gate (kind name kept for course compat):
          // leaning log posts on stone footings, cross braces, a
          // heavy top beam, a hanging plank sign and lanterns.
          R.poly(ctx, [P(-14, 0), P(-6.5, 0), P(-7.5, 3.5), P(-13, 3.5)], cDark);
          R.poly(ctx, [P(6.5, 0), P(14, 0), P(13, 3.5), P(7.5, 3.5)], cDark);
          R.poly(ctx, [P(-12, 0), P(-8.2, 0), P(-8.8, 25), P(-11.4, 25)], cTimber);
          R.poly(ctx, [P(8.2, 0), P(12, 0), P(11.4, 25), P(8.8, 25)], cTimberDark);
          ctx.strokeStyle = cTimberDark;
          ctx.lineWidth = Math.max(1, 1.1 * ppm);
          ctx.beginPath();
          ctx.moveTo(X(-10), Y(4)); ctx.lineTo(X(-3), Y(15));
          ctx.moveTo(X(10), Y(4)); ctx.lineTo(X(3), Y(15));
          ctx.stroke();
          // Lower rail and heavy top log beam with end caps.
          ctx.fillStyle = cTimber;
          ctx.fillRect(X(-13), Y(19.5), 26 * ppm, 2.2 * ppm);
          R.poly(ctx, [P(-16.5, 25), P(16.5, 25), P(15.5, 28.6), P(-15.5, 28.6)], cTimber);
          R.poly(ctx, [P(-16.5, 25), P(16.5, 25), P(16.2, 26.4), P(-16.2, 26.4)], cTimberDark);
          ctx.fillStyle = cPlank;
          ctx.beginPath(); ctx.arc(X(-16), Y(26.8), Math.max(1, 1.7 * ppm), 0, U.TAU); ctx.fill();
          ctx.beginPath(); ctx.arc(X(16), Y(26.8), Math.max(1, 1.7 * ppm), 0, U.TAU); ctx.fill();
          // Hanging plank sign with painted dashes.
          ctx.strokeStyle = cTimberDark;
          ctx.lineWidth = Math.max(1, 0.5 * ppm);
          ctx.beginPath();
          ctx.moveTo(X(-4), Y(25)); ctx.lineTo(X(-4), Y(21.5));
          ctx.moveTo(X(4), Y(25)); ctx.lineTo(X(4), Y(21.5));
          ctx.stroke();
          ctx.fillStyle = cPlank;
          ctx.fillRect(X(-6), Y(21.5), 12 * ppm, 5 * ppm);
          ctx.strokeStyle = cTimberDark;
          ctx.lineWidth = Math.max(1, 0.6 * ppm);
          ctx.strokeRect(X(-6), Y(21.5), 12 * ppm, 5 * ppm);
          ctx.fillStyle = 'rgba(255,240,210,0.85)';
          for (var dashI = 0; dashI < 3; dashI++) {
            ctx.fillRect(X(-4.2 + dashI * 3.4), Y(19.6), 2.2 * ppm, Math.max(1, 1.1 * ppm));
          }
          // Lanterns under the beam ends.
          var lampX = [-13.5, 13.5];
          for (var li2 = 0; li2 < 2; li2++) {
            ctx.beginPath();
            ctx.arc(X(lampX[li2]), Y(22.6), Math.max(1.5, 2.6 * ppm), 0, U.TAU);
            ctx.fillStyle = 'rgba(255,180,80,0.3)';
            ctx.fill();
            ctx.fillStyle = '#ffc46b';
            ctx.fillRect(X(lampX[li2] - 0.9), Y(23.8), 1.8 * ppm, 2.4 * ppm);
          }
          break;
        default:
          R.poly(ctx, [P(-10, 0), P(0, 26), P(10, 0)], cRock);
      }
    }
  };
})();
