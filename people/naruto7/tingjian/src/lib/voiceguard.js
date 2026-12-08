// 人声保护（12-08）：刻进馆藏之前，在这台设备上把人声磨掉；选了「磨掉」，原声不出这台设备。
// 只动三样都满足的部分：vad.js 听出有人说话的那几段 × 100–7000 赫 × 比这一段背景多出来的那部分。
// 多出来的换成一样响的噪声：沿频率抹平 0.6 倍频程（音高和共振峰没了，听不出是谁），沿时间抹平 0.12 秒，
// 再切成 0.12–0.3 秒的小段，每段倒放、四段一组打乱（听不出说了什么）。那几段里的背景也换成随机相位。
// 这几段以外的样本一个不改。纯函数、不碰 DOM：浏览器和 node 里的检查脚本用同一份。

export const GUARD = { fs: 24000, lo: 100, hi: 7000, sigmaOct: 0.6, smoothSec: 0.12, ramp: 0.04, pieceMin: 0.12, pieceMax: 0.3, block: 4 };

/** 可复现的随机数：检查脚本用固定种子；刻盘时种子取 crypto，每张都不一样。 */
export function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Silero 每帧一个「有人在说话」的概率 → 人声段（秒）。raw 是听到的；padded 前后各放宽 pad 秒并合并，给 blurVoice 用。 */
export function segmentsFromProbs(probs, frameSec, dur, { thr = 0.3, minSpeech = 0.15, minGap = 0.3, pad = 0.2 } = {}) {
  const raw = [];
  let on = false, a = 0, last = 0;
  for (let i = 0; i < probs.length; i++) {
    const p = probs[i], t = i * frameSec;
    if (p >= thr) { if (!on) { on = true; a = t; } last = t + frameSec; }
    else if (on && p < thr - 0.15 && t - last >= minGap) { raw.push([a, last]); on = false; }
  }
  if (on) raw.push([a, Math.min(dur, last)]);
  const kept = raw.filter(([s, e]) => e - s >= minSpeech).map(([s, e]) => [s, Math.min(dur, e)]);
  const padded = [];
  for (const [s, e] of kept) {
    const p0 = Math.max(0, s - pad), p1 = Math.min(dur, e + pad), z = padded[padded.length - 1];
    if (z && p0 <= z[1]) z[1] = Math.max(z[1], p1); else padded.push([p0, p1]);
  }
  return { raw: kept, padded, sec: kept.reduce((s, [x, y]) => s + y - x, 0) };
}

function fft(re, im, inverse) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang), half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

/** x：Float32Array；segs：[[起, 止], …] 秒（padded）。返回新的 Float32Array，长度不变。 */
export function blurVoice(x, fs, segs, { seed = 1 } = {}) {
  const n = x.length, out = Float32Array.from(x);
  if (!segs || !segs.length || n < 2048) return out;
  const rand = prng(seed), { ramp } = GUARD;
  const N = 1 << Math.round(Math.log2(0.032 * fs)), H = N >> 2, K = (N >> 1) + 1, off = N;
  const T = Math.floor((n + N - 1) / H) + 1;                      // 前后各垫 N 个零，第 t 帧从 t·H 起
  const win = new Float64Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const gain = (sec) => {
    let g = 0;
    for (const [a, b] of segs) g = Math.max(g, Math.min(1, Math.max(0, Math.min((sec - (a - ramp)) / ramp, (b + ramp - sec) / ramp))));
    return g;
  };
  // 第一遍：每一帧的频谱
  const RE = new Float32Array(T * K), IM = new Float32Array(T * K), A = new Float32Array(T * K), g = new Float32Array(T);
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let t = 0; t < T; t++) {
    g[t] = gain((t * H + N / 2 - off) / fs);
    for (let i = 0; i < N; i++) { const j = t * H + i - off; re[i] = j >= 0 && j < n ? x[j] * win[i] : 0; im[i] = 0; }
    fft(re, im, false);
    for (let k = 0; k < K; k++) { const p = t * K + k; RE[p] = re[k]; IM[p] = im[k]; A[p] = Math.hypot(re[k], im[k]); }
  }
  // 频带：lo–hi 之间权重 1，两头各半个倍频程渐变；u 是 1/12 倍频程一格的位置
  const lo = GUARD.lo, hi = Math.min(GUARD.hi, fs * 0.475), l0 = Math.log2(lo / 1.41), l1 = Math.log2(hi * 1.41);
  const w = new Float32Array(K), u = new Float32Array(K);
  for (let k = 1; k < K; k++) {
    const lf = Math.log2((k * fs) / N);
    w[k] = Math.max(0, Math.min(1, (lf - l0) / 0.5, (l1 - lf) / 0.5));
    u[k] = Math.max(0, 12 * (lf - l0));
  }
  // 背景：没人说话的帧里每个频率的 30% 分位；这样的帧太少，就用全部帧的 10% 分位
  const quiet = [];
  for (let t = 0; t < T; t++) if (g[t] < 0.01) quiet.push(t);
  const useQ = quiet.length >= Math.max(10, 0.15 * T), rows = useQ ? quiet : Array.from({ length: T }, (_, i) => i), q = useQ ? 0.3 : 0.1;
  const B = new Float32Array(K), tmp = new Float32Array(rows.length);
  for (let k = 0; k < K; k++) {
    if (!w[k]) continue;
    for (let i = 0; i < rows.length; i++) tmp[i] = A[rows[i] * K + k];
    tmp.sort();
    B[k] = tmp[Math.floor(q * (rows.length - 1))];
  }
  // 多出来的能量 → 1/12 倍频程格 → 沿频率高斯抹平
  let NB = 2;
  for (let k = 1; k < K; k++) if (w[k]) NB = Math.max(NB, Math.floor(u[k]) + 2);
  const C = new Float64Array(NB);
  for (let k = 1; k < K; k++) if (w[k]) { const b0 = Math.floor(u[k]), f = u[k] - b0; C[b0] += 1 - f; C[b0 + 1] += f; }
  const sg = GUARD.sigmaOct * 12, R = Math.ceil(3 * sg), ker = new Float64Array(2 * R + 1);
  for (let i = -R; i <= R; i++) ker[i + R] = Math.exp(-0.5 * (i / sg) ** 2);
  const P = new Float32Array(T * NB), e0 = new Float64Array(T), row = new Float64Array(NB);
  for (let t = 0; t < T; t++) {
    row.fill(0);
    for (let k = 1; k < K; k++) {
      if (!w[k]) continue;
      const p = t * K + k, e = A[p] - Math.min(A[p], B[k]), e2 = e * e, b0 = Math.floor(u[k]), f = u[k] - b0;
      row[b0] += e2 * (1 - f); row[b0 + 1] += e2 * f; e0[t] += e2 * w[k];
    }
    for (let b = 0; b < NB; b++) {
      if (!C[b]) continue;
      let s = 0, ws = 0;
      for (let i = -R; i <= R; i++) { const c = b + i; if (c < 0 || c >= NB || !C[c]) continue; s += (ker[i + R] * row[c]) / C[c]; ws += ker[i + R]; }
      P[t * NB + b] = ws ? s / ws : 0;
    }
  }
  // 沿时间抹平（只算要磨的帧）
  const L = Math.max(1, Math.round((GUARD.smoothSec * fs) / H)), hL = L >> 1;
  const Ps = new Float32Array(T * NB), e0s = new Float64Array(T);
  for (let t = 0; t < T; t++) {
    if (!g[t]) continue;
    const t0 = Math.max(0, t - hL), t1 = Math.min(T - 1, t - hL + L - 1), m = t1 - t0 + 1;
    for (let s = t0; s <= t1; s++) { e0s[t] += e0[s] / m; for (let b = 0; b < NB; b++) Ps[t * NB + b] += P[s * NB + b] / m; }
  }
  // 合成：rest 是留下的（频带外 + 渐变处），syn 是换上的噪声，ex 是换掉的那部分（只用来对响度）
  const yr = new Float64Array(n + 2 * N), ys = new Float64Array(n + 2 * N), ye = new Float64Array(n + 2 * N);
  const ola = (dst, t) => {
    for (let k = 1; k < N / 2; k++) { re[N - k] = re[k]; im[N - k] = -im[k]; }
    fft(re, im, true);
    for (let i = 0; i < N; i++) dst[t * H + i] += (re[i] / N) * win[i];
  };
  for (let t = 0; t < T; t++) {
    const gt = g[t];
    for (let k = 0; k < K; k++) { const p = t * K + k, m = 1 - gt * w[k]; re[k] = RE[p] * m; im[k] = IM[p] * m; }
    im[0] = 0; im[N / 2] = 0;
    ola(yr, t);
    if (!gt) continue;
    let e1 = 0;
    const S = new Float64Array(K);
    for (let k = 1; k < K; k++) {
      if (!w[k]) continue;
      const b0 = Math.floor(u[k]), f = u[k] - b0;
      S[k] = Ps[t * NB + b0] * (1 - f) + Ps[t * NB + b0 + 1] * f;
      e1 += S[k] * w[k];
    }
    const sc = e1 > 0 ? e0s[t] / e1 : 0;
    for (let k = 0; k < K; k++) {
      re[k] = 0; im[k] = 0;
      if (!w[k]) continue;
      const p = t * K + k, keep = Math.min(A[p], B[k]), amp = gt * w[k] * Math.sqrt(keep * keep + S[k] * sc), ph = 2 * Math.PI * rand();
      re[k] = amp * Math.cos(ph); im[k] = amp * Math.sin(ph);
    }
    ola(ys, t);
    for (let k = 0; k < K; k++) { const p = t * K + k, m = gt * w[k]; re[k] = RE[p] * m; im[k] = IM[p] * m; }
    im[0] = 0; im[N / 2] = 0;
    ola(ye, t);
  }
  const norm = 1.5;                                               // 汉宁窗、四分之一跳：窗平方叠加恒为 1.5
  const r0 = new Float32Array(n), s0 = new Float32Array(n);
  for (let i = 0; i < n; i++) { r0[i] = yr[i + off] / norm; s0[i] = ys[i + off] / norm; }
  // 每段把噪声对齐到换掉那部分的响度，再切小段倒放、打乱
  const fade = Math.round(0.004 * fs);
  for (const [a, b] of segs) {
    const i0 = Math.max(0, Math.floor((a - ramp) * fs)), i1 = Math.min(n, Math.ceil((b + ramp) * fs));
    let es = 0, ee = 0;
    for (let i = i0; i < i1; i++) { es += s0[i] * s0[i]; const v = ye[i + off] / norm; ee += v * v; }
    const k = es > 0 ? Math.sqrt(ee / es) : 0;
    for (let i = i0; i < i1; i++) s0[i] *= k;
    const len = i1 - i0;
    if (len < 0.3 * fs) continue;
    const cuts = [0];
    while (cuts[cuts.length - 1] < len) cuts.push(cuts[cuts.length - 1] + Math.round((GUARD.pieceMin + rand() * (GUARD.pieceMax - GUARD.pieceMin)) * fs));
    cuts[cuts.length - 1] = len;
    const pieces = [];
    for (let c = 0; c + 1 < cuts.length; c++) {
      const p = s0.slice(i0 + cuts[c], i0 + cuts[c + 1]).reverse(), m = Math.min(fade, p.length >> 1);
      for (let i = 0; i < m; i++) { const f = i / m; p[i] *= f; p[p.length - 1 - i] *= f; }
      pieces.push(p);
    }
    const order = [];
    for (let s = 0; s < pieces.length; s += GUARD.block) {
      const blk = [];
      for (let j = s; j < Math.min(pieces.length, s + GUARD.block); j++) blk.push(j);
      for (let j = blk.length - 1; j > 0; j--) { const r = Math.floor(rand() * (j + 1)); [blk[j], blk[r]] = [blk[r], blk[j]]; }
      order.push(...blk);
    }
    let pos = i0;
    for (const j of order) { s0.set(pieces[j].subarray(0, Math.min(pieces[j].length, i1 - pos)), pos); pos += pieces[j].length; }
  }
  for (let i = 0; i < n; i++) {
    const m = gain(i / fs);
    if (m > 0) out[i] = Math.max(-1, Math.min(1, x[i] * (1 - m) + (r0[i] + s0[i]) * m));
  }
  return out;
}
