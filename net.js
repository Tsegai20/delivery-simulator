/* net.js: fetches the map, the ground heights and the aerial photo of an own region from public servers, on an ordinary website.
   On claude.ai outside requests are blocked, so direct() is false there and the map window asks for files instead.
   Every address is here. If a service asks a site to stop using it, take it out of this list: the page then goes on without it.
   overpass-api.de is left out on purpose: its rules discourage use by public websites. */
(function (root) {
  const PM = root.PlaceMake, NET = { over: ['https://overpass.private.coffee/api/interpreter'], tiles: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/', find: 'https://nominatim.openstreetmap.org/search' };
  const pause = (ms, sig) => new Promise((ok, no) => { const t = setTimeout(ok, ms); if (sig) sig.addEventListener('abort', () => { clearTimeout(t); no(bad('cancel')); }, { once: true }); });
  const SAY = { cancel: 'Stopped.', net: 'The map server could not be reached from this page.', busy: 'The map server is busy just now. Wait a minute and try again.', slow: 'The map server did not answer in time.', big: 'There is too much map data in this area. Draw a smaller area.', http: 'The map server could not answer this request.', empty: 'The map shows nothing in this area. Move the box to a road or a village.', odd: 'The map server sent an answer that cannot be read.' };
  function bad(kind, x = {}) { return Object.assign(Error(SAY[kind]), { kind }, x); }
  const direct = () => !root.claude && /^https?:$/.test(location.protocol) && !/(^|\.)(claude\.ai|claude\.com|claudeusercontent\.com|anthropic\.com)$/.test(location.hostname) && navigator.onLine !== false && NET.over.length > 0;
  // one request. first: ms until the first answer; then 15 s without any data ends it
  async function get(url, o = {}) {
    if (o.sig && o.sig.aborted) throw bad('cancel'); const c = new AbortController(), stop = () => c.abort(); let q = 0, big = false; const arm = ms => { clearTimeout(q); q = setTimeout(stop, ms); }; if (o.sig) o.sig.addEventListener('abort', stop);
    try { arm(o.first || 15000); const r = await fetch(url, { method: o.body ? 'POST' : 'GET', body: o.body, signal: c.signal, credentials: 'omit' }); if ([429, 502, 503, 504].includes(r.status)) throw bad('busy', { wait: +r.headers.get('Retry-After') || 0 }); if (!r.ok) throw bad('http', { status: r.status });
      const rd = r.body.getReader(), P = []; let n = 0; for (;;) { arm(15000); const { done, value } = await rd.read(); if (done) break; P.push(value); n += value.length; if (o.tell) o.tell(n); if (n > (o.max || 7e7)) { big = true; stop(); throw bad('big'); } } return new Blob(P, { type: r.headers.get('Content-Type') || '' }); }
    catch (e) { if (e.kind) throw e; if (o.sig && o.sig.aborted) throw bad('cancel'); throw bad(big ? 'big' : c.signal.aborted ? 'slow' : 'net'); } finally { clearTimeout(q); if (o.sig) o.sig.removeEventListener('abort', stop); }
  }
  const mb = n => n < 1e6 ? `${Math.round(n / 1000)} KB` : `${(n / 1e6).toFixed(1)} MB`;
  // streets and buildings. Each server in turn; when all are busy, wait and ask again, twice
  async function map(a, tell, sig) {
    const body = new URLSearchParams({ data: decodeURIComponent(PM.passLink(a.lat, a.lon, a.half).split('data=')[1]) }); let err;
    for (let k = 0; k < 3; k++) {
      for (const u of NET.over) { tell('asking the map server'); try { const t = await (await get(u, { body, sig, first: 45000, tell: n => tell(mb(n)) })).text(); let D; try { D = JSON.parse(t); } catch (e) { throw bad('odd'); } if (/timed out|out of memory|runtime error/i.test(D.remark || '')) throw bad(/memory/i.test(D.remark) ? 'big' : 'busy'); if (!Array.isArray(D.elements)) throw bad('odd'); if (!D.elements.length) throw bad('empty'); return t; } catch (e) { if (['cancel', 'big', 'empty'].includes(e.kind)) throw e; err = e; } }
      if (k > 1 || err.kind === 'net' && k || !['net', 'busy'].includes(err.kind)) break; const s = err.kind === 'net' ? 1 : Math.min(30, Math.max(err.wait || 0, 6 * (k + 1))); for (let i = s; i > 0; i--) { tell(err.kind === 'net' ? 'trying once more' : `the server is busy, trying again in ${i} s`); await pause(1000, sig); } }
    throw err;
  }
  const us = a => a.lat > 24 && a.lat < 49.5 && a.lon > -125 && a.lon < -66 || a.lat > 51 && a.lat < 72 && a.lon > -170 && a.lon < -130 || a.lat > 18.5 && a.lat < 22.5 && a.lon > -161 && a.lon < -154 || a.lat > 17.5 && a.lat < 18.7 && a.lon > -68 && a.lon < -64;
  // ground heights: the US survey where it has them, otherwise the worldwide height tiles
  async function heights(a, tell, sig) {
    if (us(a)) try { const z = await PM.readTiff(await (await get(PM.demLink(a.lat, a.lon, a.half), { sig, first: 20000, tell: n => tell(mb(n)) })).arrayBuffer()); return { topo: z, src: 'usgs' }; } catch (e) { if (e.kind === 'cancel') throw e; tell('trying the worldwide heights'); }
    return { topo: await tiles(a, sig), src: 'aws' };
  }
  async function tiles(a, sig) {
    const la = a.half / 111320, lo = la / Math.cos(a.lat * Math.PI / 180), my = l => .5 - Math.log(Math.tan(Math.PI / 4 + l * Math.PI / 360)) / (2 * Math.PI), mx = l => (l + 180) / 360; let z = 14, x0, x1, y0, y1; for (; ; z--) { const s = 2 ** z; x0 = Math.floor(mx(a.lon - lo) * s - .01); x1 = Math.floor(mx(a.lon + lo) * s + .01); y0 = Math.floor(my(a.lat + la) * s - .01); y1 = Math.floor(my(a.lat - la) * s + .01); if ((x1 - x0 + 1) * (y1 - y0 + 1) <= 16 || z < 9) break; }
    const W = (x1 - x0 + 1) * 256, H = (y1 - y0 + 1) * 256, S = 2 ** z, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d', { willReadFrequently: true }), L = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) L.push([x, y]);
    await Promise.all(L.map(async ([x, y]) => { const u = `${NET.tiles}${z}/${(x % S + S) % S}/${Math.max(0, Math.min(S - 1, y))}.png`; let b; try { b = await get(u, { sig }); } catch (e) { if (e.kind === 'cancel') throw e; await pause(600, sig); b = await get(u, { sig }); } g.drawImage(await createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), (x - x0) * 256, (y - y0) * 256); }));
    const D = g.getImageData(0, 0, W, H).data, at = (x, y) => { const k = (Math.max(0, Math.min(H - 1, y)) * W + Math.max(0, Math.min(W - 1, x))) * 4; return D[k] * 256 + D[k + 1] + D[k + 2] / 256 - 32768; }, N = 300, Z = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (mx(a.lon + lo * (2 * i / (N - 1) - 1)) * S - x0) * 256 - .5, y = (my(a.lat + la * (1 - 2 * j / (N - 1))) * S - y0) * 256 - .5, p = Math.floor(x), q = Math.floor(y), f = x - p, h = y - q; Z[j * N + i] = (at(p, q) * (1 - f) + at(p + 1, q) * f) * (1 - h) + (at(p, q + 1) * (1 - f) + at(p + 1, q + 1) * f) * h; }
    // the worldwide heights are coarse and rough: a light smoothing
    const O = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let s = 0, n = 0; for (let v = -2; v < 3; v++) for (let u = -2; u < 3; u++) { const p = i + u, q = j + v; if (p >= 0 && q >= 0 && p < N && q < N) { s += Z[q * N + p]; n++; } } O[j * N + i] = s / n; } return { w: N, h: N, z: O, sea: true };
  }
  async function photo(a, tell, sig) {
    if (!us(a)) return null; const b = await get(PM.photoLink(a.lat, a.lon, a.half), { sig, first: 30000, tell: n => tell(mb(n)) }), m = await createImageBitmap(b), c = document.createElement('canvas'); c.width = c.height = 24; const g = c.getContext('2d'); g.drawImage(m, 0, 0, 24, 24); const d = g.getImageData(0, 0, 24, 24).data; let lo = 255, hi = 0; for (let i = 0; i < d.length; i += 4) { lo = Math.min(lo, d[i + 1]); hi = Math.max(hi, d[i + 1]); } if (hi - lo < 6) throw bad('empty'); return b;
  }
  // an address, only when the person presses Search. Nominatim allows one request a second and forbids suggestions while typing
  const seen = new Map(); let last = 0; async function find(q) {
    const k = q.trim().toLowerCase(); if (seen.has(k)) return seen.get(k); const w = last + 1100 - Date.now(); last = Date.now() + Math.max(0, w); if (w > 0) await pause(w); const L = JSON.parse(await (await get(`${NET.find}?format=jsonv2&limit=6&q=${encodeURIComponent(q)}`, { first: 10000 })).text()), out = L.map(x => { const p = String(x.display_name).split(', '); return { name: (x.name || p[0]).slice(0, 40), sub: p.slice(1, 5).join(', '), lat: +x.lat, lon: +x.lon }; }).filter(x => Number.isFinite(x.lat) && Number.isFinite(x.lon)); seen.set(k, out); return out;
  }
  root.MapNet = { NET, direct, map, heights, photo, find, us, bad };
})(window);
