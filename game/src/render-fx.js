// VERMILION CANYON GP — render-fx.js
// Atmosphere and juice: drifting dust, exhaust trail, gate-burst sparks,
// crash smoke, speed streaks, weather overlays (rain / dust haze), sun
// glare, birds and the final vignette grade. All motion is a function of
// state time (seeded), so ?shot= frames are deterministic.
(function () {
  'use strict';
  var VC = (window.VC = window.VC || {});
  var U = VC.util, R = VC.r;

  var pool = [];        // world-space particles {x,y,z,vx,vy,vz,life,maxLife,r,col}
  var lastT = null, lastGateIdx = null, lastPlanePos = null, spawnAcc = 0;

  function spawn(x, y, z, vx, vy, vz, life, r, col, grav) {
    if (pool.length > 420) pool.shift();
    pool.push({ x: x, y: y, z: z, vx: vx, vy: vy, vz: vz,
                life: life, maxLife: life, r: r, col: col, grav: grav || 0 });
  }

  function seedTrail(state) {
    // Pre-fill an exhaust trail behind the plane so a single rendered
    // frame (title / screenshot) already shows motion.
    var p = R.planeOf(state);
    var fx = Math.sin(p.heading), fz = -Math.cos(p.heading);
    var rng = U.mulberry32(20240);
    for (var i = 0; i < 26; i++) {
      var back = 5 + i * 2.6;
      spawn(p.x - fx * back + (rng() - 0.5) * 2,
            p.y - 0.4 + (rng() - 0.5) * 1.6 + i * 0.06,
            p.z - fz * back + (rng() - 0.5) * 2,
            -fx * 6, 1.2, -fz * 6,
            0.5 + rng() * 0.9, 0.7 + i * 0.09, 'exhaust', 0);
    }
  }

  R.drawFx = function (ctx, cam, state, palette, weather) {
    var p = cam.plane, t = cam.t;
    var dt = lastT === null ? 0 : U.clamp(t - lastT, 0, 0.1);
    lastT = t;

    // Reset the pool if the plane teleported (new contract / shot scene).
    if (!lastPlanePos ||
        U.dist2(p.x, p.z, lastPlanePos.x, lastPlanePos.z) > 400 * 400) {
      pool = [];
      seedTrail(state);
      lastGateIdx = state.gateIdx || 0;
    }
    lastPlanePos = { x: p.x, z: p.z };

    // Gate burst: sparks where the ring was threaded.
    var gateIdx = state.gateIdx || 0;
    if (lastGateIdx !== null && gateIdx > lastGateIdx &&
        state.course && state.course.gates) {
      for (var gi = lastGateIdx; gi < gateIdx; gi++) {
        var g = state.course.gates[gi];
        if (!g) continue;
        var rng = U.mulberry32(9000 + gi * 131);
        for (var s = 0; s < 44; s++) {
          var a = rng() * U.TAU, sp = 7 + rng() * 17;
          spawn(g.x, g.y, g.z,
            Math.cos(a) * sp, Math.sin(a) * sp, (rng() - 0.5) * 12,
            0.7 + rng() * 0.7, 0.55 + rng() * 0.6,
            g.golden ? 'gold' : 'spark', -6);
        }
      }
    }
    lastGateIdx = gateIdx;

    // Continuous exhaust (rate scales with throttle) + crash smoke.
    var fx = Math.sin(p.heading), fz = -Math.cos(p.heading);
    if (dt > 0 && state.mode !== 'crash') {
      spawnAcc += dt * (14 + (p.throttle || 0.5) * 30);
      var erng = U.mulberry32(Math.floor(t * 240) + 5);
      while (spawnAcc >= 1) {
        spawnAcc -= 1;
        spawn(p.x - fx * 5 + (erng() - 0.5) * 1.4,
              p.y - 0.5 + (erng() - 0.5) * 1.1,
              p.z - fz * 5 + (erng() - 0.5) * 1.4,
              -fx * (8 + p.speed * 0.12), 1.4, -fz * (8 + p.speed * 0.12),
              0.55 + erng() * 0.6, 0.65, 'exhaust', 0);
      }
    }
    if (state.mode === 'crash') {
      if (dt > 0) {
        var srng = U.mulberry32(Math.floor(t * 180) + 9);
        for (var sm = 0; sm < 3; sm++) {
          spawn(p.x + (srng() - 0.5) * 5, p.y + 1, p.z + (srng() - 0.5) * 5,
            (srng() - 0.5) * 3, 6 + srng() * 5, (srng() - 0.5) * 3,
            1.6 + srng() * 1.6, 1.6 + srng() * 1.8,
            srng() < 0.3 ? 'fire' : 'smoke', 2.5);
        }
      } else if (pool.length < 30) {
        var crng = U.mulberry32(3131);
        for (var cs = 0; cs < 34; cs++) {
          spawn(p.x + (crng() - 0.5) * 7, p.y + crng() * 16,
            p.z + (crng() - 0.5) * 7, 0, 5, 0,
            1 + crng() * 2, 1.5 + crng() * 2.4,
            crng() < 0.3 ? 'fire' : 'smoke', 2.5);
        }
      }
    }

    // Integrate + draw the pool, far to near.
    var drawList = [];
    for (var i = pool.length - 1; i >= 0; i--) {
      var q = pool[i];
      q.life -= dt;
      if (q.life <= 0) { pool.splice(i, 1); continue; }
      q.vy += q.grav * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      var pr = R.proj(cam, q.x, q.y, q.z);
      if (pr) drawList.push({ q: q, pr: pr });
    }
    drawList.sort(function (a, b) { return b.pr.depth - a.pr.depth; });
    for (var d = 0; d < drawList.length; d++) {
      var item = drawList[d], qq = item.q;
      var fade = qq.life / qq.maxLife;
      var rr = Math.max(0.8, qq.r * item.pr.scale * (qq.col === 'exhaust' || qq.col === 'smoke' ? (1.7 - fade) : 1));
      var style;
      if (qq.col === 'spark') style = 'rgba(255,190,80,' + (fade * 0.95).toFixed(3) + ')';
      else if (qq.col === 'gold') style = 'rgba(255,224,110,' + (fade * 0.98).toFixed(3) + ')';
      else if (qq.col === 'fire') style = 'rgba(255,' + Math.round(90 + fade * 110) + ',40,' + (fade * 0.75).toFixed(3) + ')';
      else if (qq.col === 'smoke') style = 'rgba(52,44,50,' + (fade * 0.42).toFixed(3) + ')';
      else style = 'rgba(246,238,226,' + (fade * 0.3).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(item.pr.x, item.pr.y, rr, 0, U.TAU);
      ctx.fillStyle = style;
      ctx.fill();
    }

    // Ambient dust motes drifting through the light around the plane.
    var drng = U.mulberry32(60606);
    var wind = state.wind || { x: 0, z: 0 };
    ctx.fillStyle = 'rgba(255,226,180,0.5)';
    for (var m = 0; m < 64; m++) {
      var bx = (drng() - 0.5) * 300, by = (drng() - 0.5) * 110, bz = (drng() - 0.5) * 300;
      var wx = p.x + wrap(bx + t * (wind.x * 0.7 + 2.5), 300);
      var wz = p.z + wrap(bz + t * (wind.z * 0.7), 300);
      var wy = p.y + by + Math.sin(t * 0.7 + m * 1.7) * 2.5;
      var dp = R.proj(cam, wx, wy, wz);
      if (!dp || dp.depth > 260) continue;
      var dr = U.clamp(dp.scale * 0.32, 0.7, 3.2);
      ctx.globalAlpha = U.clamp(1.15 - dp.depth / 240, 0.08, 0.75);
      ctx.beginPath(); ctx.arc(dp.x, dp.y, dr, 0, U.TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  };
  function wrap(v, size) {
    var r = ((v + size / 2) % size + size) % size;
    return r - size / 2;
  }

  // Screen-space weather + grade, drawn over the plane.
  R.drawOverlay = function (ctx, cam, state, palette, weather) {
    var w = cam.w, h = cam.h, t = cam.t, p = cam.plane;
    var name = weather ? weather.name : '';

    // Speed streaks when fast / boosting.
    var boosting = state.boost || (state.input && state.input.boost);
    var speedF = U.clamp((p.speed - 52) / 46, 0, 1) + (boosting ? 0.45 : 0);
    if (speedF > 0.04 && state.mode !== 'crash') {
      var srng = U.mulberry32(8181);
      ctx.strokeStyle = 'rgba(255,246,230,0.5)';
      ctx.lineCap = 'round';
      for (var i = 0; i < 34; i++) {
        var ang = srng() * U.TAU;
        var phase = (srng() + t * (0.55 + speedF * 0.9)) % 1;
        var rad = (0.32 + phase * 0.75) * Math.max(w, h) * 0.62;
        var len = (14 + phase * 90) * speedF;
        var cx = w / 2 + Math.cos(ang) * rad;
        var cy = h / 2 + Math.sin(ang) * rad * 0.72;
        ctx.globalAlpha = Math.sin(phase * Math.PI) * 0.5 * Math.min(1, speedF);
        ctx.lineWidth = 1 + phase * 2.2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len * 0.72);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // Rain for storm weathers: slanted streaks wrapping down the frame.
    if (/Storm|Monsoon/.test(name)) {
      var rrng = U.mulberry32(12121);
      ctx.strokeStyle = 'rgba(200,222,235,0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (var r2 = 0; r2 < 130; r2++) {
        var rx = rrng() * (w + 160) - 80;
        var ry = (rrng() * h + t * (620 + rrng() * 260)) % (h + 60) - 30;
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 7, ry + 26);
      }
      ctx.stroke();
    }
    // Dust haze: warm translucent veils sliding past.
    if (/Dust/.test(name) || palette.name === 'Dust Rose') {
      for (var v = 0; v < 4; v++) {
        var vx = ((t * (26 + v * 13) + v * 420) % (w + 700)) - 350;
        var vg = ctx.createRadialGradient(vx, h * (0.35 + v * 0.16), 0,
          vx, h * (0.35 + v * 0.16), w * 0.42);
        vg.addColorStop(0, 'rgba(232,170,120,0.16)');
        vg.addColorStop(1, 'rgba(232,170,120,0)');
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, w, h);
      }
    }

    // Birds: a small flock crossing the dawn sky (calm palettes only).
    if (!/Night|Storm/.test(palette.name) && !/Storm|Monsoon/.test(name)) {
      var flockX = ((t * 16) % (w + 520)) - 260;
      var flockY = cam.horizonY - h * 0.3 + Math.sin(t * 0.5) * 12;
      ctx.strokeStyle = 'rgba(46,30,44,0.75)';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      for (var b = 0; b < 6; b++) {
        var bx2 = flockX + (b % 3) * 34 - Math.floor(b / 3) * 20;
        var by2 = flockY + Math.floor(b / 3) * 20 + (b % 3) * 7;
        var flap = Math.sin(t * 7 + b * 1.3) * 5;
        ctx.beginPath();
        ctx.moveTo(bx2 - 10, by2 - flap);
        ctx.quadraticCurveTo(bx2 - 3, by2 + 2, bx2, by2);
        ctx.quadraticCurveTo(bx2 + 3, by2 + 2, bx2 + 10, by2 - flap);
        ctx.stroke();
      }
    }

    // Sun glare: soft horizontal streak through the disc.
    if (cam.sunScreen) {
      var sg = ctx.createLinearGradient(cam.sunScreen.x - w * 0.3, 0,
        cam.sunScreen.x + w * 0.3, 0);
      sg.addColorStop(0, 'rgba(255,240,200,0)');
      sg.addColorStop(0.5, 'rgba(255,240,200,0.28)');
      sg.addColorStop(1, 'rgba(255,240,200,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(cam.sunScreen.x - w * 0.3, cam.sunScreen.y - 3, w * 0.6, 6);
    }

    // Fogged edges when visibility is poor.
    var vis = weather ? weather.vis : 1;
    if (vis < 0.92) {
      var fog = U.hexRgb(palette.fog);
      var fg2 = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.32,
        w / 2, h / 2, Math.max(w, h) * 0.72);
      fg2.addColorStop(0, U.rgbStr(fog, 0));
      fg2.addColorStop(1, U.rgbStr(fog, (0.92 - vis) * 0.95));
      ctx.fillStyle = fg2;
      ctx.fillRect(0, 0, w, h);
    }

    // Plum vignette grade + gentle top shade for HUD legibility.
    var vg2 = ctx.createRadialGradient(w / 2, h * 0.46, Math.min(w, h) * 0.42,
      w / 2, h * 0.52, Math.max(w, h) * 0.78);
    vg2.addColorStop(0, 'rgba(26,12,34,0)');
    vg2.addColorStop(1, 'rgba(26,12,34,0.34)');
    ctx.fillStyle = vg2;
    ctx.fillRect(0, 0, w, h);
    var tg = ctx.createLinearGradient(0, 0, 0, h * 0.16);
    tg.addColorStop(0, 'rgba(26,12,34,0.26)');
    tg.addColorStop(1, 'rgba(26,12,34,0)');
    ctx.fillStyle = tg;
    ctx.fillRect(0, 0, w, h * 0.16);
  };
})();
