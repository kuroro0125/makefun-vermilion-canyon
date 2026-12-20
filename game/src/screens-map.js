/* VERMILION CANYON GP — contract map (16 contracts, 4 chapters, stars,
   locks, best scores) and flight log (totals, recent flights,
   achievements). Geometry is exported so main.js tap handling and the
   drawing always agree. */
(function () {
  'use strict';
  var VC = window.VC = window.VC || {};
  VC.screens = VC.screens || {};

  var ui = VC.screens._ui || {};
  var W = ui.W || 1280, H = ui.H || 720;
  var C = ui.C || {
    plum: 'rgba(24,10,32,0.72)', edge: 'rgba(255,179,71,0.6)',
    amber: '#ffb347', cream: '#f6e3c8', dim: 'rgba(246,227,200,0.66)',
    red: '#ff5347', green: '#8fe388', gold: '#ffd34d'
  };
  var panel = ui.panel, text = ui.text, stars = ui.stars;
  var num = ui.num || function (v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; };
  var fmtTime = ui.fmtTime || function (s) { return String(Math.round(s || 0)); };

  /* gapY leaves a full 30px band between card rows so each chapter
     label sits centred in the gap, clear of the cards above/below. */
  var MAP = { x0: 109, y0: 180, cw: 255, ch: 84, gapX: 14, gapY: 30, cols: 4, rows: 4 };
  VC.screens.MAP = MAP;

  function contracts() {
    return (VC.data && VC.data.CONTRACTS) || [];
  }

  /* A contract unlocks when the previous one has been finished
     (stars earned or a best score recorded). The first is always open. */
  VC.screens.contractUnlocked = function (save, i) {
    if (i <= 0) return true;
    var list = contracts();
    var prev = list[i - 1];
    if (!prev || !save) return i === 0;
    var id = prev.id != null ? prev.id : i - 1;
    return num(save.stars && save.stars[id], 0) > 0 ||
           num(save.best && save.best[id], 0) > 0;
  };

  VC.screens.mapCellAt = function (x, y) {
    for (var i = 0; i < MAP.cols * MAP.rows; i++) {
      var cx = MAP.x0 + (i % MAP.cols) * (MAP.cw + MAP.gapX);
      var cy = MAP.y0 + Math.floor(i / MAP.cols) * (MAP.ch + MAP.gapY);
      if (x >= cx && x <= cx + MAP.cw && y >= cy && y <= cy + MAP.ch) return i;
    }
    return null;
  };

  function paletteColor(contract) {
    var pals = (VC.data && VC.data.PALETTES) || [];
    var p = null;
    if (typeof contract.palette === 'number') p = pals[contract.palette];
    else if (typeof contract.palette === 'string') {
      for (var i = 0; i < pals.length; i++) {
        if (pals[i] && pals[i].name === contract.palette) { p = pals[i]; break; }
      }
    }
    return (p && (p.skyBot || p.rock)) || '#ff7a3d';
  }

  VC.screens.drawMap = function (ctx, save, sel) {
    if (!ctx) return;
    ctx.fillStyle = 'rgba(24,10,32,0.55)';
    ctx.fillRect(0, 0, W, H);
    panel(ctx, 64, 40, W - 128, H - 80, 16);
    text(ctx, 'CONTRACT MAP', 96, 84, 'left', C.amber, 32, 800);
    var total = ui.totalStars ? ui.totalStars(save) : 0;
    text(ctx, '★ ' + total + ' / 48', W - 96, 84, 'right', C.gold, 24, 800);
    text(ctx, 'four chapters of canyon — finish a contract to open the next · stars unlock aircraft',
         96, 118, 'left', C.dim, 15, 600);

    var list = contracts();
    /* Chapter names come from the catalogue (VC.data.CHAPTERS) — the
       single source screens.js also reads, so they can never drift. */
    var chapters = (VC.data && VC.data.CHAPTERS) || [];
    var numerals = ['I', 'II', 'III', 'IV'];
    for (var i = 0; i < 16; i++) {
      var contract = list[i] || { name: 'Contract ' + (i + 1), chapter: Math.floor(i / 4) + 1 };
      var cx = MAP.x0 + (i % MAP.cols) * (MAP.cw + MAP.gapX);
      var cy = MAP.y0 + Math.floor(i / MAP.cols) * (MAP.ch + MAP.gapY);
      var unlocked = VC.screens.contractUnlocked(save, i);
      var selected = i === sel;
      var id = contract.id != null ? contract.id : i;
      var earned = num(save && save.stars && save.stars[id], 0);
      var best = num(save && save.best && save.best[id], 0);

      if (i % MAP.cols === 0) {
        var row = Math.floor(i / MAP.cols);
        var chapterName = chapters[row]
          ? (numerals[row] || String(row + 1)) + ' · ' +
            String(chapters[row]).toUpperCase()
          : 'CHAPTER ' + (row + 1);
        text(ctx, chapterName,
             cx, cy - 15, 'left', 'rgba(255,179,71,0.75)', 12, 800);
      }

      panel(ctx, cx, cy, MAP.cw, MAP.ch, 10,
            selected ? 'rgba(90,35,64,0.92)' : 'rgba(24,10,32,0.66)');
      // Palette stripe: the dawn this contract flies in.
      ctx.save();
      ctx.beginPath();
      ctx.rect(cx + 2, cy + 2, MAP.cw - 4, 10);
      ctx.clip();
      ctx.fillStyle = paletteColor(contract);
      ctx.fillRect(cx + 2, cy + 2, MAP.cw - 4, 10);
      ctx.restore();
      if (selected) {
        ctx.strokeStyle = C.amber;
        ctx.lineWidth = 3;
        ctx.strokeRect(cx - 2, cy - 2, MAP.cw + 4, MAP.ch + 4);
      }

      text(ctx, String(i + 1), cx + 16, cy + 34, 'left',
           unlocked ? C.amber : C.dim, 24, 800, '"Consolas", monospace');
      text(ctx, String(contract.name || '').toUpperCase(), cx + 52, cy + 31, 'left',
           unlocked ? C.cream : C.dim, 16, 800);
      var meta = [];
      if (contract.gates) meta.push(contract.gates + ' gates');
      if (contract.par) meta.push('par ' + fmtTime(contract.par));
      text(ctx, meta.join(' · '), cx + 52, cy + 50, 'left', C.dim, 13, 600);

      if (unlocked) {
        stars(ctx, cx + 52, cy + 68, earned, 10);
        text(ctx, best > 0 ? 'best ' + Math.round(best) : 'not flown yet',
             cx + MAP.cw - 14, cy + 68, 'right', best > 0 ? C.cream : C.dim, 13, 700,
             '"Consolas", monospace');
      } else {
        text(ctx, '🔒 finish contract ' + i + ' to open', cx + 52, cy + 68, 'left', C.dim, 13, 700);
      }
    }

    var selContract = list[sel];
    if (selContract && selContract.brief) {
      text(ctx, String(selContract.brief), W / 2, H - 88, 'center', C.cream, 15, 600);
    }
    text(ctx, 'arrows choose · ENTER fly · A aircraft · ESC title',
         W / 2, H - 60, 'center', C.dim, 14, 700);
  };

  /* ---- Flight log + achievements -------------------------------------- */
  function logLine(entry) {
    if (entry == null) return '';
    if (typeof entry === 'string') return entry;
    var parts = [];
    var name = entry.contractName || entry.name || entry.contract;
    if (name) parts.push(String(name));
    if (entry.crashed) parts.push('CRASH');
    else if (entry.grade) parts.push(String(entry.grade).toUpperCase());
    if (entry.score != null) parts.push(Math.round(num(entry.score, 0)) + ' pts');
    if (entry.stars) parts.push('★'.repeat(Math.min(3, num(entry.stars, 0))));
    if (entry.time != null) parts.push(fmtTime(entry.time));
    if (entry.date) parts.push(String(entry.date));
    return parts.join('  ·  ') || 'flight logged';
  }

  VC.screens.drawLog = function (ctx, save) {
    if (!ctx) return;
    save = save || {};
    ctx.fillStyle = 'rgba(24,10,32,0.55)';
    ctx.fillRect(0, 0, W, H);
    panel(ctx, 84, 44, W - 168, H - 88, 16);
    text(ctx, 'FLIGHT LOG', 124, 92, 'left', C.amber, 32, 800);
    var total = ui.totalStars ? ui.totalStars(save) : 0;
    text(ctx, '★ ' + total + ' / 48', W - 124, 92, 'right', C.gold, 24, 800);

    var totals = save.totals || {};
    /* bestCombo is not persisted in totals; derive it from log rows
       too so it survives a reload. */
    var bestCombo = num(totals.bestCombo, 0);
    (save.log || []).forEach(function (e) {
      if (e && typeof e === 'object') {
        bestCombo = Math.max(bestCombo, num(e.maxCombo, 0));
      }
    });
    var statRows = [
      ['Flights', num(totals.flights, (save.log || []).length)],
      ['Landings', num(totals.landings, 0)],
      ['Gates threaded', num(totals.gates, 0)],
      ['Golden gates', num(totals.golden, 0)],
      ['Best combo', 'x' + Math.max(1, bestCombo)],
      ['Total score', Math.round(num(totals.score, 0))]
    ];
    var y = 146;
    statRows.forEach(function (row) {
      text(ctx, row[0], 124, y, 'left', C.dim, 16, 700);
      text(ctx, String(row[1]), 400, y, 'right', C.cream, 17, 800, '"Consolas", monospace');
      y += 34;
    });

    // Aircraft hangar status.
    var aircraft = (VC.data && VC.data.AIRCRAFT) || [];
    text(ctx, 'HANGAR', 124, y + 16, 'left', C.amber, 16, 800);
    y += 48;
    aircraft.forEach(function (a) {
      var need = num(a.unlockStars, 0);
      var open = total >= need ||
        (save.unlocked && save.unlocked.indexOf(a.id) >= 0);
      text(ctx, (open ? '✈ ' : '🔒 ') + String(a.name || a.id || 'aircraft'),
           124, y, 'left', open ? C.cream : C.dim, 15, 700);
      text(ctx, open ? 'ready' : '★ ' + need + ' to unlock',
           400, y, 'right', open ? C.green : C.dim, 13, 700);
      y += 27;
    });

    // Recent flights: save.js recordResult unshifts, newest first.
    text(ctx, 'RECENT FLIGHTS', 470, 146, 'left', C.amber, 16, 800);
    var log = save.log || [];
    if (!log.length) {
      text(ctx, 'No flights yet — the canyon is waiting.', 470, 182, 'left', C.dim, 15, 600);
    } else {
      var shown = log.slice(0, 8);
      shown.forEach(function (entry, i) {
        text(ctx, logLine(entry), 470, 182 + i * 30, 'left',
             i === 0 ? C.cream : C.dim, 15, i === 0 ? 700 : 600);
      });
    }

    // Achievements.
    var achs = (VC.data && VC.data.ACHIEVEMENTS) || [];
    var earnedIds = save.ach || [];
    text(ctx, 'ACHIEVEMENTS  ' + earnedIds.length + ' / ' + achs.length,
         470, 448, 'left', C.amber, 16, 800);
    achs.forEach(function (a, i) {
      var col = Math.floor(i / 8), row = i % 8;
      var x = 470 + col * 340, yy = 482 + row * 24;
      var got = earnedIds.indexOf(a.id) >= 0;
      text(ctx, (got ? '★ ' : '☆ ') + String(a.name || a.id || ''),
           x, yy, 'left', got ? C.gold : 'rgba(246,227,200,0.4)', 13, got ? 700 : 600);
    });

    text(ctx, 'ENTER / ESC — back', W / 2, H - 72, 'center', C.cream, 15, 700);
  };
})();
