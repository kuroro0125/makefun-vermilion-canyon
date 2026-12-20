/* VERMILION CANYON GP — flight HUD. Lit instrument systems:
   1 airspeed tape (red stall band + cruise marker)   2 altitude tape
   3 AGL/MSL readouts   4 compass tape   5 vertical speed   6 artificial
   horizon   7 next-gate bearing diamond + distance   8 score/combo
   9 timer vs par   10 fuel gauge   11 wind arrow   12 gate pips
   13 throttle bar   14 stall warning flash   15 message banner. */
(function () {
  'use strict';
  var VC = window.VC = window.VC || {};
  VC.hud = VC.hud || {};

  var W = 1280, H = 720;
  var prevY = null, prevT = null, vsSmooth = 0;

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }
  function fmtTime(s) {
    if (VC.util && VC.util.fmtTime) return VC.util.fmtTime(s);
    s = Math.max(0, Math.round(s || 0));
    var m = Math.floor(s / 60), ss = s % 60;
    return m + ':' + (ss < 10 ? '0' : '') + ss;
  }
  function num(v, dflt) { return (typeof v === 'number' && isFinite(v)) ? v : dflt; }

  VC.hud.draw = function (ctx, state) {
    if (!ctx || !state || !state.plane) return;
    var T = VC.hud.tapes;
    var C = T.colors;
    var p = state.plane;
    var contract = state.contract || {};
    var aircraft = state.aircraft || {};
    var course = state.course || {};
    var gates = course.gates || [];
    var t = num(state.time, 0);

    /* ---- derived values ------------------------------------------------ */
    var groundY = 0;
    if (VC.terrain && VC.terrain.heightAt) {
      try {
        groundY = VC.terrain.heightAt(p.x, p.z,
          course.seed != null ? course.seed : contract.seed);
      } catch (e) { groundY = 0; }
    }
    var agl = Math.max(0, p.y - groundY);

    var vs = num(p.vy, num(state.vs, NaN));
    if (!isFinite(vs)) {
      if (prevY != null && prevT != null && t > prevT && t - prevT < 1) {
        var raw = (p.y - prevY) / (t - prevT);
        vsSmooth += (raw - vsSmooth) * 0.35;
      }
      vs = vsSmooth;
    }
    prevY = p.y; prevT = t;

    var stallSpeed = num(aircraft.stall, 26);
    var cruise = num(aircraft.cruise, 62);

    /* ---- 1. airspeed tape (left) --------------------------------------- */
    T.tape(ctx, {
      x: 34, y: 196, w: 78, h: 300,
      value: num(p.speed, 0), step: 10, pxPerUnit: 3.4,
      minLabel: 0, bandBelow: stallSpeed, marker: cruise,
      title: 'SPEED', sub: 'stall ' + Math.round(stallSpeed),
      fmt: function (v) { return String(Math.round(v)); }
    });

    /* ---- 13. throttle bar under the speed tape ------------------------- */
    var thr = clamp(num(p.throttle, 0.7), 0, 1);
    T.panel(ctx, 34, 528, 78, 54, 8);
    T.label(ctx, 'THR', 73, 541, 'center', C.amber, 11, 700);
    ctx.fillStyle = 'rgba(246,227,200,0.18)';
    ctx.fillRect(44, 552, 58, 10);
    ctx.fillStyle = thr > 0.92 ? C.red : C.amber;
    ctx.fillRect(44, 552, 58 * thr, 10);
    T.readout(ctx, Math.round(thr * 100) + '%', 73, 574, 'center', C.cream, 13);

    /* ---- 2/3. altitude tape + AGL/MSL (right) -------------------------- */
    T.tape(ctx, {
      x: W - 112, y: 196, w: 78, h: 300,
      value: num(p.y, 0), step: 50, pxPerUnit: 0.85,
      minLabel: 0, title: 'ALT m',
      fmt: function (v) { return String(Math.round(v)); }
    });
    /* AGL box sits in the 8px-clear slot between the altitude tape
       (ends y=496) and the fuel panel (starts y=566): 504..558. */
    T.panel(ctx, W - 112, 504, 78, 54, 8);
    T.label(ctx, 'AGL', W - 73, 517, 'center', C.amber, 11, 700);
    T.readout(ctx, Math.round(agl) + 'm', W - 73, 537, 'center',
              agl < 35 ? C.red : (agl < 80 ? C.amber : C.green), 19);
    T.label(ctx, 'MSL ' + Math.round(p.y), W - 73, 552, 'center', C.dim, 10, 600);

    /* ---- 4. compass tape (top centre) ---------------------------------- */
    T.compass(ctx, W / 2, 16, 440, num(p.heading, 0));

    /* ---- 6. artificial horizon + 5. VSI (bottom left) ------------------ */
    T.horizon(ctx, 196, 618, 52, num(p.pitch, 0), num(p.roll, 0));
    T.vsi(ctx, 268, 566, 56, 104, vs);

    /* ---- 8. score / combo / 12. gate pips (top left) ------------------- */
    T.panel(ctx, 34, 16, 252, 104, 10);
    T.label(ctx, 'SCORE', 50, 36, 'left', C.amber, 12, 700);
    T.readout(ctx, String(Math.round(num(state.score, 0))), 50, 63, 'left', C.cream, 30);
    var combo = Math.round(num(state.combo, 0));
    if (combo >= 2) {
      T.readout(ctx, 'COMBO x' + combo, 270, 40, 'right',
                combo >= 5 ? C.amber : C.green, 19);
    } else if (combo === 1) {
      T.label(ctx, 'combo building…', 270, 40, 'right', C.dim, 12, 600);
    }
    var gateIdx = clamp(Math.round(num(state.gateIdx, 0)), 0, gates.length);
    T.label(ctx, state.mode === 'land' ? 'FINAL APPROACH — LAND IT'
              : 'GATE ' + Math.min(gateIdx + 1, gates.length) + ' / ' + gates.length,
            50, 92, 'left', state.mode === 'land' ? C.green : C.dim, 13, 700);
    // Pips: one per gate, filled = cleared, ring = next, gold = golden.
    var pipY = 108;
    var pipGap = gates.length > 1 ? Math.min(15, 220 / gates.length) : 15;
    for (var i = 0; i < gates.length; i++) {
      var px = 56 + i * pipGap;
      var golden = !!(gates[i] && gates[i].golden);
      ctx.save();
      ctx.translate(px, pipY);
      ctx.rotate(Math.PI / 4);
      if (i < gateIdx) {
        ctx.fillStyle = golden ? C.amber : C.green;
        ctx.fillRect(-4, -4, 8, 8);
      } else if (i === gateIdx && state.mode !== 'land') {
        ctx.strokeStyle = golden ? C.amber : C.cream;
        ctx.lineWidth = 2;
        ctx.strokeRect(-5, -5, 10, 10);
      } else {
        ctx.fillStyle = golden ? 'rgba(255,179,71,0.55)' : 'rgba(246,227,200,0.28)';
        ctx.fillRect(-3, -3, 6, 6);
      }
      ctx.restore();
    }

    /* ---- 9. timer vs par (top right) ----------------------------------- */
    T.panel(ctx, W - 286, 16, 252, 104, 10);
    T.label(ctx, (contract.name || 'CONTRACT').toUpperCase(), W - 270, 36, 'left', C.amber, 13, 700);
    T.readout(ctx, fmtTime(t), W - 270, 63, 'left', C.cream, 30);
    var par = num(contract.par, 0);
    if (par > 0) {
      var delta = t - par;
      T.label(ctx, 'PAR ' + fmtTime(par), W - 50, 44, 'right', C.dim, 12, 700);
      T.readout(ctx, (delta <= 0 ? '-' : '+') + fmtTime(Math.abs(delta)),
                W - 50, 68, 'right', delta <= 0 ? C.green : C.red, 19);
    } else {
      T.label(ctx, 'FREE FLIGHT', W - 50, 52, 'right', C.green, 13, 700);
    }
    var wx = state.weather && state.weather.name ? state.weather.name
           : (contract.weatherName || '');
    if (wx) T.label(ctx, String(wx).toUpperCase(), W - 50, 94, 'right', C.dim, 11, 600);
    if (aircraft.name) {
      T.label(ctx, String(aircraft.name).toUpperCase(), W - 270, 94, 'left', C.dim, 11, 600);
    }

    /* ---- 7. next-gate bearing diamond + distance ----------------------- */
    var target = null, targetLabel = '';
    if (state.mode === 'land' && course.runway) {
      target = course.runway;
      targetLabel = 'STRIP';
    } else if (gates[gateIdx]) {
      target = gates[gateIdx];
      targetLabel = 'GATE ' + (gateIdx + 1) + (target.golden ? ' ★ GOLDEN' : '');
    }
    if (target) {
      var dx = target.x - p.x, dz = target.z - p.z;
      var dy = (target.y != null ? target.y : groundY) - p.y;
      var dist = Math.sqrt(dx * dx + dz * dz);
      // Heading convention: 0 = -Z (north), clockwise; x = sin(h), z = -cos(h).
      var bearing = Math.atan2(dx, -dz);
      var rel = wrapAngle(bearing - num(p.heading, 0));
      var off = clamp(rel / (Math.PI / 2), -1, 1) * 190;
      var gx = W / 2 + off, gy = 128;
      var col = (target.golden ? C.amber : C.cyan);
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = col;
      ctx.fillRect(-8, -8, 16, 16);
      ctx.strokeStyle = 'rgba(24,10,32,0.9)';
      ctx.lineWidth = 2;
      ctx.strokeRect(-8, -8, 16, 16);
      ctx.restore();
      if (Math.abs(rel) > Math.PI / 2) {          // target behind: edge chevron
        var dir = rel > 0 ? 1 : -1;
        ctx.fillStyle = C.red;
        ctx.beginPath();
        ctx.moveTo(W / 2 + dir * 222, gy);
        ctx.lineTo(W / 2 + dir * 206, gy - 9);
        ctx.lineTo(W / 2 + dir * 206, gy + 9);
        ctx.closePath();
        ctx.fill();
      }
      T.panel(ctx, W / 2 - 108, 146, 216, 30, 8);
      T.readout(ctx, targetLabel + '  ' + Math.round(dist) + 'm' +
                (Math.abs(dy) > 12 ? (dy > 0 ? '  ▲' + Math.round(dy) : '  ▼' + Math.round(-dy)) : ''),
                W / 2, 162, 'center', col, 15);
    }

    /* Centre reticle (where the nose points). */
    ctx.strokeStyle = 'rgba(246,227,200,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(W / 2 - 30, H / 2); ctx.lineTo(W / 2 - 18, H / 2);
    ctx.moveTo(W / 2 + 18, H / 2); ctx.lineTo(W / 2 + 30, H / 2);
    ctx.moveTo(W / 2, H / 2 - 30); ctx.lineTo(W / 2, H / 2 - 18);
    ctx.stroke();

    /* ---- 10. fuel gauge + 11. wind arrow (bottom right) ---------------- */
    var fuelRaw = num(p.fuel, NaN);
    var fuelFrac;
    if (!isFinite(fuelRaw)) fuelFrac = 1;
    else if (fuelRaw <= 1.5) fuelFrac = clamp(fuelRaw, 0, 1);
    else fuelFrac = clamp(fuelRaw / Math.max(1, num(contract.fuel, fuelRaw)), 0, 1);
    T.panel(ctx, W - 286, 566, 252, 104, 10);
    T.label(ctx, 'FUEL', W - 270, 586, 'left', C.amber, 12, 700);
    var lowFuel = fuelFrac < 0.2;
    var flashOn = Math.floor(t * 2.4) % 2 === 0;
    T.readout(ctx, Math.round(fuelFrac * 100) + '%', W - 50, 586, 'right',
              lowFuel && flashOn ? C.red : C.cream, 17);
    ctx.fillStyle = 'rgba(246,227,200,0.18)';
    ctx.fillRect(W - 270, 600, 220, 14);
    ctx.fillStyle = lowFuel ? C.red : (fuelFrac < 0.4 ? C.amber : C.green);
    ctx.fillRect(W - 270, 600, 220 * fuelFrac, 14);
    ctx.strokeStyle = 'rgba(246,227,200,0.5)';
    ctx.lineWidth = 1;
    for (var f = 1; f < 4; f++) {
      ctx.beginPath();
      ctx.moveTo(W - 270 + f * 55, 600);
      ctx.lineTo(W - 270 + f * 55, 614);
      ctx.stroke();
    }
    if (lowFuel) T.label(ctx, 'LOW FUEL — LAND SOON', W - 160, 628, 'center', C.red, 12, 700);

    var wind = state.wind || contract.wind || { x: 0, z: 0 };
    var windSpeed = Math.sqrt(num(wind.x, 0) * num(wind.x, 0) +
                              num(wind.z, 0) * num(wind.z, 0));
    T.label(ctx, 'WIND', W - 270, 652, 'left', C.amber, 12, 700);
    // Arrow points where the wind blows TO, relative to the nose (up = tailwind).
    var windBearing = Math.atan2(num(wind.x, 0), -num(wind.z, 0));
    var windRel = wrapAngle(windBearing - num(p.heading, 0));
    var ax = W - 196, ay = 652;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(windRel);
    ctx.strokeStyle = windSpeed > 7 ? C.red : C.cyan;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, 12);
    ctx.lineTo(0, -12);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -17);
    ctx.lineTo(-6, -7);
    ctx.lineTo(6, -7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(246,227,200,0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(ax, ay, 19, 0, Math.PI * 2);
    ctx.stroke();
    T.readout(ctx, windSpeed.toFixed(1) + ' m/s', W - 50, 652, 'right', C.cream, 16);

    /* ---- 14. stall warning flash --------------------------------------- */
    var stalling = !!state.stall || num(p.speed, 99) < stallSpeed;
    if (stalling && (state.mode === 'play' || state.mode === 'land')) {
      if (Math.floor(t * 3) % 2 === 0) {
        ctx.fillStyle = 'rgba(255,83,71,0.88)';
        ctx.fillRect(W / 2 - 150, 196, 300, 44);
        ctx.strokeStyle = C.cream;
        ctx.lineWidth = 2;
        ctx.strokeRect(W / 2 - 150, 196, 300, 44);
        T.readout(ctx, '⚠ STALL — NOSE DOWN', W / 2, 219, 'center', '#fff4e0', 21);
      }
    }

    /* ---- 15. message banner -------------------------------------------- */
    if (state.msg && num(state.msgT, 0) > 0) {
      ctx.font = '700 24px "Segoe UI", system-ui, sans-serif';
      var mw = ctx.measureText(state.msg).width + 56;
      T.panel(ctx, W / 2 - mw / 2, 258, mw, 46, 10);
      T.readout(ctx, state.msg, W / 2, 282, 'center', C.amber, 23);
    }

    /* ---- landing guidance strip ---------------------------------------- */
    if (state.mode === 'land') {
      T.panel(ctx, W / 2 - 250, H - 82, 500, 34, 8);
      T.label(ctx, 'LAND: align with the strip · gentle sink · PAPI 2 white / 2 red = on glide',
              W / 2, H - 64, 'center', C.green, 14, 700);
    }

    /* ---- controls footer (inset pill, clear of the frame edge) -------- */
    T.panel(ctx, W / 2 - 320, H - 40, 640, 28, 8);
    T.label(ctx, '↑ climb · ↓ dive · ←/→ turn · SHIFT boost · R/F throttle · ⌫ restart · P pause · N mute · ESC quit',
            W / 2, H - 25, 'center', 'rgba(246,227,200,0.72)', 12, 600);
  };
})();
