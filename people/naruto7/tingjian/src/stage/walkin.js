// 走进去（2026-12-08）：地点里可以落到人眼高度、第一人称走一走（组长：像 hibuaa 那样能走，但是我们的风格）。
// 进去的路：地点页上方的「走进主楼」，或者点楼边的金色取景框（直接落到那张照片拍的地方、显出照片）。
// 走：拖动转头（画面跟着手走，像街景）；桌面 WASD / 方向键走、Shift 快走、滚轮前后挪；点地面走过去；楼的轮廓挡人。
// 走到拍摄点附近，取景框立起来，点它转到照片的机位、显出实拍（摆法 c：正中原样，四周同一张放大虚化，组长 12-08 定）；
// 照片显出来的时候，场景换成照片拍的那一季。Esc：照片里是收起照片接着走，走的时候是回到模型。
// 人眼高度时全校的楼按真实高度（平时竖向放大 EX 倍）。机位表 public/data/walkin.json，由 .e2e/tmp/walkin/fit99.py 按天际线对到模型上
import * as THREE from 'three';
import { seasonOfDay, crownPick } from '../kesheng/web/plan3d/model.js';
import { buildSkins, twigGeometry, autoSkin, drawGround } from './facade.js';

const FW = 4.2, FH = 5.6, FY = 0.6;          // 取景框宽高、离地（米）
const EYE = 1.6, AHEAD = 10, HOP_R = 70;     // 眼高；走的时候镜头目标点放在视线前方 10 米；70 米内的照片算「附近」
const SPEED = 5.0, RUN = 2.4, TURN = 110;    // 走 5 米/秒（组长 12-08：3.2 偏慢），Shift 再快 2.4 倍；方向键左右每秒转 110 度
const BODY = 0.45, AREA = 170, NEAR_FRAME = 34, LOOK = 0.2;   // 人的半径、能走的范围（离起点）、多近立取景框、拖动一像素转几度
const rad = (d) => (d * Math.PI) / 180, deg = (r) => (r * 180) / Math.PI;
const wrap = (a) => ((a % 360) + 360) % 360;
const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
// 照片怎么摆：a 原样放在正中、四周是虚掉的模型；b 铺满整屏（裁掉多出来的）；c 正中原样、四周用同一张放大虚化填满（默认）
const LAYS = ['a', 'b', 'c'];
const CSS = `
.walkin { position: fixed; inset: 0; z-index: 80; pointer-events: none; }
.walkin.is-on { pointer-events: auto; touch-action: none; cursor: grab; }
.walkin.is-on.is-drag { cursor: grabbing; }
.walkin-photo { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.walkin-photo img { position: absolute; left: 50%; top: 50%; opacity: 0; filter: blur(12px);
  transform: translate(-50%, -50%) rotate(var(--roll, 0deg)) scale(1.03); transition: opacity .9s ease, filter 1.1s ease; }
.walkin-photo img.walkin-bg { left: -60px; top: -60px; width: calc(100% + 120px); height: calc(100% + 120px); object-fit: cover; transform: none; filter: blur(28px) brightness(.8) saturate(1.1); }
.walkin.is-dev .walkin-photo img.walkin-main { opacity: 1; filter: none; }
.walkin.is-dev.lay-c .walkin-photo img.walkin-bg { opacity: 1; }
.walkin-cap { position: absolute; left: 24px; top: 20px; color: #F2F4F3; font-size: 15px; letter-spacing: .04em; pointer-events: none;
  text-shadow: 0 1px 4px rgba(0, 0, 0, .6); opacity: 0; transition: opacity .5s ease .3s; }
.walkin-cap small { display: block; margin-top: 3px; font-size: 12px; opacity: .85; }
.walkin.is-on .walkin-cap { opacity: 1; }
.walkin-hint { position: absolute; left: 50%; top: 22px; transform: translateX(-50%); color: #F2F4F3; font-size: 13px; letter-spacing: .04em; pointer-events: none;
  background: rgba(36, 48, 74, .55); padding: 6px 14px; border-radius: 999px; opacity: 0; transition: opacity .6s ease; white-space: nowrap; }
.walkin-hint.is-show { opacity: 1; }
.walkin-bar { position: absolute; left: 50%; bottom: 26px; transform: translateX(-50%); display: flex; gap: 10px; flex-wrap: wrap;
  justify-content: center; width: max-content; max-width: calc(100vw - 24px); opacity: 0; transition: opacity .5s ease .2s; }
.walkin.is-on .walkin-bar { opacity: 1; }
.walkin-bar button, .walkin-chip { font: inherit; font-size: 14px; color: #24304A; background: rgba(242, 244, 243, .92); border: 1px solid rgba(36, 48, 74, .16);
  border-radius: 999px; padding: 8px 15px; min-height: 40px; cursor: pointer; box-shadow: 0 2px 10px rgba(0, 0, 0, .18); }
.walkin-bar button.is-back { background: #24304A; color: #F2F4F3; border-color: #24304A; }
.walkin-chip { position: fixed; z-index: 70; top: 74px; transform: translateX(-50%); display: none; align-items: center; gap: 8px; background: #24304A; color: #F2F4F3; border-color: #24304A; }
.walkin-chip i { width: 8px; height: 8px; border-radius: 50%; background: var(--wk-gold, #E6BE3A); box-shadow: 0 0 0 3px rgba(230, 190, 58, .25); }
.walkin-chip.is-show { display: inline-flex; }
.walkin-hide { opacity: 0 !important; pointer-events: none !important; transition: opacity .4s ease !important; }
canvas.walkin-blur { filter: blur(7px) brightness(.9); }
@media (max-width: 760px) { .walkin-cap { left: 14px; top: 12px; font-size: 14px; } .walkin-hint { top: 58px; } .walkin-bar { bottom: 18px; gap: 6px; } .walkin-bar button { font-size: 13px; padding: 7px 11px; } .walkin-chip { top: 64px; } }
`;
const MOVES = [['tl', '↶ 向左转'], ['left', '← 往左走'], ['ahead', '↑ 往前走'], ['back', '↓ 往回走'], ['right', '往右走 →'], ['tr', '向右转 ↷']];
const HOPKEY = { ArrowLeft: 'left', ArrowUp: 'ahead', ArrowRight: 'right', ArrowDown: 'back', q: 'tl', Q: 'tl', e: 'tr', E: 'tr' };
const WALKKEY = { w: 'f', W: 'f', ArrowUp: 'f', s: 'b', S: 'b', ArrowDown: 'b', a: 'l', A: 'l', d: 'r', D: 'r', ArrowLeft: 'tl', ArrowRight: 'tr', Shift: 'run' };

export function createWalkin(ctx) {
  const { G, S, canvas, play, heroPose, controls, limits, EX, LIFT, markResize, gold, curSeason, dirty } = ctx;
  // mode：off 没进去 / down 正在落下去 / walk 走 / tween 走向一张照片的机位 / photo 照片显出来了 / up 正在升回去 / rail 走镜头轨道
  const st = { mode: 'off', down: null, pid: null, i: -1, places: {}, marks: new Map(), fov0: 28, minD0: 18, fovA: null, seq: 0, hidden: [], inset: null,
    p: { x: 0, y: 0, yaw: 0, pitch: 0, e: EYE }, fov: 60, keys: {}, auto: null, tw: null, walls: null, home: null, drag: null, treeAt: null, decks: [], ramps: [], also: [] };
  let lay = (() => { try { const q = new URLSearchParams(location.search).get('wlay'); return LAYS.includes(q) ? q : 'c'; } catch { return 'c'; } })();
  const v = new THREE.Vector3(), ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const isOn = () => st.mode !== 'off' && st.mode !== 'up';
  // 没在 walkin.json 里登记的地点：按校园数据自动给一套（名字、立面参数、起点、能走的范围、地面），没有实拍照片
  const autoPl = new Map();
  const ringOf = (b) => { const r = b.r[0], P = []; for (let i = 0; i < r.length; i += 2) P.push([r[i] / 10, r[i + 1] / 10]); return P; };
  const bldOf = (pid) => {
    const pl = G.campus.places.find((q) => q.id === pid), zi = pl ? G.campus.zones.findIndex((z) => z.id === pl.z) : -1;
    return pl ? (pl.bs || [pl.b]).map((n) => G.campus.buildings.find((q) => q.n === n && (zi < 0 || q.z === zi))).filter(Boolean) : [];
  };
  function placeOf(pid) {
    if (st.places[pid]) {
      const q = st.places[pid];
      if (!q.skins) {   // 没给全套立面的按校园数据自动给；skinsMore 里另给的几项（平台栏杆、D 座中庭门框）并进去
        q.skins = autoSkins(pid);
        for (const [n, v] of Object.entries(q.skinsMore || {})) q.skins[n] = { ...(q.skins[n] || {}), ...v };
      }
      return q;
    }
    if (autoPl.has(pid)) return autoPl.get(pid);
    const pl = G.campus.places.find((q) => q.id === pid);
    if (!pl || !G.heroObj.get(pid)) return null;
    const p = { name: pl.name, by: '按校园数据自动生成 · 还没有实拍照片', shots: [], skins: autoSkins(pid), auto: true };
    autoPl.set(pid, p);
    return p;
  }
  function autoSkins(pid) { const out = {}; for (const b of bldOf(pid)) { const k = autoSkin(b); if (k) out[b.n] = k; } return out; }
  // 自动起点：沿地点镜头的方位（地点页那个镜头从哪边看楼，就从哪边走进去），走出楼群外框再退开一段，面朝楼群中心、微微仰头
  function autoStart(pid) {
    const bs = bldOf(pid), polys = bs.map(ringOf);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, top = 0;
    for (const P of polys) for (const [x, y] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    for (const b of bs) top = Math.max(top, b.h || 0);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, az = heroPose(pid).az, dx = Math.sin(az), dy = -Math.cos(az);
    const tx = dx > 1e-6 ? (x1 - cx) / dx : dx < -1e-6 ? (x0 - cx) / dx : 1e9, ty = dy > 1e-6 ? (y1 - cy) / dy : dy < -1e-6 ? (y0 - cy) / dy : 1e9;
    const t = Math.min(tx, ty), d = Math.min(70, Math.max(20, top * 0.9 + 10)), all = G.campus.buildings.filter((b) => b.r && b.r[0] && !(b.zb > 2.5)).map(ringOf);
    const trees = G.forest.flatMap((f) => f.xz.map(([tx, tz], i) => (f.mtx[i] === ZERO ? null : [tx, -tz]))).filter(Boolean);
    let best = null;
    for (const k of [1, 0.75, 1.35]) for (const lat of [0, -10, 10, -20, 20]) {
      let x = cx + dx * (t + d * k) - dy * lat, y = cy + dy * (t + d * k) + dx * lat;
      for (let q = 0; q < 40 && all.some((P) => inPoly(x, y, P)); q++) { x -= dx * 2; y -= dy * 2; }   // 落在别的楼里就往楼这边挪
      const tc = Math.atan2(cx - x, cy - y), dist = Math.hypot(cx - x, cy - y);
      let blk = 0;
      for (const [tx, ty] of trees) {
        const ex = tx - x, ey = ty - y, dd = Math.hypot(ex, ey);
        if (dd < 1 || dd > dist) continue;
        const a = Math.atan2(Math.sin(Math.atan2(ex, ey) - tc), Math.cos(Math.atan2(ex, ey) - tc));
        if (Math.abs(a) < 0.45) blk += 10 / Math.max(3, dd);
      }
      const score = blk + Math.abs(lat) * 0.05 + Math.abs(k - 1) * 2;
      if (!best || score < best.score) best = { x, y, score };
    }
    const x = best.x, y = best.y;
    const far = Math.max(...[[x0, y0], [x0, y1], [x1, y0], [x1, y1]].map(([a, b]) => Math.hypot(a - x, b - y)));
    const p = placeOf(pid);
    p.area = Math.min(320, Math.max(120, far + 30));
    p.ground = p.ground || { x0: Math.min(x0, x) - 60, x1: Math.max(x1, x) + 60, y0: Math.min(y0, y) - 60, y1: Math.max(y1, y) + 60 };
    return { x, y, yaw: wrap(deg(Math.atan2(cx - x, cy - y))), pitch: Math.max(0, Math.min(16, deg(Math.atan2(top * 0.4 - EYE, Math.max(8, Math.hypot(cx - x, cy - y) - Math.max(x1 - x0, y1 - y0) / 2))))) };
  }
  const areaOf = (pid = st.pid) => { const p = placeOf(pid); return (p && p.area) || AREA; };

  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const root = document.createElement('div'); root.className = 'walkin lay-' + lay;
  root.innerHTML = '<div class="walkin-photo"><img class="walkin-bg" alt=""><img class="walkin-main" alt=""></div><div class="walkin-cap"></div><div class="walkin-hint"></div><div class="walkin-bar"></div>';
  document.body.appendChild(root);
  const chip = document.createElement('button'); chip.className = 'walkin-chip'; chip.type = 'button'; chip.style.setProperty('--wk-gold', gold);
  document.body.appendChild(chip);
  chip.addEventListener('click', () => { if (S.mode === 'place' && placeOf(S.place)) enterWalk(S.place); });
  const img = root.querySelector('.walkin-main'), bg = root.querySelector('.walkin-bg'), cap = root.querySelector('.walkin-cap'), hint = root.querySelector('.walkin-hint'), bar = root.querySelector('.walkin-bar');

  fetch('./data/walkin.json').then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) { st.places = d.places || {}; build(); } }).catch(() => {});

  function build() {
    // 主楼门廊按真实米数做的（照片上门廊顶 10.4 米），楼竖向缩回真实高度时它不跟着缩
    for (const h of G.heroObj.values()) h.pivot.traverse((o) => { if (o.userData.walkTrue) lifted.push([o, h]); });
    const ink = new THREE.MeshBasicMaterial({ color: gold, toneMapped: false });
    const glass = new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
    const dot = new THREE.MeshBasicMaterial({ color: gold, transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false });
    for (const [pid, p] of Object.entries(st.places)) {
      const h = G.heroObj.get(pid);
      if (!h) continue;
      const list = p.shots.map((s, i) => {
        const g = new THREE.Group(), t = 0.24, cy = FY + FH / 2;
        const bar = (w, hh, x, y) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, t), ink); m.position.set(x, y, 0); return m; };
        g.add(bar(FW + t, t, 0, cy + FH / 2), bar(FW + t, t, 0, cy - FH / 2), bar(t, FH, -FW / 2, cy), bar(t, FH, FW / 2, cy));
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(FW, FH), glass);
        pane.position.y = cy;
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.4, 32), dot);
        ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06;
        g.add(pane, ring);
        g.position.set(s.x - h.base.x, 0, -s.y - h.base.z);
        g.rotation.y = -rad(s.yaw);   // 框面朝拍照的人
        g.visible = false;
        g.traverse((q) => q.layers.enable(1));
        h.pivot.add(g);
        return { g, pane, i, pin: s.pin !== false };
      });
      st.marks.set(pid, list);
    }
  }

  // ---------------------------------------------------------------- 几何：地面、楼的轮廓（挡人）
  const groundY = (pid = st.pid) => { const h = G.heroObj.get(pid); h.pivot.parent.getWorldPosition(v); return v.y + h.lift; };
  // 人能走上去的高处（decks：新主楼会议中心顶上的二层平台）和坡（ramps：北面大台阶，from 那头高 h0、to 那头高 h1），walkin.json 里这一处给
  function levelsOf(pid) {
    const p = placeOf(pid) || {};
    st.decks = (p.decks || []).map((d) => { const b = G.campus.buildings.find((q) => q.n === d.b); return { P: d.ring || ringOf(b), h: d.h ?? b.h }; });
    st.ramps = (p.ramps || []).map((r) => { const dx = r.to[0] - r.from[0], dy = r.to[1] - r.from[1], len = Math.hypot(dx, dy); return { P: r.ring, a: r.from, u: [dx / len, dy / len], len, h0: r.h0 ?? 0, h1: r.h1 }; });
  }
  function floorAt(x, y) {   // 脚下离地面多高（真米）
    let h = 0;
    for (const d of st.decks) if (inPoly(x, y, d.P)) h = Math.max(h, d.h);
    for (const r of st.ramps) if (inPoly(x, y, r.P)) h = Math.max(h, r.h0 + (r.h1 - r.h0) * Math.max(0, Math.min(1, ((x - r.a[0]) * r.u[0] + (y - r.a[1]) * r.u[1]) / r.len)));
    return h;
  }
  function wallsOf(pid) {   // 起点 AREA + 80 米内所有楼的轮廓（米，东、北）
    const c = homeOf(pid), out = [], decks = new Set(((placeOf(pid) || {}).decks || []).map((d) => d.b));   // 能走上去的楼顶（平台）不当墙
    for (const b of G.campus.buildings) {
      const r = b.r && b.r[0];
      if (!r || b.zb > 2.5 || decks.has(b.n)) continue;                       // 悬空的楼（新主楼 H 座）底下能走
      const P = [];
      for (let i = 0; i < r.length; i += 2) P.push([r[i] / 10, r[i + 1] / 10]);
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const [x, y] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      const A = areaOf(pid);
      if (x1 < c.x - A - 80 || x0 > c.x + A + 80 || y1 < c.y - A - 80 || y0 > c.y + A + 80) continue;
      out.push({ P, box: [x0 - 2, x1 + 2, y0 - 2, y1 + 2] });
    }
    // 不是楼但挡路的（新主楼北面的大台阶）：walkin.json 里这一处的 walls，每个是一圈 [东, 北]
    for (const P of (placeOf(pid) || {}).walls || []) {
      const xs = P.map((q) => q[0]), ys = P.map((q) => q[1]);
      out.push({ P, box: [Math.min(...xs) - 2, Math.max(...xs) + 2, Math.min(...ys) - 2, Math.max(...ys) + 2] });
    }
    return out;
  }
  const inPoly = (x, y, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
  function nearestOnPoly(x, y, P) {
    let best = null;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const [ax, ay] = P[j], [bx, by] = P[i], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)), qx = ax + t * dx, qy = ay + t * dy, d = Math.hypot(x - qx, y - qy);
      if (!best || d < best.d) best = { x: qx, y: qy, d };
    }
    return best;
  }
  // 往外推：在楼里面就推到最近的墙外 BODY；离墙不到 BODY 就推开到 BODY（贴着墙走时自然顺着墙滑）
  function collide(x, y) {
    for (let k = 0; k < 2; k++) {
      for (const w of st.walls) {
        if (x < w.box[0] || x > w.box[1] || y < w.box[2] || y > w.box[3]) continue;
        const q = nearestOnPoly(x, y, w.P), inside = inPoly(x, y, w.P);
        if (!inside && q.d >= BODY) continue;
        const nx = (x - q.x) / (q.d || 1) * (inside ? -1 : 1), ny = (y - q.y) / (q.d || 1) * (inside ? -1 : 1);
        x = q.x + nx * BODY; y = q.y + ny * BODY;
      }
    }
    const c = st.home, d = Math.hypot(x - c.x, y - c.y);
    const A = areaOf();
    if (d > A) { x = c.x + ((x - c.x) * A) / d; y = c.y + ((y - c.y) * A) / d; }
    return [x, y];
  }
  function homeOf(pid) {
    const p = placeOf(pid);
    if (p && p.start) return p.start;
    if (p && !p.start) return (p.start = autoStart(pid));
    const h = G.heroObj.get(pid), s = p && p.shots[0];
    return s ? { x: s.x, y: s.y, yaw: s.yaw } : { x: h.base.x, y: -h.base.z - 40, yaw: 0 };
  }

  // ---------------------------------------------------------------- 镜头
  const dirOf = (yaw, pitch) => { const p = rad(yaw), t = rad(pitch); return new THREE.Vector3(Math.sin(p) * Math.cos(t), Math.sin(t), -Math.cos(p) * Math.cos(t)); };
  const eyeOf = (pid, x, y, e) => new THREE.Vector3(x, groundY(pid) + e, -y);
  const orbitAt = (pid, x, y, e, yaw, pitch, d = AHEAD) => () => ({ t: eyeOf(pid, x, y, e).add(dirOf(yaw, pitch).multiplyScalar(d)), d, polar: Math.PI / 2 + rad(pitch), az: -rad(yaw) });
  const above = (pid, x, y, yaw) => () => ({ t: eyeOf(pid, x, y, EYE).add(dirOf(yaw, 0).multiplyScalar(25)), d: 150, polar: 1.1, az: -rad(yaw) });
  const view = () => ({ W: Math.max(1, canvas.clientWidth), H: Math.max(1, canvas.clientHeight) });
  const walkFov = () => { const { W, H } = view(); return Math.max(52, Math.min(80, deg(2 * Math.atan(Math.tan(rad(42)) / (W / H))))); };   // 横向约 84 度
  // 照片在屏上的大小：a、c 整张放进画布，b 铺满画布。镜头的竖向视角跟着照片在屏上的高度折算，纸模型和照片才叠得上
  const box = (s) => { const { W, H } = view(), a = s.asp || 0.75, h = lay === 'b' ? Math.max(H, W / a) : Math.min(H, W / a); return { w: h * a, h }; };
  const camFov = (s) => Math.min(150, deg(2 * Math.atan(Math.tan(rad(s.vfov) / 2) * (view().H / box(s).h))));
  const fit = (s) => { const b = box(s); img.style.width = b.w + 'px'; img.style.height = b.h + 'px'; };
  function drive() {   // 走 / 走向照片 / 看照片：镜头由这里按人的位置和朝向摆，轨道控制器只是跟着
    const p = st.p, eye = eyeOf(st.pid, p.x, p.y, p.e);
    G.camera.position.copy(eye);
    controls.target.copy(eye).add(dirOf(p.yaw, p.pitch).multiplyScalar(AHEAD));
    if (Math.abs(G.camera.fov - st.fov) > 0.01) { G.camera.fov = st.fov; G.camera.updateProjectionMatrix(); }
  }

  const later = (ms, fn) => { const seq = st.seq; setTimeout(() => { if (seq === st.seq) fn(); }, ms); };
  const fovTo = (to, dur, delay) => { st.fovA = { from: G.camera.fov, to, t0: performance.now() + delay, dur }; };
  const shotsOf = (pid = st.pid) => (st.places[pid] ? st.places[pid].shots : []);
  const srcOf = (j) => { const p = st.places[st.pid]; return p.dir + p.shots[j].id + '.webp'; };
  const preload = (i) => { for (const j of [i, ...Object.values(neighbors(i)).map((n) => n.j)]) new Image().src = srcOf(j); };

  // ---------------------------------------------------------------- 树：人眼高度时眼前的树
  // 模型里的树是按密度撒的，和照片里的树不在一处：显出照片时把机位 14 米内的树压成零；走的时候只压 2.5 米内的（免得一头钻进树冠）。
  // 连 f.mtx 一起改，换季重画树冠时不会又长出来；放回时按当时的季节决定有没有树冠
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), cleared = [];
  function clearNear(x, y, r) {
    restoreTrees(false);
    const z = -y, r2 = r * r, tm = new THREE.Matrix4();
    for (const f of G.forest) {
      let hit = false;
      f.xz.forEach(([tx, tz], i) => {
        if ((tx - x) ** 2 + (tz - z) ** 2 > r2 || f.mtx[i] === ZERO) return;
        f.trunks.getMatrixAt(i, tm);
        cleared.push([f, i, f.mtx[i], tm.clone()]);
        f.mtx[i] = ZERO; f.crowns.setMatrixAt(i, ZERO); f.trunks.setMatrixAt(i, ZERO); hit = true;
      });
      if (hit) { f.crowns.instanceMatrix.needsUpdate = true; f.trunks.instanceMatrix.needsUpdate = true; }
    }
    if (cleared.length) dirty();
    syncTwigs();
  }
  function restoreTrees(mark = true) {
    if (!cleared.length) return;
    const sn = curSeason() || '秋', touched = new Set();
    for (const [f, i, m, t] of cleared) { f.mtx[i] = m; f.trunks.setMatrixAt(i, t); f.crowns.setMatrixAt(i, crownPick(sn, f.seeds[i]) < 0 ? ZERO : m); touched.add(f); }
    for (const f of touched) { f.crowns.instanceMatrix.needsUpdate = true; f.trunks.instanceMatrix.needsUpdate = true; }
    cleared.length = 0;
    if (mark) dirty();
    syncTwigs();
  }
  // 冬天没叶子的树：人眼高度时光秃秃一根杆子（组长 12-08：「树梢有的没叶子」），换成一把枝杈。只在走进去时出现
  let twigGeo = null, twigMat = null, twigSeason = null;
  function twigsOn() {
    if (!twigGeo) { twigGeo = twigGeometry(); twigMat = new THREE.MeshStandardMaterial({ color: '#6E5A4A', roughness: 1 }); }
    for (const f of G.forest) {
      if (f.twigs) continue;
      f.twigs = new THREE.InstancedMesh(twigGeo, twigMat, f.mtx.length);
      f.twigs.frustumCulled = false; f.twigs.visible = false;
      f.crowns.parent.add(f.twigs);
    }
    syncTwigs();
  }
  function syncTwigs() {
    const sn = curSeason() || '秋';
    twigSeason = sn;
    for (const f of G.forest) {
      if (!f.twigs) continue;
      for (let i = 0; i < f.mtx.length; i++) f.twigs.setMatrixAt(i, f.mtx[i] !== ZERO && crownPick(sn, f.seeds[i]) < 0 ? f.mtx[i] : ZERO);
      f.twigs.instanceMatrix.needsUpdate = true;
    }
  }
  // 人眼高度的地面：路、绿地、散水、东门广场的石板（.e2e/tmp/walkin/ground2.py 画好的一张图），铺在区块地面上 4 厘米
  const grounds = new Map();
  function groundFor(pid) {
    const p = placeOf(pid), gd = p && p.ground;
    if (!gd || grounds.has(pid)) return;
    const tex = gd.src ? new THREE.TextureLoader().load(gd.src) : new THREE.CanvasTexture(drawGround(G.campus, gd));
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const geo = new THREE.PlaneGeometry(gd.x1 - gd.x0, gd.y1 - gd.y0);
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.position.set((gd.x0 + gd.x1) / 2, 0.04, -(gd.y0 + gd.y1) / 2);
    m.receiveShadow = true; m.visible = false; m.name = 'walk-ground';
    G.heroObj.get(pid).pivot.parent.add(m);
    grounds.set(pid, m);
  }
  // 人眼高度的立面：卡纸做的真凹凸（facade.js），每个地点第一次走进去时搭一次，挂在楼所在的区块里
  const skins = new Map(), lifted = [];
  function skinFor(pid) {
    const p = placeOf(pid);
    if (!p || !p.skins || skins.has(pid)) return;
    const names = Object.keys(p.skins), t0 = performance.now();
    const g = buildSkins(G.campus.buildings.filter((b) => names.includes(b.n)), p.skins, p.skinColors);
    g.visible = false;
    G.heroObj.get(pid).pivot.parent.add(g);
    skins.set(pid, g);
    st.skinInfo = { tris: g.children.reduce((n, m) => n + m.geometry.attributes.position.count / 3, 0), ms: Math.round(performance.now() - t0) };
  }

  // ---------------------------------------------------------------- 照片
  // 附近的照片：四个方向各挑一张（一步十八米左右、朝向接近的最好）；同一个地方换了朝向的算「转身」
  function neighbors(i) {
    const list = shotsOf(), a = list[i], out = {};
    if (!a) return out;
    list.forEach((b, j) => {
      if (j === i) return;
      const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy), dyaw = ((b.yaw - a.yaw + 540) % 360) - 180;
      let k, score;
      if (dist < 5) {
        if (Math.abs(dyaw) < 35) return;
        k = dyaw < 0 ? 'tl' : 'tr'; score = Math.abs(Math.abs(dyaw) - 70) + dist;
      } else {
        if (dist > HOP_R) return;
        const rel = ((deg(Math.atan2(dx, dy)) - a.yaw + 540) % 360) - 180;
        k = Math.abs(rel) < 45 ? 'ahead' : Math.abs(rel) > 135 ? 'back' : rel < 0 ? 'left' : 'right';
        score = Math.abs(dist - 18) + Math.abs(dyaw) * 0.12;
      }
      if (!out[k] || score < out[k].score) out[k] = { j, dist, score };
    });
    return out;
  }
  const btn = (txt, fn, cls = '') => { const b = document.createElement('button'); b.type = 'button'; b.textContent = txt; if (cls) b.className = cls; b.onclick = (ev) => { ev.stopPropagation(); fn(); }; return b; };
  function barWalk() { bar.innerHTML = ''; bar.appendChild(btn('回到模型', () => exit(), 'is-back')); }
  function develop() {
    const p = st.places[st.pid], s = p.shots[st.i];
    st.mode = 'photo';
    img.src = bg.src = srcOf(st.i);
    fit(s);
    img.style.setProperty('--roll', s.roll + 'deg');
    cap.innerHTML = `${p.name} · ${s.label || ''}<small>${s.by || p.by}${s.date ? ' · ' + s.date : ''}</small>`;
    const nb = neighbors(st.i);
    bar.innerHTML = '';
    for (const [k, txt] of MOVES) if (nb[k]) bar.appendChild(btn(txt, () => hop(nb[k].j)));
    bar.appendChild(btn('收起照片，接着走', () => closePhoto()));
    bar.appendChild(btn('回到模型', () => exit(), 'is-back'));
    root.classList.add('is-dev');
    canvas.classList.add('walkin-blur');
    say('');
  }
  function undevelop() { root.classList.remove('is-dev'); canvas.classList.remove('walkin-blur'); }
  // 走（或看照片）的时候转到一张照片的机位：自己补间，不走轨道过场
  function tweenTo(i, then) {
    const s = shotsOf()[i];
    st.mode = 'tween'; st.i = i; st.auto = null; undevelop(); preload(i); clearNear(s.x, s.y, 14);
    let dy = ((s.yaw - st.p.yaw + 540) % 360) - 180;
    const from = { ...st.p, fov: st.fov }, to = { x: s.x, y: s.y, e: s.e, yaw: st.p.yaw + dy, pitch: s.pitch, fov: camFov(s) };
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    st.tw = { from, to, t0: performance.now(), dur: Math.min(2600, 700 + dist * 45 + Math.abs(dy) * 4), then };
  }
  function hop(j) { if (isOn() && j !== st.i && shotsOf()[j]) { st.seq++; tweenTo(j, develop); } }
  function closePhoto() {
    if (st.mode !== 'photo') return;
    st.seq++; undevelop(); restoreTrees(); st.i = -1; st.mode = 'walk';
    st.p.pitch = Math.max(-20, Math.min(20, st.p.pitch));
    st.tw = { from: { ...st.p, fov: st.fov }, to: { ...st.p, fov: walkFov() }, t0: performance.now(), dur: 600, then: null };
    cap.innerHTML = `${placeOf(st.pid).name}<small>${placeOf(st.pid).by}</small>`;
    barWalk(); say(HINT());
  }

  // ---------------------------------------------------------------- 进、出
  function begin(pid) {
    st.seq++; st.pid = pid; st.down = pid;
    st.fov0 = G.camera.fov; st.minD0 = controls.minDistance;
    st.inset = [S.inset, S.insetBottom]; S.inset = 0; S.insetBottom = 0;   // 铺满整屏：画面中心不再让给右侧的纸
    controls.minDistance = 0.2; controls.minPolarAngle = 0.02; controls.maxPolarAngle = Math.PI - 0.05;
    canvas.style.transition = 'filter .8s ease';
    levelsOf(pid); st.walls = wallsOf(pid); st.home = homeOf(pid); skinFor(pid); groundFor(pid); twigsOn();
    hideUi(true); markResize(); chip.classList.remove('is-show');
  }
  function land(x, y, e, yaw, pitch, fov, then) {
    st.mode = 'down';
    play([{ to: above(st.pid, x, y, yaw), dur: 1100, ease: 'inOut', live: true }, { to: orbitAt(st.pid, x, y, e, yaw, pitch), dur: 1500, ease: 'out', live: true }]);
    fovTo(fov, 1500, 1100);
    later(2650, () => { st.p = { x, y, e, yaw: wrap(yaw), pitch }; st.fov = fov; st.fovA = null; root.classList.add('is-on'); then(); });
  }
  function enterWalk(pid) {
    if (st.mode !== 'off' || !G.heroObj.get(pid)) return;
    begin(pid);
    const h = st.home;
    land(h.x, h.y, EYE + floorAt(h.x, h.y), h.yaw, h.pitch || 0, walkFov(), () => {
      st.mode = 'walk'; st.i = -1;
      cap.innerHTML = `${placeOf(pid).name}<small>${placeOf(pid).by}</small>`;
      barWalk(); say(HINT());
    });
  }
  function enter(pid, i) {   // 从地点里点取景框：直接落到那张照片拍的地方
    const s = shotsOf(pid)[i];
    if (!s || st.mode !== 'off') return;
    begin(pid); st.i = i; preload(i); clearNear(s.x, s.y, 14);
    land(s.x, s.y, s.e, s.yaw, s.pitch, camFov(s), develop);
  }

  // ---------------------------------------------------------------- 镜头轨道（组长 12-09：展示尽量现场跑、视频托底；展示完当彩蛋）
  // keys：[{ t 秒, p: [东, 北, 离地米], yaw, pitch, fov?, roll?, still? }]：yaw 0 朝北、90 朝东，fov 竖向，roll 往右滚为正。
  // 按真实时间走：掉帧只是少几帧，不变慢、不跳。每个量各做一条按时间的三次 Hermite：中间帧的斜率取两边斜率按时长加权，
  // 两边走向相反或标了 still 时取 0，再夹在两边斜率的 3 倍以内（不冲过头）；首尾斜率 0，缓起缓停。
  // o.also：顺路经过的别的地点（[pid]），它们也换上人眼高度的立面、地面（组长 12-09：从主楼飞到新主楼，精修过的楼都用上）；
  // o.settle：最后一个关键帧到照片机位用几秒（默认 2.4）；o.downAt：第几秒才落进人眼世界（楼缩回真实高度、立面和地面出来、换走进去的光），之前是平时的纸模；o.end：最后停到这张照片的机位，停 o.hold 秒（默认 0.8）照片再显出来
  function rail(pid, keys, o = {}) {
    if (st.mode !== 'off' || !G.heroObj.get(pid) || !keys || keys.length < 2) return false;
    begin(pid);
    st.also = (o.also || []).filter((q) => q !== pid && G.heroObj.get(q) && placeOf(q));
    for (const q of st.also) { skinFor(q); groundFor(q); }
    const K = keys.map((k) => ({ roll: 0, ...k })), s = o.end != null ? shotsOf(pid)[o.end] : null;
    if (s) { st.i = o.end; preload(o.end); clearNear(s.x, s.y, 14); K.push({ t: K[K.length - 1].t + (o.settle ?? 2.4), p: [s.x, s.y, s.e], yaw: s.yaw, pitch: s.pitch, fov: camFov(s), roll: 0, still: true }); }
    let fv = G.camera.fov;
    K.forEach((k, j) => { if (k.fov == null) k.fov = fv; fv = k.fov; if (j) k.yaw = K[j - 1].yaw + ((((k.yaw - K[j - 1].yaw) % 360) + 540) % 360) - 180; });
    const V = K.map((k) => [...k.p, k.yaw, k.pitch, k.fov, k.roll]);
    const M = V.map((vv, j) => vv.map((x, c) => {
      if (j === 0 || j === K.length - 1 || K[j].still) return 0;
      const h0 = K[j].t - K[j - 1].t, h1 = K[j + 1].t - K[j].t, d0 = (x - V[j - 1][c]) / h0, d1 = (V[j + 1][c] - x) / h1;
      if (d0 * d1 <= 0) return 0;
      const m = (d0 * h1 + d1 * h0) / (h0 + h1);
      return Math.sign(m) * Math.min(Math.abs(m), 3 * Math.min(Math.abs(d0), Math.abs(d1)));
    }));
    if (o.downAt > 0) st.down = null;
    st.mode = 'rail'; st.auto = null; st.keys = {};
    st.rail = { K, V, M, t0: null, downAt: o.downAt || 0, end: s ? o.end : null, hold: o.hold ?? 0.8, done: false };
    return true;
  }
  function railAt(r, t) {
    const { K, V, M } = r;
    let j = 0; while (j < K.length - 2 && t > K[j + 1].t) j++;
    const h = K[j + 1].t - K[j].t, s = Math.max(0, Math.min(1, (t - K[j].t) / h)), s2 = s * s, s3 = s2 * s;
    const a = 2 * s3 - 3 * s2 + 1, b = s3 - 2 * s2 + s, c = -2 * s3 + 3 * s2, d = s3 - s2;
    return V[j].map((x, i) => a * x + b * h * M[j][i] + c * V[j + 1][i] + d * h * M[j + 1][i]);
  }
  function railStep(now) {
    const r = st.rail, pid = st.pid, end = r.K[r.K.length - 1].t;
    if (r.t0 == null) r.t0 = now;
    const t = Math.min(end, r.K[0].t + (now - r.t0) / 1000);
    if (st.down !== pid && t >= r.downAt) st.down = pid;
    const [x, y, z, yaw, pitch, fov, roll] = railAt(r, t), h = G.heroObj.get(pid), dir = dirOf(yaw, pitch);
    G.camera.position.set(x, groundY(pid) - h.lift + z, -y);   // 离地按盘面量：落下来之前地点楼还提在台座上
    controls.target.copy(G.camera.position).addScaledVector(dir, Math.min(150, Math.max(AHEAD, z * 0.6)));   // 目标点随高度放远，近裁剪面跟着它，高空不打架
    G.camera.up.set(0, 1, 0).applyAxisAngle(dir, rad(roll));
    if (Math.abs(G.camera.fov - fov) > 0.01) { G.camera.fov = fov; G.camera.updateProjectionMatrix(); }
    st.p = { x, y, e: z, yaw: wrap(yaw), pitch };   // 中途按 Esc 退出时从这里升回去
    if (t >= end && !r.done && (now - r.t0) / 1000 >= end - r.K[0].t + (r.end != null ? r.hold : 0)) {
      r.done = true;
      if (r.end != null) { st.fov = fov; G.camera.up.set(0, 1, 0); root.classList.add('is-on'); develop(); }
    }
  }
  function ui() { if (!st.inset) return; hideUi(false); [S.inset, S.insetBottom] = st.inset; st.inset = null; markResize(); }
  function ctl() { limits(S.mode); controls.minDistance = st.minD0; canvas.style.transition = ''; }
  // 退出：先升到人头顶上空（楼还在地上，按真实高度），再让楼升回台座、镜头跟回地点机位。
  // 楼和台座先升起来的话，人眼高度的镜头会钻到台座底下（12-08 走查：满屏台座的底面和金边）
  function exit() {
    if (!isOn() && st.mode !== 'down') return;
    const pid = st.pid, p = st.p;
    st.seq++; undevelop(); bar.innerHTML = ''; say('');
    st.mode = 'up'; st.tw = null; st.auto = null; st.keys = {};
    root.classList.remove('is-on');
    const here = () => S.mode === 'place' && S.place === pid;
    later(300, () => { if (!here()) return; play([{ to: above(pid, p.x, p.y, p.yaw), dur: 1000, ease: 'inOut', live: true }]); fovTo(st.fov0, 1000, 0); });
    later(1320, () => { st.down = null; st.also = []; restoreTrees(); ui(); if (here()) play([{ to: () => heroPose(pid), dur: 1400, ease: 'inOut', live: true }]); else { st.fovA = null; G.camera.fov = st.fov0; G.camera.updateProjectionMatrix(); } });
    later(2750, () => { ctl(); st.mode = 'off'; });
  }
  function hardExit() {   // 走的时候直接切了页面：不飞，界面和镜头参数立刻放回去，镜头交给新页面
    st.seq++; undevelop(); bar.innerHTML = ''; say(''); root.classList.remove('is-on');
    st.mode = 'off'; st.down = null; st.also = []; st.fovA = null; st.tw = null; st.auto = null; st.keys = {};
    G.camera.fov = st.fov0; G.camera.updateProjectionMatrix();
    restoreTrees(); ui(); ctl();
  }

  // 进去时把画布之外的界面（顶栏、右侧纸、播放条、地名签）都收起来，只留画面和底下一排按钮
  function hideUi(on) {
    if (on) {
      st.hidden = [];
      for (let n = canvas; n && n !== document.body; n = n.parentElement) {
        const par = n.parentElement;
        if (!par) break;
        for (const c of par.children) if (c !== n && c !== root && c !== chip && !/^(SCRIPT|STYLE|LINK)$/.test(c.tagName)) { c.classList.add('walkin-hide'); st.hidden.push(c); }
      }
    } else { for (const c of st.hidden) c.classList.remove('walkin-hide'); st.hidden = []; }
  }
  const touchy = () => matchMedia('(pointer: coarse)').matches;
  const HINT = () => (touchy() ? '拖动转头 · 点地面走过去 · 点金色取景框看实拍' : '拖动转头 · WASD 或点地面走 · Shift 快走 · 点金色取景框看实拍 · Esc 回到模型');
  let hintT = 0;
  function say(t) { hint.textContent = t; hint.classList.toggle('is-show', !!t); clearTimeout(hintT); if (t) hintT = setTimeout(() => hint.classList.remove('is-show'), 6000); }

  // ---------------------------------------------------------------- 手、键盘
  function toNdc(ev) { const r = canvas.getBoundingClientRect(); ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, G.camera); }
  function frameAt(ev, list) {   // 屏幕上离框心 30 像素内的那一个
    let best = null;
    list.forEach((m, k) => { if (!m.g.visible) return; const q = screenOf(k); if (q && q.z < 1) { const d = Math.hypot(q.x - ev.clientX, q.y - ev.clientY); if (d < 34 && (!best || d < best.d)) best = { i: m.i, d }; } });
    return best;
  }
  root.addEventListener('pointerdown', (ev) => {
    if (st.mode !== 'walk' && st.mode !== 'photo') return;
    if (ev.target.closest('button')) return;
    st.drag = { x: ev.clientX, y: ev.clientY, t: performance.now(), yaw: st.p.yaw, pitch: st.p.pitch, moved: 0, id: ev.pointerId };
    root.setPointerCapture(ev.pointerId); root.classList.add('is-drag');
  });
  root.addEventListener('pointermove', (ev) => {
    const d = st.drag;
    if (!d || d.id !== ev.pointerId || st.mode !== 'walk') return;
    const dx = ev.clientX - d.x, dy = ev.clientY - d.y;
    d.moved = Math.max(d.moved, Math.hypot(dx, dy));
    if (d.moved < 4) return;
    const k = LOOK * (touchy() ? 1.3 : 1) * (st.fov / 60);
    st.p.yaw = wrap(d.yaw - dx * k); st.p.pitch = Math.max(-55, Math.min(55, d.pitch + dy * k));   // 画面跟着手走
    st.auto = null;
  });
  root.addEventListener('pointerup', (ev) => {
    const d = st.drag; st.drag = null; root.classList.remove('is-drag');
    if (!d || d.moved > 6 || performance.now() - d.t > 450) return;
    if (st.mode === 'photo') return;
    if (st.mode !== 'walk') return;
    const f = frameAt(ev, st.marks.get(st.pid) || []);
    if (f) { st.seq++; tweenTo(f.i, develop); return; }
    toNdc(ev);   // 点地面：走过去
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -groundY()), hit = new THREE.Vector3();
    if (ray.ray.intersectPlane(plane, hit) && hit.distanceTo(G.camera.position) < 90) st.auto = { x: hit.x, y: -hit.z };
  });
  root.addEventListener('wheel', (ev) => {
    if (!isOn()) return;
    ev.preventDefault();
    if (st.mode !== 'walk') return;
    const dir = dirOf(st.p.yaw, 0), step = Math.max(-6, Math.min(6, -ev.deltaY / 40));   // 滚轮前后挪几步
    st.auto = { x: st.p.x + dir.x * step, y: st.p.y - dir.z * step };
  }, { passive: false });
  window.addEventListener('keydown', (ev) => {
    if (!isOn()) return;
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); return st.mode === 'photo' ? closePhoto() : exit(); }
    if (st.mode === 'photo') {
      const nb = HOPKEY[ev.key] && neighbors(st.i)[HOPKEY[ev.key]];
      if (nb) { ev.preventDefault(); ev.stopPropagation(); hop(nb.j); }
      return;
    }
    const k = WALKKEY[ev.key] || WALKKEY[ev.key.toLowerCase && ev.key.toLowerCase()];
    if (k) { ev.preventDefault(); ev.stopPropagation(); st.keys[k] = true; if (k !== 'run') st.auto = null; }
  }, true);
  window.addEventListener('keyup', (ev) => { const k = WALKKEY[ev.key] || WALKKEY[ev.key.toLowerCase && ev.key.toLowerCase()]; if (k) st.keys[k] = false; }, true);
  window.addEventListener('blur', () => { st.keys = {}; });
  window.addEventListener('resize', () => {
    if (st.mode === 'photo' && st.i >= 0) { const s = shotsOf()[st.i]; fit(s); st.fov = camFov(s); }
    else if (st.mode === 'walk') st.fov = walkFov();
  });

  // ---------------------------------------------------------------- 每帧
  let squash = 0, plainBld = null;
  const plain = () => plainBld || (plainBld = [...G.zoneObj.values()].flatMap((z) => z.bgroup.children.filter((c) => c.isMesh && c.material === z.bldMat)));
  function step(dt) {
    const p = st.p, K = st.keys;
    p.yaw = wrap(p.yaw + ((K.tr ? 1 : 0) - (K.tl ? 1 : 0)) * TURN * dt);
    let f = (K.f ? 1 : 0) - (K.b ? 1 : 0), r = (K.r ? 1 : 0) - (K.l ? 1 : 0), sp = SPEED * (K.run ? RUN : 1);
    let mx = 0, my = 0;
    const fw = [Math.sin(rad(p.yaw)), Math.cos(rad(p.yaw))], rt = [fw[1], -fw[0]];
    if (f || r) { const n = Math.hypot(f, r); mx = ((f * fw[0] + r * rt[0]) / n) * sp * dt; my = ((f * fw[1] + r * rt[1]) / n) * sp * dt; }
    else if (st.auto) {
      const dx = st.auto.x - p.x, dy = st.auto.y - p.y, d = Math.hypot(dx, dy);
      if (d < 0.25) st.auto = null;
      else {
        const s = Math.min(d, sp * dt); mx = (dx / d) * s; my = (dy / d) * s;
        const want = deg(Math.atan2(dx, dy)), dyaw = ((want - p.yaw + 540) % 360) - 180;   // 点地面走时慢慢转向要去的方向
        if (d > 3) p.yaw = wrap(p.yaw + dyaw * Math.min(1, dt * 2.2));
      }
    }
    if (mx || my) {
      let [nx, ny] = collide(p.x + mx, p.y + my);
      // 脚下高差一步跨不过 0.6 米（平台边、台阶两侧）：先试只沿东西、只沿南北滑，再不行停在原地
      const f0 = floorAt(p.x, p.y), ok = ([x, y]) => Math.abs(floorAt(x, y) - f0) < 0.6;
      if (!ok([nx, ny])) [nx, ny] = [collide(p.x + mx, p.y), collide(p.x, p.y + my), [p.x, p.y]].find(ok);
      if (st.auto && Math.hypot(nx - p.x, ny - p.y) < Math.hypot(mx, my) * 0.2) st.auto = null;   // 撞墙停下
      p.x = nx; p.y = ny;
      if (!st.treeAt || Math.hypot(p.x - st.treeAt[0], p.y - st.treeAt[1]) > 0.6) { st.treeAt = [p.x, p.y]; clearNear(p.x, p.y, 2.5); }
    }
    p.e += (EYE + floorAt(p.x, p.y) - p.e) * Math.min(1, dt * 3);
  }
  function tick(dt, now) {
    // 取景框：地点里（楼提着）只立 pin 的那些；走的时候 34 米内的都立起来；跟着楼的枢轴走，竖向抵掉枢轴的缩放
    for (const [pid, list] of st.marks) {
      const h = G.heroObj.get(pid);
      const orbit = S.mode === 'place' && S.place === pid && st.mode === 'off' && h.lift > LIFT(h) * 0.8;
      const walking = st.mode === 'walk' && st.pid === pid;
      for (const m of list) {
        const s = st.places[pid].shots[m.i];
        m.g.visible = orbit ? m.pin : walking && Math.hypot(s.x - st.p.x, s.y - st.p.y) < NEAR_FRAME && Math.hypot(s.x - st.p.x, s.y - st.p.y) > 1.2;
        const k = walking ? 0.42 : 1;   // 人眼高度时框缩成一人多高；地点里远看要大一点才看得见
        m.g.scale.set(k, k / h.pivot.scale.y, k);
      }
    }
    // 入口：地点页上方「走进××」
    const showChip = S.mode === 'place' && st.mode === 'off' && !!G.heroObj.get(S.place) && !!placeOf(S.place) && G.heroObj.get(S.place).lift > LIFT(G.heroObj.get(S.place)) * 0.8;
    if (showChip !== chip.classList.contains('is-show')) {
      chip.classList.toggle('is-show', showChip);
      if (showChip) chip.innerHTML = `<i></i>走进${placeOf(S.place).name}`;
    }
    if (showChip) { const W = canvas.clientWidth, cov = W > 760 ? S.inset : 0; chip.style.left = canvas.getBoundingClientRect().left + (W - cov) / 2 + 'px'; }
    // 人眼高度看时楼按真实高度：地点楼的枢轴和各区块并起来的普通楼竖向缩回 1 / EX。
    // 只缩地点楼不够：主楼群只有「主楼」一栋进枢轴，主M、主北、主南是普通楼，内院里看还是 1.6 倍高（12-08 走查 85 号）
    const goal = st.down ? 1 : 0;
    if (squash !== goal) {
      squash += (goal - squash) * (1 - Math.exp(-dt / 0.45));
      if (Math.abs(goal - squash) < 0.002) squash = goal;
      const sy = 1 + (1 / EX - 1) * squash;
      for (const h of G.heroObj.values()) h.pivot.scale.y = sy;
      for (const m of plain()) m.scale.y = sy;
      for (const [o, h] of lifted) o.scale.y = 1 / h.pivot.scale.y;
      for (const [pid, g] of skins) g.visible = squash > 0.97 && (st.down === pid || st.also.includes(pid));
      for (const [pid, g] of grounds) g.visible = squash > 0.97 && (st.down === pid || st.also.includes(pid));
      for (const f of G.forest) if (f.twigs) f.twigs.visible = squash > 0.5;
    }
    if (squash > 0.5 && curSeason() !== twigSeason) syncTwigs();
    if (st.fovA && now >= st.fovA.t0) {
      const a = st.fovA, k = Math.min(1, (now - a.t0) / a.dur);
      G.camera.fov = a.from + (a.to - a.from) * ease(k);
      G.camera.updateProjectionMatrix();
      if (k >= 1) st.fovA = null;
    }
    if (st.mode === 'rail') railStep(now);
    else if (G.camera.up.y < 0.9999) G.camera.up.set(0, 1, 0);   // 轨道上滚转过，别的模式一律摆正
    if (st.tw) {
      const t = st.tw, k = Math.min(1, (now - t.t0) / t.dur), e = ease(k), a = t.from, b = t.to;
      st.p = { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e, e: a.e + (b.e - a.e) * e, yaw: wrap(a.yaw + (b.yaw - a.yaw) * e), pitch: a.pitch + (b.pitch - a.pitch) * e };
      st.fov = a.fov + (b.fov - a.fov) * e;
      if (k >= 1) { st.tw = null; if (t.then) t.then(); }
    } else if (st.mode === 'walk') step(dt);
    if (st.mode === 'walk' || st.mode === 'tween' || st.mode === 'photo') { controls.enabled = false; drive(); }
    else if (st.mode === 'down' || st.mode === 'up' || st.mode === 'rail') controls.enabled = false;
    if (st.mode !== 'off' && st.mode !== 'up' && (S.mode !== 'place' || S.place !== st.pid)) hardExit();
  }

  // 地点里点在取景框上（屏幕上离框心 30 像素内也算）：远看框只有几像素，按射线点不中
  function tap(ev) {
    if (st.mode !== 'off') return true;
    const list = st.marks.get(S.place);
    if (!list || !list.length) return false;
    const f = frameAt(ev, list);
    if (!f) return false;
    enter(S.place, f.i);
    return true;
  }
  function screenOf(k, pid = st.mode === 'off' ? S.place : st.pid) {
    const m = st.marks.get(pid) && st.marks.get(pid)[k];
    if (!m) return null;
    m.pane.getWorldPosition(v).project(G.camera);
    const r = canvas.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, z: v.z, i: m.i, vis: m.g.visible };
  }
  // 场景跟着照片换季：只在照片显出来的时候（c 摆法下照片盖满整屏，换季藏在照片后面）
  function season() { const s = st.mode === 'photo' && shotsOf()[st.i]; return s && s.date ? seasonOfDay(s.date) : null; }
  function layout(x) { if (!LAYS.includes(x)) return lay; lay = x; root.className = root.className.replace(/lay-\w/, 'lay-' + x); if (st.mode === 'photo' && st.i >= 0) { const s = shotsOf()[st.i]; fit(s); st.fov = camFov(s); } return lay; }

  return { tick, tap, enter, enterWalk, rail, railing: () => st.mode === 'rail', hop, exit, closePhoto, screenOf, season, layout, neighbors, on: () => st.mode !== 'off', down: (pid) => st.down === pid || st.also.includes(pid),
    keys: (k) => Object.assign(st.keys, k), teleport: (x, y, yaw, pitch = 0) => { if (st.mode === 'walk') { st.p = { ...st.p, x, y, yaw, pitch, e: EYE + floorAt(x, y) }; st.auto = null; st.treeAt = null; } },
    state: () => ({ at: { x: st.p.x, y: st.p.y, e: st.p.e, yaw: st.p.yaw }, on: st.mode !== 'off', mode: st.mode, i: st.i, pid: st.pid, dev: root.classList.contains('is-dev'), n: shotsOf(st.pid || S.place).length,
      marks: (st.marks.get(st.mode === 'off' ? S.place : st.pid) || []).length, lay, chip: chip.classList.contains('is-show'),
      skin: st.skinInfo || null, p: { x: +st.p.x.toFixed(2), y: +st.p.y.toFixed(2), yaw: +st.p.yaw.toFixed(1), pitch: +st.p.pitch.toFixed(1) } }) };
}
