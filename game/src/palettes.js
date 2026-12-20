// VERMILION CANYON GP — palettes.js
// Colour palettes, weather table and landmark catalogue (data only).
// Ground/fog tones are kept deep and saturated so distance haze reads
// as warm air over dark rock, not a pale-pink wash over the whole frame.
// A palette drives sky, fog, rock, sand and river in one stroke, so the
// same canyon can be dawn-fresh, storm-slate or night-indigo.
(function () {
  'use strict';
  var VC = (window.VC = window.VC || {});
  VC.data = VC.data || {};

  // sunAz: compass bearing of the sun (0 = north/-z, PI/2 = east/+x).
  // sunEl: elevation in radians. cloud: 0..1 cover used by the sky painter.
  VC.data.PALETTES = [
    { name: 'Dawn Vermilion', skyTop: '#1d2450', skyBot: '#ff7a2e', sun: '#ffd9a0',
      fog: '#c96a4a', rock: '#a8431f', rockDark: '#46202a', sand: '#d98a52',
      river: '#128a7c', sunAz: 0.72, sunEl: 0.065, cloud: 0.3 },
    { name: 'Morning Gold', skyTop: '#2c4a7e', skyBot: '#ff9e4a', sun: '#ffe9bd',
      fog: '#d18a5c', rock: '#b04e28', rockDark: '#552a26', sand: '#e0a468',
      river: '#14917f', sunAz: 0.92, sunEl: 0.2, cloud: 0.2 },
    { name: 'Midday Turquoise', skyTop: '#1f6fd0', skyBot: '#bfe8f2', sun: '#ffffff',
      fog: '#c2b096', rock: '#a84a26', rockDark: '#5f2d20', sand: '#e2aa6a',
      river: '#0d9488', sunAz: 0.5, sunEl: 1.05, cloud: 0.12 },
    { name: 'Afternoon Copper', skyTop: '#4a6fb5', skyBot: '#ffd9a0', sun: '#fff2cf',
      fog: '#d69f72', rock: '#9c3f22', rockDark: '#522818', sand: '#d29258',
      river: '#12847e', sunAz: -1.15, sunEl: 0.5, cloud: 0.2 },
    { name: 'Dusk Plum', skyTop: '#2a2350', skyBot: '#ff8e63', sun: '#ffd9a3',
      fog: '#a86a63', rock: '#7e3524', rockDark: '#40202c', sand: '#b87a52',
      river: '#2c7284', sunAz: -1.35, sunEl: 0.1, cloud: 0.3 },
    { name: 'Storm Slate', skyTop: '#39434f', skyBot: '#9aa5a3', sun: '#e8e4d2',
      fog: '#7e8a8a', rock: '#6e3a2c', rockDark: '#3c2624', sand: '#9c7a5c',
      river: '#2f6f6c', sunAz: 0.8, sunEl: 0.55, cloud: 0.9 },
    { name: 'Night Indigo', skyTop: '#0b1026', skyBot: '#3a4470', sun: '#e9ecff',
      fog: '#2c3554', rock: '#4e2c38', rockDark: '#221828', sand: '#6a5048',
      river: '#256074', sunAz: -0.7, sunEl: 0.65, cloud: 0.15 },
    { name: 'Dust Rose', skyTop: '#7a5a72', skyBot: '#f2b183', sun: '#ffe9c9',
      fog: '#cb8a6c', rock: '#8f4226', rockDark: '#4e281e', sand: '#d29464',
      river: '#1a857c', sunAz: 1.0, sunEl: 0.3, cloud: 0.45 }
  ];

  // turb: turbulence strength 0..1 (camera shake / buffet), windMul scales
  // the contract wind, vis scales draw distance and fog density.
  VC.data.WEATHERS = [
    { name: 'Calm Dawn',     turb: 0.05, windMul: 0.6, vis: 1.0 },
    { name: 'Light Breeze',  turb: 0.15, windMul: 1.0, vis: 1.0 },
    { name: 'Canyon Gusts',  turb: 0.45, windMul: 1.4, vis: 0.95 },
    { name: 'Thermal Day',   turb: 0.3,  windMul: 0.8, vis: 1.0 },
    { name: 'Dust Haze',     turb: 0.35, windMul: 1.2, vis: 0.7 },
    { name: 'Monsoon Edge',  turb: 0.65, windMul: 1.7, vis: 0.62 },
    { name: 'Storm Front',   turb: 0.9,  windMul: 2.1, vis: 0.5 },
    { name: 'Still Night',   turb: 0.08, windMul: 0.5, vis: 0.85 }
  ];

  // 12 landmark kinds. course.js scatters these; render-terrain.js paints
  // each kind as a distinct silhouette so pilots can navigate by eye.
  VC.data.LANDMARKS = [
    { kind: 'arch',          name: 'Vermilion Arch' },
    { kind: 'spire',         name: 'Needle Spire' },
    { kind: 'hoodoo',        name: 'Hoodoo Stack' },
    { kind: 'butte',         name: 'Sentinel Butte' },
    { kind: 'obelisk',       name: 'Survey Obelisk' },
    { kind: 'bridge',        name: 'Stone Bridge' },
    { kind: 'ruin',          name: 'Cliff Dwelling' },
    { kind: 'windmill',      name: 'Ranch Windmill' },
    { kind: 'waterTower',    name: 'Water Tower' },
    { kind: 'cactusCluster', name: 'Saguaro Garden' },
    { kind: 'boneYard',      name: 'Rib Bone Yard' },
    { kind: 'shrine',        name: 'Timber Gate' }
  ];
})();
