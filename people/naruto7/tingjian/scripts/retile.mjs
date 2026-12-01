// 地块重切（组长 2026-12-01 在平面图上手画的线）：node scripts/retile.mjs [--write]
// 线都是直的、走楼缝（.e2e/tmp/tiles-gap.mjs 找的：离手画的位置最近、离楼至少 2.2 米，09|中那条只够 1.5 米）；主楼两段连廊两头都连着楼，线只能从连廊中间过；切出 13 块，归进原来的 10 个分区（一个分区可以有几块地，XY-09 原来就是两块）。
// 新地块 = 原来全部地块拼起来、缝填上（闭运算）的外轮廓 ∩ 每一块往里收半条缝（旧缝中位 3.2 米，照旧），所以外缘不变；楼、地点、树、灯、单车、长椅、路按位置归到新分区；
// 绿地、水、跑道、球场原来在旧缝处断开：旧缝里现在铺了地的那一截补上，再按新地块切；球场碎块（< 300 m²）拼回挨着的那块。
// 不加 --write 只打报告。
import fs from 'node:fs';
import pc from 'polygon-clipping';
const F = 'public/data/campus-xy.json';
const C = JSON.parse(fs.readFileSync(F, 'utf8'));
const WRITE = process.argv.includes('--write');
// —— 线（分米）——
const xA = -2634, xW = -1895, xB1 = 560, xB2 = 840, xL = 2089, xC = 2649;   // 09|中 · 附中|田径场 · 中|东（北半） · 中|东（南半） · 主楼西块|主楼 · 体育馆|新主楼
const yM = -780, yS = -2895, y08 = 1987, y01L = 1436, y01R = 1529, y02 = 3110;   // 横穿全校的那条路 · 南边那条 · 北区|公寓 · 主楼西块底 · 主楼底 · 老馆底
const B = 100000;
const rect = (x0, y0, x1, y1) => [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]];
const poly = (...p) => [[...p, p[0]]];
const REG = {
  '09': ['XY-09', rect(-B, yM, xA, B)], '08': ['XY-08', rect(xA, y08, xB1, B)], '07': ['XY-07', rect(xA, yM, xB1, y08)],
  '02': ['XY-02', rect(xB1, y02, B, B)], '01西': ['XY-01', rect(xB1, y01L, xL, y02)], '01': ['XY-01', rect(xL, y01R, B, y02)],
  '03': ['XY-03', poly([xB1, yM], [B, yM], [B, y01R], [xL, y01R], [xL, y01L], [xB1, y01L])],
  '10': ['XY-10', rect(xW, yS, xB2, yM)], '附中': ['XY-10', poly([-B, -B], [xB2, -B], [xB2, yS], [xW, yS], [xW, yM], [-B, yM])],
  '05': ['XY-05', rect(xB2, yS, xC, yM)], '04': ['XY-04', rect(xC, yS, B, yM)], '06': ['XY-06', rect(xB2, -B, xC, yS)], '东南': ['XY-06', rect(xC, -B, B, yS)],
};
function regionOf(x, y) {
  if (y > yM) { if (x < xA) return '09'; if (x < xB1) return y > y08 ? '08' : '07'; if (y > y02) return '02'; if (x < xL) return y > y01L ? '01西' : '03'; return y > y01R ? '01' : '03'; }
  if (x < xW) return '附中'; if (x < xB2) return y > yS ? '10' : '附中'; if (x < xC) return y > yS ? '05' : '06'; return y > yS ? '04' : '东南';
}
// —— 环（[x0,y0,x1,y1…]）↔ polygon-clipping ——
const P = (r) => { const p = []; for (let i = 0; i < r.length; i += 2) p.push([r[i], r[i + 1]]); p.push(p[0]); return p; };
const R = (p) => { const o = []; for (let i = 0; i < p.length - 1; i++) o.push(Math.round(p[i][0]), Math.round(p[i][1])); return o; };
const G = (rings) => [rings.map(P)];
const back = (mp) => mp.map((pg) => pg.map(R)).filter((rs) => rs[0].length >= 6);
const ringA = (r) => { let a = 0; for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; a += r[i] * r[j + 1] - r[j] * r[i + 1]; } return a / 2; };
const m2 = (rs) => Math.round((Math.abs(ringA(rs[0])) - rs.slice(1).reduce((s, h) => s + Math.abs(ringA(h)), 0)) / 100);
const cen = (r) => { let a = 0, x = 0, y = 0; for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length, k = r[i] * r[j + 1] - r[j] * r[i + 1]; a += k; x += (r[i] + r[j]) * k; y += (r[i + 1] + r[j + 1]) * k; } return a ? [x / (3 * a), y / (3 * a)] : [r[0], r[1]]; };
const zi = new Map(C.zones.map((z, i) => [z.id, i]));
const zoneOfReg = (k) => zi.get(REG[k][0]);
// —— 方形闵可夫斯基和：膨胀、腐蚀、闭运算（填掉宽不到 2h 的缝）——
function hull(pts) { pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); const lo = [], up = []; for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); } for (const p of pts.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); } const h = lo.slice(0, -1).concat(up.slice(0, -1)); h.push(h[0]); return h; }
const sweeps = (mp, h) => mp.flatMap((pg) => pg.flatMap((ring) => ring.slice(0, -1).map((a, i) => { const b = ring[i + 1], q = []; for (const [x, y] of [a, b]) for (const [dx, dy] of [[h, h], [h, -h], [-h, -h], [-h, h]]) q.push([x + dx, y + dy]); return [[hull(q)]]; })));
const dilate = (mp, h) => pc.union(mp, ...sweeps(mp, h));
const erode = (mp, h) => pc.difference(mp, pc.union(...sweeps(mp, h)));
const closing = (mp, h) => erode(dilate(mp, h), h);
// 往里收：直角多边形（逆时针）每个角沿两条边的内法线各挪 h
function shrink(g, h) { const ring = g[0].slice(0, -1); const ccw = ring.reduce((s2, p, i) => { const q = ring[(i + 1) % ring.length]; return s2 + p[0] * q[1] - q[0] * p[1]; }, 0) > 0 ? 1 : -1; const n = (a, b) => { const dx = Math.sign(b[0] - a[0]), dy = Math.sign(b[1] - a[1]); return [-dy * ccw, dx * ccw]; }; const out = ring.map((p, i) => { const a = ring[(i - 1 + ring.length) % ring.length], b = ring[(i + 1) % ring.length], n1 = n(a, p), n2 = n(p, b); return [p[0] + h * (n1[0] + n2[0]), p[1] + h * (n1[1] + n2[1])]; }); out.push(out[0]); return [out]; }
const GAP = 28;   // 新缝宽 2.8 米（旧缝 1.6–5.2 米、中位 3.2）：09|中那条线离 114 住宅只有 1.5 米
// —— 地块 ——
const oldTiles = pc.union(...C.zones.flatMap((z) => z.tiles.map((t) => G(t.r))));
const outline = closing(oldTiles, 40).map((pg) => [pg[0]]);   // 旧地块之间个别缝宽过 8 米（西南角飞地那边），闭运算填不上，留下的洞直接去掉：校园里本来没有洞
console.log('外轮廓：块数', outline.length, '洞', outline.flatMap((p) => p.slice(1).map((h) => { const r = R(h); return m2([r]) + ' m² @' + cen(r).map(Math.round).join(','); })).join('；'));
const tiles = C.zones.map(() => []);
const rep = [];
for (const [k, [zid, g]] of Object.entries(REG)) {
  const parts = back(pc.intersection(outline, shrink(g, GAP / 2)));
  for (const rs of parts) tiles[zi.get(zid)].push({ r: rs });
  rep.push(`${k}→${zid} ${parts.map(m2).join('+')} m²`);
}
console.log('地块', rep.join('；'));
const before = C.zones.reduce((s, z) => s + z.tiles.reduce((t, x) => t + m2(x.r), 0), 0), after = tiles.flat().reduce((s, t) => s + m2(t.r), 0);
console.log('总面积', before, '→', after, 'm²');
// —— 楼：按车削框中心归区；查谁骑在新缝上 ——
const cross = [], moved = [];
for (const b of C.buildings) {
  const r = b.r[0], c = b.o ? [b.o[0], b.o[1]] : cen(r), z = zoneOfReg(regionOf(c[0], c[1]));
  const ks = new Set(); for (let i = 0; i < r.length; i += 2) ks.add(regionOf(r[i], r[i + 1]));
  if (ks.size > 1) cross.push(`${b.n || '无名'}（${[...ks].join('/')}）`);
  if (z !== b.z) moved.push(`${b.n || '无名'} ${C.zones[b.z].id}→${C.zones[z].id}`);
  b.z = z;
}
console.log('骑在新缝上的楼', cross.length, cross.join('、'));
console.log('换了分区的楼', moved.length, moved.join('；'));
// —— 地点：跟着它那栋楼走 ——
const pm = [];
for (const p of C.places) { const b = C.buildings.find((x) => x.n === p.b); const z = C.zones[b ? b.z : zoneOfReg(regionOf(p.x, p.y))].id; if (z !== p.z) pm.push(`${p.name} ${p.z}→${z}`); p.z = z; }
console.log('换了分区的地点', pm.length, pm.join('；'));
// —— 分区里的东西 ——
const NZ = C.zones.map(() => ({}));
const add = (i, key, v) => { (NZ[i][key] = NZ[i][key] || []).push(v); };
const STRIDE = { trees: 3, lamps: 2, bikes: 3, benches: 3 };
for (const z of C.zones) {
  for (const [key, s] of Object.entries(STRIDE)) { const a = z[key] || []; for (let i = 0; i < a.length; i += s) add(zoneOfReg(regionOf(a[i], a[i + 1])), key, a.slice(i, i + s)); }
}
// 面：旧缝里现在铺了地的那一截（新地块 − 旧地块）里，补上两边断开的面（闭运算只在这一截里生效），再按新地块切
const newTiles = pc.union(...tiles.flat().map((t) => G(t.r)));
// 旧缝那一截再往外放 3 米：旧分区切面的时候往里让过一点，断口比缝宽
const healed = pc.intersection(dilate(pc.difference(newTiles, oldTiles), 30), newTiles);
const inMP = (x, y, mp) => mp.some((pg) => { const hit = (ring) => { let c = false; for (let i = 0, j = ring.length - 2; i < ring.length - 1; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; }; return hit(pg[0]) && !pg.slice(1).some(hit); });
const heal = (u) => pc.union(u, pc.intersection(closing(u, 40), healed));
const cutG = (g) => shrink(g, GAP / 2);
for (const key of ['green', 'water', 'track', 'course']) {
  const all = C.zones.flatMap((z) => (z[key] || []).map(G));
  if (!all.length) continue;
  const u = heal(pc.union(...all));
  for (const [, [zid, g]] of Object.entries(REG)) for (const rs of back(pc.intersection(u, cutG(g)))) if (m2(rs) >= 2) add(zi.get(zid), key, rs);
}
// 路、场地线：按新地块（往里收过半条缝的矩形）裁成段；旧缝处断开的同宽两段，断口对得上方向就接上
const h2 = GAP / 2, bb = (g) => { const xs = g[0].map((p) => p[0]), ys = g[0].map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
const RECTS = Object.entries(REG).flatMap(([k, [zid, g]]) => (k === '03' ? [[xB1 + h2, yM + h2, xL + h2, y01L - h2], [xL + h2, yM + h2, B, y01R - h2]] : k === '附中' ? [[-B, -B, xW - h2, yM - h2], [xW - h2, -B, xB2 - h2, yS - h2]] : [bb(shrink(g, h2))]).map((r) => [zi.get(zid), r]));
function clipSeg(ax, ay, bx, by, [x0, y0, x1, y1]) { let t0 = 0, t1 = 1; const dx = bx - ax, dy = by - ay; for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]]) { if (p === 0) { if (q < 0) return null; continue; } const t = q / p; if (p < 0) { if (t > t1) return null; if (t > t0) t0 = t; } else { if (t < t0) return null; if (t < t1) t1 = t; } } return t1 - t0 > 1e-6 ? [t0, t1] : null; }
const pieces = { roads: [], lines: [] };
for (const z of C.zones) for (const key of ['roads', 'lines']) for (const l of z[key] || []) {
  const w = l[0], pts = []; for (let i = 1; i < l.length; i += 2) pts.push([l[i], l[i + 1]]);
  for (const [zix, r] of RECTS) { let cur = null; for (let i = 0; i < pts.length - 1; i++) { const [ax, ay] = pts[i], [bx, by] = pts[i + 1], c = clipSeg(ax, ay, bx, by, r); if (!c) { cur = null; continue; } const P0 = [ax + (bx - ax) * c[0], ay + (by - ay) * c[0]], P1 = [ax + (bx - ax) * c[1], ay + (by - ay) * c[1]]; if (!cur || c[0] > 1e-6) { cur = { z: zix, w, p: [P0] }; pieces[key].push(cur); } cur.p.push(P1); if (c[1] < 1 - 1e-6) cur = null; } }
}
let joins = 0;
// 两段 A、B：A 的尾接 B 的头（四种头尾组合都试），断口不长于 7 米、中点落在旧缝那一截里、方向顺着 A 走
function tryJoin(A, Bp) {
  for (const [a, b] of [[A, Bp], [A, Bp.slice().reverse()], [A.slice().reverse(), Bp], [A.slice().reverse(), Bp.slice().reverse()]]) {
    const e = a[a.length - 1], s0 = b[0], d = Math.hypot(s0[0] - e[0], s0[1] - e[1]);
    if (d > 70 || !inMP((e[0] + s0[0]) / 2, (e[1] + s0[1]) / 2, healed)) continue;
    const pa = a[a.length - 2], ux = e[0] - pa[0], uy = e[1] - pa[1], ul = Math.hypot(ux, uy) || 1;
    if (d > 5 && ((s0[0] - e[0]) * ux + (s0[1] - e[1]) * uy) / (d * ul) < 0.7) continue;
    return a.concat(b);
  }
  return null;
}
for (let again = true; again;) {
  again = false; const L = pieces.roads;
  for (let i = 0; i < L.length && !again; i++) for (let j = i + 1; j < L.length && !again; j++) {
    if (L[i].z !== L[j].z || L[i].w !== L[j].w) continue;
    const p = tryJoin(L[i].p, L[j].p); if (p) { L[i].p = p; L.splice(j, 1); joins++; again = true; }
  }
}
for (const key of ['roads', 'lines']) for (const q of pieces[key]) { const len = q.p.slice(1).reduce((s2, p, i) => s2 + Math.hypot(p[0] - q.p[i][0], p[1] - q.p[i][1]), 0); if (len >= 8) add(q.z, key, [q.w, ...q.p.flatMap((p) => [Math.round(p[0]), Math.round(p[1])])]); }
console.log('路', C.zones.reduce((s2, z) => s2 + (z.roads || []).length, 0), '段 →', NZ.reduce((s2, n) => s2 + (n.roads || []).length, 0), '段，旧缝处接上', joins, '处');
// 球场：碎块拼回挨着的那块（先找同类，没有就找任何一块），其余照旧一块一块，再按新地块切
const pitches = C.zones.flatMap((z) => (z.pitch || []).map((rs, i) => ({ g: G(rs), k: (z.pitchK || [])[i] || 'pitch', a: m2(rs) })));
// 旧缝补上的那几条：并进挨着的最大那块球场
const allP = pc.union(...pitches.map((p) => p.g));
for (const pg of pc.intersection(closing(allP, 40), healed)) { const br = [pg]; const host = pitches.filter((q) => pc.union(q.g, br).length === 1).sort((a, b) => b.a - a.a)[0]; if (host) host.g = pc.union(host.g, br); }
const merged = [];
for (const f of pitches.filter((p) => p.a < 300).sort((a, b) => a.a - b.a)) {
  const touch = (q) => q !== f && !q.gone && pc.union(q.g, f.g).length === 1;
  const host = pitches.filter((q) => q.k === f.k).find(touch) || pitches.find(touch);
  if (host) { host.g = pc.union(host.g, f.g); f.gone = true; merged.push(`${f.k} ${f.a} m² → ${host.k} ${host.a} m²`); continue; }
  // 没挨上（隔着一条旧缝）：8 米内最近的那块，用碎块和那块近处的顶点围一个凸包搭过去
  const fv = f.g[0][0], dv = (q) => Math.min(...q.g.flat(2).map((p) => Math.min(...fv.map((v) => Math.hypot(v[0] - p[0], v[1] - p[1])))));
  const near = pitches.filter((q) => q !== f && !q.gone).map((q) => [q, dv(q)]).sort((x, y) => x[1] - y[1])[0];
  if (near && near[1] <= 80) { const q = near[0], pts = fv.concat(q.g.flat(2).filter((p) => fv.some((v) => Math.hypot(v[0] - p[0], v[1] - p[1]) <= near[1] + 40))); q.g = pc.union(q.g, f.g, [[hull(pts)]]); f.gone = true; merged.push(`${f.k} ${f.a} m² → 隔 ${(near[1] / 10).toFixed(1)} 米搭到 ${q.k} ${q.a} m²`); }
  else merged.push(`${f.k} ${f.a} m² 附近没有球场`);
}
console.log('碎球场', merged.join('；'));
for (const p of pitches.filter((q) => !q.gone)) for (const [, [zid, g]] of Object.entries(REG)) for (const rs of back(pc.intersection(p.g, cutG(g)))) if (m2(rs) >= 2) { add(zi.get(zid), 'pitch', rs); add(zi.get(zid), 'pitchK', p.k); }
const small = NZ.flatMap((n, i) => (n.pitch || []).map((rs, j) => [C.zones[i].id, n.pitchK[j], m2(rs)])).filter((x) => x[2] < 120);
console.log('切完还不到 120 m² 的球场', small.length, small.map((x) => x.join(' ')).join('；'));
// —— 写回 ——
const inR = (x, y, r) => { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
const out = C.buildings.filter((b) => { const r = b.r[0]; let o = 0; for (let i = 0; i < r.length; i += 2) if (!tiles[b.z].some((t) => inR(r[i], r[i + 1], t.r[0]))) o++; return o > 0; }).map((b) => b.n || '无名');
console.log('有角伸出自己地块的楼', out.length, out.join('、'));
// 每块新地块原来属于哪个分区（按面积）
for (const [k, [zid, g]] of Object.entries(REG)) { const parts = C.zones.map((z) => [z.id, Math.round(z.tiles.reduce((s2, t) => s2 + pc.intersection(G(t.r), g).reduce((u, pg) => u + m2(pg.map(R)), 0), 0) / 1000)]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]); console.log('  ', k, '→', zid, '原来：', parts.map((x) => x.join(' ') + 'k').join(' / ')); }
C.zones.forEach((z, i) => {
  const keep = tiles[i].some((t) => inR(z.c[0], z.c[1], t.r[0]));
  z.tiles = tiles[i];
  for (const key of ['roads', 'green', 'water', 'pitch', 'track', 'pitchK', 'trees', 'lamps', 'lines', 'bikes', 'benches', 'course']) if (key in z || NZ[i][key]) z[key] = STRIDE[key] ? (NZ[i][key] || []).flat() : (NZ[i][key] || []);
  const big = z.tiles.reduce((a, t) => (m2(t.r) > m2(a.r) ? t : a), z.tiles[0]);
  if (!keep) z.c = cen(big.r[0]).map(Math.round);
});
for (const z of C.zones) console.log(z.id, z.name, '地块', z.tiles.length, '楼', C.buildings.filter((b) => C.zones[b.z] === z).length, '球场', (z.pitch || []).length, '树', (z.trees || []).length / 3, 'c', z.c.join(','));
if (WRITE) { fs.writeFileSync(F, JSON.stringify(C)); console.log('写好', F); }
