// 声纹（2026-11-30，组长：可以上传的话，上传的声音要做声纹）：一段声音的「指纹照片」，录的和上传的都有。
// 全是从这段声音里量出来的，没有装饰：
//  · 底图：对数频率的语谱图（250 Hz–8 kHz，10 毫秒一帧，和刻纹、指纹用同一份 STFT，src/kesheng/dsp/stft.js），亮 = 响；
//  · 星：刻声「听声寻片」用的地标峰（Wang 2003，src/kesheng/dsp/fingerprint.js 的 constellation）——认出这段声音靠的就是这些点；
//  · 数：整段的响度（RMS dBFS）、峰值、能量最集中的频率（谱心）、地标对数；质量问题（太轻、削波、被降噪门限压过）照实写一句。
import { StreamingSTFT, STFT_DEFAULTS } from '../kesheng/dsp/stft.js';
import { constellation, hashes, FP } from '../kesheng/dsp/fingerprint.js';
import { assessQuality, describeQuality } from '../kesheng/dsp/quality.js';

const F0 = 250, F1 = 8000;

/** 量一段声音：pcm Float32Array、fs 采样率。返回 { frames, fftSize, fs, peaks, nHash, q, centroidHz, seconds }。 */
export function measure(pcm, fs) {
  const fftSize = STFT_DEFAULTS.fftSize, st = new StreamingSTFT(fs, { fftSize });
  const frames = [];
  st.push(pcm, (f) => frames.push(f));
  const peaks = frames.length > 8 ? constellation(frames, fs, fftSize, FP) : [];
  const nHash = peaks.length ? hashes(peaks, FP).length : 0;
  const q = assessQuality({ x: pcm, fs, frames, fftSize, hashes: nHash });
  // 谱心：整段功率谱按频率加权的平均（只算 F0–F1）
  const binHz = fs / fftSize, k0 = Math.max(1, Math.floor(F0 / binHz)), k1 = Math.min(fftSize / 2, Math.ceil(F1 / binHz));
  let sw = 0, s = 0;
  for (const f of frames) for (let k = k0; k <= k1; k++) { sw += f[k] * k * binHz; s += f[k]; }
  return { frames, fftSize, fs, peaks, nHash, q, centroidHz: s > 0 ? sw / s : 0, seconds: pcm.length / fs };
}

/** 画在一张画布上：宽 W、高 H（CSS 像素，按 dpr 放大）。ink / gold 两个颜色跟着站点配色。 */
export function paint(canvas, m, { W = 520, H = 150, ink = '#1B2430', gold = '#E6BE3A', paper = '#F3F1EA', dark = false } = {}) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = dark ? '#0B0D14' : paper; g.fillRect(0, 0, W, H);
  const T = m.frames.length;
  if (!T) return;
  const binHz = m.fs / m.fftSize;
  const yOf = (hz) => H - (Math.log(hz / F0) / Math.log(F1 / F0)) * H;
  // 语谱图：按像素列取帧、按像素行取频带，取 dB 后按整段的 99 分位归一（不同响度的声音都看得清纹理）
  const img = g.createImageData(Math.round(W * dpr), Math.round(H * dpr));
  const IW = img.width, IH = img.height, vals = new Float32Array(IW * IH);
  for (let x = 0; x < IW; x++) {
    const f = m.frames[Math.min(T - 1, Math.floor((x / IW) * T))];
    for (let y = 0; y < IH; y++) {
      const hz0 = F0 * Math.pow(F1 / F0, 1 - (y + 1) / IH), hz1 = F0 * Math.pow(F1 / F0, 1 - y / IH);
      let e = 0, n = 0;
      for (let k = Math.floor(hz0 / binHz); k <= Math.ceil(hz1 / binHz); k++) { e += f[k] || 0; n++; }
      vals[y * IW + x] = 10 * Math.log10(e / Math.max(1, n) + 1e-12);
    }
  }
  const sorted = Float32Array.from(vals).sort(), hi = sorted[Math.floor(sorted.length * 0.995)], lo = hi - 60;
  const P = hexRgb(dark ? '#0B0D14' : paper), I = hexRgb(dark ? '#8A93B8' : ink), Gd = hexRgb(gold);
  for (let i = 0; i < vals.length; i++) {
    const t = Math.max(0, Math.min(1, (vals[i] - lo) / (hi - lo))), t2 = t * t;
    // 安静是纸色，响一点是墨，最响的那一截透出示波黄
    const c = t < 0.75 ? mix(P, I, t2 / 0.5625) : mix(I, Gd, (t - 0.75) / 0.25);
    img.data[i * 4] = c[0]; img.data[i * 4 + 1] = c[1]; img.data[i * 4 + 2] = c[2]; img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  // 地标峰：一颗颗星（[帧, 量化频率]），量化单位是 FP.fQuantHz
  g.fillStyle = gold; g.strokeStyle = dark ? '#0B0D14' : paper; g.lineWidth = 0.8;
  for (const [t, fq] of m.peaks) {
    const hz = fq * FP.fQuantHz;
    if (hz < F0 || hz > F1) continue;
    const x = (t / T) * W, y = yOf(hz);
    g.beginPath(); g.arc(x, y, 1.7, 0, Math.PI * 2); g.fill(); g.stroke();
  }
  // 刻度：左边几条频率线，底下秒数
  g.font = '10px "Zhuque", "Noto Serif CJK SC", serif'; g.fillStyle = dark ? '#C9CEDC' : ink; g.globalAlpha = 0.55;
  for (const hz of [500, 1000, 2000, 4000]) { const y = yOf(hz); g.fillRect(0, y, 4, 0.6); g.fillText(hz >= 1000 ? `${hz / 1000}k` : String(hz), 6, y + 3); }
  for (let s = 1; s < m.seconds; s += 1) { const x = (s / m.seconds) * W; g.fillRect(x, H - 4, 0.6, 4); }
  g.globalAlpha = 1;
}

/** 给人读的几行：数和质量。 */
// 最响的频率：整段功率谱加起来，在 lo–hi 里取最高的那一格，再用左右两格抛物线插值。
// 沙画页拿它落到最近的振型上；lo–hi 是板能唱的那一段（134 Hz 那个振型起，4 kHz 以内）
export function loudestHz(frames, fs, fftSize, lo = 120, hi = 4000) {
  const sum = new Float64Array(fftSize / 2 + 1);
  for (const f of frames) for (let k = 0; k < sum.length; k++) sum[k] += f[k];
  return argPeak(sum, fs / fftSize, lo, hi);
}
// 只要最响的频率时不留帧，边算边加（地点页给正在放的那段做沙画）
export function loudestOfPcm(pcm, fs, lo = 120, hi = 4000) {
  const fftSize = STFT_DEFAULTS.fftSize, st = new StreamingSTFT(fs, { fftSize }), sum = new Float64Array(fftSize / 2 + 1);
  st.push(pcm, (f) => { for (let k = 0; k < sum.length; k++) sum[k] += f[k]; });
  return argPeak(sum, fs / fftSize, lo, hi);
}
function argPeak(sum, binHz, lo, hi) {
  const k0 = Math.max(1, Math.floor(lo / binHz)), k1 = Math.min(sum.length - 2, Math.ceil(hi / binHz));
  let best = k0;
  for (let k = k0; k <= k1; k++) if (sum[k] > sum[best]) best = k;
  if (!(sum[best] > 0)) return 0;
  const a = sum[best - 1], b = sum[best], c = sum[best + 1], d = a - 2 * b + c;
  return (best + (d < 0 ? (0.5 * (a - c)) / d : 0)) * binHz;
}

export function caption(m) {
  const q = m.q, why = describeQuality(q);
  const hz = m.centroidHz >= 1000 ? `${(m.centroidHz / 1000).toFixed(1)} 千赫` : `${Math.round(m.centroidHz)} 赫`;
  return {
    line: `${m.seconds.toFixed(1)} 秒 · 平均 ${q.rmsDb.toFixed(0)} dBFS · 峰值 ${q.peakDb.toFixed(0)} dBFS · 谱心 ${hz} · ${m.peaks.length} 个地标峰、${m.nHash} 对指纹`,
    why,
  };
}

function hexRgb(h) { const s = h.replace('#', ''); return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)); }
function mix(a, b, t) { t = Math.max(0, Math.min(1, t)); return [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)); }
