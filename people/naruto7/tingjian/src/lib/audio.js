// 听见校园 · 声音：全站只有一个 AudioContext（手机上开两个会互相抢）。
// 放：刻声的搓盘 worklet（电机起停有惯性、手按可以倒放）。录：刻声的录音 worklet，麦克风只在按住时打开。
import { synthClip } from '../kesheng/web/plan3d/sounds.js';
import { padToTurns, MAX_SEC } from '../kesheng/web/groove.js';
import { createSpatial } from './spatial.js';

export const FS = 48000;
let ctx = null, ready = null, player = null, spatial = null, wallAt = () => false;
/** 舞台告诉声音哪里是墙（soundfield.js 的墙图），空间声隔墙变闷用 */
export const setWallAt = (f) => { wallAt = f; };
/** 空间声（spatial.js）：舞台每帧调一次；没开过声音时是空的 */
export const spatialStep = (o) => { if (spatial) spatial.step(o); };
export const spatialState = () => (spatial ? { walls: spatial.walls, k: spatial.k, cutoff: spatial.cutoff } : null);
export let report = { pos: 0, rate: 0, t: 0 };
const listeners = new Set();
export const onReport = (f) => { listeners.add(f); return () => listeners.delete(f); };

export async function ensureCtx() {
  if (!ready) ready = (async () => {
    ctx = new AudioContext({ latencyHint: 'interactive' });
    await ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}worklets/scratch.js`);
    await ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}worklets/capture.js`);
    player = new AudioWorkletNode(ctx, 'kesheng-scratch', { numberOfInputs: 0, outputChannelCount: [2] });
    player.port.onmessage = (ev) => { report = ev.data; listeners.forEach((f) => f(report)); };
    const g = ctx.createGain();
    g.gain.value = 0.9;
    player.connect(g);
    // 播放器 → 空间声（方向、远近、隔墙）→ 扬声器；PannerNode 不支持时直连
    try { spatial = createSpatial(ctx, g, { wallAt: (x, z) => wallAt(x, z) }); } catch { g.connect(ctx.destination); }
    return ctx;
  })().catch((e) => { ready = null; throw e; });
  const c = await ready;
  if (c.state !== 'running') await c.resume();
  return c;
}
export const context = () => ctx;
export const post = (m) => { if (player) player.port.postMessage(m); };

// 三类声音响度差 10 dB 上下（12-01 量过：史料 −13…−17、真实录音 −20…−30、示意 −15…−30 dBFS），换一张就忽大忽小。
//   放之前统一到 −21 dBFS 上下：最多提 6 dB，提上去超过 0.7 的峰软压住；padToTurns 补的零不算
const TARGET = Math.pow(10, -21 / 20), MAXUP = 2;
function level(pcm) {
  let s = 0, n = 0;
  for (let i = 0; i < pcm.length; i++) { const v = pcm[i]; if (v !== 0) { s += v * v; n++; } }
  if (!n) return pcm;
  const k = Math.min(MAXUP, TARGET / Math.sqrt(s / n));
  if (Math.abs(k - 1) < 0.06) return pcm;
  for (let i = 0; i < pcm.length; i++) { let v = pcm[i] * k; const a = Math.abs(v); if (a > 0.7) v = Math.sign(v) * (0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28)); pcm[i] = v; }
  return pcm;
}
/** 一张盘的声音：{ pcm, fs }。概念盘页面现场合成；史料与云上的盘取文件解码。响度统一过（level）。 */
const cache = new Map();
export async function soundOf(e) {
  if (cache.has(e.id)) return cache.get(e.id);
  let out;
  if (e.pcm) out = { pcm: padToTurns(e.pcm, e.fs), fs: e.fs };
  else if (e.synth) out = { pcm: padToTurns(synthClip(e.synth.v, e.synth.seed, e.seconds || 10, FS), FS), fs: FS };
  else {
    await ensureCtx();
    const res = await fetch(e.url);
    if (!res.ok) throw new Error(`取不到这段声音（HTTP ${res.status}）`);
    const buf = await ctx.decodeAudioData(await res.arrayBuffer());
    out = { pcm: padToTurns(buf.getChannelData(0).slice(0, Math.round(MAX_SEC * buf.sampleRate)), buf.sampleRate), fs: buf.sampleRate };
  }
  out.pcm = level(out.pcm);
  if (cache.size > 40) cache.delete(cache.keys().next().value);
  cache.set(e.id, out);
  return out;
}

/** 快门：一声很轻的机械「咔嗒」（拍照，snap.js）：前一声是快门片弹开，45 毫秒后一声轻的是它落回去。 */
export function shutterClick() {
  if (!ctx) return;
  const fs = ctx.sampleRate, n = Math.round(fs * 0.12), t2 = Math.round(fs * 0.045), b = ctx.createBuffer(1, n, fs), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (Math.exp(-i / (fs * 0.004)) + (i >= t2 ? 0.6 * Math.exp(-(i - t2) / (fs * 0.009)) : 0));
  const src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
  bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 0.8; g.gain.value = 0.12;
  src.buffer = b;
  src.connect(bp).connect(g).connect(ctx.destination);
  src.start();
}

/** 落针：电机从停到转时一声很轻的「嗒」。 */
export function dropClick() {
  if (!ctx) return;
  const fs = ctx.sampleRate, n = Math.round(fs * 0.09), b = ctx.createBuffer(1, n, fs), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (fs * 0.012)) * (i < fs * 0.001 ? 1 : 0.45);
  const src = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
  lp.type = 'lowpass'; lp.frequency.value = 2200; g.gain.value = 0.07;
  src.buffer = b;
  src.connect(lp).connect(g).connect(ctx.destination);
  src.start();
}

// —— 录 ——
const MIC = { audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } };
export function micError(err) {
  if (err && err.name === 'NotAllowedError') return '浏览器没有允许用麦克风：在浏览器的网站设置里把麦克风改成允许，再按一次。';
  if (err && err.name === 'NotFoundError') return '这台设备没有找到麦克风。';
  if (typeof window !== 'undefined' && !window.isSecureContext) return '麦克风只能在 https 或本机地址上用。';
  return `麦克风打不开：${(err && err.message) || '未知原因'}。`;
}
/** 开麦。onChunk(samples) 每 20 毫秒一包。返回 { fs, close() }。 */
export async function openMic(onChunk) {
  await ensureCtx();
  const stream = await navigator.mediaDevices.getUserMedia(MIC);
  const src = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, 'kesheng-capture', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
  const sink = ctx.createGain();
  sink.gain.value = 0;
  src.connect(node).connect(sink).connect(ctx.destination);
  node.port.onmessage = ({ data }) => onChunk(data.samples, data.peak);
  return {
    fs: ctx.sampleRate,
    close() { node.port.postMessage('stop'); node.port.onmessage = null; src.disconnect(); node.disconnect(); sink.disconnect(); stream.getTracks().forEach((t) => t.stop()); },
  };
}

/** 16 位单声道 WAV。上传前降到 24 kHz：十秒 480 KB，服务端上限 1 MB。 */
export function encodeWav(pcm, fs, toFs = 24000) {
  let x = pcm;
  if (fs !== toFs) {
    const n = Math.floor((pcm.length * toFs) / fs);
    x = new Float32Array(n);
    const k = fs / toFs;
    for (let i = 0; i < n; i++) {           // 盒式低通 + 线性插值：够用，不是母带处理
      const c = i * k, i0 = Math.floor(c);
      let s = 0, m = 0;
      for (let j = Math.max(0, i0 - 1); j <= Math.min(pcm.length - 1, i0 + 1); j++) { s += pcm[j]; m++; }
      x[i] = s / (m || 1);
    }
  }
  const buf = new ArrayBuffer(44 + x.length * 2), v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + x.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, toFs, true);
  v.setUint32(28, toFs * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, x.length * 2, true);
  for (let i = 0; i < x.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 0x7fff, true);
  return new Uint8Array(buf);
}

// 下雪（stage 每帧给 0–1）：交给空间声把高频压下去；变化不到 2% 不动
let snowK = -1;
export function snowStep(k) {
  if (!spatial || !spatial.snow || Math.abs(k - snowK) < 0.02) return;
  snowK = k; spatial.snow(k);
}
