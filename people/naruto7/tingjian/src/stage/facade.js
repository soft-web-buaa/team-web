// 人眼高度的立面（走进去时才显示，俯看还是原来那层画出来的窗）：卡纸做的真凹凸。
// 窗洞退进墙里、窗框和中梃、窗台挑出来、勒脚一圈；主北、主南是五十年代那种「壁柱 + 竖向窗带」，壁柱凸出来、窗间墙是深蓝灰。
// 尺寸从对好机位的照片投到墙上的正射图里量（.e2e/tmp/walkin/rectify.py：主楼东立面 17、18 号，主北西端 104 号），
// 颜色从同一批正射图聚类取。参数在 public/data/walkin.json 的 skins 里，一栋一组。
// 皮贴在原来的墙外：外皮离墙 0.45 米，玻璃在外皮里 0.27 米（主楼东立面那张线稿在墙外 0.12 米，玻璃得在它前面）
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { segFrame, bridgeBands } from '../kesheng/web/plan3d/model.js';

const D_OUT = 0.45, D_GLASS = 0.18;
// 走进去的玻璃映天空（组长 12-09：「整个效果比较平」，照片上的反差大半在玻璃上）：按视线的反射方向取天色，朝上是天、朝下是地面和对面的楼，
// 斜着看反得多（菲涅耳）；每块玻璃明暗差一点（有的映天、有的透出屋里暗）。强度跟着走进去的程度（stage 每帧 skinSky），俯看、夜里不反。值是各种玻璃反多少
const SKY_GLASS = { cglass: 1, dglass: 0.75, cspan: 0.6 };
const SKY_U = { uRefl: { value: 0 }, uTop: { value: new THREE.Color('#4C9BEF') }, uHor: { value: new THREE.Color('#BFE0F8') }, uGnd: { value: new THREE.Color('#77746E') } };
export function skinSky(k) { SKY_U.uRefl.value = k; }
const paneVar = (n) => { const v = new Float32Array(n); for (let i = 0; i < n; i += 6) { const h = Math.sin((i / 6 + 1) * 12.9898) * 43758.5453; v.fill(h - Math.floor(h), i, i + 6); } return v; };   // 一块玻璃六个顶点一个值
function skyGlass(m, s) {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, SKY_U, { uS: { value: s } });
    sh.vertexShader = 'attribute float aVar;\nvarying float vVar;\nvarying vec3 vWP, vWN;\n' + sh.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n  vVar = aVar; vWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = 'uniform float uRefl, uS;\nuniform vec3 uTop, uHor, uGnd;\nvarying float vVar;\nvarying vec3 vWP, vWN;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', [
      'vec3 gV = normalize(cameraPosition - vWP), gN = normalize(vWN), gR = reflect(-gV, gN);',
      'vec3 gE = gR.y > 0.0 ? mix(uHor, uTop, smoothstep(0.0, 0.65, gR.y)) : mix(uHor * 0.7, uGnd, smoothstep(0.0, 0.2, -gR.y));',
      'float gK = clamp(uRefl * uS * (0.22 + 0.78 * pow(1.0 - clamp(dot(gN, gV), 0.0, 1.0), 3.0)) * (0.5 + 1.0 * vVar), 0.0, 0.9);',
      'outgoingLight = mix(outgoingLight * mix(1.0, 0.78 + 0.42 * vVar, uRefl), gE, gK);',
      '#include <opaque_fragment>'].join('\n'));
  };
  m.customProgramCacheKey = () => 'sky-glass';
}

export function buildSkins(buildings, skins, colors) {
  const C = { stone: '#DCCDB9', glass: '#3F5687', frame: '#EEE9E1', spandrel: '#56606F', base: '#A39C93', sill: '#E6DDD0',
    tile: '#55585C', tileMain: '#7E7A73', tileRed: '#8E4F42', cglass: '#41629A', cspan: '#2E4268', cframe: '#C3C7CC', cstone: '#CFC8BC', ccoff: '#A8A197', lawn: '#728E52', pave: '#B4B2AC', dglass: '#2F4C7A', wstone: '#E9E7E2', wframe: '#F4F4F2', rafter: '#C79A48', soffit: '#3E3A36', frieze: '#E6DCCB', orn: '#D2C6B2', band: '#7A746B', dentil: '#D8CFB8', ...colors };
  C.creveal = '#' + new THREE.Color((colors && colors.cstone) || C.cstone).multiplyScalar(0.7).getHexString();   // 窗洞侧壁和窗头：背阴里比墙面暗一档，照片上的窗靠这道暗边读出是凹进去的
  const acc = Object.fromEntries(Object.keys(C).map((k) => [k, { p: [], n: [] }]));
  const group = new THREE.Group();
  for (const b of buildings) {
    const p = skins[b.n];
    if (!p) continue;
    const r = b.r[0], P = [];
    for (let i = 0; i < r.length; i += 2) P.push([r[i] / 10, r[i + 1] / 10]);
    // 主楼的门廊在最东那条朝东的边上（scene.js 的 zhulouFront 同一个判法）：那条边门廊顶以下不贴皮
    let portico = -1;
    if (p.porticoTop) {
      let best = -1e9;
      P.forEach(([ax, ay], i) => { const [bx, by] = P[(i + 1) % P.length], L = Math.hypot(bx - ax, by - ay); if (L >= 8 && (by - ay) / L >= 0.9 && (ax + bx) / 2 > best) { best = (ax + bx) / 2; portico = i; } });
    }
    const walls = b.seg ? segWalls(P, b.seg, p) : P.map((a, i) => ({ a, q: P[(i + 1) % P.length], i }));
    walls.forEach(({ a, q, i, top, floors, long, seam, fit }) => {
      const L = Math.hypot(q[0] - a[0], q[1] - a[1]);
      if (L < 0.3) return;
      const w = wallFrame(a, q, L), pp = top ? { ...p, top, floors, ...(fit ? { fit } : {}) } : p;
      const skip = seam ?? (i === portico ? p.porticoTop : (b.zb || 0)), end = !long && seam == null && !!p.endMax && L < p.endMax;
      if (end && p.only === 'long') return;                    // H 座两头埋在 G、A 座里，不贴
      if (L < 2.6) plainWall(acc, w, pp, skip);
      else if (p.type === 'xzl') xzl(acc, w, pp, skip, end);
      else if (p.type === 'strips') strips(acc, w, pp, skip);
      else if (p.type === 'curtain') curtain(acc, w, pp, skip);
      else punched(acc, w, pp, skip);
      if (p.eave && L >= 1.2) eave(acc, w, pp, b.h);
    });
    // 楼顶连廊走进去也贴石皮（场景里那道是俯看的卡纸色），四面各比卡纸那道大 4 厘米
    if (b.seg && b.br) { const F = segFrame(P, b.seg); for (const br of b.br) for (const { q, z0, z1 } of bridgeBands(F, br)) prism(acc.cstone, q, z0, z1, 0.04); }
    if (b.zb) soffit(acc, P, b.zb, p.coffer ?? 3.6);
    if (p.rail) rail(acc, P, b.h, p.rail);
    if (p.deck) {   // 平台顶整片先铺一层石板色（俯看是漆面盘的颜色；走进去按 720yun 平台帧的花岗石；轮廓不是四边形也行，按多边形剖三角），再摆草池、天窗、石板缝
      const v = (k) => new THREE.Vector3(P[k][0], b.h + 0.01, -P[k][1]);
      for (const [i0, i1, i2] of THREE.ShapeUtils.triangulateShape(P.map(([x, y]) => new THREE.Vector2(x, y)), [])) quad(acc.pave, v(i0), v(i1), v(i2), v(i2), UP);
      deck(acc, b.h, p.deck);
    }
    if (p.atrium) atrium(acc, P, b.h, p.atrium);
  }
  for (const [k, L] of Object.entries(acc)) {
    if (!L.p.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(L.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(L.n, 3));
    const sky = SKY_GLASS[k];
    if (sky) g.setAttribute('aVar', new THREE.Float32BufferAttribute(paneVar(L.p.length / 3), 1));
    const mat = new THREE.MeshStandardMaterial({ color: C[k], roughness: k === 'glass' ? 0.5 : 0.92, metalness: 0 });
    if (sky) skyGlass(mat, sky);
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    m.name = 'skin-' + k;
    group.add(m);
  }
  return group;
}

// 一块竖直的四棱柱：q 是平面四角（米），z0–z1，四面往外各放 e（角点按相邻两条边的外法线一起推）；侧面法线朝外、顶朝上、底朝下
function prism(list, q, z0, z1, e = 0) {
  const c = q.reduce((t, [x, y]) => [t[0] + x / 4, t[1] + y / 4], [0, 0]);
  const nrm = q.map((a, k) => {
    const b2 = q[(k + 1) % 4], L = Math.hypot(b2[0] - a[0], b2[1] - a[1]) || 1, n = [(b2[1] - a[1]) / L, -(b2[0] - a[0]) / L];
    return n[0] * ((a[0] + b2[0]) / 2 - c[0]) + n[1] * ((a[1] + b2[1]) / 2 - c[1]) < 0 ? [-n[0], -n[1]] : n;
  });
  const p = q.map(([x, y], k) => [x + (nrm[(k + 3) % 4][0] + nrm[k][0]) * e, y + (nrm[(k + 3) % 4][1] + nrm[k][1]) * e]);
  const v = (k, z) => new THREE.Vector3(p[k][0], z, -p[k][1]);
  for (let k = 0; k < 4; k++) quad(list, v(k, z0 - e), v((k + 1) % 4, z0 - e), v((k + 1) % 4, z1 + e), v(k, z1 + e), new THREE.Vector3(nrm[k][0], 0, -nrm[k][1]));
  quad(list, v(0, z1 + e), v(1, z1 + e), v(2, z1 + e), v(3, z1 + e), UP);
  quad(list, v(0, z0 - e), v(1, z0 - e), v(2, z0 - e), v(3, z0 - e), DOWN);
}

// 分段的楼（b.seg，见 model.js 的 segFrame）按段切墙：长边和对边一段一截、各截按那段的高和层数（长墙的贴法，不当山墙）；两头山墙按那一头那段的高；
// 高低两段交界处，高的那段在矮段屋面以上露出一面墙（seam = 矮段的高，从那儿往上贴）
function segWalls(P, seg, p) {
  const F = segFrame(P, seg), hb = p.base ?? 0.8, fh = (p.top - hb) / p.floors, fl = (h) => Math.max(1, Math.round((h - hb) / fh)), out = [];
  // 同高的相邻几段并成一截（run）：a 边一截一面墙、窗按整截排；b 边有凹口（ins）的那截按段切，每段按排得下几扇就几扇、成组居中（fit，D 座中庭两侧）
  const runs = [];
  F.seg.forEach((g) => { const r = runs[runs.length - 1]; if (r && r.h === g[2]) r.segs.push(g); else runs.push({ h: g[2], segs: [g] }); });
  runs.forEach(({ h, segs }, k) => {
    const s0 = segs[0][0], s1 = segs[segs.length - 1][1], nx = runs[k + 1];
    out.push({ a: F.a(s0), q: F.a(s1), top: h, floors: fl(h), long: true });
    if (!segs.some((g) => g[3])) out.push({ a: F.b(s1), q: F.b(s0), top: h, floors: fl(h), long: true });
    else for (const [g0, g1, , ins, zt] of segs) out.push({ a: F.b(g1), q: F.b(g0), top: h, floors: fl(h), long: true, fit: true, ...(ins ? { seam: zt } : {}) });   // 凹口那段只贴凹口顶以上，凹口里交给 atrium
    if (!k) out.push({ a: F.b(s0), q: F.a(s0), top: h, floors: fl(h) });
    if (!nx) out.push({ a: F.a(s1), q: F.b(s1), top: h, floors: fl(h) });
    else {   // 高低两截交界：高的那截在矮截屋面以上露出一面墙
      const hi = Math.max(h, nx.h);
      out.push({ ...(h > nx.h ? { a: F.a(s1), q: F.b(s1) } : { a: F.b(s1), q: F.a(s1) }), top: hi, floors: fl(hi), seam: Math.min(h, nx.h) });
    }
  });
  return out;
}


// 一面墙的局部坐标：s 沿墙（0 在 a，L 在 b），z 朝上，d 朝外（外环逆时针，外法线在右手边）。换到 three：x = 东，y = 上，z = -北
function wallFrame(a, q, L) {
  const ex = (q[0] - a[0]) / L, ey = (q[1] - a[1]) / L, nx = ey, ny = -ex;
  const at = (s, z, d) => new THREE.Vector3(a[0] + ex * s + nx * d, z, -(a[1] + ey * s + ny * d));
  return { L, at, e: new THREE.Vector3(ex, 0, -ey), n: new THREE.Vector3(nx, 0, -ny) };
}
const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
// 一块四边形：法线朝 want 那一侧（顶点顺序自己翻），直接写进这种材料的顶点数组
const _n = new THREE.Vector3(), _a = new THREE.Vector3();
function quad(list, p0, p1, p2, p3, want) {
  _n.subVectors(p1, p0).cross(_a.subVectors(p2, p0));
  const flip = _n.dot(want) < 0, pts = flip ? [p0, p2, p1, p0, p3, p2] : [p0, p1, p2, p0, p2, p3];
  if (flip) _n.negate();
  _n.normalize();
  for (const v of pts) { list.p.push(v.x, v.y, v.z); list.n.push(_n.x, _n.y, _n.z); }
}
// 正面（d 处、朝外）一块矩形
const face = (list, w, s0, s1, z0, z1, d) => { if (s1 - s0 > 0.005 && z1 - z0 > 0.005) quad(list, w.at(s0, z0, d), w.at(s1, z0, d), w.at(s1, z1, d), w.at(s0, z1, d), w.n); };
// 盒子（背面贴墙不画）：正面、顶、底、两头
function box(list, w, s0, s1, z0, z1, d0, d1) {
  face(list, w, s0, s1, z0, z1, d1);
  quad(list, w.at(s0, z1, d0), w.at(s1, z1, d0), w.at(s1, z1, d1), w.at(s0, z1, d1), UP);
  quad(list, w.at(s0, z0, d0), w.at(s1, z0, d0), w.at(s1, z0, d1), w.at(s0, z0, d1), DOWN);
  quad(list, w.at(s0, z0, d0), w.at(s0, z1, d0), w.at(s0, z1, d1), w.at(s0, z0, d1), w.e.clone().negate());
  quad(list, w.at(s1, z0, d0), w.at(s1, z1, d0), w.at(s1, z1, d1), w.at(s1, z0, d1), w.e);
}
// 一扇退进去的窗：四面窗洞侧壁、玻璃、窗框一圈、中梃和亮子横档、窗台
function opening(acc, w, s0, s1, z0, z1, dFace, dGlass, sill = true) {
  const st = acc.reveal || acc.stone;   // reveal：侧壁和窗头另给暗一档的（新主楼），窗台照旧
  quad(st, w.at(s0, z0, dGlass), w.at(s0, z0, dFace), w.at(s0, z1, dFace), w.at(s0, z1, dGlass), w.e);
  quad(st, w.at(s1, z0, dGlass), w.at(s1, z0, dFace), w.at(s1, z1, dFace), w.at(s1, z1, dGlass), w.e.clone().negate());
  quad(st, w.at(s0, z1, dGlass), w.at(s1, z1, dGlass), w.at(s1, z1, dFace), w.at(s0, z1, dFace), DOWN);
  quad(acc.stone, w.at(s0, z0, dGlass), w.at(s1, z0, dGlass), w.at(s1, z0, dFace), w.at(s0, z0, dFace), UP);
  if (acc.louver) {                                        // 百叶窗洞：里面一片深色，前面四道横百叶
    face(acc.soffit, w, s0, s1, z0, z1, dGlass);
    for (let k = 1; k <= 4; k++) { const z = z0 + ((z1 - z0) * k) / 5; face(acc.stone, w, s0, s1, z - 0.05, z + 0.05, dGlass + 0.12); }
    return;
  }
  face(acc.glass, w, s0, s1, z0, z1, dGlass);
  if (acc.lite) { face(acc.frame, w, (s0 + s1) / 2 - 0.04, (s0 + s1) / 2 + 0.04, z0, z1, dGlass + 0.03); return; }   // 石格框里的玻璃：只一根中梃，不挑窗台
  const f = acc.frame, t = 0.08, df = dGlass + 0.025, sm = (s0 + s1) / 2, zt = z0 + (z1 - z0) * 0.7;
  face(f, w, s0, s1, z0, z0 + t, df); face(f, w, s0, s1, z1 - t, z1, df);
  face(f, w, s0, s0 + t, z0, z1, df); face(f, w, s1 - t, s1, z0, z1, df);
  face(f, w, sm - 0.035, sm + 0.035, z0, z1, df + 0.005); face(f, w, s0, s1, zt - 0.03, zt + 0.03, df + 0.005);
  if (sill) box(acc.sill, w, s0 - 0.08, s1 + 0.08, z0 - 0.12, z0, dFace - 0.05, dFace + 0.07);
}
function plainWall(acc, w, p, skip) {
  const z0 = Math.max(skip, 0);
  box(acc.stone, w, -D_OUT, w.L + D_OUT, Math.max(z0, p.base ?? 1.2), p.top, 0, D_OUT);
  if (!skip) box(acc.base, w, -D_OUT, w.L + D_OUT, 0, p.base ?? 1.2, 0, D_OUT + 0.1);
}
// 平墙上开方窗（主楼、主M）：每层一排，开间均分、两头留出墙垛
function punched(acc, w, p, skip) {
  const hb = p.base ?? 1.2, n = p.floors, fh = (p.top - hb) / n, L = w.L, edge = p.edge ?? 1.1;
  // p.fit：排得下几扇就几扇（两头至少留 fitEdge），整组居中；不给就按整开间数、两头至少留 edge
  const m = p.fit ? Math.max(0, Math.floor((L - 2 * (p.fitEdge ?? 0.5) - p.ww) / p.bay) + 1) : Math.max(0, Math.floor((L - 2 * edge) / p.bay));
  const off = p.fit ? (L - ((m - 1) * p.bay + p.ww)) / 2 + p.ww / 2 - p.bay / 2 : (L - m * p.bay) / 2;
  const st = acc.stone, s0 = -D_OUT, s1 = L + D_OUT;
  if (!skip) box(acc.base, w, s0, s1, 0, hb, 0, D_OUT + 0.1);
  let zPrev = skip ? skip : hb;
  // p.rows：自己排的每一排窗 [这排底, 窗台高, 窗高, 这排高, 当中楼板高 | 0]（新主楼一格石框管两层）；不给就一层一排
  const rows = p.rows || Array.from({ length: n }, (_, k) => [hb + k * fh, p.sill, p.wh, fh, 0]);
  for (const [zf, sill, wh, rh, zm] of rows) {
    const zs = zf + sill, ze = Math.min(zf + rh - 0.3, zs + wh, p.top - (p.par ?? 0.3));   // par：顶上的石压顶
    if (zs < zPrev + 0.05) continue;                       // 门廊顶以下的那几层不画
    face(st, w, s0, s1, zPrev, zs, D_OUT);                 // 窗下墙（含上一层窗顶到这一层窗台）
    let sPrev = s0;
    for (let j = 0; j < m; j++) {
      const c = off + p.bay * (j + 0.5), a = c - p.ww / 2, b2 = c + p.ww / 2;
      face(st, w, sPrev, a, zs, ze, D_OUT);
      opening(acc, w, a, b2, zs, ze, D_OUT, p.dGlass ?? D_GLASS);
      if (zm) face(acc.frame, w, a, b2, zm - 0.12, zm + 0.12, (p.dGlass ?? D_GLASS) + 0.03);   // 两层高的窗当中那道横梃（夹层楼板）
      sPrev = b2;
    }
    face(st, w, sPrev, s1, zs, ze, D_OUT);
    zPrev = ze;
  }
  face(st, w, s0, s1, zPrev, p.top, D_OUT);
  quad(st, w.at(s0, p.top, 0), w.at(s1, p.top, 0), w.at(s1, p.top, D_OUT), w.at(s0, p.top, D_OUT), UP);
  const zb = skip || hb;
  quad(st, w.at(s0, zb, 0), w.at(s0, p.top, 0), w.at(s0, p.top, D_OUT), w.at(s0, zb, D_OUT), w.e.clone().negate());
  quad(st, w.at(s1, zb, 0), w.at(s1, p.top, 0), w.at(s1, p.top, D_OUT), w.at(s1, zb, D_OUT), w.e);
}
// 壁柱 + 竖向窗带（主北、主南）：壁柱凸到 0.5 米，窗带的窗间墙退在 0.22 米、深蓝灰，窗再退 0.1 米；顶上一道石带，两头是宽墙垛
function strips(acc, w, p, skip) {
  const hb = p.base ?? 1.2, n = p.floors, L = w.L, wp = p.wp ?? 1.1, wc = p.corner ?? 1.8, dP = 0.5, dS = 0.22, band = p.band ?? 0.9;
  const zTop = p.top - band, fh = (zTop - hb) / n;
  const m = Math.max(0, Math.round((L - 2 * wc) / p.bay)), bay = m ? (L - 2 * wc) / m : 0;
  const st = acc.stone, s0 = -dP, s1 = L + dP;
  if (!m) { plainWall(acc, w, p, skip); return; }
  if (!skip) box(acc.base, w, s0, s1, 0, hb, 0, dP + 0.08);
  box(st, w, s0, s1, zTop, p.top, 0, dP);                                   // 顶上石带
  box(st, w, s0, wc, hb, zTop, 0, dP); box(st, w, L - wc, s1, hb, zTop, 0, dP);   // 两头墙垛
  for (let j = 0; j < m; j++) {
    const a = wc + bay * j, b2 = a + bay;
    if (j > 0) box(st, w, a - wp / 2, a + wp / 2, hb, zTop, 0, dP);         // 壁柱
    const sa = a + (j > 0 ? wp / 2 : 0), sb = b2 - (j < m - 1 ? wp / 2 : 0);
    const ws = Math.min(p.ww ?? 2.0, sb - sa - 0.3), c = (sa + sb) / 2, wa = c - ws / 2, wb = c + ws / 2;
    let zPrev = Math.max(hb, skip);
    for (let k = 0; k < n; k++) {
      const zf = hb + k * fh, zs = zf + (p.sill ?? 0.8), ze = Math.min(zf + fh - 0.25, zs + (p.wh ?? 1.6));
      if (zs < zPrev + 0.05) continue;
      face(acc.spandrel, w, sa, sb, zPrev, zs, dS);
      face(acc.spandrel, w, sa, wa, zs, ze, dS); face(acc.spandrel, w, wb, sb, zs, ze, dS);
      opening(acc, w, wa, wb, zs, ze, dS, dS - 0.1, false);
      if (k > 0) face(acc.sill, w, wa, wb, zs - 0.62, zs - 0.08, dS + 0.015);   // 窗下一块米白石板（照片 104：上面几层每扇窗下都有）
      zPrev = ze;
    }
    face(acc.spandrel, w, sa, sb, zPrev, zTop, dS);
  }
}

// 檐口（五十年代「民族形式」那几栋，照片 104、125、17 的檐口特写）：从下往上——
// 檐下石带（挑出 0.6 米，米白，带一道线脚；主北、主南在壁柱顶上各有一块小方石，主楼是暗色带上两排错开的浅色椽头 / 方块，观察表里的「两层方块错位叠涩」）、
// 一排椽子（金黄，0.32 米一根，从石带底下挑到檐口外 0.06 米，仰看是一道道金黄夹深色）、檐口立面、深灰瓦檐（挑出 1.25 米，顶上一道往里抬起的瓦坡）。
// 原来那圈灰檐（scene.js 的 rim，挑 1.0 米）整个包在这层里面，所以挑檐比它深、上下都比它宽
function eave(acc, w, p, H) {
  const e = p.eave, L = w.L, O = e.out ?? 1.25, dF = 0.6, ext = O + 0.05, s0 = -ext, s1 = L + ext;
  const z0 = p.top, zs = H - 0.98, zb = H - 0.6, zt = H + 0.1, light = e.style === 'light', red = e.style === 'red';
  box(acc[light ? 'band' : 'frieze'], w, -dF, L + dF, z0, zs, 0, dF);
  box(acc.sill, w, -dF - 0.1, L + dF + 0.1, z0 - 0.12, z0, 0, dF + 0.1);
  if (light) {
    for (let x = 0.4; x < L - 0.2; x += 0.75) box(acc.dentil, w, x - 0.25, x + 0.25, zs - 0.3, zs - 0.04, dF, dF + 0.12);
    for (let x = 0.775; x < L - 0.2; x += 0.75) box(acc.dentil, w, x - 0.17, x + 0.17, z0 + 0.06, z0 + 0.3, dF, dF + 0.08);
  } else if (e.orn) {
    const wc = p.corner ?? 1.8, m = Math.max(0, Math.round((L - 2 * wc) / p.bay)), bay = m ? (L - 2 * wc) / m : 0;
    for (let j = 1; j < m; j++) { const x = wc + bay * j; box(acc.orn, w, x - 0.2, x + 0.2, z0 + 0.25, z0 + 0.6, dF, dF + 0.05); }
  }
  box(acc.soffit, w, s0, s1, zs, zb, dF, O);
  for (let x = s0 + 0.16; x < s1 - 0.06; x += 0.32) {
    box(acc[light ? 'dentil' : 'rafter'], w, x - 0.065, x + 0.065, zs - 0.13, zs, dF, O + 0.06);
    face(acc[light ? 'dentil' : 'rafter'], w, x - 0.065, x + 0.065, zs + 0.06, zs + 0.22, O + 0.005);
  }
  const T = acc[light ? 'tileMain' : red ? 'tileRed' : 'tile'];
  box(T, w, s0, s1, zb, zt, 0, O);
  quad(T, w.at(s0, zt, O), w.at(s1, zt, O), w.at(s1, zt + 0.42, 0.15), w.at(s0, zt + 0.42, 0.15), UP);   // 瓦坡
  tri(T, w.at(s0, zt, O), w.at(s0, zt, 0.15), w.at(s0, zt + 0.42, 0.15), w.e.clone().negate());
  tri(T, w.at(s1, zt, O), w.at(s1, zt, 0.15), w.at(s1, zt + 0.42, 0.15), w.e);
  face(T, w, s0, s1, zt, zt + 0.08, O + 0.02);   // 檐口一道压边
}
function tri(list, p0, p1, p2, want) {
  _n.subVectors(p1, p0).cross(_a.subVectors(p2, p0));
  const flip = _n.dot(want) < 0, pts = flip ? [p0, p2, p1] : [p0, p1, p2];
  if (flip) _n.negate();
  _n.normalize();
  for (const v of pts) { list.p.push(v.x, v.y, v.z); list.n.push(_n.x, _n.y, _n.z); }
}

// 玻璃幕墙（新主楼 A–G 座，720yun 参考帧「新主楼」「楼顶 A/B/C」：蓝玻璃、银灰竖梃横梃、两头和顶上是米灰石框）：
// 两头石框凸 0.45 米，中间一整片玻璃退在 0.2 米，每层楼板那儿一道深色窗间玻璃，竖梃 1.5 米一根、横梃在楼层线，都凸出玻璃 0.1 米
function curtain(acc, w, p, skip) {
  const hb = p.base ?? 0.8, n = p.floors, L = w.L, wc = Math.min(p.corner ?? 2.6, L / 4), dP = 0.45, dG = 0.2, band = 1.2;
  if (L < 2 * wc + 2) { box(acc.cstone, w, -dP, L + dP, Math.max(skip, 0), p.top, 0, dP); return; }
  const zTop = p.top - band, fh = (zTop - hb) / n, st = acc[p.white ? 'wstone' : 'cstone'], fr = acc[p.white ? 'wframe' : 'cframe'], s0 = -dP, s1 = L + dP, a = wc, b2 = L - wc, z0 = Math.max(hb, skip);
  if (!skip) box(acc.base, w, s0, s1, 0, hb, 0, dP + 0.05);
  box(st, w, s0, s1, zTop, p.top, 0, dP);
  box(st, w, s0, a, z0, zTop, 0, dP); box(st, w, b2, s1, z0, zTop, 0, dP);
  face(acc.cglass, w, a, b2, z0, zTop, dG);
  quad(st, w.at(a, zTop, dG), w.at(b2, zTop, dG), w.at(b2, zTop, dP), w.at(a, zTop, dP), DOWN);
  for (let k = 0; k <= n; k++) {
    const z = hb + k * fh;
    if (z < z0 - 0.01) continue;
    if (k < n) face(acc.cspan, w, a, b2, z, Math.min(z + 0.9, zTop), dG + 0.01);
    box(fr, w, a, b2, z - 0.06, z + 0.06, dG, dG + 0.1);
  }
  const m = Math.max(1, Math.round((b2 - a) / (p.mull ?? 1.5)));
  for (let j = 1; j < m; j++) { const x = a + ((b2 - a) * j) / m; box(fr, w, x - (p.white ? 0.12 : 0.05), x + (p.white ? 0.12 : 0.05), z0, zTop, dG, dG + (p.white ? 0.35 : 0.1)); }
}

// 新主楼（A–H 座）：长边是石格框嵌蓝玻璃，每层每开间一格，格里一整块蓝玻璃、一根中梃（720yun「新主楼」）；
// 山墙（短于 endMax 的边）是石墙开一列列百叶窗洞，靠一头一道通高的玻璃竖缝（「大台阶1」「大台阶3」）。
// 长墙 12-08 按 720yun「新主楼」帧放大量：一格石框管两层，开间 4.2 米、窗 3.2 米宽；单层那排窗台 0.9、窗高 2.9。12-09 按同一帧投到 D 座北墙上再量（组长：窗之间的墙太宽）：
// 上下两格之间的石带一共 1.4 米（原来窗台、窗头各让 1.4，叠起来 2.8），所以 sill2、head2 各 0.7；顶上一道 3.4 米的石压顶（par），最上一排窗到那儿为止
// dGlass：玻璃退进石框多深（离卡纸墙 0.1 米，比外皮深 0.35；12-09 组长嫌平，原来同主楼退 0.27）
export const XZL = { type: 'xzl', dGlass: 0.1, base: 0.8, bay: 4.2, ww: 3.2, wh: 2.9, sill: 0.9, sill2: 0.7, head2: 0.7, par: 3.4, edge: 1.6, endMax: 42, lbay: 1.8, lww: 0.8, lwh: 1.7, lsill: 0.9, ledge: 3.6 };
function xzl(acc, w, p, skip, end) {
  const A = { ...acc, stone: acc.cstone, reveal: acc.creveal, glass: acc.cglass, frame: acc.cframe, sill: acc.cstone, lite: true };
  if (!end) {
    const hb = p.base ?? 0.8, fh = (p.top - hb) / p.floors, rows = [[hb, p.sill, p.wh, fh, 0]];
    for (let z = hb + fh; z < p.top - 0.5;) {
      const two = p.top - z > 1.5 * fh;
      rows.push(two ? [z, p.sill2, 2 * fh - p.sill2 - p.head2, 2 * fh, z + fh] : [z, p.sill, p.wh, p.top - z, 0]);
      z += two ? 2 * fh : fh;
    }
    punched(A, w, { ...p, rows }, skip);
    if (skip > 3) quad(acc.cstone, w.at(-D_OUT, skip, 0), w.at(w.L + D_OUT, skip, 0), w.at(w.L + D_OUT, skip, D_OUT), w.at(-D_OUT, skip, D_OUT), DOWN);   // 悬空那段的底边
    return;
  }
  punched({ ...A, lite: false, louver: true }, w, { ...p, bay: p.lbay, ww: p.lww, wh: p.lwh, sill: p.lsill, edge: p.ledge }, skip);
  const hb = p.base ?? 0.8, fh = (p.top - hb) / p.floors, s0 = 1.0, s1 = 2.4, z0 = Math.max(skip, hb), z1 = p.top - 1.2, d = D_OUT + 0.04;
  if (w.L < 8 || z1 - z0 < 3) return;
  face(acc.cglass, w, s0, s1, z0, z1, d);
  for (const s of [s0, s1]) box(acc.cframe, w, s - 0.06, s + 0.06, z0, z1, D_OUT, d + 0.06);
  for (let k = 0; k <= p.floors; k++) { const z = hb + k * fh; if (z > z0 && z < z1) box(acc.cframe, w, s0, s1, z - 0.06, z + 0.06, D_OUT, d + 0.06); }
}
// 悬空楼体的底（H 座连桥下面）：一整片石板顶，下面一格格藻井梁（「大台阶1」仰拍：约 3.6 米一格、梁高近 1 米）。沿最长的那条边排
const beam = (list, w, s0, s1, z0, z1, d0, d1) => { box(list, w, s0, s1, z0, z1, d0, d1); quad(list, w.at(s0, z0, d0), w.at(s1, z0, d0), w.at(s1, z1, d0), w.at(s0, z1, d0), w.n.clone().negate()); };
function soffit(acc, P, zb, g) {
  if (P.length === 4) { const v = P.map(([x, y]) => new THREE.Vector3(x, zb - 0.05, -y)); quad(acc.ccoff, v[0], v[1], v[2], v[3], DOWN); }
  let k = 0, L = 0;
  P.forEach((a, i) => { const q = P[(i + 1) % P.length], l = Math.hypot(q[0] - a[0], q[1] - a[1]); if (l > L) { L = l; k = i; } });
  const a = P[k], q = P[(k + 1) % P.length], w = wallFrame(a, q, L), nx = (q[1] - a[1]) / L, ny = -(q[0] - a[0]) / L;
  const dep = Math.min(...P.filter((_, i) => i !== k && i !== (k + 1) % P.length).map(([x, y]) => -((x - a[0]) * nx + (y - a[1]) * ny)));
  const z0 = zb - 0.95, z1 = zb - 0.05, hw = 0.25;
  for (let d = g; d < dep - g / 2; d += g) beam(acc.cstone, w, 0, L, z0, z1, -d - hw, -d + hw);
  for (let s = g; s < L - g / 2; s += g) beam(acc.cstone, w, s - hw, s + hw, z0, z1, -dep, 0);
}

// 平台栏杆（新主楼会议中心顶上的二层平台）：顶面外沿一圈石栏板，gaps 里的几段（大台阶上来的口子，[西, 南, 东, 北] 一个框）不砌
function rail(acc, P, H, r) {
  const t = r.t ?? 0.3, h = r.h ?? 1.05, gaps = r.gaps || [];
  const open = (x, y) => gaps.some(([x0, y0, x1, y1]) => x > x0 && x < x1 && y > y0 && y < y1);
  P.forEach((a, i) => {
    const q = P[(i + 1) % P.length], L = Math.hypot(q[0] - a[0], q[1] - a[1]);
    if (L < 0.5) return;
    const w = wallFrame(a, q, L), n = Math.max(1, Math.round(L / 0.5));
    let run = null;
    for (let k = 0; k <= n; k++) {
      const sm = (L * (k + 0.5)) / n, gap = k === n || open(a[0] + ((q[0] - a[0]) * sm) / L, a[1] + ((q[1] - a[1]) * sm) / L);
      if (!gap && run === null) run = (L * k) / n;
      if (gap && run !== null) { beam(acc.cstone, w, run, (L * k) / n, H, H + h, -t, 0); run = null; }
    }
  });
}
// 平台顶（新主楼会议中心顶上的二层平台）：q 是顶面往里让过的四角（西北、西南、东南、东北），下面的框都是四角之间按比例的 [s0, t0, s1, t1]
//（s 从西往东、t 从北往南，0–1）。cells 是草池：h 米高的石沿、顶上草（h 不到 0.1 就只铺一片草）；sky 是草池上的采光天窗（1 米高的玻璃盒子）；
// seam 是铺地石板缝的间距（米）。12-08 按卫星图拉正平台描：西半边两列五行方格草池，东半边一大块种植区、三个天窗，其余是石板
function deck(acc, H, d) {
  const [nw, sw, se, ne] = d.q, h = d.h ?? 0.05;
  const at = (s, t, z = 0) => new THREE.Vector3((1 - s) * (1 - t) * nw[0] + s * (1 - t) * ne[0] + (1 - s) * t * sw[0] + s * t * se[0], H + z,
    -((1 - s) * (1 - t) * nw[1] + s * (1 - t) * ne[1] + (1 - s) * t * sw[1] + s * t * se[1]));
  const pad = (side, top, [s0, t0, s1, t1], z0, z1) => {           // 一块方台：四面侧壁（法线朝外）+ 顶
    const c = at((s0 + s1) / 2, (t0 + t1) / 2), k = [[s0, t0], [s1, t0], [s1, t1], [s0, t1]];
    k.forEach(([sa, ta], i) => {
      const [sb, tb] = k[(i + 1) % 4], o = new THREE.Vector3().addVectors(at(sa, ta), at(sb, tb)).multiplyScalar(0.5).sub(c).setY(0);
      quad(side, at(sa, ta, z0), at(sb, tb, z0), at(sb, tb, z1), at(sa, ta, z1), o);
    });
    quad(top, at(s0, t0, z1), at(s1, t0, z1), at(s1, t1, z1), at(s0, t1, z1), UP);
  };
  if (d.seam) {
    const Ls = Math.hypot(ne[0] - nw[0], ne[1] - nw[1]), Lt = Math.hypot(sw[0] - nw[0], sw[1] - nw[1]), ws = 0.03 / Ls, wt = 0.03 / Lt;
    for (let s = d.seam / Ls; s < 1; s += d.seam / Ls) quad(acc.ccoff, at(s - ws, 0, 0.02), at(s + ws, 0, 0.02), at(s + ws, 1, 0.02), at(s - ws, 1, 0.02), UP);
    for (let t = d.seam / Lt; t < 1; t += d.seam / Lt) quad(acc.ccoff, at(0, t - wt, 0.02), at(1, t - wt, 0.02), at(1, t + wt, 0.02), at(0, t + wt, 0.02), UP);
  }
  for (const c of d.cells) {
    if (h >= 0.1) pad(acc.cstone, acc.lawn, c, 0, h);
    else quad(acc.lawn, at(c[0], c[1], h), at(c[2], c[1], h), at(c[2], c[3], h), at(c[0], c[3], h), UP);
  }
  for (const c of d.sky || []) pad(acc.cglass, acc.cglass, c, h, h + 1.0);
}
// 中庭（新主楼 D 座朝内院那面正中，720yun「新主楼」「二层平台5」）：两根石墩凸出墙面 out 米；墩之间楼身凹进去 depth 米、凹到 zb 米高（campus-xy 里这段 seg 的 ins、zt），
// 顶上两层照旧满进深、悬在凹口上：前脸是石梁开一道带窗（ribbon = [底, 顶]），底下是藻井（coffer 米一格）。凹口里是退台玻璃 tiers = [[底, 顶, d], …]，
// d 是离墙面的米（负 = 往里），越往上退得越深，每段顶上一道石檐；凹口两侧也是玻璃。玻璃上的竖梃、每层横梃是 fin 米深的鳍（照片上的「立体结构」，景深靠它读出来），
// 一层再分三格细横档。入口雨棚 canopy = [宽, 底, 挑到 d]。face 是朝外法线的方向（[0, 1] = 朝北），x0–x1 是两根墩外沿的东西两头，y 是那面墙的北坐标。
// 12-08 按「新主楼」帧反解的机位量：凹口顶 43.2（石梁下沿）、藻井后沿在墙面里约 10.5 米、两道石檐约在 28.8 和 14.4、雨棚约 7.6；三段玻璃各退多少按「二层平台5」估。
// 12-09 中庭挪到塔正中（照片上两侧各两扇窗、对称，挪了 0.9 米）
function atrium(acc, P, H, r) {
  let best = null;
  P.forEach((a, i) => {
    const q = P[(i + 1) % P.length], L = Math.hypot(q[0] - a[0], q[1] - a[1]), sc = ((q[1] - a[1]) / L) * r.face[0] - ((q[0] - a[0]) / L) * r.face[1];
    if (L > 10 && (!best || sc > best.sc)) best = { a, q, L, sc };
  });
  const { a, q, L } = best, w = wallFrame(a, q, L), ex = (q[0] - a[0]) / L, ey = (q[1] - a[1]) / L;
  const sOf = (x) => (x - a[0]) * ex + (r.y - a[1]) * ey, P2 = (s, d) => [a[0] + ex * s + ey * d, a[1] + ey * s - ex * d];
  const [s0, s1] = [sOf(r.x0), sOf(r.x1)].sort((m, k) => m - k);
  const pw = r.pier ?? 3.2, out = r.out ?? 3.5, zb = r.zb ?? H - 9.6, dep = r.depth ?? 10.5, cf = r.coffer ?? 3.6, fl = r.floor ?? 4.8, fin = r.fin ?? 0.9, sA = s0 + pw, sB = s1 - pw;
  // 一片玻璃 + 竖梃鳍 + 每层横梃鳍 + 细横档；deep：凹口深处（两侧、最上一段，压在藻井的影子里）用深一档的玻璃，照片上靠这个明暗读出进深
  const lattice = (wf, u0, u1, z0, z1, d, deep) => {
    face(deep ? acc.dglass : acc.cglass, wf, u0, u1, z0, z1, d);
    const m = Math.max(1, Math.round((u1 - u0) / (r.mull ?? 1.5)));
    for (let k = 1; k < m; k++) { const s = u0 + ((u1 - u0) * k) / m; box(acc.cframe, wf, s - 0.07, s + 0.07, z0, z1, d, d + fin); }
    for (let z = z0 + fl; z < z1 - 0.5; z += fl) box(acc.cframe, wf, u0, u1, z - 0.12, z + 0.12, d, d + fin);
    for (let z = z0 + fl / 3; z < z1 - 0.3; z += fl / 3) box(acc.cframe, wf, u0, u1, z - 0.04, z + 0.04, d, d + 0.1);
  };
  box(acc.cstone, w, s0, sA, 0, H, 0, out);                                   // 两根石墩
  box(acc.cstone, w, sB, s1, 0, H, 0, out);
  box(acc.cstone, w, sA, sB, zb, H, 0, out);                                  // 悬在凹口上的石梁（顶上两层的前脸）
  if (r.ribbon) {
    const [z0, z1] = r.ribbon, m = Math.max(1, Math.round((sB - sA) / 1.5));
    face(acc.cglass, w, sA, sB, z0, z1, out + 0.02);
    for (let k = 1; k < m; k++) { const s = sA + ((sB - sA) * k) / m; box(acc.cframe, w, s - 0.06, s + 0.06, z0, z1, out, out + 0.12); }
  }
  box(acc.ccoff, w, sA, sB, zb - 0.02, zb, -dep, out);                        // 藻井：顶板 + 两个方向的梁（12-09 收成 0.6 米深、顶板色）
  for (let s = sA + cf; s < sB - cf / 2; s += cf) beam(acc.ccoff, w, s - 0.15, s + 0.15, zb - 0.6, zb, -dep, out);   // 照片上藻井是一片暗的顶，梁不显：0.6 米深、和顶板同色
  for (let d = -dep + cf; d < out - cf / 2; d += cf) beam(acc.ccoff, w, sA, sB, zb - 0.6, zb, d - 0.15, d + 0.15);
  const T = r.tiers || [[0, zb, -dep + 0.1]];
  T.forEach(([z0, z1, d], i) => {
    lattice(w, sA, sB, z0, z1, d, i === T.length - 1);
    // 凹口两侧：从墙面到这段玻璃，两面朝凹口里（sA 那面朝 +s，sB 那面朝 −s），各让 5 厘米免得和卡纸楼身打架
    lattice(wallFrame(P2(sA + 0.05, 0), P2(sA + 0.05, d), -d), 0, -d, z0, z1, 0, true);
    lattice(wallFrame(P2(sB - 0.05, d), P2(sB - 0.05, 0), -d), 0, -d, z0, z1, 0, true);
    const up = T[i + 1];
    if (up) box(acc.cstone, w, sA, sB, z1 - 0.6, z1, up[2], d + 0.4);         // 这段顶上的石檐（上一段退进去露出的那条平台）
  });
  if (r.canopy) { const [cw, cz, cd] = r.canopy, sc = (sA + sB) / 2; box(acc.cstone, w, sc - cw / 2, sc + cw / 2, cz, cz + 0.6, T[0][2], cd); }
}

// 没登记的楼按校园数据给一套立面参数：五十年代主楼那批是壁柱窗带 + 金黄椽子；一至四号楼那批是方窗 + 暗红出檐；
// 新主楼是玻璃幕墙；住宅小窗；其余方窗。体育馆、游泳馆、看台和南路三栋（scene.js 里另雕了立面）不贴
const NO_SKIN = /体育馆|游泳馆|看台|器材室|博物馆|音乐厅|逸夫楼/;
export function autoSkin(b) {
  const n = b.n || '';
  if (NO_SKIN.test(n) || !b.h) return null;
  const L = Math.max(1, b.L || Math.round(b.h / 3.4));
  if (b.era === 'main') return { type: 'strips', floors: L, bay: 3.4, wp: 1.1, ww: 2.0, wh: 1.6, sill: 0.8, top: b.h - 1.65, base: 1.2, corner: 1.8, band: 0.9, eave: { style: 'gold', orn: true } };
  if (b.era) return { type: 'punched', floors: L, bay: 3.3, ww: 1.4, wh: 1.7, sill: 0.8, top: b.h - 1.65, base: 1.0, eave: { style: 'red' } };
  if (n.startsWith('新主楼') && n !== '新主楼会议中心') return { ...XZL, floors: L, top: b.h, ...(b.zb ? { only: 'long' } : {}) };
  if (n === '新主楼会议中心') return { type: 'punched', floors: 1, bay: 4.2, ww: 3.0, wh: Math.min(3.4, b.h - 1.8), sill: 0.6, top: b.h - 0.6, base: 0.5 };
  if (b.f === 4) return { type: 'punched', floors: L, bay: 3.0, ww: 1.2, wh: 1.4, sill: 0.9, top: b.h - 0.44, base: 0.6 };
  if (b.f === 2) return null;
  return { type: 'punched', floors: L, bay: 3.6, ww: 1.5, wh: 1.6, sill: 0.85, top: b.h - 0.44, base: 0.6 };
}

// 人眼高度的地面：区块里的路（宽度 + 两端）、绿地、楼四周 1.2 米散水，画成卡纸；gd.plazas 是另描的广场（铺 1 米方格石板），gd.stripes 是地上的石带
export function drawGround(campus, gd) {
  const R = 0.25, W = Math.round((gd.x1 - gd.x0) / R), H = Math.round((gd.y1 - gd.y0) / R);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), P = (x, y) => [(x - gd.x0) / R, (gd.y1 - y) / R];
  const near = (r) => { for (let i = 0; i < r.length; i += 2) { const x = r[i] / 10, y = r[i + 1] / 10; if (x > gd.x0 - 40 && x < gd.x1 + 40 && y > gd.y0 - 40 && y < gd.y1 + 40) return true; } return false; };
  const path = (r) => { g.beginPath(); for (let i = 0; i < r.length; i += 2) { const [u, v] = P(r[i] / 10, r[i + 1] / 10); if (i) g.lineTo(u, v); else g.moveTo(u, v); } g.closePath(); };
  // 几种地面的颜色：gd.colors 按地点改（主楼 12-09 按实拍取的真实色），不给就是这套卡纸色。bare 是没画别的地方的底，apron 是楼脚一圈散水，
  // plaza / plazaLine 是铺地和石板缝，walk 是草上的步道，road 是宽路（≥ 3 米）、lane 是窄路、roadEdge 是路两边的牙子
  const K = { bare: 'rgb(176,166,132)', grass: 'rgb(112,140,80)', plaza: 'rgb(214,208,197)', plazaLine: 'rgb(194,188,177)', walk: 'rgb(214,208,197)', apron: 'rgb(200,196,186)',
    road: 'rgb(128,126,121)', lane: 'rgb(214,208,197)', roadEdge: 'rgb(196,192,182)', ...(gd.colors || {}) };
  g.fillStyle = K.bare; g.fillRect(0, 0, W, H);
  g.fillStyle = K.grass;
  for (const z of campus.zones) for (const gr of z.green || []) if (gr[0] && near(gr[0])) { path(gr[0]); g.fill(); }
  // gd.plazas、gd.lawns 每项是一个框 [西, 南, 东, 北]，或顺着楼边的四边形 [[x, y], …]（西北、西南、东南、东北）；石板方格顺着第一条边
  const area = (a) => (Array.isArray(a[0]) ? a : [[a[0], a[3]], [a[0], a[1]], [a[2], a[1]], [a[2], a[3]]]).map(([x, y]) => P(x, y));
  const poly = (q) => { g.beginPath(); q.forEach(([u, v], i) => (i ? g.lineTo(u, v) : g.moveTo(u, v))); g.closePath(); };
  for (const a of gd.plazas || []) {
    const q = area(a), [u0, v0] = q[0], D = Math.ceil(Math.max(...q.map(([u, v]) => Math.hypot(u - u0, v - v0))) / 4) * 4;
    g.save(); poly(q); g.clip(); g.fillStyle = K.plaza; g.fill();
    g.translate(u0, v0); g.rotate(Math.atan2(q[1][1] - v0, q[1][0] - u0) - Math.PI / 2);
    g.strokeStyle = K.plazaLine; g.lineWidth = 1; g.beginPath();
    for (let k = -D; k <= D; k += 4) { g.moveTo(k + 0.5, -D); g.lineTo(k + 0.5, D); g.moveTo(-D, k + 0.5); g.lineTo(D, k + 0.5); }
    g.stroke(); g.restore();
  }
  // gd.lawns：铺地上另围出来的草坪（画在铺地之后）；gd.walks：草上的步道（[x0, y0, x1, y1, 宽]）
  g.fillStyle = K.grass;
  for (const a of gd.lawns || []) { poly(area(a)); g.fill(); }
  g.strokeStyle = K.walk;
  for (const [ax, ay, bx, by, w] of gd.walks || []) { const [u0, v0] = P(ax, ay), [u1, v1] = P(bx, by); g.lineWidth = w / R; g.beginPath(); g.moveTo(u0, v0); g.lineTo(u1, v1); g.stroke(); }
  g.fillStyle = g.strokeStyle = K.apron; g.lineWidth = 2.4 / R; g.lineJoin = 'round';
  for (const b of campus.buildings) if (b.r && b.r[0] && !b.zb && near(b.r[0])) { path(b.r[0]); g.fill(); g.stroke(); }
  g.lineCap = 'round';
  const roads = campus.zones.flatMap((z) => (z.roads || []).filter((r) => r.length === 5 && near(r.slice(1))));
  for (const pass of [0, 1]) for (const [w, ax, ay, bx, by] of roads) {
    const [u0, v0] = P(ax / 10, ay / 10), [u1, v1] = P(bx / 10, by / 10);
    g.strokeStyle = pass ? (w >= 30 ? K.road : K.lane) : K.roadEdge;
    g.lineWidth = (w / 10 + (pass ? 0 : 0.6)) / R;
    g.beginPath(); g.moveTo(u0, v0); g.lineTo(u1, v1); g.stroke();
  }
  for (const [a, b, c2, d, col] of gd.stripes || []) { const [u0, v0] = P(a, d), [u1, v1] = P(c2, b); g.fillStyle = col; g.fillRect(u0, v0, u1 - u0, v1 - v0); }
  return c;
}

// 冬天没叶子的树：树冠位置上换一把枝杈（局部坐标和树冠球同一套：球心在原点、半径 1，树干顶在 y = -0.55）
export function twigGeometry() {
  const parts = [], up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
  const limb = (from, dir, len, r0, r1) => {
    const g = new THREE.CylinderGeometry(r1, r0, len, 4, 1, true);
    q.setFromUnitVectors(up, dir.clone().normalize());
    g.applyQuaternion(q);
    const mid = from.clone().addScaledVector(dir.clone().normalize(), len / 2);
    g.translate(mid.x, mid.y, mid.z);
    parts.push(g);
  };
  const base = new THREE.Vector3(0, -0.55, 0);
  limb(base, new THREE.Vector3(0, 1, 0), 1.25, 0.07, 0.025);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 7; i++) {
    const az = (i / 7) * Math.PI * 2 + rnd() * 0.5, el = 0.6 + rnd() * 0.5, len = 0.75 + rnd() * 0.25;
    const from = base.clone().add(new THREE.Vector3(0, 0.12 + rnd() * 0.35, 0));
    const dir = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    limb(from, dir, len, 0.05, 0.02);
    for (const t of [0.55, 0.82]) {
      const p = from.clone().addScaledVector(dir, len * t), sa = az + (rnd() - 0.5) * 1.4, se = el + 0.25 + rnd() * 0.3;
      limb(p, new THREE.Vector3(Math.cos(sa) * Math.cos(se), Math.sin(se), Math.sin(sa) * Math.cos(se)), 0.32 + rnd() * 0.12, 0.022, 0.008);
    }
  }
  return mergeGeometries(parts);
}
