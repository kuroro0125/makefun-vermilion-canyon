/* VERMILION CANYON GP — canvas screens: live-attract title overlay,
   contract-complete, crash report and help. The contract map and the
   flight log live in screens-map.js. Style: deep plum / amber / cream.
   The title is an overlay — main.js draws the autopilot flight beneath. */
(function () {
  'use strict';
  var VC = window.VC = window.VC || {};
  VC.screens = VC.screens || {};

  var W = 1280, H = 720;
  var C = {
    plum: 'rgba(24,10,32,0.72)',
    plumSolid: '#1d0b26',
    edge: 'rgba(255,179,71,0.6)',
    amber: '#ffb347',
    ember: '#ff7a3d',
    cream: '#f6e3c8',
    dim: 'rgba(246,227,200,0.66)',
    red: '#ff5347',
    green: '#8fe388',
    gold: '#ffd34d'
  };

  function num(v, dflt) { return (typeof v === 'number' && isFinite(v)) ? v : dflt; }
  function fmtTime(s) {
    if (VC.util && VC.util.fmtTime) return VC.util.fmtTime(s);
    s = Math.max(0, Math.round(s || 0));
    return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60);
  }

  function panel(ctx, x, y, w, h, r, fill) {
    r = r == null ? 12 : r;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
    ctx.fillStyle = fill || C.plum;
    ctx.fill();
    ctx.strokeStyle = C.edge;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  function text(ctx, str, x, y, align, color, size, weight, font) {
    ctx.font = (weight || 600) + ' ' + (size || 16) + 'px ' +
      (font || '"Segoe UI", system-ui, sans-serif');
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color || C.cream;
    ctx.fillText(str, x, y);
  }

  function stars(ctx, cx, cy, earned, r) {
    for (var i = 0; i < 3; i++) {
      var x = cx + (i - 1) * (r * 2.5);
      ctx.save();
      ctx.translate(x, cy);
      ctx.beginPath();
      for (var k = 0; k < 10; k++) {
        var ang = -Math.PI / 2 + k * Math.PI / 5;
        var rad = k % 2 === 0 ? r : r * 0.45;
        if (k === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
      }
      ctx.closePath();
      if (i < earned) {
        ctx.fillStyle = C.gold;
        ctx.fill();
        ctx.strokeStyle = '#a86e12';
      } else {
        ctx.fillStyle = 'rgba(246,227,200,0.14)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(246,227,200,0.45)';
      }
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }
  }

  function totalStars(save) {
    var n = 0;
    if (save && save.stars) {
      for (var k in save.stars) {
        if (Object.prototype.hasOwnProperty.call(save.stars, k)) n += num(save.stars[k], 0);
      }
    }
    return n;
  }

  function gradeOf(state) {
    var lr = state && state.landResult;
    if (!lr) return { grade: 'LANDED', bonus: 0, note: '' };
    if (typeof lr === 'string') return { grade: lr, bonus: 0, note: '' };
    return {
      grade: lr.grade || lr.label || 'LANDED',
      bonus: num(lr.bonus, num(lr.score, 0)),
      note: lr.note || lr.detail || ''
    };
  }

  /* Shared helpers for screens-map.js. */
  VC.screens._ui = {
    W: W, H: H, C: C, panel: panel, text: text, stars: stars,
    num: num, fmtTime: fmtTime, totalStars: totalStars
  };

  /* ---- Title overlay over the live autopilot attract flight ----------- */
  VC.screens.drawTitle = function (ctx, state, save) {
    if (!ctx) return;
    // Dim the live attract flight hard enough that a gate ring passing
    // behind the panels/subtitle reads as backdrop, never as clutter
    // poking through the type. The scene still moves at the edges.
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(24,10,32,0.58)');
    g.addColorStop(0.38, 'rgba(24,10,32,0.40)');
    g.addColorStop(0.62, 'rgba(24,10,32,0.46)');
    g.addColorStop(1, 'rgba(24,10,32,0.70)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // Extra scrim band behind subtitle + contract panel + brief.
    ctx.fillStyle = 'rgba(24,10,32,0.42)';
    ctx.fillRect(W / 2 - 430, 248, 860, 222);

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;
    text(ctx, 'VERMILION', W / 2, 118, 'center', C.cream, 86, 800);
    text(ctx, 'CANYON GP', W / 2, 196, 'center', C.amber, 86, 800);
    ctx.restore();
    // Ember rule under the masthead.
    var rg = ctx.createLinearGradient(W / 2 - 330, 0, W / 2 + 330, 0);
    rg.addColorStop(0, 'rgba(255,122,61,0)');
    rg.addColorStop(0.5, C.ember);
    rg.addColorStop(1, 'rgba(255,122,61,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(W / 2 - 330, 244, 660, 4);
    text(ctx, 'dawn gate racing over the red-rock canyon — thread the rings, ride the thermals, grease the mesa landing',
         W / 2, 272, 'center', C.cream, 17, 600);

    var contract = (state && state.contract) || {};
    var aircraft = (state && state.aircraft) || {};
    panel(ctx, W / 2 - 360, 308, 720, 118, 14, 'rgba(24,10,32,0.90)');
    text(ctx, '◀ ▶  CONTRACT', W / 2 - 330, 336, 'left', C.dim, 13, 700);
    text(ctx, (contract.name || 'First Light').toUpperCase(), W / 2 - 330, 366, 'left', C.cream, 27, 800);
    var meta = [];
    if (contract.gates) meta.push(contract.gates + ' gates');
    if (contract.par) meta.push('par ' + fmtTime(contract.par));
    var chapters = (VC.data && VC.data.CHAPTERS) || [];
    if (contract.chapter != null && chapters[contract.chapter]) {
      meta.push(chapters[contract.chapter]);
    }
    text(ctx, meta.join('  ·  '), W / 2 - 330, 398, 'left', C.dim, 15, 600);
    text(ctx, '▲ ▼  AIRCRAFT', W / 2 + 330, 336, 'right', C.dim, 13, 700);
    text(ctx, (aircraft.name || 'Trainer').toUpperCase(), W / 2 + 330, 366, 'right', C.amber, 27, 800);
    var spec = [];
    if (aircraft.cruise) spec.push('cruise ' + Math.round(aircraft.cruise));
    if (aircraft.stall) spec.push('stall ' + Math.round(aircraft.stall));
    text(ctx, spec.join('  ·  '), W / 2 + 330, 398, 'right', C.dim, 15, 600);
    if (contract.brief) {
      text(ctx, String(contract.brief), W / 2, 452, 'center', C.cream, 16, 600);
    }

    panel(ctx, W / 2 - 360, 478, 720, 64, 14, 'rgba(90,35,64,0.78)');
    text(ctx, 'ENTER  —  FLY', W / 2, 500, 'center', C.gold, 26, 800);
    text(ctx, 'M contract map   ·   D daily seed   ·   F free flight   ·   L flight log   ·   H help',
         W / 2, 528, 'center', C.cream, 15, 600);

    var ts = totalStars(save);
    var flights = save && save.totals ? num(save.totals.flights, 0) : 0;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.8)';
    ctx.shadowBlur = 8;
    text(ctx, '★ ' + ts + ' / 48 stars' + (flights ? '   ·   ' + flights + ' flights logged' : '') +
         '   ·   progress saves on this device',
         W / 2, 574, 'center', C.dim, 14, 600);
    text(ctx, 'the plane behind this title is flying itself — that is the course you are about to race',
         W / 2, 680, 'center', 'rgba(246,227,200,0.55)', 13, 600);
    ctx.restore();
    if (VC.audio && VC.audio.isMuted && VC.audio.isMuted()) {
      text(ctx, '🔇 muted — N for sound', W - 28, 34, 'right', C.dim, 14, 700);
    }
  };

  /* ---- Contract complete ---------------------------------------------- */
  VC.screens.drawDone = function (ctx, state, save) {
    if (!ctx || !state) return;
    ctx.fillStyle = 'rgba(24,10,32,0.45)';
    ctx.fillRect(0, 0, W, H);
    var contract = state.contract || {};
    var stats = state.stats || {};
    var gates = (state.course && state.course.gates) || [];
    var g = gradeOf(state);
    var earned = num(state.starsEarned, 0);
    if (!earned && save && save.stars && contract.id != null) {
      earned = num(save.stars[contract.id], 0);
    }

    panel(ctx, W / 2 - 340, 58, 680, 604, 16, 'rgba(24,10,32,0.88)');
    text(ctx, 'CONTRACT COMPLETE', W / 2, 102, 'center', C.amber, 20, 800);
    text(ctx, (contract.name || '').toUpperCase(), W / 2, 138, 'center', C.cream, 34, 800);
    stars(ctx, W / 2, 188, earned, 30);
    text(ctx, 'LANDING: ' + String(g.grade).toUpperCase(), W / 2, 240, 'center',
         /GREASED|GOOD/i.test(g.grade) ? C.green : C.amber, 26, 800);
    if (g.note) text(ctx, String(g.note), W / 2, 268, 'center', C.dim, 15, 600);

    var rows = [
      ['Gates threaded', num(stats.gatesHit, num(state.gateIdx, 0)) + ' / ' + gates.length],
      ['Golden gate', stats.golden ? '★ claimed (3x)' : 'missed'],
      ['Best combo', 'x' + Math.max(1, num(stats.maxCombo, num(state.combo, 0)))],
      ['Time', fmtTime(state.time) + (contract.par ? '   (par ' + fmtTime(contract.par) + ')' : '')],
      ['Landing bonus', g.bonus ? '+' + Math.round(g.bonus) : '—'],
      ['SCORE', String(Math.round(num(state.score, 0)))]
    ];
    var y = 304;
    rows.forEach(function (row, i) {
      var last = i === rows.length - 1;
      if (last) {
        ctx.strokeStyle = C.edge;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(W / 2 - 280, y - 18);
        ctx.lineTo(W / 2 + 280, y - 18);
        ctx.stroke();
      }
      text(ctx, row[0], W / 2 - 280, y, 'left', last ? C.amber : C.dim, last ? 19 : 16, 700);
      text(ctx, row[1], W / 2 + 280, y, 'right', last ? C.gold : C.cream, last ? 24 : 17, 800,
           '"Consolas", monospace');
      y += last ? 40 : 31;
    });

    /* What this flight just unlocked (filled by main from
       save.recordResult's returned ids) + where to go next. */
    var unlocks = Array.isArray(state.newUnlocks) ? state.newUnlocks : [];
    var achs = Array.isArray(state.newAchievements) ? state.newAchievements : [];
    if (unlocks.length) {
      text(ctx, '✈ NEW AIRCRAFT: ' + unlocks.join(' · ').toUpperCase(),
           W / 2, y + 6, 'center', C.gold, 17, 800);
      y += 30;
    }
    if (achs.length) {
      text(ctx, '★ ACHIEVEMENT' + (achs.length > 1 ? 'S' : '') + ': ' + achs.join(' · '),
           W / 2, y + 6, 'center', C.amber, 16, 700);
      y += 30;
    }
    if (state.nextHint) {
      text(ctx, String(state.nextHint), W / 2, y + 8, 'center', C.green, 15, 700);
    }
    text(ctx, 'ENTER fly again   ·   M contract map   ·   ESC title',
         W / 2, 630, 'center', C.cream, 15, 700);
  };

  /* ---- Crash report ---------------------------------------------------- */
  VC.screens.drawCrash = function (ctx, state) {
    if (!ctx || !state) return;
    ctx.fillStyle = 'rgba(40,6,10,0.5)';
    ctx.fillRect(0, 0, W, H);
    var contract = state.contract || {};
    var stats = state.stats || {};
    var gates = (state.course && state.course.gates) || [];
    var lr = state.landResult;
    var reason = state.crashReason ||
      (lr && typeof lr === 'object' ? (lr.reason || lr.note) : null) ||
      state.msg || 'The canyon always collects its toll.';

    panel(ctx, W / 2 - 340, 116, 680, 488, 16, 'rgba(36,8,18,0.88)');
    text(ctx, '✕  DOWN IN THE CANYON', W / 2, 180, 'center', C.red, 38, 800);
    text(ctx, (contract.name || '').toUpperCase(), W / 2, 224, 'center', C.cream, 20, 700);
    text(ctx, String(reason), W / 2, 268, 'center', C.cream, 18, 600);
    var rows = [
      ['Gates threaded', num(stats.gatesHit, num(state.gateIdx, 0)) + ' / ' + gates.length],
      ['Best combo', 'x' + Math.max(1, num(stats.maxCombo, num(state.combo, 0)))],
      ['Time aloft', fmtTime(state.time)],
      ['Score kept', String(Math.round(num(state.score, 0)))]
    ];
    var y = 324;
    rows.forEach(function (row) {
      text(ctx, row[0], W / 2 - 240, y, 'left', C.dim, 16, 700);
      text(ctx, row[1], W / 2 + 240, y, 'right', C.cream, 17, 800, '"Consolas", monospace');
      y += 36;
    });
    var crashAchs = Array.isArray(state.newAchievements) ? state.newAchievements : [];
    if (crashAchs.length) {
      text(ctx, '★ ACHIEVEMENT' + (crashAchs.length > 1 ? 'S' : '') + ': ' + crashAchs.join(' · '),
           W / 2, 494, 'center', C.amber, 16, 700);
    }
    text(ctx, 'tip: speed is life — dive to recover from a stall, climb on thermals, not on hope',
         W / 2, 534, 'center', C.dim, 14, 600);
    text(ctx, 'ENTER / ⌫ retry   ·   M contract map   ·   ESC title',
         W / 2, 570, 'center', C.cream, 15, 700);
  };

  /* ---- Help ------------------------------------------------------------ */
  VC.screens.drawHelp = function (ctx) {
    if (!ctx) return;
    ctx.fillStyle = 'rgba(24,10,32,0.55)';
    ctx.fillRect(0, 0, W, H);
    panel(ctx, W / 2 - 460, 56, 920, 608, 16);
    text(ctx, 'HOW TO FLY THE CANYON', W / 2, 104, 'center', C.amber, 30, 800);

    var left = [
      ['CONTROLS', ''],
      ['↑ / W', 'climb'],
      ['↓ / S', 'dive (regain speed)'],
      ['← → / A D', 'bank & turn'],
      ['SHIFT', 'boost'],
      ['R / F', 'throttle up / down'],
      ['⌫ BACKSPACE', 'restart the flight'],
      ['Mouse / touch', 'drag to steer, tap menus'],
      ['P · N · ESC', 'pause · mute · quit to title'],
      ['', ''],
      ['THE CONTRACT', ''],
      ['1.', 'Thread the numbered gates in order.'],
      ['2.', 'The ★ golden gate pays triple.'],
      ['3.', 'Chains build your combo multiplier.'],
      ['4.', 'After the last gate, land on the strip.']
    ];
    var right = [
      ['READ THE PANEL', ''],
      ['Speed tape', 'red band = stall. Stay above it.'],
      ['Compass', 'diamond points at the next gate.'],
      ['Horizon + V/S', 'bank, pitch and climb rate.'],
      ['AGL', 'height over the rock — mind it.'],
      ['Fuel / wind', 'both bite on long contracts.'],
      ['', ''],
      ['SURVIVAL NOTES', ''],
      ['Stall', 'nose drops, controls go mushy: dive.'],
      ['Thermals', 'rising air near gates lifts you free.'],
      ['Landing', 'PAPI 2 white / 2 red = on glidepath.'],
      ['Stars', 'land · strong score · clean, inside par.']
    ];
    function column(rows, x) {
      var y = 152;
      rows.forEach(function (row) {
        if (row[1] === '' && row[0]) {
          text(ctx, row[0], x, y, 'left', C.amber, 16, 800);
          y += 34;
        } else if (!row[0]) {
          y += 14;
        } else {
          text(ctx, row[0], x, y, 'left', C.cream, 15, 700);
          text(ctx, row[1], x + 150, y, 'left', C.dim, 15, 600);
          y += 30;
        }
      });
    }
    column(left, W / 2 - 420);
    column(right, W / 2 + 30);
    text(ctx, 'ENTER / ESC — back', W / 2, 632, 'center', C.cream, 15, 700);
  };
})();
