<script setup>
// 刚刻好的一张：地点（必填）、一句话、给谁听（公开 / 只给自己 / 封到某天）、落款。发出去先进发件箱，连上云就发。
import { ref, computed, onMounted, watch } from 'vue';
import { useRouter } from 'vue-router';
import { ui } from '../lib/ui.js';
import { L, publish, say, play, signature, setSignature } from '../lib/library.js';
import { wavePath } from '../lib/wave.js';
import * as stage from '../stage/stage.js';
import { landingLine } from '../kesheng/web/rings.js';
import { pushSig, S } from '../lib/seal.js';
import { measure, paint, caption, loudestHz } from '../lib/voiceprint.js';
import { clock } from '../lib/clock.js';
import { speechProbs, FRAME_SEC } from '../lib/vad.js';
import { blurVoice, segmentsFromProbs } from '../lib/voiceguard.js';

const router = useRouter();
const placeId = ref(ui.recPlace || '');
const note = ref('');
const vis = ref('public');
const until = ref('');
const sig = ref({ grade: L.identity?.grade || '', dept: L.identity?.dept || '', name: L.identity?.name || '' });
const err = ref('');
const busy = ref(false);
const env = computed(() => stage.envOf());
const d = computed(() => (env.value ? wavePath(env.value, ui.take.seconds, 160, 40) : ''));
const minDay = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
const maxDay = new Date(Date.now() + 395 * 86400000).toISOString().slice(0, 10);
// 声谱（voiceprint.js）：语谱图 + 认出这段声音用的地标峰 + 几个数。录的、传的都有
const vp = ref(null), vpInfo = ref(null), vpPeak = ref(0);
// 声谱旁的沙画：按这段最响的频率合成一个单音。开新标签页，这张还没发出去，不能走开
const sandHref = computed(() => router.resolve({ path: '/sand', query: { peak: vpPeak.value.toFixed(1), from: up.value ? '刚传上来的这段' : '刚刻的这段' } }).href);
const up = computed(() => ui.take && ui.take.source === 'upload');
// 传上来的：什么时候录的（默认是文件的修改时间，可以改；不晚于现在、不早于三十六小时前——服务端只认这一段，再早就按发出的那一刻算）
const pad = (n) => String(n).padStart(2, '0');
const local = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const when = ref(ui.take && ui.take.at ? local(ui.take.at) : '');
const whenMin = local(new Date(Date.now() - 36 * 3600000)), whenMax = local(new Date());
function drawVp() {
  if (!vp.value || !ui.take) return;
  const m = measure(ui.take.pcm, ui.take.fs);
  const W = Math.min(508, vp.value.parentElement.clientWidth || 508);
  paint(vp.value, m, { W, H: 132, dark: !!clock.tokens.dark });
  vpInfo.value = caption(m);
  vpPeak.value = loudestHz(m.frames, m.fs, m.fftSize);
}
onMounted(drawVp);
watch(() => clock.tokens.dark, drawVp);
// 人声保护（12-08）：发出去之前，在这台设备上听有没有人在说话。有，默认把那几段磨掉（voiceguard.js），原声不出这台设备；
// 要留原声得自己选、自己确认。检查没做完时「刻进馆藏」会等它。
const vg = ref({ state: 'checking', sec: 0, segs: [] });
const keep = ref('blur'), consent = ref(false);
let guarded = null;
const vgReady = (async () => {
  const t = ui.take;
  try {
    const probs = await Promise.race([speechProbs(t.pcm, t.fs), new Promise((_, no) => setTimeout(() => no(new Error('等了 25 秒还没载进来')), 25000))]);
    const s = segmentsFromProbs(probs, FRAME_SEC, t.pcm.length / t.fs);
    if (!s.raw.length) { vg.value = { state: 'none', sec: 0, segs: [] }; return; }
    guarded = blurVoice(t.pcm, t.fs, s.padded, { seed: crypto.getRandomValues(new Uint32Array(1))[0] });
    vg.value = { state: 'found', sec: s.sec, segs: s.raw };
  } catch (x) {
    console.warn('人声检查没做成', x);
    vg.value = { state: 'failed', sec: 0, segs: [] };
  }
})();
const vgLine = computed(() => ({
  checking: '在这台设备上听有没有人在说话……',
  none: '没听出有人在说话，原样刻进去。',
  found: `听出约 ${vg.value.sec.toFixed(1)} 秒有人在说话（波形上标红的几段）。`,
  failed: '没检查成（检测模块没载进来，多半是网慢）。要是录到了别人说话，就点「不要了」，换个网再刻。',
}[vg.value.state]));
function hear(g) {
  const t = ui.take;
  if (!t) return;
  stage.load({ id: `take-${g ? 'g' : 'o'}-${Date.now()}`, pcm: g && guarded ? guarded : t.pcm, fs: t.fs, seconds: t.seconds }, { autoplay: true, label: g ? '磨过人声的这一版　还没发出去' : '原声　还没发出去' }).catch(() => {});
}

async function send() {
  err.value = '';
  if (!placeId.value) { err.value = '先选一个地点：这张是在哪儿录的？'; return; }
  if (vis.value === 'capsule' && !until.value) { err.value = '选一个开封的日子。'; return; }
  busy.value = true;
  await vgReady;
  const found = vg.value.state === 'found', blur = found && keep.value === 'blur';
  if (found && !blur && !consent.value) { err.value = '要留原声，先勾上「说话的人都同意」；不然就选「磨掉人声」。'; busy.value = false; return; }
  if (vg.value.state === 'failed' && !consent.value) { err.value = '人声没检查成：确认这段没录到别人说话，勾上再刻。'; busy.value = false; return; }
  try {
    if (sig.value.grade || sig.value.dept || sig.value.name) { setSignature(sig.value); pushSig(sig.value); }
    const take0 = up.value && when.value ? { ...ui.take, at: new Date(Math.max(Date.parse(whenMin), Math.min(Date.now(), Date.parse(when.value)))) } : ui.take;
    const take = blur ? { ...take0, pcm: guarded } : take0;
    const voice = found ? (blur ? 'blurred' : 'kept') : vg.value.state === 'none' ? 'none' : 'unchecked';
    const e = await publish(take, { placeId: placeId.value, note: note.value, visibility: vis.value === 'private' ? 'private' : 'public', capsuleUntil: vis.value === 'capsule' ? new Date(`${until.value}T08:00:00+08:00`).toISOString() : null, voice });
    ui.take = null;
    stage.landOn(e.placeId);
    const line = landingLine(L.entries, e, e.place, { mineCount: L.entries.filter((x) => x.mine).length });
    say(`${e.local === 'pending' ? '先存在这台设备上，连上云就发出去。' : '刻好了。'}${line ? ` ${line}` : ''}`);
    if (!S.account && S.open) {   // 刻完、还没盖章：提一次（这台设备只提一次；讲台演示时不提）
      let seen = true;
      try { seen = localStorage.getItem('tj-seal-nudge') === '1' || new URLSearchParams(location.search).has('demo'); localStorage.setItem('tj-seal-nudge', '1'); } catch { /* 隐私模式 */ }
      if (!seen) S.need = '刻好了。用学号盖个章，这张盘就记在你名下，换手机、换电脑都找得回来。';
    }
    router.push(`/place/${e.placeId}`);
    play(e, { auto: false });
  } catch (x) { err.value = x.message || String(x); }
  busy.value = false;
}
function drop() {
  ui.take = null;
  say('这一段不要了，没有留下任何东西。');
  if (L.playing) play(L.playing, { auto: false, hour: false });
}
</script>

<template>
  <section class="rec-sheet" role="dialog" aria-labelledby="rec-h">
    <p class="kicker">{{ up ? `刚传上来的一段 · ${ui.take.name || ''}` : '刚刻好的一张' }} · {{ ui.take.seconds.toFixed(1) }} 秒</p>
    <h2 id="rec-h" class="h2" style="margin-top: 0">它是在哪儿录的？</h2>
    <svg class="rec-wave" viewBox="0 0 160 40" preserveAspectRatio="none" aria-hidden="true">
      <rect v-for="(s, i) in vg.segs" :key="i" class="vg-seg" :x="(s[0] / ui.take.seconds) * 160" y="0" :width="Math.max(0.8, ((s[1] - s[0]) / ui.take.seconds) * 160)" height="40" />
      <path :d="d" />
    </svg>
    <figure class="vp">
      <canvas ref="vp" role="img" :aria-label="vpInfo ? `声谱：${vpInfo.line}` : '声谱'"></canvas>
      <figcaption><b>声谱</b>　{{ vpInfo ? vpInfo.line : '在量……' }}<span v-if="vpInfo && vpInfo.why" class="why">{{ vpInfo.why }}。</span></figcaption>
      <a v-if="vpPeak" class="link fine" :href="sandHref" target="_blank" rel="noopener">它最响的是 {{ Math.round(vpPeak) }} 赫：拿这个音做一幅沙画 ↗</a>
    </figure>
    <div class="vg" :class="vg.state" role="group" aria-label="人声">
      <p class="vg-h"><b>人声</b>　{{ vgLine }}</p>
      <template v-if="vg.state === 'found'">
        <div class="row">
          <button type="button" class="chip" :class="{ on: keep === 'blur' }" @click="keep = 'blur'">磨掉人声（推荐）</button>
          <button type="button" class="chip" :class="{ on: keep === 'keep' }" @click="keep = 'keep'">保留原声</button>
          <button type="button" class="link fine" @click="hear(keep === 'blur')">{{ keep === 'blur' ? '听磨过的这一版' : '听原声' }}</button>
        </div>
        <p v-if="keep === 'blur'" class="fine">标红的那几段换成听不出是谁、说了什么的声音，别的声音一点不动。磨是在这台设备上做的，原声不会发出去。</p>
        <template v-else>
          <p class="fine warn">三秒人声就够 AI 仿出一个人的嗓音。只在说话的人都同意时保留；别人听了觉得不妥可以举报，三个人举报先收起。</p>
          <label class="agree"><input v-model="consent" type="checkbox"> 说话的人都同意留下原声（或者其实只有我自己、没人说话）</label>
        </template>
      </template>
      <label v-if="vg.state === 'failed'" class="agree"><input v-model="consent" type="checkbox"> 这段没录到别人说话（或者说话的人都同意）</label>
    </div>
    <p v-if="up && ui.take.note" class="fine">{{ ui.take.note }}</p>
    <label v-if="up" class="field"><span>什么时候录的（默认是文件的修改时间）</span><input v-model="when" type="datetime-local" class="input" :min="whenMin" :max="whenMax"></label>
    <div class="places" role="radiogroup" aria-label="地点">
      <button v-for="p in L.places" :key="p.id" type="button" role="radio" class="chip" :class="{ on: placeId === p.id }" :aria-checked="placeId === p.id" @click="placeId = p.id">{{ p.name }}</button>
    </div>
    <label class="field"><span>一句话（可以不写，最多 40 字）</span><input v-model="note" class="input" maxlength="40" placeholder="比如：闭馆前最后十分钟" autocomplete="off"></label>
    <div class="field" role="radiogroup" aria-label="给谁听">
      <span>给谁听</span>
      <div class="row">
        <button type="button" class="chip" :class="{ on: vis === 'public' }" @click="vis = 'public'">公开</button>
        <button type="button" class="chip" :class="{ on: vis === 'private' }" @click="vis = 'private'">只给自己</button>
        <button type="button" class="chip" :class="{ on: vis === 'capsule' }" @click="vis = 'capsule'">封到某一天</button>
      </div>
      <input v-if="vis === 'capsule'" v-model="until" type="date" class="input" :min="minDay" :max="maxDay" aria-label="开封的日子">
      <p class="fine">{{ vis === 'private' ? '只给自己：存在云上，换设备也在；只有你听得到，不进任何计数，一键真删。' : vis === 'capsule' ? '封到那天之前，谁都听不到，包括列表里也只露一道封条。过滤在服务端做。' : '公开：大家都听得到。别录能认出别人的对话。' }}</p>
    </div>
    <details class="sig">
      <summary>落款：{{ signature(sig) === '未落款' ? '不落款也行' : signature(sig) }}</summary>
      <div class="sig-grid">
        <label class="field"><span>年级</span><input v-model="sig.grade" class="input" maxlength="12" placeholder="2024级"></label>
        <label class="field"><span>学院</span><input v-model="sig.dept" class="input" maxlength="24" placeholder="宇航学院"></label>
        <label class="field"><span>名字</span><input v-model="sig.name" class="input" maxlength="16" placeholder="可以是昵称"></label>
      </div>
      <p class="fine">三项都可以不填。盘上不写学号、手机号，链接和号码会被拦下。</p>
    </details>
    <p class="err" role="alert">{{ err }}</p>
    <div class="row">
      <button type="button" class="btn" :disabled="busy" @click="send">{{ busy && vg.state === 'checking' ? '在听有没有人声……' : '刻进馆藏' }}</button>
      <button type="button" class="btn ghost" @click="drop">不要了</button>
    </div>
  </section>
</template>

<style scoped>
.rec-sheet { position: fixed; z-index: 30; left: 50%; bottom: 96px; transform: translateX(-50%); width: min(560px, calc(100vw - 24px)); max-height: calc(100vh - 170px); overflow-y: auto; scrollbar-width: thin; scrollbar-color: color-mix(in srgb, var(--line) 75%, transparent) transparent;
  background-color: var(--paper); background-image: var(--grain); color: var(--ink); border-radius: 6px; padding: 24px 26px; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 7%, transparent), inset 0 1px 0 color-mix(in srgb, var(--paper) 55%, #fff), 0 1px 1px rgb(0 0 0 / .06), 0 40px 80px -24px rgb(0 0 0 / .5); }
.rec-sheet::-webkit-scrollbar { width: 8px; }
.rec-sheet::-webkit-scrollbar-track { background: transparent; }
.rec-sheet::-webkit-scrollbar-thumb { border: 2px solid transparent; border-radius: 8px; background: color-mix(in srgb, var(--line) 70%, transparent) padding-box; }
.rec-wave { width: 100%; height: 40px; display: block; margin: 0 0 16px; }
.rec-wave path { fill: var(--ink); }
.rec-wave .vg-seg { fill: color-mix(in srgb, #A2462F 24%, transparent); }
.vg { margin: -4px 0 16px; padding: 10px 12px; border-radius: 4px; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 10%, transparent); }
.vg.found { box-shadow: inset 0 0 0 1px color-mix(in srgb, #A2462F 45%, transparent); }
.vg-h { margin: 0 0 6px; font: 13px/1.5 var(--f-ui); }
.vg-h b { font-weight: 600; letter-spacing: .08em; }
.vg .row { align-items: center; margin-bottom: 4px; }
.vg .fine { margin: 4px 0 0; }
.vg .warn { color: #A2462F; }
.vg .agree { display: flex; gap: 8px; align-items: flex-start; margin-top: 6px; font-size: 13px; }
.vp { margin: -6px 0 16px; }
.vp canvas { display: block; width: 100%; border-radius: 3px; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 10%, transparent); }
.vp figcaption { margin-top: 6px; font: 12px/1.5 var(--f-ui); color: color-mix(in srgb, var(--ink) 72%, transparent); }
.vp figcaption b { color: var(--ink); font-weight: 600; letter-spacing: .08em; }
.vp .why { display: block; color: #A2462F; }
.places { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 18px; }
.sig { margin: 0 0 6px; }
.sig summary { cursor: pointer; font-size: 13px; color: var(--ink-2); padding: 6px 0; }
.sig-grid { display: grid; grid-template-columns: 1fr 1.4fr 1fr; gap: 8px; margin-top: 8px; }
@media (max-width: 760px) { .rec-sheet { bottom: 74px; padding: 18px; } .sig-grid { grid-template-columns: 1fr; } }
</style>
