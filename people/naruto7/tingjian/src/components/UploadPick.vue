<script setup>
// 传一段（组员 12-02：上传只取前十秒）：长于十秒的，先看整段的波形，拖一个十秒的框挑一段、先听听，再刻上盘。
// 框先落在最响的那十秒：很多录音开头是一段空的、或者是按下录音键的那几下
import { computed, ref, onBeforeUnmount } from 'vue';
import { ui } from '../lib/ui.js';
import { UPLOAD, cutPicked } from '../lib/upload.js';
import * as audio from '../lib/audio.js';
import * as stage from '../stage/stage.js';

const s = ui.pick, W = 480, NB = 240, span = UPLOAD.maxSec, total = s.seconds;
const peaks = new Float32Array(NB), energy = new Float32Array(NB);
{
  const per = s.pcm.length / NB;
  for (let b = 0; b < NB; b++) {
    let pk = 0, e = 0;
    for (let i = Math.floor(b * per), i1 = Math.floor((b + 1) * per); i < i1; i += 4) { const v = Math.abs(s.pcm[i]); if (v > pk) pk = v; e += v * v; }
    peaks[b] = pk; energy[b] = e;
  }
}
let maxPk = 1e-4;
for (const v of peaks) maxPk = Math.max(maxPk, v);
// 最响的那十秒：按格子滑一个十秒的窗，能量最大的那一格起
const binSec = total / NB, winBins = Math.max(1, Math.round(span / binSec));
let best = 0, acc = 0, top = -1;
for (let b = 0; b < NB; b++) {
  acc += energy[b];
  if (b >= winBins) acc -= energy[b - winBins];
  if (b >= winBins - 1 && acc > top) { top = acc; best = b - winBins + 1; }
}
const from = ref(Math.max(0, Math.min(total - span, best * binSec)));
let d = '';
for (let b = 0; b < NB; b++) { const h = Math.max(0.5, (peaks[b] / maxPk) * 18), x = ((b + 0.5) * W) / NB; d += `M${x.toFixed(1)} ${(20 - h).toFixed(1)}V${(20 + h).toFixed(1)}`; }
const range = computed(() => `第 ${from.value.toFixed(1)}–${(from.value + span).toFixed(1)} 秒`);

const box = ref(null);
let grab = null;
const tAt = (ev) => { const r = box.value.getBoundingClientRect(); return ((ev.clientX - r.left) / r.width) * total; };
function set(v) { from.value = Math.max(0, Math.min(total - span, v)); if (playing.value) stopPrev(); }
function down(ev) { const t = tAt(ev); grab = t >= from.value && t <= from.value + span ? t - from.value : span / 2; box.value.setPointerCapture(ev.pointerId); move(ev); }
function move(ev) { if (grab != null) set(tAt(ev) - grab); }
function up() { grab = null; }
function key(ev) {
  if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
  ev.preventDefault();
  set(from.value + (ev.key === 'ArrowLeft' ? -0.5 : 0.5) * (ev.shiftKey ? 4 : 1));
}

// 先听听：框里那十秒直接放（不过唱机），唱机先停
const playing = ref(false), head = ref(null);
let src = null, raf = 0;
async function preview() {
  if (playing.value) { stopPrev(); return; }
  const ctx = await audio.ensureCtx();
  stage.setMotor(false, true);
  const i0 = Math.round(from.value * s.fs), len = Math.min(s.pcm.length - i0, Math.round(span * s.fs));
  const b = ctx.createBuffer(1, len, s.fs);
  b.copyToChannel(s.pcm.subarray(i0, i0 + len), 0);
  src = ctx.createBufferSource();
  src.buffer = b;
  const g = ctx.createGain();
  g.gain.value = 0.9;
  src.connect(g).connect(ctx.destination);
  src.onended = stopPrev;
  const t0 = ctx.currentTime, f0 = from.value;
  src.start();
  playing.value = true;
  const tick = () => { if (!playing.value) return; head.value = f0 + (ctx.currentTime - t0); raf = requestAnimationFrame(tick); };
  tick();
}
function stopPrev() {
  if (src) { src.onended = null; try { src.stop(); } catch { /* 已经停了 */ } src = null; }
  playing.value = false; head.value = null; cancelAnimationFrame(raf);
}
onBeforeUnmount(stopPrev);
function cut() { stopPrev(); cutPicked(from.value); }
function cancel() { stopPrev(); ui.pick = null; }
</script>

<template>
  <section class="pick" role="dialog" aria-labelledby="pick-h">
    <p class="kicker">刚传上来的一段 · {{ s.name }} · {{ s.full.toFixed(1) }} 秒{{ s.long ? '（太长了，只拿前五分钟来挑）' : '' }}</p>
    <h2 id="pick-h" class="h2" style="margin-top: 0">刻哪十秒？</h2>
    <p class="fine">一张盘刻十秒。拖黄框挑一段，← → 键一次挪半秒。框先放在最响的那十秒。</p>
    <div ref="box" class="wave" tabindex="0" role="slider" aria-label="刻哪十秒" :aria-valuemin="0" :aria-valuemax="Math.floor(total - span)" :aria-valuenow="Math.round(from)" :aria-valuetext="range"
      @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up" @keydown="key">
      <svg viewBox="0 0 480 40" preserveAspectRatio="none" aria-hidden="true">
        <path :d="d" class="all" />
        <rect :x="(from / total) * 480" y="0.5" :width="(span / total) * 480" height="39" class="win" />
        <line v-if="head != null" :x1="(head / total) * 480" :x2="(head / total) * 480" y1="0" y2="40" class="head" />
      </svg>
    </div>
    <p class="fine range">{{ range }}</p>
    <div class="row">
      <button type="button" class="btn" @click="cut">就刻这十秒</button>
      <button type="button" class="btn ghost" @click="preview">{{ playing ? '停' : '先听听' }}</button>
      <button type="button" class="btn ghost" @click="cancel">不要了</button>
    </div>
  </section>
</template>

<style scoped>
.pick { position: fixed; z-index: 30; left: 50%; bottom: 96px; transform: translateX(-50%); width: min(560px, calc(100vw - 24px)); max-height: calc(100vh - 170px); overflow-y: auto;
  background-color: var(--paper); background-image: var(--grain); color: var(--ink); border-radius: 6px; padding: 24px 26px;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 7%, transparent), 0 24px 48px -20px rgb(0 0 0 / .45); }
.wave { margin: 14px 0 6px; cursor: grab; touch-action: none; border-radius: 3px; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 10%, transparent); }
.wave:active { cursor: grabbing; }
.wave svg { display: block; width: 100%; height: 64px; }
.all { stroke: color-mix(in srgb, var(--ink) 55%, transparent); stroke-width: 1.2; fill: none; }
.win { fill: color-mix(in srgb, var(--scope) 28%, transparent); stroke: var(--scope); stroke-width: 1.5; vector-effect: non-scaling-stroke; }
.head { stroke: var(--ink); stroke-width: 1; vector-effect: non-scaling-stroke; }
.range { margin: 0 0 14px; font-variant-numeric: tabular-nums; }
</style>
