<script setup>
// 听见校园 · 沙画（#/sand，不进导航；入口在晨兴音乐厅、「关于」、声谱旁）。
// 唱片上盖一块中心夹住的铝板，放一个单音，沙停在不振的线上。图形由板方程解出（scripts/chladni-modes.py），沙怎么跳见 lib/chladni.js。
// 组长 11-30：用合成音，不打科普的旗号，放在合适的位置待人用。拨盘从 134 Hz 起（再低的三个振型，笔记本和手机喇叭放不出来）；
// 两个振型频率挨着时照实显示叠在一起的图，旁边说一句。
// ?f= 直接拨到这个频率；?peak=&from= 是从某段声音来的：按它最响的频率落到最近的振型（声谱旁的入口）
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Paper from '../components/Paper.vue';
import * as stage from '../stage/stage.js';
import { GAMMA } from '../lib/chladni.js';
import { toneOn, toneTo, toneOff } from '../lib/tone.js';

const route = useRoute(), router = useRouter();
const FLOOR = 120;
const modes = ref([]);
const lo = computed(() => (modes.value.length ? modes.value[0].f * 0.94 : 125));
const hi = computed(() => (modes.value.length ? modes.value[modes.value.length - 1].f * 1.03 : 4000));
const peak = Number(route.query.peak) || 0;
const from = typeof route.query.from === 'string' ? route.query.from.slice(0, 40) : '';
const f = ref(Number(route.query.f) || peak || 802);
const st = ref({ ready: false });
const sound = ref(false);

// 拨盘按音程（对数）走：拨同样一段，低处和高处听起来跳得一样多
const toV = (x) => Math.round((1000 * Math.log(x / lo.value)) / Math.log(hi.value / lo.value));
const toF = (v) => lo.value * Math.pow(hi.value / lo.value, v / 1000);
const dial = computed({ get: () => toV(f.value), set: (v) => { f.value = toF(+v); } });
const near = (x) => modes.value.reduce((b, k) => (Math.abs(Math.log(k.f / x)) < Math.abs(Math.log(b.f / x)) ? k : b), modes.value[0]);
// 松手时离共振不到 3%，就拨正到共振上：沙线最细
function snap() { const k = near(f.value); if (k && Math.abs(Math.log(k.f / f.value)) < 0.03) f.value = k.f; }
function hop(d) {
  const list = modes.value, cur = f.value;
  const k = d > 0 ? list.find((x) => x.f > cur * 1.002) : [...list].reverse().find((x) => x.f < cur * 0.998);
  if (k) f.value = k.f;
}
// 挨得很近的两个振型（频率差不到 1%），拨盘上画成一道双线
const ticks = computed(() => modes.value.map((k, i, a) => ({ ...k, at: toV(k.f) / 10, twin: (a[i - 1] && k.f / a[i - 1].f < 1.01) || (a[i + 1] && a[i + 1].f / k.f < 1.01) })));

const hz = (x) => (x >= 1000 ? `${(x / 1000).toFixed(2)} kHz` : `${Math.round(x)} Hz`);
const shape = (k) => `${k.n} 条节径 · ${k.m} 个节圆`;
const live = computed(() => st.value.ready && st.value.k && st.value.gain * GAMMA > 1);
const twin = computed(() => live.value && st.value.mix > 0.3);
const lost = computed(() => st.value.n && st.value.left < st.value.n * 0.55);
const nearest = computed(() => (modes.value.length ? near(f.value) : null));

watch(f, (x) => { stage.setSand(x); if (sound.value) toneTo(x); });
async function toggleSound() {
  if (sound.value) { toneOff(); sound.value = false; return; }
  try { await toneOn(f.value); sound.value = true; } catch { sound.value = false; }
}
function back() { if (window.history.state && window.history.state.back) router.back(); else router.push('/'); }

let poll = 0;
onMounted(async () => {
  stage.setSand(f.value);
  poll = setInterval(() => { st.value = stage.sand(); }, 250);
  const all = await stage.sandModes();
  modes.value = all.filter((k) => k.f >= FLOOR).sort((a, b) => a.f - b.f);
  if (peak && modes.value.length) f.value = near(peak).f;
});
onBeforeUnmount(() => { clearInterval(poll); toneOff(); stage.setSand(0); });
</script>

<template>
  <Paper label="沙画">
    <button type="button" class="link fine tap" @click="back">← 回去</button>
    <p class="kicker" style="margin-top: 18px">沙画 · 一块铝板，一个单音</p>
    <h1 class="h1">让盘面<br>唱一个音</h1>
    <p class="lede">唱片上盖了一块铝板，中心用螺母夹住，撒一层沙。放一个单音，板在某些频率上共振，沙从振得厉害的地方跳开，停在不动的线上。</p>

    <p v-if="peak" class="from fine">按{{ from ? `「${from}」` : '这段声音' }}最响的频率 {{ hz(peak) }} 合成一个单音，落在离它最近的振型上{{ nearest ? `（${hz(nearest.f)}）` : '' }}。</p>

    <div class="readout" aria-live="polite">
      <p class="freq">{{ hz(f) }}</p>
      <p v-if="!st.ready" class="fine">在撒沙……</p>
      <template v-else-if="live">
        <p class="shape">{{ shape(st.k) }}</p>
        <p v-if="twin" class="fine twin">这个频率上两个振型挨着（另一个是 {{ shape(st.with) }}，{{ hz(st.with.f) }}），沙画是两个叠起来的。</p>
      </template>
      <p v-else class="fine">这里没有共振，板几乎不动，沙也不动。{{ nearest ? `最近的是 ${hz(nearest.f)}（${shape(nearest)}）。` : '' }}</p>
    </div>

    <div class="dial">
      <input v-model="dial" type="range" min="0" max="1000" step="1" aria-label="频率" :aria-valuetext="hz(f)" @change="snap">
      <div class="ticks" aria-hidden="true"><i v-for="k in ticks" :key="k.f" :class="{ twin: k.twin }" :style="{ left: `${k.at}%` }"></i></div>
      <div class="ends fine" aria-hidden="true"><span>{{ hz(lo) }}</span><span>{{ hz(hi) }}</span></div>
    </div>
    <div class="row">
      <button type="button" class="btn small ghost" @click="hop(-1)">← 上一个共振</button>
      <button type="button" class="btn small ghost" @click="hop(1)">下一个共振 →</button>
    </div>
    <div class="row">
      <button type="button" class="btn small" :aria-pressed="sound" @click="toggleSound">{{ sound ? '停掉声音' : '放出这个音' }}</button>
      <button type="button" class="btn small ghost" @click="stage.pourSand()">重撒一层沙</button>
    </div>
    <p class="fine">声音调得很轻，高音刺耳可以随时停；不出声沙也照样动。拨盘上的刻度是共振的位置，双线是挨在一起的两个。<template v-if="lost">沙从板沿掉了不少，可以重撒一层。</template></p>

    <details class="why">
      <summary class="h3">为什么是这个图形</summary>
      <p class="fine">板在共振频率上振成驻波：有的地方上下振得厉害，有些线上一点不动，叫节线。沙底下的板一旦加速度超过重力，沙就被抛起来，落下时偏向振得轻的一侧，一跳一跳挪到节线上停住。</p>
      <p class="fine">圆板中心夹住、外沿自由，节线只有两种：从中心出去的直线（节径，n 条节径画出 2n 道），和同心圆（节圆）。螺母夹住的那一圈本身也不动，所以最低的几个振型沙会堆在板心。</p>
      <p class="fine">频率是按一块直径 30 厘米、厚 1 毫米的铝板，用薄板的振动方程解出来的：4 千赫以内 47 个振型，这里从 134 赫兹那个起。</p>
      <p class="fine">和真板不一样的两处：真板上沙要几分钟才聚好，这里调快到几秒；声音是页面现场合成的正弦波，不是录的。</p>
    </details>
  </Paper>
</template>

<style scoped>
.readout { margin: 20px 0 8px; min-height: 96px; }
.freq { font: 400 40px/1.1 var(--f-show); font-variant-numeric: tabular-nums; margin: 0; }
.shape { font: 400 19px/1.5 var(--f-show); margin: 6px 0 0; }
.twin, .from { color: var(--ink-2); }
.dial { position: relative; margin: 14px 0 6px; }
.dial input { width: 100%; margin: 0; accent-color: var(--ink); }
.ticks { position: relative; height: 10px; margin: 2px 9px 0; }
.ticks i { position: absolute; top: 0; width: 1px; height: 8px; background: var(--ink-2); opacity: 0.55; }
.ticks i.twin { width: 3px; border-left: 1px solid var(--ink); border-right: 1px solid var(--ink); background: none; opacity: 0.9; transform: translateX(-1px); }
.ends { display: flex; justify-content: space-between; margin-top: 2px; }
.row { display: flex; gap: 8px; flex-wrap: wrap; margin: 10px 0; }
.why { margin-top: 18px; border-top: 1px solid var(--hair); padding-top: 4px; }
.why summary { cursor: pointer; }
</style>
