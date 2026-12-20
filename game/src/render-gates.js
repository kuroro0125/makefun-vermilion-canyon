// VERMILION CANYON GP — render-gates.js
// Race gates (numbered rings, golden gate, next-gate beacon), thermal
// columns, and the mesa runway with markings, edge lights and PAPI.
(function () {
  'use strict';
  var VC = (window.VC = window.VC || {});
  var U = VC.util, R = VC.r, T = VC.terrain;

  function gateRingPoints(cam, gate, radiusScale) {
    // Ring plane is perpendicular to the gate normal (nx,nz); the other
    // in-plane axis is world-up, so rings always stand vertical.
    var nx = gate.nx || 0, nz = gate.nz || -1;
    var nl = Math.sqrt(nx * nx + nz * nz) || 1;
    nx /= nl; nz /= nl;
    var ax = -nz, az = nx; // horizontal in-plane axis
    var r = (gate.r || 22) * (radiusScale || 1);
    var pts = [];
    for (var i = 0; i <= 30; i++) {
      var a = i / 30 * U.TAU;
      var ca = Math.cos(a) * r, sa = Math.sin(a) * r;
      pts.push(R.proj(cam, gate.x + ax * ca, gate.y + sa, gate.z + az * ca));
    }
    return pts;
  }

  function strokeRing(ctx, pts, style, width) {
    ctx.beginPath();
    var pen = false;
    for (var i = 0; i < pts.length; i++) {
      if (!pts[i]) { pen = false; continue; }
      if (!pen) { ctx.moveTo(pts[i].x, pts[i].y); pen = true; }
      else ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  R.drawGates = function (ctx, cam, state, palette, weather) {
    var course = state && state.course;
    if (!course || !course.gates) return;
    var gates = course.gates;
    var gateIdx = state.gateIdx || 0;
    var p = cam.plane, t = cam.t;
    var vis = weather ? weather.vis : 1;

    // Faint dotted guide from the plane toward the next gate.
    if (gateIdx < gates.length && state.mode !== 'title') {
      var ng = gates[gateIdx];
      ctx.fillStyle = 'rgba(255,214,140,0.5)';
      for (var s = 1; s <= 7; s++) {
        var f = s / 8;
        var gp = R.proj(cam,
          U.lerp(p.x, ng.x, f), U.lerp(p.y, ng.y, f) - Math.sin(f * Math.PI) * 4,
          U.lerp(p.z, ng.z, f));
        if (gp) {
          ctx.beginPath();
          ctx.arc(gp.x, gp.y, Math.max(1.2, 3.2 - f * 1.6), 0, U.TAU);
          ctx.fill();
        }
      }
    }

    // Far to near so overlapping rings layer sensibly.
    var order = gates.map(function (g, i) {
      return { g: g, i: i, d: U.dist2(p.x, p.z, g.x, g.z) };
    }).sort(function (a, b) { return b.d - a.d; });

    for (var o = 0; o < order.length; o++) {
      var gate = order[o].g, idx = order[o].i;
      var dist = Math.sqrt(order[o].d);
      if (dist > 600 + 1900 * vis) continue;
      var centre = R.proj(cam, gate.x, gate.y, gate.z);
      if (!centre) continue;
      if (centre.x < -340 || centre.x > cam.w + 340 ||
          centre.y < -340 || centre.y > cam.h + 340) continue;

      var isNext = idx === gateIdx;
      var isDone = idx < gateIdx;
      // Preview discipline: only the gate after next shows, as ONE
      // small clean ring; farther gates stay hidden (no scribble).
      var isPreview = idx === gateIdx + 1;
      if (!isNext && !isDone && !isPreview && !gate.missed) continue;
      var golden = !!gate.golden;
      var pulse = isNext ? 1 + Math.sin(t * 5.2) * 0.045 : (isPreview ? 0.6 : 1);
      var pts = gateRingPoints(cam, gate, pulse);
      var ringPx = (gate.r || 22) * centre.scale * (isPreview ? 0.6 : 1);
      var coreW = U.clamp(ringPx * 0.09, 2, 13);

      var core, glow;
      if (gate.missed) { core = 'rgba(200,70,60,0.55)'; glow = 'rgba(200,70,60,0.16)'; }
      else if (isDone) { core = 'rgba(94,200,190,0.4)'; glow = 'rgba(94,200,190,0.1)'; }
      else if (golden) { core = '#ffd94d'; glow = 'rgba(255,190,40,0.4)'; }
      else if (isNext) { core = '#ffb03a'; glow = 'rgba(255,150,40,0.42)'; }
      else { core = 'rgba(255,240,220,0.85)'; glow = 'rgba(255,200,140,0.18)'; }

      // Next-gate light pillar so the target reads through the canyon.
      if (isNext) {
        var baseH = T.heightAt(gate.x, gate.z, R.seedOf(state));
        var pb = R.proj(cam, gate.x, baseH, gate.z);
        var pt2 = R.proj(cam, gate.x, gate.y + (gate.r || 22) * 1.7, gate.z);
        if (pb && pt2) {
          var grad = ctx.createLinearGradient(0, pt2.y, 0, pb.y);
          grad.addColorStop(0, 'rgba(255,176,58,0)');
          grad.addColorStop(0.5, 'rgba(255,176,58,0.20)');
          grad.addColorStop(1, 'rgba(255,176,58,0.02)');
          ctx.fillStyle = grad;
          var bw = Math.max(3, ringPx * 0.34);
          ctx.fillRect(centre.x - bw / 2, pt2.y, bw, pb.y - pt2.y);
        }
      }

      if (isPreview) {
        strokeRing(ctx, pts, golden ? 'rgba(255,217,77,0.6)' : 'rgba(255,240,220,0.5)',
                   U.clamp(coreW * 0.55, 1.6, 4));
      } else {
        strokeRing(ctx, pts, glow, coreW * 3.1);
        strokeRing(ctx, pts, core, coreW);
        if (!isDone) strokeRing(ctx, pts, 'rgba(255,255,255,0.75)', Math.max(1, coreW * 0.32));
      }
      if (golden && !isDone && !isPreview) {
        strokeRing(ctx, gateRingPoints(cam, gate, pulse * 1.14),
          'rgba(255,217,77,0.55)', Math.max(1.5, coreW * 0.45));
        // Sparkles orbiting the golden ring.
        ctx.fillStyle = '#ffe98a';
        for (var sp = 0; sp < 8; sp++) {
          var sa2 = t * 2.4 + sp * U.TAU / 8;
          var sx = centre.x + Math.cos(sa2) * ringPx * 1.14;
          var sy = centre.y + Math.sin(sa2) * ringPx * 1.14;
          var sr = 2 + Math.sin(t * 6 + sp * 1.7) * 1.2;
          ctx.beginPath();
          ctx.moveTo(sx, sy - sr * 2); ctx.lineTo(sx + sr * 0.6, sy);
          ctx.lineTo(sx, sy + sr * 2); ctx.lineTo(sx - sr * 0.6, sy);
          ctx.closePath(); ctx.fill();
        }
      }

      // Inward chevrons on the next gate: "fly through here".
      if (isNext && ringPx > 30) {
        ctx.fillStyle = 'rgba(255,176,58,0.9)';
        for (var ch = 0; ch < 4; ch++) {
          var ca2 = ch * Math.PI / 2 + Math.PI / 4;
          var cxp = centre.x + Math.cos(ca2) * ringPx * 0.82;
          var cyp = centre.y + Math.sin(ca2) * ringPx * 0.82;
          var cs = U.clamp(ringPx * 0.13, 5, 20);
          ctx.save();
          ctx.translate(cxp, cyp);
          ctx.rotate(ca2 + Math.PI); // point at ring centre
          ctx.beginPath();
          ctx.moveTo(cs, 0); ctx.lineTo(-cs * 0.6, -cs * 0.7); ctx.lineTo(-cs * 0.6, cs * 0.7);
          ctx.closePath(); ctx.fill();
          ctx.restore();
        }
      }

      // Number badge at the top of the ring.
      if (!isPreview && (ringPx > 24 || isNext)) {
        var badgeR = U.clamp(ringPx * 0.21, 11, 30);
        var bx = centre.x, by = centre.y - ringPx * pulse;
        ctx.beginPath(); ctx.arc(bx, by, badgeR, 0, U.TAU);
        ctx.fillStyle = isDone ? 'rgba(30,70,68,0.85)' : 'rgba(43,24,54,0.92)';
        ctx.fill();
        ctx.lineWidth = Math.max(1.5, badgeR * 0.14);
        ctx.strokeStyle = golden ? '#ffd94d' : (isNext ? '#ffb03a' : 'rgba(255,240,220,0.8)');
        ctx.stroke();
        ctx.fillStyle = golden ? '#ffd94d' : '#fff3dd';
        ctx.font = '700 ' + Math.round(badgeR * 1.15) + 'px system-ui, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(idx + 1), bx, by + 1);
        if (isNext) {
          ctx.font = '600 ' + Math.round(U.clamp(badgeR * 0.72, 11, 19)) + 'px system-ui, sans-serif';
          ctx.fillStyle = 'rgba(255,227,170,0.95)';
          ctx.fillText(Math.round(dist) + ' m', bx, by - badgeR - 12);
        }
      }
      if (gate.missed && ringPx > 26) {
        ctx.strokeStyle = 'rgba(220,80,70,0.8)';
        ctx.lineWidth = Math.max(2, coreW * 0.7);
        var mx = ringPx * 0.4;
        ctx.beginPath();
        ctx.moveTo(centre.x - mx, centre.y - mx); ctx.lineTo(centre.x + mx, centre.y + mx);
        ctx.moveTo(centre.x + mx, centre.y - mx); ctx.lineTo(centre.x - mx, centre.y + mx);
        ctx.stroke();
      }
    }

    drawThermals(ctx, cam, state);
  };

  // Rising spiral rings mark lift columns (gates may carry .thermal,
  // or the sim may expose state.thermals).
  function drawThermals(ctx, cam, state) {
    var cols = [];
    if (state.thermals) cols = state.thermals;
    else if (state.course && state.course.gates) {
      state.course.gates.forEach(function (g) {
        if (g.thermal) cols.push({ x: g.x, z: g.z, r: (g.r || 22) * 1.3 });
      });
    }
    if (!cols.length) return;
    var seed = R.seedOf(state), t = cam.t;
    for (var i = 0; i < cols.length; i++) {
      var c = cols[i];
      var baseH = T.heightAt(c.x, c.z, seed);
      for (var k = 0; k < 4; k++) {
        var frac = (t * 0.14 + k / 4 + i * 0.23) % 1;
        var y = baseH + 12 + frac * 190;
        var rr = (c.r || 30) * (0.55 + frac * 0.6);
        var centre = R.proj(cam, c.x, y, c.z);
        if (!centre || centre.depth > 1400) continue;
        ctx.beginPath();
        ctx.ellipse(centre.x, centre.y, rr * centre.scale,
          rr * centre.scale * 0.24, 0, 0, U.TAU);
        ctx.strokeStyle = 'rgba(160,235,225,' + (0.4 * (1 - frac)).toFixed(3) + ')';
        ctx.lineWidth = Math.max(1, centre.scale * 1.6);
        ctx.stroke();
      }
    }
  }

  // ---- runway ----------------------------------------------------------
  R.drawRunway = function (ctx, cam, state, palette, weather) {
    var course = state && state.course;
    if (!course || !course.runway) return;
    var rw = course.runway;
    var p = cam.plane;
    var distC = Math.sqrt(U.dist2(p.x, p.z, rw.x, rw.z));
    var landing = state.mode === 'land' || state.mode === 'done' ||
      (course.gates && (state.gateIdx || 0) >= course.gates.length);
    if (!landing && distC > 1100) return;

    var seed = R.seedOf(state);
    var fx = Math.sin(rw.heading), fz = -Math.cos(rw.heading);
    var rx = -fz, rz = fx;
    var len = rw.len || 320, wid = rw.wid || 26;
    var elev = T.heightAt(rw.x, rw.z, seed);
    // Strip height: mostly the surveyed elevation, draped a little so it
    // never floats visibly off a sloping mesa top.
    function stripY(x, z) {
      return U.lerp(elev, T.heightAt(x, z, seed), 0.3) + 1.0;
    }
    function pt(along, lat, lift) {
      var x = rw.x + fx * along + rx * lat;
      var z = rw.z + fz * along + rz * lat;
      return R.proj(cam, x, stripY(x, z) + (lift || 0), z);
    }

    // Approach glide-slope ribbon (landing only): dashed 3-degree path.
    if (state.mode === 'land') {
      ctx.strokeStyle = 'rgba(140,235,220,0.5)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 9]);
      ctx.beginPath();
      var pen = false;
      for (var gd = 520; gd >= 0; gd -= 40) {
        var gx = rw.x - fx * (len / 2 + gd), gz = rw.z - fz * (len / 2 + gd);
        var gp = R.proj(cam, gx, elev + 2 + gd * 0.052, gz);
        if (!gp) { pen = false; continue; }
        if (!pen) { ctx.moveTo(gp.x, gp.y); pen = true; }
        else ctx.lineTo(gp.x, gp.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Dark gravel apron under the strip so it stands out from the
    // canyon floor on final approach.
    var apron = [pt(-len / 2 - 14, -wid / 2 - 9), pt(-len / 2 - 14, wid / 2 + 9),
                 pt(len / 2 + 14, wid / 2 + 9), pt(len / 2 + 14, -wid / 2 - 9)];
    if (apron.indexOf(null) < 0) R.poly(ctx, apron, 'rgba(38,26,30,0.78)');
    // Bright apron outline so the strip silhouette pops at 450 m+.
    var apronEdge = [pt(-len / 2 - 14, -wid / 2 - 9), pt(len / 2 + 14, -wid / 2 - 9),
                     pt(len / 2 + 14, wid / 2 + 9), pt(-len / 2 - 14, wid / 2 + 9)];
    if (apronEdge.indexOf(null) < 0) {
      ctx.beginPath();
      ctx.moveTo(apronEdge[0].x, apronEdge[0].y);
      for (var ae = 1; ae < 4; ae++) ctx.lineTo(apronEdge[ae].x, apronEdge[ae].y);
      ctx.closePath();
      ctx.strokeStyle = 'rgba(255,214,150,0.55)';
      ctx.lineWidth = 2; ctx.stroke();
    }

    // Asphalt in segments, far end first.
    var segs = 12;
    var order = [];
    for (var i = 0; i < segs; i++) order.push(i);
    order.sort(function (a, b) {
      var da = Math.abs(-len / 2 + (a + 0.5) * len / segs -
        ((p.x - rw.x) * fx + (p.z - rw.z) * fz));
      var db = Math.abs(-len / 2 + (b + 0.5) * len / segs -
        ((p.x - rw.x) * fx + (p.z - rw.z) * fz));
      return db - da;
    });
    for (var oi = 0; oi < order.length; oi++) {
      var si = order[oi];
      var a0 = -len / 2 + si * len / segs, a1 = -len / 2 + (si + 1) * len / segs;
      var q = [pt(a0, -wid / 2), pt(a0, wid / 2), pt(a1, wid / 2), pt(a1, -wid / 2)];
      if (q.indexOf(null) >= 0) continue;
      R.poly(ctx, q, si % 2 ? '#3a3342' : '#443c4c');
    }
    // Edge lines + threshold piano keys + centreline dashes.
    function strip(along0, along1, lat0, lat1, style) {
      var q = [pt(along0, lat0, 0.15), pt(along0, lat1, 0.15),
               pt(along1, lat1, 0.15), pt(along1, lat0, 0.15)];
      if (q.indexOf(null) >= 0) return;
      R.poly(ctx, q, style);
    }
    strip(-len / 2, len / 2, -wid / 2, -wid / 2 + 1.9, '#fff8e8');
    strip(-len / 2, len / 2, wid / 2 - 1.9, wid / 2, '#fff8e8');
    // Threshold bar + longer, fatter piano keys at BOTH ends.
    strip(-len / 2, -len / 2 + 4, -wid / 2, wid / 2, '#ffffff');
    strip(len / 2 - 4, len / 2, -wid / 2, wid / 2, 'rgba(255,248,232,0.9)');
    for (var key = 0; key < 6; key++) {
      var klat = -wid / 2 + 1.6 + key * (wid - 3.2) / 6;
      strip(-len / 2 + 6, -len / 2 + 30, klat, klat + (wid - 3.2) / 8.2, '#ffffff');
      strip(len / 2 - 30, len / 2 - 6, klat, klat + (wid - 3.2) / 8.2, 'rgba(255,248,232,0.92)');
    }
    for (var dash = 0; dash < 9; dash++) {
      var da0 = -len / 2 + 38 + dash * (len - 70) / 9;
      strip(da0, da0 + (len - 70) / 15, -1.05, 1.05, '#ffd94d');
    }
    // Touchdown zone bars.
    strip(-len / 2 + 46, -len / 2 + 66, -wid * 0.32, -wid * 0.14, '#ffffff');
    strip(-len / 2 + 46, -len / 2 + 66, wid * 0.14, wid * 0.32, '#ffffff');

    // Edge lights: amber dots that read at dusk/night.
    for (var el = 0; el <= 10; el++) {
      var along = -len / 2 + el * len / 10;
      [-wid / 2 - 1.6, wid / 2 + 1.6].forEach(function (lat) {
        var lp = pt(along, lat, 0.8);
        if (!lp) return;
        var lr = U.clamp(lp.scale * 0.85, 2.4, 6);
        ctx.beginPath(); ctx.arc(lp.x, lp.y, lr * 2.6, 0, U.TAU);
        ctx.fillStyle = 'rgba(255,180,70,0.34)'; ctx.fill();
        ctx.beginPath(); ctx.arc(lp.x, lp.y, lr, 0, U.TAU);
        ctx.fillStyle = '#ffc46b'; ctx.fill();
      });
    }
    // Approach light bar before the threshold.
    for (var ap = 1; ap <= 5; ap++) {
      var apx = rw.x - fx * (len / 2 + ap * 26);
      var apz = rw.z - fz * (len / 2 + ap * 26);
      var app = R.proj(cam, apx, T.heightAt(apx, apz, seed) + 3, apz);
      if (!app) continue;
      var ar = U.clamp(app.scale * 1.0, 2.6, 7);
      ctx.beginPath(); ctx.arc(app.x, app.y, ar * 2.4, 0, U.TAU);
      ctx.fillStyle = 'rgba(255,220,140,0.3)'; ctx.fill();
      ctx.beginPath(); ctx.arc(app.x, app.y, ar, 0, U.TAU);
      ctx.fillStyle = ap % 2 ? '#ffffff' : '#ffd94d';
      ctx.fill();
    }

    // PAPI: four lights left of the threshold. White = above glide,
    // red = below; two-and-two means on the 3-degree path.
    var threshAlong = -len / 2 + 26;
    var remaining = (rw.x + fx * threshAlong - p.x) * fx +
                    (rw.z + fz * threshAlong - p.z) * fz;
    var idealY = elev + 2 + Math.max(0, remaining) * 0.052;
    var diff = p.y - idealY;
    var whites = diff > 20 ? 4 : diff > 7 ? 3 : diff > -7 ? 2 : diff > -20 ? 1 : 0;
    for (var pi = 0; pi < 4; pi++) {
      var pp = pt(threshAlong, -wid / 2 - 6 - pi * 4.2, 1.4);
      if (!pp) continue;
      var pr2 = U.clamp(pp.scale * 1.15, 2, 10);
      var isWhite = pi < whites;
      ctx.beginPath(); ctx.arc(pp.x, pp.y, pr2 * 2.2, 0, U.TAU);
      ctx.fillStyle = isWhite ? 'rgba(255,255,255,0.22)' : 'rgba(255,60,50,0.25)';
      ctx.fill();
      ctx.beginPath(); ctx.arc(pp.x, pp.y, pr2, 0, U.TAU);
      ctx.fillStyle = isWhite ? '#ffffff' : '#ff4438';
      ctx.fill();
      ctx.strokeStyle = 'rgba(30,18,40,0.8)';
      ctx.lineWidth = 1.2; ctx.stroke();
    }

    // Windsock beside the strip, streaming with the state wind.
    var wsx = rw.x + rx * (wid / 2 + 14), wsz = rw.z + rz * (wid / 2 + 14);
    var wsBase = T.heightAt(wsx, wsz, seed);
    var poleTop = R.proj(cam, wsx, wsBase + 13, wsz);
    var poleBot = R.proj(cam, wsx, wsBase, wsz);
    if (poleTop && poleBot) {
      ctx.strokeStyle = 'rgba(240,235,225,0.9)';
      ctx.lineWidth = Math.max(1, poleTop.scale * 0.35);
      ctx.beginPath(); ctx.moveTo(poleBot.x, poleBot.y); ctx.lineTo(poleTop.x, poleTop.y); ctx.stroke();
      var wind = state.wind || { x: 0, z: 0 };
      var wlen = Math.sqrt(wind.x * wind.x + wind.z * wind.z);
      var wdx = wlen > 0.1 ? wind.x / wlen : fx, wdz = wlen > 0.1 ? wind.z / wlen : fz;
      var sockEnd = R.proj(cam, wsx + wdx * 8, wsBase + 12.2, wsz + wdz * 8);
      if (sockEnd) {
        ctx.strokeStyle = '#ff7a30';
        ctx.lineWidth = Math.max(2, poleTop.scale * 1.5);
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(poleTop.x, poleTop.y); ctx.lineTo(sockEnd.x, sockEnd.y); ctx.stroke();
        ctx.strokeStyle = '#fff3dd';
        ctx.lineWidth = Math.max(1.4, poleTop.scale * 1.0);
        ctx.beginPath();
        ctx.moveTo(U.lerp(poleTop.x, sockEnd.x, 0.45), U.lerp(poleTop.y, sockEnd.y, 0.45));
        ctx.lineTo(U.lerp(poleTop.x, sockEnd.x, 0.7), U.lerp(poleTop.y, sockEnd.y, 0.7));
        ctx.stroke();
      }
    }
  };
})();
