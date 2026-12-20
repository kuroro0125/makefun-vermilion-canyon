// VERMILION CANYON GP — render.js
// Scene orchestration: sky -> terrain -> scatter/landmarks -> runway ->
// gates -> plane shadow -> particles -> plane -> weather/grade overlay.
// VC.render.draw(ctx, state, view) with view {w, h, t} (all optional).
(function () {
  'use strict';
  var VC = (window.VC = window.VC || {});
  var R = VC.r;

  VC.render = {
    draw: function (ctx, state, view) {
      state = state || {};
      view = view || {};
      var palette = R.paletteOf(state);
      var weather = R.weatherOf(state);
      var cam = R.makeCamera(state, view, weather);

      ctx.save();
      // Clip to the logical frame so oversized near quads stay inside.
      ctx.beginPath();
      ctx.rect(0, 0, cam.w, cam.h);
      ctx.clip();

      R.drawSky(ctx, cam, state, palette, weather);
      R.drawTerrain(ctx, cam, state, palette, weather);
      R.drawScatter(ctx, cam, state, palette, weather);
      R.drawLandmarks(ctx, cam, state, palette, weather);
      R.drawRunway(ctx, cam, state, palette, weather);
      R.drawGates(ctx, cam, state, palette, weather);
      R.drawPlaneShadow(ctx, cam, state, palette);
      R.drawFx(ctx, cam, state, palette, weather);
      // On menu-ish modes the attract plane still flies the scene; only
      // hide it if the caller explicitly asks via view.hidePlane.
      if (!view.hidePlane) R.drawPlane(ctx, cam, state, palette);
      R.drawOverlay(ctx, cam, state, palette, weather);

      ctx.restore();
      return cam;
    }
  };
})();
