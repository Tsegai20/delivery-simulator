/* Shared map: used by the flight model (ground height, obstacles) and by the 3D world (what is drawn).
   n = north, e = east, u = up, metres, measured from the trailer pad at its start. 3D axes: x = e, y = u, z = -n. */
(function (root) {
  const BRG = Math.PI / 3, D = 800, SITE = [D * Math.cos(BRG), D * Math.sin(BRG)], ROAD_R = 1500, GROUND = -.9, hyp = Math.hypot;
  const DOCK = [12 * Math.cos(BRG), 12 * Math.sin(BRG)];
  const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  // smooth value noise, 0..1
  const H = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  function noise(x, y) { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g); return (H(i, j) * (1 - a) + H(i + 1, j) * a) * (1 - b) + (H(i, j + 1) * (1 - a) + H(i + 1, j + 1) * a) * b; }
  const fbm = (x, y) => .53 * noise(x, y) + .27 * noise(x * 2.1 + 9, y * 2.1 + 4) + .13 * noise(x * 4.3 + 2, y * 4.3 + 7) + .07 * noise(x * 8.9, y * 8.9);

  // road: an arc of 1500 m radius that leaves the trailer heading north and bends right
  const road = s => { const a = s / ROAD_R; return [ROAD_R * Math.sin(a), ROAD_R * (1 - Math.cos(a)), a]; };
  const roadGap = (n, e) => { const r = hyp(n, e - ROAD_R); return Math.abs(r - ROAD_R) + (e > ROAD_R ? 1e4 : 0); };       // distance from the road centre line
  // river: d = distance from the trailer along bearing 60 degrees, s = distance along the river
  const ds = (n, e) => [n * Math.cos(BRG) + e * Math.sin(BRG), e * Math.cos(BRG) - n * Math.sin(BRG)], ne = (d, s) => [d * Math.cos(BRG) - s * Math.sin(BRG), d * Math.sin(BRG) + s * Math.cos(BRG)];
  const RV = 430, bend = s => 38 * Math.sin(s / 210) + 18 * Math.sin(s / 77 + 1), half = s => 88 + 22 * Math.sin(s / 160 + 2);
  const bank = (n, e) => { const [d, s] = ds(n, e); return Math.abs(d - RV - bend(s)) - half(s); };                       // metres outside the river bank; negative inside the channel

  const lev = (() => { const s = 600; return ne(RV + bend(s) + half(s) + 34, s); })();
  // drop points. u = height of the surface the package lands on; r = radius of the clear flat area
  const SITES = [
    { id: 'farm', name: 'Farmhouse', kind: 'grass', n: SITE[0], e: SITE[1], u: 0, r: 30 },
    { id: 'school', name: 'School roof', kind: 'roof', n: 850, e: 345, u: 5.2, r: 24, w: 34, d: 22 },          // flat roof, w along east, d along north
    { id: 'clinic', name: 'Clinic car park', kind: 'paved', n: 150, e: 1050, u: GROUND, r: 32 },
    { id: 'homes', name: 'Riverside homes', kind: 'grass', n: -70, e: 285, u: GROUND, r: 24 },
    { id: 'cabin', name: 'Forest cabin', kind: 'clearing', n: 1350, e: 640, u: 3.5, r: 15 },
    { id: 'levee', name: 'Levee', kind: 'levee', n: lev[0], e: lev[1], u: 1.6, r: 14 },
    { id: 'church', name: 'Church hall', kind: 'paved', n: 1010, e: 165, u: GROUND, r: 22 },
    { id: 'camp', name: 'Scout camp', kind: 'clearing', n: 560, e: -160, u: 1.5, r: 18 },
    { id: 'tower', name: 'Fire tower', kind: 'grass', n: 1230, e: 1060, u: 4, r: 22 },
    { id: 'mill', name: 'Old mill', kind: 'grass', n: 480, e: 985, u: 0, r: 24 }];
  SITES.forEach(s => { s.dist = hyp(s.n, s.e); });

  // ground height. Flat (GROUND) at the trailer, on the road and around most drop points; low flood plain by the river; hills elsewhere
  function height(n, e) {
    const b = bank(n, e); let h = GROUND + 15 * Math.max(0, fbm(n / 260 + 40, e / 260 + 40) - .36) * smooth(70, 330, b);
    h += (-.75 + .5 * (fbm(n / 60, e / 60) - .5)) * (1 - smooth(40, 170, b)) ; if (b < 6) h += (-2.6) * smooth(6, -26, b);
    let k = smooth(8, 60, roadGap(n, e)) * smooth(48, 120, hyp(n, e)); h = GROUND + (h - GROUND) * k;                       // the bridge deck itself is drawn at GROUND level over the river
    for (const s of SITES) { const g = hyp(n - s.n, e - s.e), top = s.kind === 'roof' ? GROUND : s.u; if (g < s.r * 2.6 + 30) h = top + (h - top) * smooth(s.r, s.r * (s.kind === 'levee' ? 2.1 : 2.6) + (s.kind === 'levee' ? 0 : 20), g); }
    return h;
  }
  const bridge = (n, e) => roadGap(n, e) < 4.6 && bank(n, e) < 10;

  // buildings: centre, yaw (clockwise from north), width (east when yaw = 0), depth, wall height, roof
  const BLD = [{ n: 850, e: 345, yaw: 0, w: 34, d: 22, h: 6.1, roof: 'flat', kind: 'school' }]; const F = SITES[0], hs = (s, L) => L.forEach(([de, dn, yaw, kind]) => BLD.push({ n: s.n + dn, e: s.e + de, yaw: yaw || 0, w: 11, d: 8, h: 3.1, roof: 'gable', kind: kind || 'house' }));
  hs(F, [[42, 28, .4], [56, -8, -.2, 'barn'], [40, -44, 1.2], [-14, 56, .1]]); hs(SITES[2], [[0, 46, 0, 'clinic'], [58, 14, 1.4], [60, -22, 1.5], [-52, 30, .2], [-50, -26, -.1]]); hs(SITES[3], [[-34, 14, .3], [-30, -24, .1], [6, -38, -.2], [40, 20, 1.1], [44, -20, 1.3], [-4, 40, .2]]); hs(SITES[4], [[-13, 17, .5, 'cabin']]); hs(SITES[6], [[0, 34, 0, 'church'], [-36, -8, .1]]); hs(SITES[7], [[-22, 16, .6, 'cabin'], [20, 20, 2.2, 'cabin']]); hs(SITES[8], [[-34, 10, .4], [6, 38, .1, 'cabin']]); hs(SITES[9], [[36, 16, .3, 'barn'], [-10, 42, 0]]); hs(SITES[1], [[-46, 6, 0], [-44, -26, .1], [48, 18, 1.5], [50, -20, 1.6], [6, -46, 0]]);
  for (const [d, s, y] of [[-70, 60, .4], [-40, -160, 1.2], [60, 190, .8], [-30, -290, 2.2]]) { const [n, e] = ne(RV + bend(s) + Math.sign(d) * half(s) + d * .4, s); BLD.push({ n, e, yaw: y, w: 10, d: 7.5, h: 3, roof: 'gable', kind: 'flooded' }); }
  BLD.forEach(b => { b.base = height(b.n, b.e); b.top = b.base + b.h + (b.roof === 'gable' ? b.d * .28 : 0); });
  const inB = (b, n, e, m) => { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dn = n - b.n, de = e - b.e; return Math.abs(dn * c + de * s) < b.d / 2 + m && Math.abs(-dn * s + de * c) < b.w / 2 + m; };

  // trees: h = total height, r = crown radius, k = 0 pine, 1 broadleaf, 2 bush
  const TREES = []; { const r = rng(11); let t = 0; while (TREES.length < 3400 && t++ < 90000) {
    const near = r() < .16, S = SITES[1 + Math.floor(r() * 5)], a = r() * 6.2832, q = near ? S.r + 6 + r() * 90 : 40 + Math.pow(r(), .7) * 1900, n = (near ? S.n : 420) + Math.cos(a) * q, e = (near ? S.e : 380) + Math.sin(a) * q, w = bank(n, e);
    if (!near && noise(n / 85 + 3, e / 85 + 8) < .5 && r() < .93) continue; if (w < 4 && !(w > -22 && r() < .25)) continue; if (hyp(n, e) < 46 || roadGap(n, e) < 11 || (roadGap(n, e) < 27 && e < ROAD_R && hyp(n, e - ROAD_R) > ROAD_R)) continue; if (SITES.some(s => hyp(n - s.n, e - s.e) < s.r + (s.id === 'cabin' ? 2 : 7)) || BLD.some(b => inB(b, n, e, 4))) continue;
    const z = r(), k = z < .5 ? 0 : z < .86 ? 1 : 2, h = k === 0 ? 11 + r() * 13 : k === 1 ? 8 + r() * 9 : 1.4 + r() * 1.8; TREES.push({ n, e, h, r: k === 0 ? h * .16 : k === 1 ? h * .34 : h * .6, k, yaw: r() * 6.28, base: height(n, e) }); } }
  const CELL = 40, grid = new Map(), key = (n, e) => Math.floor(n / CELL) * 4096 + Math.floor(e / CELL); TREES.forEach(t => { const k = key(t.n, t.e); (grid.get(k) || grid.set(k, []).get(k)).push(t); });
  // power line on the west side of the road: poles every 45 m, wires at 9.6 m above the ground
  const LINE = { off: -20, step: 45, s0: -520, s1: 1500, h: 10 }; const pole = s => { const [n, e, a] = road(s); return [n - LINE.off * Math.sin(a), e + LINE.off * Math.cos(a), a]; };

  // surface a thing can stand on at (n, e), without the moving trailer
  function surface(n, e) { if (Math.abs(n - DOCK[0]) < 2.2 && Math.abs(e - DOCK[1]) < 2.2) return 0; const S = SITES[1]; if (Math.abs(n - S.n) < S.d / 2 && Math.abs(e - S.e) < S.w / 2) return S.u; if (bridge(n, e)) return GROUND; return height(n, e); }
  const TALL = [['tower', 11.5, -12, 3.2, 26, .35, 'the fire tower'], ['mill', -8, 21.5, 4.6, 9.4, .2, 'a building'], ['mill', 9.5, 21, 1.9, 9.5, 0, 'the silo']].map(([id, dn, de, r, h, c, name]) => { const S = SITES.find(q => q.id === id); return { n: S.n + dn, e: S.e + de, r, h, c, name, base: height(S.n + dn, S.e + de) }; });
  // what an aircraft of 0.85 m radius at height u would hit: null, or a word
  function hit(n, e, u) {
    if (u > 32) return null; const i = Math.floor(n / CELL), j = Math.floor(e / CELL);
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const L = grid.get((i + a) * 4096 + j + b); if (L) for (const t of L) { const z = u - t.base; if (z > t.h || z < 0) continue; const f = t.k === 0 ? (z < t.h * .14 ? .2 : t.r * (1.08 - z / t.h)) : z < t.h * .3 ? .25 : t.r * .85; if (hyp(n - t.n, e - t.e) < f + .5) return 'a tree'; } }
    for (const b of BLD) if (u < b.top - .2 && inB(b, n, e, .5) && !(b.kind === 'school' && u > b.base + b.h - .2)) return 'a building';
    for (const t of TALL) { const z = u - t.base; if (z < t.h && hyp(n - t.n, e - t.e) < t.r * (1 - t.c * Math.max(0, z) / t.h) + .85) return t.name; }
    const r = hyp(n, e - ROAD_R); if (Math.abs(r - ROAD_R + LINE.off) < .8 && Math.abs(u - GROUND - LINE.h + .5) < .9 && e < ROAD_R) return 'the power line'; return null; }
  const api = { BRG, D, SITE, DOCK, ROAD_R, GROUND, SITES, BLD, TREES, LINE, road, roadGap, pole, ds, ne, RV, bend, half, bank, bridge, height, surface, hit, noise, fbm, smooth, rng };
  if (typeof module !== 'undefined') module.exports = api; else root.Geo = api;
})(this);
