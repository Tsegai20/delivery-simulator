/* scen.js: ready scenarios for any own region. Picks the events that fit the place, then makes two forms of each: "Truck reaches most" and "Truck cut off".
   The cut is the smallest set of streets (maximum flow, minimum cut) between the truck's start and most drop points, as for the ready places (tools/mkscen.js).
   make(pl, o) works in slices, so that the page stays alive. o: { tell(text), stop() -> true to give up, ms: time to spend }. The result has the form of data/scenarios.json. */
(function (root) {
  const node = typeof module !== 'undefined', R = node ? require('./ruin.js') : root.Ruin, hyp = Math.hypot, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), V = 1;
  const NONE = { peak: 0, now: 0, wind: 0, ef: -1, mag: 0 }, BASE = { ...R.HZ, from: 135, ta: 60, clear: .35, tn: 0, te: 0 }, full = h => ({ ...BASE, ...NONE, ...h }), rest = () => new Promise(r => setTimeout(r, 0)), clone = L => L.map(x => ({ ...x }));
  const mid = (e, f) => { let a = e.len * f; for (let j = 1; j < e.pts.length; j++) { const A = e.pts[j - 1], B = e.pts[j], l = hyp(B[0] - A[0], B[1] - A[1]); if (a <= l || j === e.pts.length - 1) { const t = Math.min(1, a / (l || 1)); return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]; } a -= l; } return e.pts[0]; };
  const near = (pl, p, D) => { let b = null; pl.E.forEach((e, k) => { if (e.r.tunnel || D.edge[k].s === 2) return; for (let f = 0; f <= 1.001; f += .1) { const q = mid(e, f), d = hyp(q[0] - p[0], q[1] - p[1]); if (!b || d < b.d) b = { d, k }; } }); return b; };
  // streets that the truck can still come to, and the drop points beside them (the same test as in ruin.js)
  function reach(pl, D, k0, sites) { const on = new Set([k0]), Q = [k0]; while (Q.length) { const e = pl.E[Q.pop()]; for (const j of [e.a, e.b]) for (const k of pl.J[j].e) if (!on.has(k) && D.edge[k].s < 2) { on.add(k); Q.push(k); } } const S = { pl, D }; return new Set(sites.filter(s => R.access(S, s, k => on.has(k) ? 1 : 1e9)).map(s => s.id)); }
  function cut(pl, D, k0, start, goals) {
    const adj = new Map(), list = a => adj.get(a) || adj.set(a, []).get(a), add = (a, b, c, k) => { const x = { to: b, c, k }, y = { to: a, c, k }; x.r = y; y.r = x; list(a).push(x); list(b).push(y); };
    pl.E.forEach((e, k) => { if (e.r.tunnel || D.edge[k].s === 2) return; const m = mid(e, .5), d = hyp(m[0] - start[0], m[1] - start[1]); add(e.a, e.b, k === k0 || d < 70 || e.len < 24 ? 1e6 : 1 + (e.r.rank > 4 ? .4 : 0), k); });
    const src = [pl.E[k0].a, pl.E[k0].b], T = new Set(); goals.forEach(s => pl.E.forEach((e, k) => { if (e.r.tunnel || D.edge[k].s === 2) return; const A = e.pts[0]; if (Math.abs(A[0] - s.n) > e.len + 100 || Math.abs(A[1] - s.e) > e.len + 100) return; for (let f = 0; f <= 1.001; f += .125) { const q = mid(e, f); if (hyp(q[0] - s.n, q[1] - s.e) < 100) { T.add(e.a); T.add(e.b); break; } } })); src.forEach(x => T.delete(x));
    for (let g = 0; g < 90; g++) { const pv = new Map(), Q = [...src]; src.forEach(x => pv.set(x, null)); let t = null; for (let h = 0; h < Q.length && t === null; h++) for (const x of adj.get(Q[h]) || []) if (x.c > 1e-9 && !pv.has(x.to)) { pv.set(x.to, x); if (T.has(x.to)) { t = x.to; break; } Q.push(x.to); }
      if (t === null) { const out = new Set(); pv.forEach((_, u) => (adj.get(u) || []).forEach(x => { if (!pv.has(x.to)) out.add(x.k); })); return [...out]; }
      let f = 1e9; for (let x = pv.get(t); x; x = pv.get(x.r.to)) f = Math.min(f, x.c); if (f > 1e5) return null; for (let x = pv.get(t); x; x = pv.get(x.r.to)) { x.c -= f; x.r.c += f; } }
    return null;
  }

  // ---------- which events fit this place ----------
  function events(pl) {
    const L = [], lat = Math.abs(pl.lat), lon = pl.lon, zs = pl.E.filter(e => !e.r.tunnel && !e.r.bridge).map(e => Math.min(...e.pts.map(p => p[2]))).sort((a, b) => a - b), q = f => zs[Math.min(zs.length - 1, zs.length * f | 0)] ?? 0, wood = pl.trees.length > 150 || pl.bld.filter(b => b.wood).length > pl.bld.length * .3, fall = wood ? 'timber' : 'rubble', hit = z => zs.filter(x => x < z - .3).length;
    // water: a flood is offered only where it would reach streets
    const top = pl.hasWater ? 4 : q(0) + 2.6, now = +clamp(q(.1) + .7, pl.hasWater ? 1.6 : .8, top).toFixed(1), wet = zs.length && hit(now) >= Math.max(1, Math.min(4, zs.length * .02)), m = z => `${z.toFixed(1)} m above ${pl.hasWater ? 'its normal level' : 'the lowest ground'}`, gulf = pl.coast && lat < 47 && lat > 5;
    if (wet && pl.coast) L.push(['surge', 'Storm surge', `The sea stands about ${m(now)} and covers the low streets.`, { wind: lat > 5 && lat < 60 ? 80 : 60, peak: +(now + .8).toFixed(1), now }, ['sink', 'mud', fall]]);
    else if (wet && pl.hasWater) L.push(['flood', 'High water', `The water stands about ${m(now)} and covers the low streets.`, { peak: now, now }, ['sink', 'mud', 'sink']]);
    else if (wet) L.push(['flood', 'Heavy rain and flooded streets', `Rain has filled the low ground. Water stands about ${m(now)}.`, { peak: now, now }, ['mud', 'sink', 'mud']]);
    const nm = lon > 100 && lon < 180 && pl.lat > 0 ? 'Typhoon' : pl.lat < 0 || lon > 40 && lon <= 100 ? 'Cyclone' : 'Hurricane', w1 = wet && gulf ? { peak: +(now + .4).toFixed(1), now: +Math.max(.8, now - .5).toFixed(1) } : {};
    if (gulf) L.push(['cat2', nm + ', strong', `Gusts of 125 miles per hour (200 km/h). ${wood ? 'Fallen trees and power lines' : 'Broken roofs and power lines'} block streets.`, { wind: 125, ...w1 }, [fall, 'cars', fall]], ['cat4', nm + ', very strong', 'Gusts of 165 miles per hour (265 km/h). Heavy damage to buildings.', { wind: 165, ...(wet ? { peak: +(now + 1).toFixed(1), now } : {}) }, [fall, 'rubble', 'cars']]);
    else L.push(['wind', 'Severe windstorm', `Gusts of 115 miles per hour (185 km/h). ${wood ? 'Fallen trees and power lines' : 'Broken roofs and power lines'} block streets.`, { wind: 115 }, [fall, 'cars', fall]]);
    if (lat > 20 && lat < 60 && pl.bld.length > 5) { let b = null; for (let i = 0; i < 60; i++) { const n = (i * .618 % 1 - .5) * 1.1 * pl.box.hn, e = (i * .383 % 1 - .5) * 1.1 * pl.box.he, v = pl.bld.reduce((a, x) => a + (hyp(x.n - n, x.e - e) < 260 ? 1 : 0), 0); if (!b || v > b.v) b = { v, n, e }; } L.push(['ef3', 'Tornado EF3', 'A tornado has crossed the area. Debris lies in the streets on its track.', { ef: 3, tn: Math.round(b.n), te: Math.round(b.e) }, [fall, 'cars', fall]]); }
    if (pl.bld.length > 5) L.push(['quake', 'Earthquake 6.8', 'Walls have fallen into streets and roads have split. This is an exercise. It does not say how likely an earthquake is here.', { mag: 6.8, epi: 9 }, ['rubble', 'sink', 'rubble']]);
    return L;
  }

  async function make(pl, o = {}) {
    const res = {}, L = events(pl), t0 = Date.now(), ms = o.ms || 45000, tell = o.tell || (() => {}), late = () => o.stop && o.stop() || Date.now() - t0 > ms, slim = s => { const q = {}; for (const k in s) if (!['before', 'road', 'out', 'truckAt', 'dist', 'v'].includes(k)) q[k] = typeof s[k] === 'number' ? +s[k].toFixed(2) : s[k]; return q; };
    const mark = (k, i, w) => { const e = pl.E[k], p = mid(e, .5), m = { id: i, n: +p[0].toFixed(1), e: +p[1].toFixed(1), s: 3, name: e.r.name || 'Street' }; return Object.assign(m, e.r.bridge ? { kind: 'bridge', r: 25, road: e.r.id } : w === 'sink' ? { kind: 'sink', r: 5 } : { kind: 'heap', r: 6, what: w }); };
    const put = (key, name, text, hz, S, marks, edits) => { const n = S.sites.filter(s => s.truck).length; res[key] = { name, text, hz: { seed: 3, ...hz }, marks, edits, stage: S.stage.slice(0, 2).map(v => +v.toFixed(1)), fixed: S.sites.map(slim), reach: [n, S.sites.length], total: S.reqs.length }; };
    for (let x = 0; x < L.length; x++) {
      if (late()) break; const [id, name, text, hz0, kinds] = L[x]; tell(`Working out the scenarios for this place, ${x + 1} of ${L.length}`); await rest(); await rest();
      // 1. the event alone. Where it leaves the truck too little, a gentler form is used for "reaches most"
      let hz = { ...hz0 }, S = null, soft = null, n = 0, T = null; const cnt = Z => Z.sites.filter(s => s.truck).length, most = Z => Z && cnt(Z) >= Math.ceil(Z.sites.length * .6);
      for (let g = 0; g < 4; g++) { const h = { ...hz }; if (g) { h.now = +(hz.now * (1 - .22 * g)).toFixed(1) || 0; h.peak = +(hz.peak * (1 - .1 * g)).toFixed(1) || 0; h.clear = Math.min(.95, .35 + .2 * g); if (g > 1) { if (h.wind) h.wind = Math.round(h.wind * (1 - .08 * (g - 1))); if (h.mag) h.mag = +(h.mag - .2 * (g - 1)).toFixed(1); } } for (const k in h) if (h[k] === undefined || Number.isNaN(h[k]) || !(k in hz) && k !== 'clear') delete h[k]; const Z = R.scene(pl, full(h)); await rest(); if (Z.fail || !Z.sites.length) continue; if (!S) { S = Z; hz = h; } if (most(Z)) { soft = [h, Z]; break; } if (late()) break; }
      if (!S) continue; const tot = S.sites.length;
      // 2. truck cut off
      const stage = S.stage.slice(0, 2), opt = Z => ({ fixed: clone(Z.sites), stage: Z.stage.slice(0, 2) }), few = r => r <= Math.max(1, Math.floor(tot * .35));
      const block = (Z, h, D, k0, goals, marks, edits) => { const c = cut(pl, D, k0, Z.stage, goals); if (!c || !c.length || c.length > 34) return null; let i = marks.length; const m2 = [...marks, ...c.map(k => mark(k, ++i, kinds[(i - 1) % kinds.length]))], e2 = { ...edits }; let D2 = R.hurt(pl, full({ ...h, marks: m2, edits: e2 })); let add = 0; for (const k of c) if (D2.edge[k].s !== 2) { e2[k] = 'blocked by debris'; add = 1; } if (add) D2 = R.hurt(pl, full({ ...h, marks: m2, edits: e2 })); return { marks: m2, edits: e2, D: D2, c }; };
      { let marks = [], edits = {}, D = S.D; const k0 = near(pl, stage, D); if (k0 && !few(cnt(S))) { const order = S.sites.filter(s => s.truck).sort((a, b) => a.truckAt - b.truckAt), keep = new Set(order.slice(0, tot > 5 ? 2 : 1).map(s => s.id));
          for (let g = 0; g < 6; g++) { const on = reach(pl, D, k0.k, S.sites), goals = S.sites.filter(s => on.has(s.id) && !keep.has(s.id)); if (!goals.length) break; let c = null; for (const q of [0, 150, 200, 250, 320, 400]) { const G = goals.filter(s => hyp(s.n - stage[0], s.e - stage[1]) > q); if (!G.length) break; c = block(S, hz, D, k0.k, G, marks, edits); if (c) { goals.forEach(s => G.includes(s) || keep.add(s.id)); break; } } if (!c) break; ({ marks, edits, D } = c); await rest(); } }
        const Z = marks.length ? R.scene(pl, full({ ...hz, marks, edits }), opt(S)) : S; await rest(); if (!Z.fail && few(cnt(Z))) put(id, name + ': truck cut off', text + (marks.length ? ' The main ways out from the truck are closed.' : ''), hz, Z, marks, edits); }
      // 3. truck reaches most, but not all: single places are cut off, the farthest by road first
      if (soft && !late()) { let [h, Z] = soft, marks = [], edits = {}, D = Z.D, best = Z; const N = Z.sites.length, want = Math.round(N * .7), k0 = near(pl, Z.stage, D); let on = reach(pl, D, k0.k, Z.sites);
        for (const s of Z.sites.filter(s => s.truck).sort((a, b) => b.road - a.road)) { if (on.size <= want) break; if (!on.has(s.id)) continue; const c = block(Z, h, D, k0.k, [s], marks, edits); if (!c || c.c.length > 6) continue; const u = reach(pl, c.D, k0.k, Z.sites); if (u.size >= on.size || u.size < Math.ceil(N * .6)) continue; ({ marks, edits, D } = c); on = u; await rest(); }
        if (marks.length) { T = R.scene(pl, full({ ...h, marks, edits }), opt(Z)); if (T.fail || !most(T)) { T = Z; marks = []; edits = {}; } best = T; } put(id + '+', name, text.replace(/about [\d.]+ m above/, `about ${(h.now || 0).toFixed(1)} m above`), h, best, marks, edits); }
      await rest();
    }
    return Object.keys(res).length ? res : null;
  }
  // a region that cannot be used is refused with the reason, before it is kept
  function usable(p) { const sea = p.wet.reduce((a, v) => a + v, 0) / p.wet.length, B = p.box, km = p.E.filter(e => !e.r.tunnel && e.pts.some(q => Math.abs(q[0]) < B.hn && Math.abs(q[1]) < B.he)).reduce((a, e) => a + e.len, 0) / 1000; if (km < .15) throw Error(sea > .6 ? 'This area is mostly water and has no street for the truck. Move the box to the land.' : p.E.length ? 'The streets in this area are too short for the truck. Draw a larger area or move the box.' : p.roads.length ? 'This area has only paths, and no street that a truck can use. Move the box to a road or a village.' : 'The map shows no streets in this area. Move the box to a road or a village.');
    const q = R.scene(p, { ...R.HZ, ...NONE }); if (q.fail) throw Error('The streets here are too short or too close to the edge for the truck to park and start. Draw a larger area or move the box.'); if (!q.sites.length) throw Error('There is no open ground for a drop point near the streets here. Draw a larger area or move the box.'); return q; }
  const api = { V, usable, events, make, cut, reach }; root.Scen = api; if (node) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
