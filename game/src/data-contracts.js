// VERMILION CANYON GP — contract catalogue (16 contracts, 4 chapters).
// A contract is one paid gate-racing job: thread every numbered ring in
// order, beat par if you can, then put the plane down on the mesa strip.
// Fields: gates = ring count, dMax = max heading change between legs
// (radians), legMin = minimum leg length (m), r0/r1 = first/last ring
// radius (m), wind = steady wind vector (m/s, +x east, +z south),
// palette = index into VC.data.PALETTES, par = target seconds,
// fuel = starting fuel units, parScore = score a clean run should reach.
(function () {
  'use strict';
  var VC = (window.VC = window.VC || {});
  VC.data = VC.data || {};

  VC.data.CHAPTERS = [
    'Dawn Patrol',
    'Vermilion Run',
    'Storm Ledger',
    'Crown of Mesas'
  ];

  VC.data.CONTRACTS = [
    // ---- Chapter 1: Dawn Patrol — learn the canyon, gentle turns ----
    { id: 'c01', name: 'First Light Freight', chapter: 0, seed: 1013, gates: 8,
      dMax: 0.42, legMin: 440, r0: 36, r1: 30, wind: { x: 1.2, z: 0.4 },
      palette: 0, par: 105, fuel: 190, parScore: 1950,
      brief: 'Eight wide rings over the waking river. Coffee is on you if you grease the landing.' },
    { id: 'c02', name: 'Riverbend Post', chapter: 0, seed: 2027, gates: 9,
      dMax: 0.48, legMin: 440, r0: 35, r1: 29, wind: { x: -1.8, z: 0.8 },
      palette: 1, par: 115, fuel: 205, parScore: 2150,
      brief: 'Follow the river bends north. The mail sacks are heavier than they look.' },
    { id: 'c03', name: 'Cactus Slalom', chapter: 0, seed: 3041, gates: 10,
      dMax: 0.55, legMin: 430, r0: 34, r1: 28, wind: { x: 2.4, z: -0.6 },
      palette: 2, par: 125, fuel: 220, parScore: 2300,
      brief: 'Weave the saguaro flats. Rings shrink as you go — commit early.' },
    { id: 'c04', name: 'Mesa Morning', chapter: 0, seed: 4057, gates: 10,
      dMax: 0.60, legMin: 440, r0: 34, r1: 27, wind: { x: -2.6, z: 1.2 },
      palette: 3, par: 128, fuel: 225, parScore: 2350,
      brief: 'Climb the mesa stairs and land on top. Mind the crosswind off the rim.' },

    // ---- Chapter 2: Vermilion Run — tighter, faster, real wind ----
    { id: 'c05', name: 'Vermilion Run', chapter: 1, seed: 5071, gates: 11,
      dMax: 0.65, legMin: 440, r0: 33, r1: 26, wind: { x: 3.4, z: 1.0 },
      palette: 4, par: 138, fuel: 240, parScore: 2500,
      brief: 'The namesake run. Red walls, hard light, no room for sightseeing.' },
    { id: 'c06', name: 'Thermal Harvest', chapter: 1, seed: 6083, gates: 11,
      dMax: 0.68, legMin: 450, r0: 33, r1: 25, wind: { x: -3.2, z: -1.4 },
      palette: 5, par: 140, fuel: 245, parScore: 2550,
      brief: 'Ride the rising columns near the rings and save your fuel for the strip.' },
    { id: 'c07', name: 'Slot Canyon Waltz', chapter: 1, seed: 7099, gates: 12,
      dMax: 0.72, legMin: 440, r0: 32, r1: 24, wind: { x: 2.8, z: 2.0 },
      palette: 6, par: 148, fuel: 255, parScore: 2700,
      brief: 'One-two-three through the slot. The walls keep time; you keep the beat.' },
    { id: 'c08', name: 'Dust Devil Derby', chapter: 1, seed: 8111, gates: 12,
      dMax: 0.75, legMin: 450, r0: 32, r1: 24, wind: { x: -4.0, z: 1.6 },
      palette: 7, par: 150, fuel: 260, parScore: 2750,
      brief: 'Gusts spin off the flats all afternoon. Crab into the wind and hold your line.' },

    // ---- Chapter 3: Storm Ledger — weather, debt, narrow rings ----
    { id: 'c09', name: 'Ledger of Clouds', chapter: 2, seed: 9127, gates: 13,
      dMax: 0.78, legMin: 450, r0: 31, r1: 23, wind: { x: 4.4, z: -1.8 },
      palette: 1, par: 160, fuel: 275, parScore: 2900,
      brief: 'The storm book is open and your name is in it. Fly the numbers, not the sky.' },
    { id: 'c10', name: 'Hailstone Alley', chapter: 2, seed: 10139, gates: 13,
      dMax: 0.80, legMin: 460, r0: 31, r1: 23, wind: { x: -4.6, z: -2.2 },
      palette: 2, par: 163, fuel: 280, parScore: 2950,
      brief: 'Turbulence between the towers. Loose hands, tight line, no heroics.' },
    { id: 'c11', name: 'Night Mail Express', chapter: 2, seed: 11149, gates: 14,
      dMax: 0.82, legMin: 460, r0: 30, r1: 22, wind: { x: 3.8, z: 2.6 },
      palette: 3, par: 172, fuel: 295, parScore: 3100,
      brief: 'Last mail out before dark. The golden ring pays triple — do not blink.' },
    { id: 'c12', name: 'The Long Arrears', chapter: 2, seed: 12161, gates: 14,
      dMax: 0.85, legMin: 470, r0: 30, r1: 22, wind: { x: -5.0, z: 2.4 },
      palette: 4, par: 176, fuel: 300, parScore: 3150,
      brief: 'Every ring you thread pays down an old debt. Miss one and the interest grows.' },

    // ---- Chapter 4: Crown of Mesas — championship lines ----
    { id: 'c13', name: 'Crown Approach', chapter: 3, seed: 13171, gates: 15,
      dMax: 0.88, legMin: 470, r0: 29, r1: 21, wind: { x: 5.2, z: -2.6 },
      palette: 5, par: 186, fuel: 315, parScore: 3300,
      brief: 'The crown mesas in one unbroken line. Only clean flying keeps the streak alive.' },
    { id: 'c14', name: 'Serpent\'s Ledger', chapter: 3, seed: 14183, gates: 15,
      dMax: 0.92, legMin: 480, r0: 29, r1: 21, wind: { x: -5.4, z: -2.8 },
      palette: 6, par: 190, fuel: 320, parScore: 3350,
      brief: 'The canyon coils like a signature. Sign it without lifting the pen.' },
    { id: 'c15', name: 'Vermilion Crown', chapter: 3, seed: 15193, gates: 16,
      dMax: 0.96, legMin: 480, r0: 28, r1: 20, wind: { x: 5.6, z: 3.0 },
      palette: 7, par: 200, fuel: 335, parScore: 3500,
      brief: 'Sixteen rings, full wind, smallest hoops on the circuit. This is the title run.' },
    { id: 'c16', name: 'Grand Prix Final', chapter: 3, seed: 16207, gates: 16,
      dMax: 1.00, legMin: 490, r0: 28, r1: 20, wind: { x: -5.8, z: 3.2 },
      palette: 0, par: 205, fuel: 345, parScore: 3550,
      brief: 'Everything the canyon taught you, at dawn, for the crown. Land greased or not at all.' }
  ];
})();
