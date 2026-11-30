// 听见校园 · 克拉尼沙画（2026-11-30，组长：用合成音，放在合适的位置待人用）。
// 板：中心夹住、外沿自由的圆形薄板。振型表 public/data/chladni.json 由 scripts/chladni-modes.py 从板方程解出，这里只查表。
// 推板：一个频率 f 的单音，每个振型按受迫振动响应。加速度的放大倍数 H = r² / (1 − r² + i·r/Q)，r = f / f_k（恒力推）；
//   板上一点的加速度是各振型按复数相加再取模（相位不同的两个振型不能直接相加）。离共振远，整块板都不到一个 g，沙不动。
// 沙：一粒沙底下的板加速度超过重力（Γ > 1）就被抛起来，抛多远随 √(1 − 1/Γ²)；不到一个 g 就停着。
//   方向一半随机，一半顺着 −∇|w|：沙离板的那一刻板正鼓到最高，表面朝振幅小的一侧斜，沙被斜着弹出去，所以一跳一跳往节线挪。
//   这一偏在真板上很小，这里取 DRIFT 让它几秒就聚好。掉出板沿的沙就没了；落到螺母上的那一跳不算。
// 不碰页面和 import.meta：node 里也能跑（scripts/check-chladni.mjs 拿它做回归）。

export const Q = 400;         // 板带着沙的品质因数：越大，共振越尖。铝板在空气里几百到上千，沙会压低一些
export const GAMMA = 64;      // 正好共振时，板上最响那一点是几个 g。不动的带子是 |w| < 1/Γ，Γ 越大沙线越细
// 离共振 Δf/f，最响那一点约是 Γ / (2Q·Δf/f) 个 g：Γ/Q 定了沙从多远开始动（这里约 ±8%），越靠近共振沙线越细
export const HOP = 0.012;     // 一粒沙最远跳多远（板半径 = 1）
export const DRIFT = 0.6;     // 跳的方向里顺着 −∇|w| 的那一份

export function table(json) {
  const modes = json.modes.map((x, i) => ({ i, n: x.n, m: x.m, f: x.f, nodes: x.nodes, R: Float32Array.from(x.R, (v) => v / 10000) }));
  return { NS: json.NS, eps: json.plate.eps, plate: json.plate, modes };
}

// 频率 f 下各振型的响应：复数放大倍数除以 Q，正好共振的那个模是 1。只留最响的几个，其余小到看不出
export function drive(T, f, { q = Q, keep = 4 } = {}) {
  const parts = T.modes.map((k) => {
    const r = f / k.f, a = 1 - r * r, b = r / q, d = a * a + b * b, s = (r * r) / q;
    return { k, re: (s * a) / d, im: (-s * b) / d };
  });
  parts.sort((p, o) => Math.hypot(o.re, o.im) - Math.hypot(p.re, p.im));
  return parts.slice(0, keep);
}

// 这个频率下最响的振型，和它有多响（1 = 正好共振）；mix 是第二响的那个和它的比。两个振型频率挨得很近时，沙画是两个叠在一起的
export const loudest = (parts) => {
  const g = (p) => Math.hypot(p.re, p.im);
  return { k: parts[0].k, gain: g(parts[0]), with: parts[1].k, mix: g(parts[1]) / g(parts[0]) };
};

// 离 f 最近的振型（按音程，也就是频率比）
export function nearest(T, f) {
  let best = T.modes[0];
  for (const k of T.modes) if (Math.abs(Math.log(k.f / f)) < Math.abs(Math.log(best.f / f))) best = k;
  return best;
}

function radial(R, NS, r) {
  const t = r * (NS - 1), i = Math.min(NS - 2, t | 0);
  return R[i] + (R[i + 1] - R[i]) * (t - i);
}

// 板上 (x, y) 处的加速度，正好共振时最响那一点 = 1
export function level(T, parts, x, y) {
  const r = Math.hypot(x, y);
  if (r <= T.eps || r > 1) return 0;
  const th = Math.atan2(y, x);
  let A = 0, B = 0;
  for (const p of parts) {
    const v = radial(p.k.R, T.NS, r) * (p.k.n ? Math.cos(p.k.n * th) : 1);
    A += p.re * v; B += p.im * v;
  }
  return Math.hypot(A, B);
}

// 可复现的随机数（mulberry32）：回归测试用固定种子
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 均匀撒一层沙（螺母外、离板沿留一点）
export function sprinkle(T, n, rnd = Math.random) {
  // on：还在板上；moved：跳过至少一次；rest：在这个频率下停住了（板的振动不变，停住的沙不会再动，换频率时清掉）
  const S = { n, x: new Float32Array(n), y: new Float32Array(n), on: new Uint8Array(n).fill(1), moved: new Uint8Array(n), rest: new Uint8Array(n), drive: null };
  const lo = T.eps * T.eps, hi = 0.97 * 0.97;
  for (let i = 0; i < n; i++) {
    const r = Math.sqrt(lo + rnd() * (hi - lo)), t = rnd() * 2 * Math.PI;
    S.x[i] = r * Math.cos(t); S.y[i] = r * Math.sin(t);
  }
  return S;
}

// 走一步：返回这一步有几粒在跳
export function step(T, S, parts, { gamma = GAMMA, hop = HOP, drift = DRIFT, rnd = Math.random } = {}) {
  const e2 = T.eps * T.eps, h = 0.003;
  if (S.drive !== parts) { S.rest.fill(0); S.drive = parts; }
  let moving = 0;
  for (let i = 0; i < S.n; i++) {
    if (!S.on[i] || S.rest[i]) continue;
    const G = gamma * level(T, parts, S.x[i], S.y[i]);
    if (G <= 1) { S.rest[i] = 1; continue; }
    moving++; S.moved[i] = 1;
    const gx = level(T, parts, S.x[i] + h, S.y[i]) - level(T, parts, S.x[i] - h, S.y[i]);
    const gy = level(T, parts, S.x[i], S.y[i] + h) - level(T, parts, S.x[i], S.y[i] - h);
    const g = Math.hypot(gx, gy) || 1, a = rnd() * 2 * Math.PI;
    const dx = (1 - drift) * Math.cos(a) - (drift * gx) / g, dy = (1 - drift) * Math.sin(a) - (drift * gy) / g;
    const L = hop * Math.sqrt(1 - 1 / (G * G)) * rnd();
    const x = S.x[i] + L * dx, y = S.y[i] + L * dy, r2 = x * x + y * y;
    if (r2 > 1) { S.on[i] = 0; continue; }
    if (r2 < e2) continue;
    S.x[i] = x; S.y[i] = y;
  }
  return moving;
}

// 一个振型的节线：节径 n 条（2n 道从板心出去的射线，cos nθ = 0），节圆是表里的半径
export const lines = (k) => ({ rays: Array.from({ length: 2 * k.n }, (_, j) => (Math.PI / 2 + j * Math.PI) / k.n), circles: k.nodes });

// (x, y) 离这个振型最近的节线多远（含螺母边：板夹住那一圈也不动）
export function offLine(T, k, x, y) {
  const r = Math.hypot(x, y);
  let d = Math.abs(r - T.eps);
  for (const c of k.nodes) d = Math.min(d, Math.abs(r - c));
  if (k.n) {
    const w = Math.PI / k.n, t = (((Math.atan2(y, x) - w / 2) % w) + w) % w;
    d = Math.min(d, r * Math.sin(Math.min(t, w - t)));
  }
  return d;
}
