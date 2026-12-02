// 听见校园 · 数据地图的三维画法（2026-11-26 重做，组长与组员的意见：要三维的波峰波谷、星云、像卫星拍的夜景灯光、楼本身也要有表示）。
//   nebula  星云：每个地方上空一团星尘，留得越多越密、越亮、越艳；真有人同一晚先后录过的两处之间，一股星尘顺着那条路流（学《涌现》的表达）
//   lights  夜景灯光：校园压暗，路和楼的轮廓上撒灯点，越热闹的地方灯越密越亮（像卫星夜里拍的城市）
//   surface 声穹：每处一只点阵的穹（放音时的声穹冻住了），半径按量；几只叠成一片泡沫。和星云是同一群粒子，换画法时飞过去
//   fill    注满：地点楼像量杯一样从底往上亮到它的量，顶上一道亮边
//
// 四种画法共用一张「场」：每个地点各是一座高斯的山，权重 w = √(量 / 最大量)。场在着色器里算（每个点算 N 个高斯，N 是地点数，着色器里是 NP），
// CPU 每帧只把这些权重往目标值靠一点：换钟点、换量的时候，图是连续地涌过去的，不是跳过去的。
import * as THREE from 'three';
import { CLUSTER } from './scene.js';

const TAU = Math.PI * 2;
const hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
function gauss(i) { const u = Math.max(1e-6, hash(i * 3.1 + 1)), v = hash(i * 7.7 + 2); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v); }

// —— 颜色：少 → 多。夜观（暗底，相加）和跟着钟点的白天（亮底，正常叠，像墨）各一套 ——
// 示波黄 #E6BE3A 留给「此刻 / 我的 / 正在放」，这里不用
export const RAMPS = {
  count: { dark: ['#7F95C8', '#B48CF0', '#FF9C6E'], light: ['#7D8AA6', '#7B4FA3', '#C2413A'] },
  quiet: { dark: ['#5E7FA8', '#4FD1C5', '#D8FFF7'], light: ['#7A8C9E', '#1F7A7A', '#0D4F57'] },
  mood: { dark: ['#7F95C8', '#B48CF0', '#FF9C6E'], light: ['#7D8AA6', '#7B4FA3', '#C2413A'] },
};

const FIELD = /* glsl */ `
  uniform vec2 uP[NP]; uniform float uW[NP]; uniform vec3 uC[NP];
  uniform vec3 uR0, uR1, uR2; uniform float uMood, uT, uScale, uDark, uK;
  // 场：每个地点一座高斯的山。返回 0..1（叠在一起的地方用 1 - e^-x 压住，不会冲出去）；col 是按权重混的每处颜色（心情用）
  float field(vec2 q, float sig, out vec3 col) {
    float s = 0.0, ws = 1e-5; vec3 c = vec3(0.0);
    for (int i = 0; i < NP; i++) { vec2 d = q - uP[i]; float g = uW[i] * exp(-dot(d, d) / (2.0 * sig * sig)); s += g; c += uC[i] * g; ws += g; }
    col = c / ws;
    return 1.0 - exp(-1.5 * s);
  }
  // 按顶点属性里的编号取第 i 处：用常量下标的循环取，不直接 uW[i]（ANGLE 走 D3D11 时，按属性算出来的下标取 uniform 数组取不到值，星云整团不见）
  void site(int i, out vec2 p, out float w, out vec3 c) {
    p = vec2(0.0); w = 0.0; c = vec3(1.0);
    for (int k = 0; k < NP; k++) if (k == i) { p = uP[k]; w = uW[k]; c = uC[k]; }
  }
  vec3 ramp(float t, vec3 moodC) {
    t = clamp(t, 0.0, 1.0);
    vec3 a = t < 0.5 ? mix(uR0, uR1, t * 2.0) : mix(uR1, uR2, t * 2.0 - 1.0);
    return mix(a, mix(uR0, moodC, smoothstep(0.0, 0.5, t)), uMood);
  }
`;
const SPRITE = /* glsl */ `
  varying vec3 vCol; varying float vA;
  uniform float uDark, uK;
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0; float r2 = dot(q, q);
    if (r2 > 1.0) discard;
    // 一颗星：外面一层软晕，里面一个亮芯（渐变，不是实心点）
    float a = exp(-r2 * 3.2) * 0.55 + exp(-r2 * 22.0) * 0.9;
    a *= vA * uK;
    if (uDark > 0.5) gl_FragColor = vec4(vCol * a, a);
    else gl_FragColor = vec4(vCol, min(1.0, a * 1.15));
  }
`;
function pointsMat(U, vertex) {
  const m = new THREE.ShaderMaterial({ defines: { NP: U.uW.value.length }, uniforms: U, vertexShader: FIELD + vertex, fragmentShader: SPRITE, transparent: true, depthWrite: false, toneMapped: false });
  return m;
}

/**
 * @param o { scene, campus, TILE_TOP, EX, lite }
 * @returns { set, step, tagY, form }
 */
export function createDataFx({ scene, campus, TILE_TOP, EX, lite = false }) {
  const m = (v) => v / 10;
  const places = campus.places, N = places.length;
  const P = places.map((p) => new THREE.Vector2(m(p.x), -m(p.y)));
  const bOf = (p) => campus.buildings.find((b) => b.n === p.b);
  // 楼群（新主楼八栋）每栋都注满，楼顶按最高那栋算（12-02：原来只认中间矮矮的会议中心）
  const bsOf = (p) => (CLUSTER.has(p.id) ? p.bs.map((n) => campus.buildings.find((b) => b.n === n)).filter(Boolean) : [bOf(p)].filter(Boolean));
  const roof = places.map((p) => TILE_TOP + Math.max(p.h, ...bsOf(p).map((b) => b.h)) * EX);   // 楼顶的世界高度
  const U = {
    uP: { value: P }, uW: { value: new Array(N).fill(0) }, uC: { value: places.map(() => new THREE.Color('#ffffff')) },
    uR0: { value: new THREE.Color() }, uR1: { value: new THREE.Color() }, uR2: { value: new THREE.Color() },
    uMood: { value: 0 }, uT: { value: 0 }, uScale: { value: 800 }, uDark: { value: 1 }, uK: { value: 0 },
    uH: { value: roof.slice() }, uBase: { value: 0 }, uAmp: { value: 0 }, uMaxPx: { value: lite ? 9 : 16 },
    uDensity: { value: 1 }, uSize: { value: 1 }, uLift: { value: 0 }, uFrom: { value: 0 }, uTo: { value: 0 }, uMix: { value: 1 }, uY0: { value: TILE_TOP },   // 社区原始地图：星少一些、小一些、飘高一些，不压住楼
  };
  const goal = new Array(N).fill(0);
  let form = null, k = 0, mFrom = 0, mTo = 0, mMix = 1;
  const MOTE = { nebula: 1, surface: 2 };
  // 夜景灯光、注满各有自己的淡入淡出（换画法时交叉着过去）
  const LK = { value: 0 }, FK = { value: 0 }, LU = { ...U, uK: LK };
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  // —— 星云与声穹：同一群粒子（2026-11-29）——
  // 每颗粒子属于一处（aA.x），在两种画法里各有一个位置，换画法时沿一道弧飞过去（往上飘一段、绕着自己那一处转半圈再落下），
  // 先后错开，像一阵风把星尘卷起来再搭成穹。画法编号：0 = 沉在地上（看不见），1 = 星云，2 = 声穹。
  //  · 星云：每处上空一团星尘（越多越密越亮）；真实采集里同一个人同一晚先后录过的两处之间，一股细流从先录的流向后录的。
  //  · 声穹：每处一只压扁的半球（和放音时的声穹 dome.js 同一套比例：半径按量，高 R / (1 + R / 450)），
  //    粒子排在纬线（每 15° 一圈）和经线（24 道）上，少数撒在泡面上；几只穹叠在一起时，被别的穹包住的那一截不画，
  //    露在外面的连成一片泡沫。每只穹上有一圈亮带从顶往脚扫，像声音从那一处往外走；壳脚那一圈亮一点。
  const motes = (() => {
    const M = lite ? 900 : 2600, F = lite ? 200 : 420;
    const LAT = [1, 2, 3, 4, 5, 6].map((k) => (k * Math.PI) / 12), LW = LAT.map(Math.sin), LS = LW.reduce((s, v) => s + v, 0);
    /** 粒子：每处 M 颗；再加每条真实路线上一股（routes：[[起, 止, 走过几次]]，地点下标，按录音先后从起流向止）。路线变了整个重建。 */
    const build = (routes) => {
      const pos = [], att = [], seed = [], dom = [];
      const lattice = (id, skin) => {
        const r = hash(id + 31), u = hash(id + 37), v = hash(id + 41);
        if (skin || r >= 0.86) { dom.push(2, Math.acos(u), v * TAU); return; }
        if (r < 0.5) { let w = u * LS, k = 0; while (k < 5 && w > LW[k]) w -= LW[k++]; dom.push(0, LAT[k], v * TAU); return; }
        dom.push(1, v * (Math.PI / 2), (Math.floor(u * 24) / 24) * TAU);
      };
      let id = 0;
      for (let i = 0; i < N; i++) for (let j = 0; j < M; j++, id++) {
        // 单位高斯的偏移；rank 决定这一颗在多大的量时出现（量越大出现的越多）
        pos.push(gauss(id), gauss(id + 0.5), gauss(id + 0.25));
        att.push(i, hash(id + 9), 0);
        seed.push(hash(id + 17));
        lattice(id, false);
      }
      // 在声穹里，路上的这些撒在起点那只穹的泡面上
      for (const [i, j, n] of routes) {
        for (let q = 0; q < F * Math.min(3, n); q++, id++) { pos.push(gauss(id) * 0.35, gauss(id + 0.5) * 0.35, j); att.push(i, hash(id + 9), 1); seed.push(hash(id + 17)); lattice(id, true); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('aA', new THREE.Float32BufferAttribute(att, 3));
      g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
      g.setAttribute('aD', new THREE.Float32BufferAttribute(dom, 3));
      return g;
    };
    const g = build([]);
    const nebA = (1100 / M) ** 0.6;   // 粒子比原来的星云多：每颗暗一点，整团亮度不变
    const mat = pointsMat(U, /* glsl */ `
      attribute vec3 aA, aD; attribute float aSeed; uniform float uH[NP]; uniform float uMaxPx, uDensity, uSize, uLift, uFrom, uTo, uMix, uY0;
      varying vec3 vCol; varying float vA;
      float roofOf(int i) { float h = 0.0; for (int k = 0; k < NP; k++) if (k == i) h = uH[k]; return h; }
      float domeR(float w) { return 34.0 + 150.0 * w; }
      float domeH(float R) { return R / (1.0 + R / 450.0); }
      // 1 = 露在外面，0 = 被别的穹包住
      float bare(vec3 q, int self) {
        float e = 1e3;
        for (int k = 0; k < NP; k++) {
          if (k == self || uW[k] < 0.02) continue;
          float R = domeR(uW[k]); vec2 d = (q.xz - uP[k]) / R; float y = (q.y - uY0) / domeH(R);
          e = min(e, dot(d, d) + y * y);
        }
        return smoothstep(0.86, 1.0, e);
      }
      void nebulaAt(int i, vec2 Pi, float Wi, vec3 Ci, float Hi, out vec3 p, out float a, out vec3 col, out float sz) {
        vec3 off = position; float rank = aA.y;
        if (aA.z < 0.5) {
          float R = 22.0 + 64.0 * sqrt(Wi);
          // 绕自己那一处慢慢转：越靠里转得越快（像一团星云）
          float rr = length(off.xz), ang = uT * (0.06 + 0.05 * aSeed) / (0.5 + rr * 0.35);
          vec2 xz = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * off.xz;
          p = vec3(Pi.x + xz.x * R, Hi + 26.0 + uLift + R * (0.42 + 0.3 * off.y), Pi.y + xz.y * R);
          p.y += sin(uT * 0.5 + aSeed * 6.28) * 2.0;
          float core = exp(-rr * rr * 0.6);
          a = smoothstep(rank, rank + 0.06, Wi) * (0.35 + 0.65 * core) * (0.45 + 0.55 * Wi) * ${nebA.toFixed(3)};
          col = ramp(Wi * (0.55 + 0.6 * core), Ci);
          if (uDark > 0.5) col *= 1.0 + 1.5 * core * Wi;          // 芯里亮过泛光的门槛，夜里会晕开
          sz = 6.0 + 5.0 * aSeed;
        } else {
          int j = int(off.z + 0.5);
          vec2 Pj; vec3 Cj; float Wj; site(j, Pj, Wj, Cj); float Hj = roofOf(j);
          // 一道拱从先录的那处飞到后录的那处：拱高按两处的距离（远的拱得高），星尘挤在拱心一条窄带里，一阵一阵地涌（像一串脚步）
          float w = min(Wi, Wj), L = distance(Pi, Pj), t = fract(aSeed + uT * (0.05 + 0.03 * rank) * (260.0 / (L + 120.0)));
          vec2 d = Pj - Pi, nrm = normalize(vec2(-d.y, d.x) + 1e-5);
          float bow = sin(t * 3.14159), gust = 0.55 + 0.45 * sin(6.2832 * (t * 3.0 - uT * 0.35));
          vec2 xz = mix(Pi, Pj, t) + nrm * off.x * (3.0 + 5.0 * bow);
          p = vec3(xz.x, mix(Hi, Hj, t) + 26.0 + uLift + bow * (40.0 + 0.32 * L) + off.y * (2.0 + 3.0 * bow), xz.y);
          // 真走过的路：两头都有量就看得见（不按量淡掉），比星云亮一点；越往后录的那头越亮，看得出往哪边走
          // 金线（示波黄偏白）：星云是紫的一片，路要从里面跳出来
          a = step(0.01, w) * pow(bow, 0.3) * (0.6 + 0.4 * t) * (0.45 + 0.55 * gust);
          col = mix(vec3(1.0, 0.78, 0.36), vec3(1.0, 0.95, 0.8), gust) * (uDark > 0.5 ? 3.2 : 0.9);
          sz = 7.0 + 5.0 * gust;
        }
        if (aSeed > uDensity) a = 0.0;                          // 疏密：只留前 uDensity 那么多颗
        sz *= uSize;
      }
      void domeAt(int i, vec2 Pi, float Wi, vec3 Ci, out vec3 p, out float a, out vec3 col, out float sz) {
        float R = domeR(Wi), H = domeH(R), kind = aD.x, th = aD.y, ph = aD.z + uT * 0.025;
        p = vec3(Pi.x + R * sin(th) * sin(ph), uY0 + H * cos(th), Pi.y - R * sin(th) * cos(ph));
        float scan = exp(-pow((th / 1.5708 - fract(uT * 0.21 + float(i) * 0.37)) * 8.0, 2.0));
        float foot = smoothstep(1.42, 1.5708, th) * step(kind, 0.5);
        float line = kind < 0.5 ? 0.8 : kind < 1.5 ? 0.55 : 0.14;
        a = smoothstep(0.015, 0.06, Wi) * bare(p, i) * (line + (kind < 1.5 ? 0.9 : 0.35) * scan + 0.6 * foot) * (0.6 + 0.4 * Wi);
        col = ramp(0.25 + 0.75 * Wi, Ci) * (uDark > 0.5 ? 1.0 + 1.5 * scan + 0.9 * foot : 1.0);
        sz = kind < 1.5 ? 4.6 + 1.6 * foot : 3.6;
      }
      void formAt(float f, int i, vec2 Pi, float Wi, vec3 Ci, float Hi, out vec3 p, out float a, out vec3 col, out float sz) {
        if (f < 0.5) { p = vec3(Pi.x + position.x * 14.0, uY0, Pi.y + position.z * 14.0); a = 0.0; col = ramp(0.3, Ci); sz = 3.0; }
        else if (f < 1.5) nebulaAt(i, Pi, Wi, Ci, Hi, p, a, col, sz);
        else domeAt(i, Pi, Wi, Ci, p, a, col, sz);
      }
      void main() {
        int i = int(aA.x + 0.5);
        vec2 Pi; vec3 Ci; float Wi; site(i, Pi, Wi, Ci); float Hi = roofOf(i);
        vec3 pA, pB, cA, cB; float aA0, aB0, sA, sB;
        formAt(uFrom, i, Pi, Wi, Ci, Hi, pA, aA0, cA, sA);
        formAt(uTo, i, Pi, Wi, Ci, Hi, pB, aB0, cB, sB);
        // 换画法：先后错开（种子早的先走），走的时候沿一道弧：往上飘、绕着自己那一处转半圈
        float d0 = fract(aSeed * 3.7) * 0.42, e = smoothstep(d0, d0 + 0.58, uMix), arc = sin(3.14159 * e);
        vec3 p = mix(pA, pB, e);
        float ang = arc * (0.9 + 0.9 * fract(aSeed * 11.0)) * (fract(aSeed * 7.0) > 0.5 ? 1.0 : -1.0);
        p.xz = Pi + mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * (p.xz - Pi);
        p.y += arc * (30.0 + 70.0 * fract(aSeed * 13.0));
        vA = mix(aA0, aB0, e) + arc * 0.35 * max(aA0, aB0);
        vCol = mix(cA, cB, e) * (uDark > 0.5 ? 1.0 + 0.9 * arc : 1.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = vA <= 0.001 ? 0.0 : clamp(mix(sA, sB, e) * uScale / -mv.z, 1.4, uMaxPx * uSize);
        gl_Position = projectionMatrix * mv;
      }`);
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 6;
    pts.userData.build = build;
    return pts;
  })();

  // —— 夜景灯光：路（中线两侧）和楼的轮廓上撒灯点 ——
  const lights = (() => {
    const pos = [], seed = [];
    let id = 0;
    const along = (pts, step, y, jit) => {
      for (let i = 0; i + 1 < pts.length; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / step));
        const nx = -(bz - az) / (L || 1), nz = (bx - ax) / (L || 1);
        for (let k2 = 0; k2 < n; k2++, id++) { const t = (k2 + hash(id)) / n, s = (hash(id + 3) - 0.5) * 2 * jit; pos.push(ax + (bx - ax) * t + nx * s, y, az + (bz - az) * t + nz * s); seed.push(hash(id + 5)); }
      }
    };
    for (const z of campus.zones) for (const r of z.roads) {
      const w = m(r[0]) / 2, pts = [];
      for (let i = 1; i < r.length; i += 2) pts.push([m(r[i]), -m(r[i + 1])]);
      along(pts, lite ? 9 : 6, TILE_TOP + 0.6, w * 0.85);
    }
    for (const b of campus.buildings) {
      const ring = b.r[0], pts = [];
      for (let i = 0; i < ring.length; i += 2) pts.push([m(ring[i]), -m(ring[i + 1])]);
      pts.push(pts[0]);
      along(pts, lite ? 7 : 4.5, TILE_TOP + b.h * EX + 0.8, 0.6);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
    const mat = pointsMat(LU, /* glsl */ `
      attribute float aSeed; uniform float uMaxPx; varying vec3 vCol; varying float vA;
      void main() {
        vec3 c; float b = field(position.xz, 62.0, c);
        // 底下一层稀稀的暗灯（看得出路网），越热闹灯越密越亮
        float on = step(aSeed, 0.28 + 0.72 * b);
        float tw = 0.9 + 0.1 * sin(uT * (2.0 + aSeed * 3.0) + aSeed * 40.0);
        // 没点亮的那些也留一层很淡的底光：路网和楼的轮廓能隐约看出，不是一片黑
        vA = (0.13 * (0.5 + 0.5 * b) + on * (0.5 + 1.0 * b)) * tw;
        vec3 sodium = vec3(0.92, 0.62, 0.34);
        vCol = mix(sodium * 0.8, ramp(0.35 + 0.65 * b, c), smoothstep(0.05, 0.6, b)) * (uDark > 0.5 ? 1.05 + 1.9 * b * b : 1.0);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp((4.4 + 7.0 * b) * uScale / -mv.z, 1.5, uMaxPx);
        gl_Position = projectionMatrix * mv;
      }`);
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 6;
    return pts;
  })();

  // —— 注满：每栋地点楼外面套一层略大一圈的「玻璃」，从底往上亮到它的量 ——
  const fill = (() => {
    const grp = new THREE.Group();
    const items = places.flatMap((p, i) => bsOf(p).map((b) => {
      const r = b.r[0], v = [];
      for (let q = 0; q < r.length; q += 2) v.push(new THREE.Vector2(m(r[q]), m(r[q + 1])));
      // 往外扩 0.9 米：按顶点到中心的方向推（地点楼都是凸的或接近凸的）
      const cx = v.reduce((s, a) => s + a.x, 0) / v.length, cy = v.reduce((s, a) => s + a.y, 0) / v.length;
      const sh = new THREE.Shape(v.map((a) => { const d = a.clone().sub(new THREE.Vector2(cx, cy)); return a.clone().add(d.setLength(0.9)); }));
      const geo = new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false, curveSegments: 1 });
      geo.rotateX(-Math.PI / 2);
      const H = b.h * EX;
      const mat = new THREE.ShaderMaterial({
        uniforms: { uCol: { value: new THREE.Color() }, uF: { value: 0 }, uH: { value: H }, uDark: U.uDark, uK: FK, uT: U.uT },
        vertexShader: 'varying float vY; varying vec3 vN; void main(){ vY = position.y; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          uniform vec3 uCol; uniform float uF, uH, uDark, uK, uT; varying float vY; varying vec3 vN;
          void main() {
            float top = step(0.5, vN.y);
            // 越往上越浓，顶上（水面）一道亮边；水面轻轻晃
            float a = mix(0.35 + 0.55 * vY, 0.9, top);
            float rim = (1.0 - top) * smoothstep(0.93, 1.0, vY);
            a = (a + rim * 0.8) * uK;
            vec3 c = uCol * (1.0 + (uDark > 0.5 ? 2.2 : 0.15) * (rim + top * 0.6));
            if (uDark > 0.5) gl_FragColor = vec4(c * a, a); else gl_FragColor = vec4(c, min(0.9, a));
          }`,
        transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = TILE_TOP;
      mesh.scale.y = 0.001;
      mesh.renderOrder = 5;
      grp.add(mesh);
      return { mesh, mat, H, f: 0, i };
    }));
    return { grp, items };
  })();

  group.add(motes, lights, fill.grp);

  /** 新的目标：values Map(pid → 数)，colors Map(pid → '#hex' 或 null)。form 为 null = 收起来。 */
  function set({ form: f, values, colors = null, metric = 'count', dark = true, plain = false }) {
    form = f;
    const c = MOTE[f] ?? 0;
    if (c !== mTo) { mFrom = mMix < 0.5 ? mFrom : mTo; mTo = c; mMix = 0; }
    // 原始地图（社区默认）：星云只是「这里有人」的气氛，不是数据图——疏一些、小一些、飘到楼顶上面
    U.uDensity.value = plain ? (dark ? 0.42 : 0.3) : 1;
    U.uSize.value = plain ? 0.8 : 1;
    U.uLift.value = plain ? 34 : 0;
    const vmax = Math.max(1e-6, ...places.map((p) => values.get(p.id) || 0));
    places.forEach((p, i) => { goal[i] = Math.sqrt((values.get(p.id) || 0) / vmax); U.uC.value[i].set((colors && colors.get(p.id)) || '#ffffff'); });
    const rp = (RAMPS[metric] || RAMPS.count)[dark ? 'dark' : 'light'];
    U.uR0.value.set(rp[0]); U.uR1.value.set(rp[1]); U.uR2.value.set(rp[2]);
    U.uMood.value = metric === 'mood' ? 1 : 0;
    U.uDark.value = dark ? 1 : 0;
    const blend = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
    for (const o of [motes, lights]) { if (o.material.blending !== blend) { o.material.blending = blend; o.material.needsUpdate = true; } }
    for (const it of fill.items) if (it) { if (it.mat.blending !== blend) { it.mat.blending = blend; it.mat.needsUpdate = true; } it.mat.uniforms.uCol.value.copy(U.uC.value[it.i]); if (metric !== 'mood') it.mat.uniforms.uCol.value.set(rp[2]); }
  }
  /** 每帧：权重往目标靠、渐显渐隐、时间、点的像素尺度。 */
  function step(dt, { camera, height, pixelRatio, reduced }) {
    const want = form ? 1 : 0;
    k += (want - k) * (reduced ? 1 : 1 - Math.exp(-dt / 0.35));
    if (Math.abs(want - k) < 0.002) k = want;
    U.uK.value = k;
    group.visible = k > 0.002;
    if (!group.visible) return;
    const a = reduced ? 1 : 1 - Math.exp(-dt / 0.55);
    for (let i = 0; i < N; i++) U.uW.value[i] += (goal[i] - U.uW.value[i]) * a;
    if (!reduced) U.uT.value += dt;
    U.uScale.value = (height * pixelRatio) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    // 星云 ⇄ 声穹：粒子飞过去（2.2 秒）；夜景灯光、注满各自淡入淡出
    mMix = reduced ? 1 : Math.min(1, mMix + dt / 2.2);
    U.uFrom.value = mFrom; U.uTo.value = mTo; U.uMix.value = mMix;
    motes.visible = !(mTo === 0 && (mMix >= 1 || mFrom === 0));
    const fa = reduced ? 1 : 1 - Math.exp(-dt / 0.35);
    LK.value += ((form === 'lights' ? k : 0) - LK.value) * fa;
    FK.value += ((form === 'fill' ? k : 0) - FK.value) * fa;
    lights.visible = LK.value > 0.003;
    fill.grp.visible = FK.value > 0.003;
    if (fill.grp.visible) for (const it of fill.items) {
      if (!it) continue;
      const target = U.uW.value[it.i] > 0.001 ? it.H * (0.06 + 0.94 * U.uW.value[it.i]) : 0.001;
      it.mesh.scale.y = Math.max(0.001, target);
    }
  }
  /** 星云里的路：[[起地点 id, 止地点 id, 走过几次]]。 */
  let routesKey = '[]';
  function setRoutes(list) {
    const ix = new Map(places.map((p, i) => [p.id, i]));
    const r = (list || []).map(([a, b, n]) => [ix.get(a), ix.get(b), n]).filter(([a, b]) => a != null && b != null && a !== b);
    const key = JSON.stringify(r);
    if (key === routesKey) return;
    routesKey = key;
    motes.geometry.dispose();
    motes.geometry = motes.userData.build(r);
  }
  /** 地名签挂多高（世界坐标 y）。 */
  function tagY(pid) {
    const i = places.findIndex((p) => p.id === pid);
    if (i < 0) return null;
    const w = U.uW.value[i];
    if (form === 'nebula') return roof[i] + 26 + (22 + 64 * Math.sqrt(w)) * 0.95;
    if (form === 'surface') { const R = 34 + 150 * w; return TILE_TOP + R / (1 + R / 450) + 10; }   // 穹顶（和着色器的 domeR / domeH 一样）
    if (form === 'fill') return roof[i] + 8;
    if (form === 'lights') return roof[i] + 10;
    return null;
  }
  return { set, step, tagY, setRoutes, get form() { return form; }, get k() { return k; } };
}
