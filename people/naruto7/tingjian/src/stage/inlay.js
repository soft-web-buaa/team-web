// 螺钿镜（2026-11-29）：盘心标签上，校园四周那一圈漆底嵌螺钿。照唐镜的分区：外沿一道弦纹、一圈连珠，里面一圈缠枝卷草。
// 参照：国博藏唐「光正随人」十二生肖铜镜（弦纹分区、缠枝卷草内区）；正仓院螺钿紫檀五弦琵琶（夜光贝、琥珀、宝相花）。
//
// · 藤：贴着校园外缘绕一周（离地块边 26 米，最远到 636 米），一周就是一天 24 小时。藤是不动的；
//   每条录音是藤上一片贝叶，摆在它录下的钟点上——钟点跟着盘沿转（scene.js 的 dial），所以盘沿一拨、整点一换盘，叶子顺着藤滑过去。
//   叶的长短是录音的时长（6–10 秒 → 20–34 米），没有录音的钟点（夜里两点到五点、十点）只剩光藤。
// · 卷草：藤每 10° 一个外凸的弯上抽一根须，往外卷成涡，长短按那一处到弦纹还剩多少地方（西北、东南两块月牙最宽）。
// · 填满（11-30 组长：只围了一圈，要填得更充分；缠枝铺满、团花主纹、碎贝铺地三种预览里挑了缠枝铺满）：须上再分枝、空处起小须、
//   剩下的小缝补小贝珠，铺满校园到连珠之间那条带；藤外让出录音贝叶滑过的一道，快门的座四周留空。
// · 正在放的那一条：那片叶开成一朵宝相花，琥珀色（示波黄）。
// · 叶形跟季节：春海棠瓣、夏卷草叶、秋银杏（刻声封套上那一片）、冬霜花。
// 材质是 three.js 的 MeshPhysicalMaterial 薄膜干涉（iridescence，Belcour–Barla 模型）：贝片的颜色是光在珍珠层里两面反射叠出来的，
// 随看的角度变——镜头一绕、叶子一滑，粉、绿、蓝在片上流。上面再罩一层清漆（clearcoat），软箱在漆面上一道亮。夜里贝片自己微微发一点冷光。
import * as THREE from 'three';
import { FILM } from './dome.js';

const TAU = Math.PI * 2;
const RV_MAX = 636, RV_OFF = 26, RING = 670, BEADS = 663, ROOM = 656, NP = 720;
const LEAF_D = 'M50 100 L48.5 74 C28 69 5 49 3 22 C14 13 29 10 41 16 C45 18 48 21 50 25 C52 21 55 18 59 16 C71 10 86 13 97 22 C95 49 72 69 51.5 74 L50 100 Z';
const SEASON_CELL = { 春: 0, 夏: 1, 秋: 2, 冬: 3 };
// 藤外 LANE 米是录音贝叶滑过的那一道（叶长最多 34 米），填满那一层不往里铺，叶子才认得出来
const LANE = 34;
// 快门的座（stage.js stepShutter）：手机东南 155°、690 米、座半径 23.5 × 3.2；宽屏正东 90°、698 米、23.5 × 1.5。四周留空，钮才显眼
const KEEP = [[155, 690, 83], [90, 698, 41]].map(([deg, r, kr]) => [Math.sin((deg / 180) * Math.PI) * r, -Math.cos((deg / 180) * Math.PI) * r, kr]);
const WIDTH = [0.62, 0.5, 0.95, 0.95];   // 叶宽 / 叶长，按格子

/** 校园（校界 + 各区地块）在每个方位上伸到多远（米）：720 个方位，先膨胀 2°、再平滑 3°。 */
function campusProfile(campus) {
  const segs = [];
  const add = (r) => { for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; segs.push([r[i] / 10, -r[i + 1] / 10, r[j] / 10, -r[j + 1] / 10]); } };
  add(campus.campus[0]);
  for (const z of campus.zones) for (const t of z.tiles) for (const r of t.r) add(r);
  const p = new Float32Array(NP);
  for (let i = 0; i < NP; i++) {
    const a = (i / NP) * TAU, dx = Math.sin(a), dz = -Math.cos(a);
    let best = 0;
    for (const [ax, az, bx, bz] of segs) {
      const ex = bx - ax, ez = bz - az, den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = (ax * ez - az * ex) / den, u = (ax * dz - az * dx) / den;
      if (t > 0 && u >= 0 && u <= 1) best = Math.max(best, t);
    }
    p[i] = best;
  }
  const ring = (f, w) => Float32Array.from(p, (_, i) => f(Array.from({ length: 2 * w + 1 }, (_, k) => p[(i + k - w + NP) % NP])));
  const d = ring((a) => Math.max(...a), 4);
  p.set(d);
  return ring((a) => a.reduce((s, v) => s + v, 0) / a.length, 6);
}

function rnd(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export function buildInlay({ scene, campus, LABEL_R }) {
  const prof = campusProfile(campus);
  const at = (arr, psi) => { const f = (((psi / TAU) % 1) + 1) % 1 * NP, i = Math.floor(f), t = f - i; return arr[i % NP] * (1 - t) + arr[(i + 1) % NP] * t; };
  const rv = Float32Array.from(prof, (v) => Math.min(RV_MAX, v + RV_OFF));
  const WAVE = 72, AMP = 5;
  /** 藤在方位 psi 处离盘心多远（带缠枝的波）。 */
  const vineR = (psi) => at(rv, psi) + AMP * Math.sin(psi * WAVE);

  // —— 不动的那一层：藤、卷草、连珠、弦纹，画在一张 4096 的画布上（RGB 是贝面带毛雕，A 是嵌在哪）；膜厚另一张 2048 ——
  const N = 4096, k = N / 2 / LABEL_R, c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d');
  const NT = 2048, kt = NT / 2 / LABEL_R, ct = document.createElement('canvas');
  ct.width = ct.height = NT;
  const gt = ct.getContext('2d');
  gt.fillStyle = '#808080'; gt.fillRect(0, 0, NT, NT);
  const P = (psi, r) => [Math.sin(psi) * r, -Math.cos(psi) * r];
  const R = rnd(20261129);
  const PEARL = '#F4F2EC', CUT = 'rgba(52,56,70,0.85)';
  const gray = (th) => { const v = Math.round(th * 255); return `rgb(${v},${v},${v})`; };
  const both = (fn) => { g.save(); g.translate(N / 2, N / 2); g.scale(k, k); gt.save(); gt.translate(NT / 2, NT / 2); gt.scale(kt, kt); fn(); g.restore(); gt.restore(); };
  // 嵌过的地方记在一张 1.5 米一格的格子里：填满那一层往空处铺，碰到别的纹样就收住
  const CELL = 1.5, GN = Math.ceil((2 * LABEL_R) / CELL) + 1, occ = new Uint8Array(GN * GN);
  const grid = (x, y, r, set) => {
    const ci = (x + LABEL_R) / CELL, cj = (y + LABEL_R) / CELL, n = Math.ceil(r / CELL), rr = (r / CELL + 0.5) ** 2;
    for (let j = Math.floor(cj) - n; j <= Math.floor(cj) + n; j++) for (let i = Math.floor(ci) - n; i <= Math.floor(ci) + n; i++) {
      if (i < 0 || j < 0 || i >= GN || j >= GN || (i + 0.5 - ci) ** 2 + (j + 0.5 - cj) ** 2 > rr) continue;
      if (set) occ[j * GN + i] = 1; else if (occ[j * GN + i]) return false;
    }
    return true;
  };
  const mark = (x, y, r) => grid(x, y, r, true), vacant = (x, y, r) => grid(x, y, r, false);
  const kept = (x, y, pad = 0) => KEEP.some(([kx, ky, kr]) => Math.hypot(x - kx, y - ky) < kr + pad);
  /** 能铺纹样的地方：藤外让出录音贝叶那一道（LANE）以后、弦纹以内，避开快门的座 */
  const inFill = (x, y, pad = 0) => { const rr = Math.hypot(x, y); return rr < ROOM - pad && rr > vineR(Math.atan2(x, -y)) + LANE + pad && !kept(x, y, pad); };
  /** 一笔贝片：pts 一串点，w 起止宽（米），th 膜厚（0–1）。step 段并成一笔画（填满以后笔数多）。 */
  const strand = (pts, w0, w1, th, step = 1) => {
    for (let i0 = 0; i0 < pts.length - 1; i0 += step) {
      const i1 = Math.min(pts.length - 1, i0 + step), w = w0 + (w1 - w0) * (i1 / (pts.length - 1));
      for (const [ctx, col, lw] of [[g, PEARL, w], [gt, gray(th), w + 0.6]]) {
        ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(...pts[i0]); for (let i = i0 + 1; i <= i1; i++) ctx.lineTo(...pts[i]); ctx.stroke();
      }
    }
    const wm = Math.max(w0, w1) / 2 + 0.8;
    for (const [x, y] of pts) mark(x, y, wm);
  };
  const dot = (x, y, r) => {
    const th = 0.25 + 0.6 * R();
    for (const [ctx, col, rr] of [[g, PEARL, r], [gt, gray(th), r + 0.5]]) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.fill(); }
    mark(x, y, r + 1);
  };
  /** 毛雕：贝片上的细刻线（深色，0.35 米）。 */
  const engrave = (pts, w = 0.35) => { g.strokeStyle = CUT; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.stroke(); };
  const almond = (x, y, ang, L, W, th) => {
    // 小叶：杏仁形，一道中脉
    const ca = Math.cos(ang), sa = Math.sin(ang), Q = (u, v) => [x + ca * u - sa * v, y + sa * u + ca * v];
    for (const [ctx, fill] of [[g, PEARL], [gt, `rgb(${Math.round(th * 255)},${Math.round(th * 255)},${Math.round(th * 255)})`]]) {
      ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(...Q(0, 0));
      ctx.bezierCurveTo(...Q(L * 0.3, W * 0.62), ...Q(L * 0.75, W * 0.5), ...Q(L, 0));
      ctx.bezierCurveTo(...Q(L * 0.75, -W * 0.5), ...Q(L * 0.3, -W * 0.62), ...Q(0, 0)); ctx.fill();
    }
    engrave([Q(L * 0.08, 0), Q(L * 0.86, 0)], 0.3);
    mark(...Q(L * 0.3, 0), W * 0.4); mark(...Q(L * 0.62, 0), W * 0.4); mark(...Q(L * 0.88, 0), W * 0.2);
  };
  // —— 填满：缠枝铺满。只铺在 inFill 里，嵌过的地方让开 ——
  const anchors = [];
  const stemAt = (pts, i) => ({ x: pts[i][0], y: pts[i][1], h: Math.atan2(pts[i][0] - pts[i - 1][0], -(pts[i][1] - pts[i - 1][1])), fail: 0 });
  /** 从 (x, y) 朝 head 抽一根须，长 L，末梢往 dirn 那边卷（和 curl 同一条曲率）；碰到别的纹样、出了能铺的地方就停 */
  const trace = (x, y, head, L, dirn, w) => {
    const pts = [[x, y]], n = Math.max(8, Math.round(L / 1.5)), ds = L / n;
    let h = head, px = x, py = y;
    for (let i = 1; i <= n; i++) {
      h += dirn * ds * (0.004 + Math.pow(i / n, 2.2) * (16 / L));
      px += Math.sin(h) * ds; py += -Math.cos(h) * ds;
      if (!inFill(px, py, w / 2 + 0.6) || (i * ds > 7 && !vacant(px, py, w / 2 + 1.2))) break;   // 头 7 米贴着母枝，不查
      pts.push([px, py]);
    }
    return { pts, len: (pts.length - 1) * ds };
  };
  /** 一根须连叶子（叶子一左一右，地方够才长）；走不到一半长就不要 */
  const scroll = (x, y, head, L, dirn, w0, leafK) => {
    const { pts, len } = trace(x, y, head, L, dirn, w0);
    if (len < L * 0.55 || pts.length < 8) return false;
    strand(pts, w0, 0.5, 0.25 + 0.6 * R(), 4);
    (leafK > 0.9 ? [0.28, 0.5, 0.72] : [0.38, 0.66]).forEach((t, q) => {
      const i = Math.floor(t * (pts.length - 1)); if (i < 1) return;
      const [x1, y1] = pts[i], [x0, y0] = pts[i - 1], side = (q % 2 ? 1 : -1) * dirn, ang = Math.atan2(y1 - y0, x1 - x0) - side * 0.9;
      const LL = (len * 0.16 + 3) * leafK, WW = (len * 0.07 + 1.6) * leafK, X = (f) => [x1 + Math.cos(ang) * LL * f, y1 + Math.sin(ang) * LL * f];
      if (inFill(...X(0.6), WW * 0.4) && vacant(...X(0.75), WW * 0.25) && vacant(...X(0.95), 0.4)) almond(x1, y1, ang, LL, WW, 0.2 + 0.7 * R());
    });
    for (let i = 3; i < pts.length * 0.8; i += 4) anchors.push(stemAt(pts, i));
    return true;
  };
  /** 从已有的须上分枝：一轮一个长度，从长到短，每个分枝点失败三次就不再用 */
  const branch = (sizes, w0, leafK) => {
    for (const S0 of sizes) {
      for (let k = anchors.length - 1; k > 0; k--) { const j = Math.floor(R() * (k + 1)); [anchors[k], anchors[j]] = [anchors[j], anchors[k]]; }
      for (const a of anchors.slice()) {
        if (a.fail > 2) continue;
        const side = R() < 0.5 ? 1 : -1, L = S0 * (0.8 + 0.4 * R());
        if (!scroll(a.x, a.y, a.h + side * (0.55 + 0.5 * R()), L, R() < 0.6 ? -side : side, Math.min(w0, 0.9 + L / 60), leafK)) a.fail++;
      }
    }
  };
  /** 分枝够不着的空处：自己起一根小须 */
  const seeds = (L0, step, leafK) => {
    for (let psi = 0; psi < TAU; psi += step / 620) for (let r = vineR(psi) + LANE + 3; r < ROOM - 2; r += step) {
      const x = Math.sin(psi) * r, y = -Math.cos(psi) * r;
      if (vacant(x, y, step * 0.5) && inFill(x, y, 2)) scroll(x, y, psi + (R() - 0.5) * 2.4, L0 * (0.8 + 0.4 * R()), R() < 0.5 ? 1 : -1, 1.4, leafK);
    }
  };
  /** 最后剩下的小缝：一颗颗小贝珠 */
  const specks = (step) => {
    for (let psi = 0; psi < TAU; psi += step / 620) for (let r = vineR(psi) + LANE + 1; r < ROOM - 1; r += step) {
      const x = Math.sin(psi) * r, y = -Math.cos(psi) * r;
      if (vacant(x, y, 1.6) && inFill(x, y, 1.2)) dot(x, y, 0.85);
    }
  };
  const t0 = performance.now();
  both(() => {
    // 藤：每 15° 一片贝（膜厚各不同），接缝刻一道
    const seg = 15 * (TAU / 360);
    for (let s = 0; s < 24; s++) {
      const pts = [];
      for (let a = s * seg; a <= (s + 1) * seg + 1e-6; a += TAU / 2880) pts.push(P(a, vineR(a)));
      strand(pts, 3.4, 3.4, 0.2 + 0.6 * R());
      engrave(pts.filter((_, i) => i % 2 === 0), 0.3);
      const a = (s + 1) * seg, n = [Math.sin(a), -Math.cos(a)], p = P(a, vineR(a));
      engrave([[p[0] - n[0] * 2, p[1] - n[1] * 2], [p[0] + n[0] * 2, p[1] + n[1] * 2]], 0.4);
    }
    // 卷草：每个外凸的弯上抽一根须，往外卷；地方大的再分一枝反向卷
    const curl = (x, y, head, L, dirn, w0, depth) => {
      const pts = [[x, y]];
      let h = head, px = x, py = y;
      const n = Math.max(12, Math.round(L / 1.5)), ds = L / n;
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        h += dirn * ds * (0.004 + Math.pow(t, 2.2) * (16 / L));
        px += Math.sin(h) * ds; py += -Math.cos(h) * ds;
        if (Math.hypot(px, py) > ROOM) break;
        pts.push([px, py]);
      }
      strand(pts, w0, 0.5, 0.25 + 0.6 * R());
      for (let i = 3; i < pts.length * 0.8; i += 4) anchors.push(stemAt(pts, i));
      // 须上的小叶：外侧两三片
      for (const t of depth ? [0.32, 0.58] : [0.45]) {
        const i = Math.floor(t * (pts.length - 1)); if (i < 1) continue;
        const [x1, y1] = pts[i], [x0, y0] = pts[i - 1], ang = Math.atan2(y1 - y0, x1 - x0) - dirn * 0.9, LL = L * 0.16 + 3;
        almond(x1, y1, ang, LL, L * 0.07 + 1.6, 0.2 + 0.7 * R());
      }
      if (depth && L > 70) { const i = Math.floor(0.4 * (pts.length - 1)), [x1, y1] = pts[i], [x0, y0] = pts[Math.max(0, i - 1)]; curl(x1, y1, Math.atan2(x1 - x0, -(y1 - y0)) + dirn * 0.8, L * 0.5, -dirn, w0 * 0.7, 0); }
    };
    for (let j = 0; j < WAVE / 2; j++) {
      const a = ((j * 2 + 0.25) / WAVE) * TAU * 1, r0 = vineR(a), room = ROOM - r0;
      if (room < 26 || at(prof, a) > r0 - 4) continue;   // 藤压在地块底下的那几段不抽须
      const L = Math.min(170, room * 0.95), [x, y] = P(a, r0), dirn = j % 2 ? 1 : -1;
      curl(x, y, a + dirn * 0.5, L, dirn, 2.2, 1);
    }
    // 填满：须上分枝从长到短，分不到的空处起小须，再分一轮细枝、起一轮更小的须，最后的缝补贝珠
    branch([150, 110, 80, 56, 40, 28], 2.2, 1); seeds(40, 14, 1); branch([28, 20, 14], 1.6, 1); seeds(16, 7, 0.8); specks(3.2);
    // 连珠一圈、弦纹一道。西北角校界伸出弦纹（309° 伸到 692 米），连珠和弦纹在那里断开，断口各收一颗大一点的珠：镜缘让开校园，不从地块底下穿过去
    const freeAt = (psi, r) => at(prof, psi) < r - 3;
    const nb = Math.round((TAU * BEADS) / 5.2);
    for (let i = 0; i < nb; i++) {
      const [x, y] = P((i / nb) * TAU, BEADS), th = 0.3 + 0.5 * R();
      if (!freeAt((i / nb) * TAU, BEADS)) continue;
      g.fillStyle = PEARL; g.beginPath(); g.arc(x, y, 1.05, 0, TAU); g.fill();
      gt.fillStyle = `rgb(${Math.round(th * 255)},${Math.round(th * 255)},${Math.round(th * 255)})`; gt.beginPath(); gt.arc(x, y, 1.6, 0, TAU); gt.fill();
    }
    const arcRun = (a0, a1) => {
      for (const [ctx, col, w] of [[g, PEARL, 1.5], [gt, '#9a9a9a', 2.2]]) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(0, 0, RING, a0 - Math.PI / 2, a1 - Math.PI / 2); ctx.stroke(); }
    };
    const NS = 2880, ok = Array.from({ length: NS }, (_, i) => freeAt((i / NS) * TAU, RING)), s0 = ok.indexOf(false);
    if (s0 < 0) arcRun(0, TAU);
    else for (let k = 1, run = null; k <= NS; k++) {
      const i = (s0 + k) % NS;
      if (ok[i] && run == null) run = s0 + k;
      if (!ok[i] && run != null) { const a0 = (run / NS) * TAU, a1 = ((s0 + k - 1) / NS) * TAU; arcRun(a0, a1); dot(...P(a0, RING), 1.9); dot(...P(a1, RING), 1.9); run = null; }
    }
  });
  // 珍珠层的生长纹：膜厚上叠一层细条纹（沿一个斜向），片里的颜色才是一缕一缕的
  {
    const img = gt.getImageData(0, 0, NT, NT), d = img.data, nz = rnd(7);
    const ph = Float32Array.from({ length: 64 }, () => nz() * TAU);
    for (let y = 0; y < NT; y++) for (let x = 0; x < NT; x++) {
      const q = (y * NT + x) * 4, s = Math.sin((x * 0.8 + y * 0.45) * 0.09 + ph[(x >> 6) & 63] + Math.sin(y * 0.013) * 3);
      d[q] = d[q + 1] = d[q + 2] = Math.max(0, Math.min(255, d[q + 1] + s * 22));
    }
    gt.putImageData(img, 0, 0);
  }
  const ms = Math.round(performance.now() - t0);   // 画这一层花了多久（走查看，填满不能拖慢开场）
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const thick = new THREE.CanvasTexture(ct);
  // 珍珠层的颜色不光在高光里：层层文石片把各个方向来的光都干涉一遍，漫反射本身就带色、随视角变。
  // three 的 iridescence 只管镜面那一项，这里在 lights_physical_fragment 之后把漫反射也乘上同一层膜的颜色（同一个膜厚）
  const nacre = (m) => {
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', `${FILM}\nvoid main() {`).replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
  #ifdef USE_IRIDESCENCE
  { float cv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
    material.diffuseColor *= mix(vec3(0.95), 0.3 + 1.0 * film(cv, material.iridescenceThickness, 1.53), 0.45); }
  #endif`);
    };
    return m;
  };
  const pearl = (o) => nacre(new THREE.MeshPhysicalMaterial({
    color: 0xD4D8DC, roughness: 0.34, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12,
    iridescence: 1, iridescenceIOR: 1.62, iridescenceThicknessRange: [300, 560],
    emissive: new THREE.Color('#BFD6E6'), emissiveIntensity: 0, alphaTest: 0.5, ...o,
  }));
  const ringMat = pearl({ map: tex, iridescenceThicknessMap: thick, emissiveMap: tex });
  const ringMesh = new THREE.Mesh(new THREE.CircleGeometry(LABEL_R - 50, 256), ringMat);
  ringMesh.geometry.attributes.uv.array.forEach((v, i, a) => { a[i] = 0.5 + (v - 0.5) * ((LABEL_R - 50) / LABEL_R); });
  ringMesh.rotation.x = -Math.PI / 2; ringMesh.position.y = 0.46; ringMesh.receiveShadow = true;
  scene.add(ringMesh);

  // —— 叶（每条录音一片）：四季四种叶形在一张 2×2 的图上 ——
  const A = 1024, ca = document.createElement('canvas'), cta = document.createElement('canvas');
  ca.width = ca.height = A; cta.width = cta.height = A / 2;
  const ga = ca.getContext('2d'), gta = cta.getContext('2d');
  gta.fillStyle = '#000'; gta.fillRect(0, 0, A / 2, A / 2);
  const cell = (i, draw) => {
    const cx = (i % 2) * (A / 2), cy = Math.floor(i / 2) * (A / 2);
    for (const [ctx, s] of [[ga, A / 2 / 100], [gta, A / 4 / 100]]) { ctx.save(); ctx.translate((cx * s) / (A / 2 / 100), (cy * s) / (A / 2 / 100)); ctx.scale(s, s); draw(ctx, ctx === ga); ctx.restore(); }
  };
  const fillLeaf = (ctx, main, path, veins) => {
    if (main) {
      ctx.fillStyle = PEARL; ctx.fill(path);
      ctx.save(); ctx.clip(path); ctx.strokeStyle = CUT; ctx.lineWidth = 0.9; ctx.lineCap = 'round';
      for (const v of veins) { ctx.beginPath(); v.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.stroke(); }
      ctx.restore();
      ctx.strokeStyle = 'rgba(52,56,70,0.6)'; ctx.lineWidth = 1.1; ctx.stroke(path);
    } else {
      // 膜厚：叶柄处厚、叶尖薄，一道斜向的生长纹
      const gr = ctx.createLinearGradient(0, 100, 0, 0); gr.addColorStop(0, '#d0d0d0'); gr.addColorStop(1, '#303030');
      ctx.fillStyle = gr; ctx.fill(path);
    }
  };
  const fan = Array.from({ length: 15 }, (_, i) => { const a = -1.15 + (i / 14) * 2.3; return [[50, 74], [50 + Math.sin(a) * 70, 74 - Math.cos(a) * 70]]; });
  const petal = new Path2D('M50 98 C20 80 6 52 12 28 C17 12 34 6 44 14 L50 22 L56 14 C66 6 83 12 88 28 C94 52 80 80 50 98 Z');
  const acanth = new Path2D('M50 100 C46 86 30 84 22 72 C32 70 36 66 30 56 C20 52 16 44 18 34 C28 38 34 36 34 28 C30 18 38 8 50 0 C62 8 70 18 66 28 C66 36 72 38 82 34 C84 44 80 52 70 56 C64 66 68 70 78 72 C70 84 54 86 50 100 Z');
  const frost = new Path2D();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU, ux = Math.sin(a), uy = -Math.cos(a), vx = -uy, vy = ux, C0 = [50, 50];
    const Q = (u, v) => [C0[0] + ux * u + vx * v, C0[1] + uy * u + vy * v];
    frost.moveTo(...Q(0, -3)); frost.lineTo(...Q(30, -3)); frost.lineTo(...Q(36, -11)); frost.lineTo(...Q(39, -9)); frost.lineTo(...Q(35, -2));
    frost.lineTo(...Q(47, 0)); frost.lineTo(...Q(35, 2)); frost.lineTo(...Q(39, 9)); frost.lineTo(...Q(36, 11)); frost.lineTo(...Q(30, 3)); frost.lineTo(...Q(0, 3));
  }
  cell(0, (ctx, main) => fillLeaf(ctx, main, petal, [[[50, 94], [50, 30]], [[50, 70], [30, 40]], [[50, 70], [70, 40]]]));
  cell(1, (ctx, main) => fillLeaf(ctx, main, acanth, [[[50, 98], [50, 6]], [[50, 70], [26, 60]], [[50, 70], [74, 60]], [[50, 46], [24, 36]], [[50, 46], [76, 36]]]));
  cell(2, (ctx, main) => fillLeaf(ctx, main, new Path2D(LEAF_D), fan));
  cell(3, (ctx, main) => { if (main) { ga.fillStyle = PEARL; ctx.fill(frost, 'nonzero'); ctx.strokeStyle = 'rgba(52,56,70,0.6)'; ctx.lineWidth = 0.8; ctx.stroke(frost); } else { ctx.fillStyle = '#888'; ctx.fill(frost, 'nonzero'); } });
  const leafTex = new THREE.CanvasTexture(ca); leafTex.colorSpace = THREE.SRGBColorSpace; leafTex.anisotropy = 8;
  const leafThick = new THREE.CanvasTexture(cta);
  for (const t of [leafTex, leafThick]) t.repeat.set(0.5, 0.5);
  const leafMat = pearl({ map: leafTex, iridescenceThicknessMap: leafThick, emissiveMap: leafTex });
  const leafGeo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateX(-Math.PI / 2);
  const MAXL = 400;
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, MAXL);
  leaves.count = 0; leaves.receiveShadow = true; leaves.frustumCulled = false;
  scene.add(leaves);

  // —— 宝相花：正在放的那一片开出来（八瓣尖、八瓣圆、花心连珠），琥珀 ——
  const cb = document.createElement('canvas'); cb.width = cb.height = 512;
  {
    const b = cb.getContext('2d'); b.translate(256, 256);
    const ring = (n, r0, r1, w, col, rot) => {
      for (let i = 0; i < n; i++) {
        b.save(); b.rotate((i / n) * TAU + rot); b.beginPath(); b.moveTo(0, -r0);
        b.bezierCurveTo(w, -r0 - (r1 - r0) * 0.3, w * 0.8, -r1 + 18, 0, -r1); b.bezierCurveTo(-w * 0.8, -r1 + 18, -w, -r0 - (r1 - r0) * 0.3, 0, -r0);
        b.fillStyle = col; b.fill(); b.strokeStyle = 'rgba(70,40,10,0.7)'; b.lineWidth = 3; b.stroke();
        b.beginPath(); b.moveTo(0, -r0 - 8); b.lineTo(0, -r1 + 26); b.stroke();
        b.restore();
      }
    };
    ring(8, 70, 250, 70, '#F0C94A', 0);
    ring(8, 60, 175, 56, '#F7DC7A', Math.PI / 8);
    b.beginPath(); b.arc(0, 0, 70, 0, TAU); b.fillStyle = '#E2AE2C'; b.fill(); b.strokeStyle = 'rgba(70,40,10,0.7)'; b.lineWidth = 3; b.stroke();
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; b.beginPath(); b.arc(Math.sin(a) * 50, -Math.cos(a) * 50, 8, 0, TAU); b.fillStyle = '#FBE9A6'; b.fill(); }
    b.beginPath(); b.arc(0, 0, 22, 0, TAU); b.fillStyle = '#FBE9A6'; b.fill();
  }
  const bloomTex = new THREE.CanvasTexture(cb); bloomTex.colorSpace = THREE.SRGBColorSpace;
  const bloomMat = pearl({ map: bloomTex, emissiveMap: bloomTex, emissive: new THREE.Color('#E6BE3A'), iridescence: 0.45, roughness: 0.3 });
  const bloom = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), bloomMat);
  bloom.visible = false; bloom.position.y = 0.62;
  scene.add(bloom);

  let list = null, items = [], rot = null, season = null, playId = null, open = 0, spin = 0;
  /** 一条录音的钟点（0–24，取它录下时的当地时刻）。 */
  const hourOf = (e) => { const m = /T(\d\d):(\d\d)/.exec(e.at || ''); return m ? +m[1] + +m[2] / 60 : null; };
  function setEntries(l) {
    list = l;
    items = [];
    for (const e of l || []) { const h = hourOf(e); if (h != null && items.length < MAXL) items.push({ id: e.id, h, sec: e.seconds || 8, tilt: 0 }); }
    items.sort((a, b) => a.h - b.h);
    // 同一个钟点里叶子一左一右地错开（往钟走的方向斜），像缠枝的叶序
    items.forEach((it, i) => { it.tilt = (i % 2 ? 0.95 : 0.4) + 0.12 * Math.sin(i * 7.3); it.th = 0.5 + 0.5 * Math.sin(i * 12.9898); });
    leaves.count = items.length;
    const col = new THREE.Color();
    items.forEach((it, i) => leaves.setColorAt(i, col.setHSL(0.08 + 0.5 * ((it.th + 1) % 1), 0.25, 0.9)));
    if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
    rot = null;
  }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), T = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const place = (it, i, dialRot) => {
    const psi = (it.h / 24) * TAU - dialRot, r0 = vineR(psi) + 1.2, dir = psi + it.tilt;
    const room = ROOM + 8 - r0, L = Math.max(12, Math.min(20 + ((it.sec - 6) / 4) * 14, room * 0.95)), w = L * WIDTH[SEASON_CELL[season] ?? 2];
    T.set(Math.sin(psi) * r0, 0.47 + (i % 5) * 0.012, -Math.cos(psi) * r0);
    Q.setFromAxisAngle(Y, -dir);
    S.set(w, 1, L);
    M.compose(T, Q, S);
    leaves.setMatrixAt(i, M);
    it.mid = [T.x + Math.sin(dir) * L * 0.5, T.z - Math.cos(dir) * L * 0.5];
  };
  /** 每帧：dialRot 是盘沿此刻转到的角度（G.dial.rotation.y），night 0–1，pid 正在放的那一条（没有就 null）。 */
  function update({ dialRot, night, pid, seasonName, dt, entries }) {
    if (entries !== list) setEntries(entries);
    if (seasonName !== season) {
      season = seasonName; rot = null;
      const i = SEASON_CELL[season] ?? 2, off = [(i % 2) * 0.5, 0.5 - Math.floor(i / 2) * 0.5];
      for (const t of [leafTex, leafThick]) t.offset.set(...off);
    }
    if (rot === null || Math.abs(dialRot - rot) > 1e-5) { rot = dialRot; items.forEach((it, i) => place(it, i, dialRot)); leaves.instanceMatrix.needsUpdate = true; }
    ringMat.emissiveIntensity = leafMat.emissiveIntensity = 0.09 * night;
    const it = pid ? items.find((x) => x.id === pid) : null;
    if (pid !== playId) { playId = pid; if (it) open = 0; }
    open = it ? Math.min(1, open + dt / 0.9) : Math.max(0, open - dt / 0.5);
    bloom.visible = open > 0.01 && !!(it || bloom.userData.mid);
    if (it) bloom.userData.mid = it.mid;
    if (bloom.visible) {
      const e = 1 - Math.pow(1 - open, 3), s = 52 * (e + 0.12 * Math.sin(open * Math.PI));   // 开到头略撑一下再收
      spin += dt * 0.12;
      bloom.scale.set(s, 1, s);
      bloom.rotation.y = spin;
      bloom.position.set(bloom.userData.mid[0], 0.62, bloom.userData.mid[1]);
      bloomMat.emissiveIntensity = 0.25 + 1.1 * night;
    }
  }
  return { update, ring: ringMesh, leaves, bloom, get count() { return items.length; }, ms };
}
