<script setup>
// 第一次来（组员 12-02：第一次用，功能区眼花缭乱）：揭幕、镜头拉完以后三步，只说两个动作和「？」在哪。
// 不挡别的操作（没有遮罩），可以跳过；这台设备上只出现一次。演示模式（?demo）不出
import { ref, watch, onBeforeUnmount } from 'vue';
import { useRoute } from 'vue-router';
import { ui } from '../lib/ui.js';
import * as stage from '../stage/stage.js';

const KEY = 'tj-guided';
const STEPS = [
  { sel: '.press', say: '按住这颗钮，录下此刻的十秒，松手就刻进盘里。' },
  { sel: null, say: '点任何一栋楼，听别人在那里留下的声音。' },
  { sel: '.top .seal-chip', opt: true, say: '用学号盖个章：你刻的盘、写的帖子都记在你名下，换手机、换电脑都认得回来。不盖也能听、能刻。' },
  { sel: '.top .help', say: '哪里不懂，点这里。还有些东西藏得比较深，这里也给了提示。' },
];
const route = useRoute();
const step = ref(-1), card = ref({}), ring = ref(null);
let seen = true;
try { seen = localStorage.getItem(KEY) === '1' || new URLSearchParams(location.search).has('demo'); } catch { /* 隐私模式：不出 */ }
let timer = 0;
watch(() => [ui.screen, route.name], ([scr, name]) => {
  if (seen || step.value >= 0 || scr || name !== 'home') return;
  clearTimeout(timer);
  wait(0);
}, { immediate: true });
// 等舞台搭好、镜头从刻纹拉到首页停稳，再过一秒出来（舞台搭好的时间每台机器不一样，所以轮询，不按固定秒数）
function wait(still) {
  timer = setTimeout(() => {
    if (seen || step.value >= 0 || ui.screen || route.name !== 'home') return;
    const calm = stage.isBuilt() && !stage.flying() && !ui.take && !ui.pick;
    if (calm && still >= 2) { step.value = 0; place(); } else wait(calm ? still + 1 : 0);
  }, 500);
}

function place() {
  const s = STEPS[step.value];
  const el = s && s.sel ? document.querySelector(s.sel) : null;
  const r = el && el.getBoundingClientRect();
  if (!r || !r.width) { ring.value = null; card.value = { left: '50%', top: '30%', transform: 'translateX(-50%)' }; return; }
  ring.value = { left: `${r.left - 6}px`, top: `${r.top - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px` };
  const W = Math.min(300, innerWidth - 24), cx = Math.max(12, Math.min(innerWidth - W - 12, r.left + r.width / 2 - W / 2));
  card.value = r.top > innerHeight / 2 ? { left: `${cx}px`, bottom: `${innerHeight - r.top + 16}px`, width: `${W}px` } : { left: `${cx}px`, top: `${r.bottom + 16}px`, width: `${W}px` };
}
function next() {   // opt 的一步：页面上没有那个东西（线上没开盖章）就跳过
  let i = step.value + 1;
  while (i < STEPS.length && STEPS[i].opt && !document.querySelector(STEPS[i].sel)) i++;
  if (i >= STEPS.length) done(); else { step.value = i; place(); }
}
function done() { step.value = -1; seen = true; try { localStorage.setItem(KEY, '1'); } catch { /* 隐私模式 */ } }
const onResize = () => { if (step.value >= 0) place(); };
addEventListener('resize', onResize);
onBeforeUnmount(() => { clearTimeout(timer); removeEventListener('resize', onResize); });
</script>

<template>
  <template v-if="step >= 0">
    <div v-if="ring" class="coach-ring" :style="ring" aria-hidden="true"></div>
    <section class="coach" :style="card" role="dialog" aria-label="第一次来">
      <p class="kicker">第一次来 · {{ step + 1 }} / {{ STEPS.length }}</p>
      <p class="say">{{ STEPS[step].say }}</p>
      <div class="row">
        <button type="button" class="btn small" @click="next">{{ step >= STEPS.length - 1 ? '知道了' : '下一步' }}</button>
        <button v-if="step < STEPS.length - 1" type="button" class="btn small ghost skip" @click="done">跳过</button>
      </div>
    </section>
  </template>
</template>

<style scoped>
.coach { position: fixed; z-index: 40; width: min(300px, calc(100vw - 24px)); padding: 16px 18px; border-radius: 6px;
  background-color: var(--paper); background-image: var(--grain); color: var(--ink);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 7%, transparent), 0 20px 40px -18px rgb(0 0 0 / .5); }
.coach .kicker { margin-bottom: 6px; }
.coach .say { margin: 0 0 12px; font-size: 14px; line-height: 1.65; }
.coach-ring { position: fixed; z-index: 39; border: 2px solid var(--scope); border-radius: 999px; pointer-events: none; animation: ring 1.6s ease-in-out infinite; }
@keyframes ring { 50% { box-shadow: 0 0 0 8px color-mix(in srgb, var(--scope) 22%, transparent); } }
@media (prefers-reduced-motion: reduce) { .coach-ring { animation: none; } }
</style>
