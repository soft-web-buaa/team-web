<script setup>
// 留声机（何处）：舞台是主角，纸只留一小张。写的是这台唱机此刻在说什么：
// 「这个钟点，别的年份的人听见过什么」——同一个钟点，不同年份，就是这个网站的那一句话。
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import Paper from '../components/Paper.vue';
import DiscRow from '../components/DiscRow.vue';
import EchoBand from '../components/EchoBand.vue';
import Evening from '../components/Evening.vue';
import { L, shuffle, siteCounts, isPublic, whenText, byline, evenings } from '../lib/library.js';
import { clock, fmtHour, cnHour, backToNow } from '../lib/clock.js';
import * as stage from '../stage/stage.js';
import { R, startRadio, toggleRadio, swapNext } from '../lib/radio.js';
import { ref } from 'vue';

const close = ref(false);
// 这一页写的钟点：自己换过盘就是换到的那个整点，不然是此刻
const atHour = computed(() => (R.at ?? clock.now));
const radioName = computed(() => (R.at != null ? `${cnHour(R.at)}这张盘` : '此刻电台'));
const sameHour = computed(() => {
  void L.version;
  const h = atHour.value, d = (e) => { const x = Math.abs(e.hour - h); return Math.min(x, 24 - x); };
  const near = L.entries.filter((e) => e.hour != null && isPublic(e) && d(e) < 0.75);
  const bySem = new Map();
  // 同一学期只留一张：真实录音优先（有人真的在那儿听见过），其次史料，最后示意；同档里钟点近的先
  const rank = (e) => (e.tier === 'real' ? 0 : e.tier === 'archival' ? 1 : 2);
  for (const e of near.sort((a, b) => rank(a) - rank(b) || d(a) - d(b))) if (!bySem.has(e.semester)) bySem.set(e.semester, e);
  return [...bySem.values()].sort((a, b) => String(b.semester).localeCompare(String(a.semester))).slice(0, 5);
});
// 这个钟点附近没有真录音时（比如下午），把钟点最近的一张真录音钉在第一行：任何时候打开，第一张都是真的
const realPin = computed(() => {
  void L.version;
  if (sameHour.value.some((e) => e.tier === 'real')) return null;
  const h = atHour.value, d = (e) => { const x = Math.abs(e.hour - h); return Math.min(x, 24 - x); };
  return L.entries.filter((e) => e.tier === 'real' && e.hour != null && isPublic(e)).sort((a, b) => d(a) - d(b))[0] || null;
});
const pinMeta = (e) => ['最近的真录音', e.place, whenText(e), byline(e)].filter(Boolean).join(' · ');
const c = computed(() => { void L.version; return siteCounts(); });
const hasEvening = computed(() => { void L.version; return evenings().length > 0; });
function zoom() { close.value = !close.value; stage.zoomGroove(close.value); }
</script>

<template>
  <Paper slim label="留声机">
    <!-- 首屏先给一个人走过的一晚（真录音）；没有这样的一晚时，钟点那一段顶上来当标题 -->
    <Evening hero />
    <p class="kicker" :style="{ marginTop: hasEvening ? '26px' : 0 }">学院路 · {{ R.at != null ? '换到' : '此刻' }} {{ fmtHour(atHour) }}</p>
    <component :is="hasEvening ? 'h2' : 'h1'" :class="hasEvening ? 'h3' : 'h1'" :style="hasEvening ? '' : 'font-size: 30px'">{{ cnHour(atHour) }}，这里放过这些声音</component>
    <p class="lede">同一个钟点，不同年份的人在同一个地方听见的十秒。点一栋楼进去，或者按住外圈的刻纹搓一搓。</p>
    <p class="fine radio">
      <template v-if="R.on && R.quiet">{{ radioName }}开着，但前后 45 分钟里还没有人录过，先安静着。</template>
      <template v-else-if="R.on">{{ radioName }}开着：这些声音会一张接一张自己放下去。<button type="button" class="link" @click="toggleRadio">{{ R.paused ? '接着放' : '暂停' }}</button></template>
      <template v-else><button type="button" class="link" @click="startRadio">听此刻电台</button>：这些声音一张接一张自己放下去。</template>
    </p>
    <p class="fine swap">
      <template v-if="R.swapping">正在换盘：唱臂回到架上，后沿的片仓里取出{{ cnHour(R.disc) }}那一片，从侧面滑进来，光幕扫过的地方先换成{{ cnHour(R.disc) }}的光。</template>
      <template v-else>每到整点自己换一张。等不及可以<button type="button" class="link" @click="swapNext">换到{{ cnHour(R.disc + 1) }}</button>，或者按住唱盘最外面那圈刻着地支的钟拨一拨，拨到哪个钟点就换哪张<template v-if="R.at != null">；<button type="button" class="link" @click="backToNow()">回到此刻</button></template>。</template>
    </p>
    <ol class="discs">
      <DiscRow v-if="realPin" :key="realPin.id" :e="realPin" :meta="pinMeta(realPin)" />
      <DiscRow v-for="e in sameHour.slice(0, realPin ? 4 : 5)" :key="e.id" :e="e" />
    </ol>
    <p v-if="!sameHour.length" class="fine">这个钟点还没有人留下声音。按住下面那颗钮，你就是第一张。</p>
    <EchoBand />
    <div class="row" style="margin-top: 18px">
      <button type="button" class="btn small ghost" @click="shuffle()">随手放一张</button>
      <button type="button" class="btn small ghost" :aria-pressed="close" @click="zoom">{{ close ? '退回来' : '凑近看刻槽' }}</button>
    </div>
    <p v-if="close" class="fine">刻槽一左一右的摆动，是照这段声音的真实波形刻的（每秒 8000 个点），跟真唱片一样，不是装饰纹。</p>
    <hr class="rule">
    <p class="fine">馆里 {{ c.total }} 张：{{ c.real }} 张真实录音，{{ c.archival }} 段史料，{{ c.concept }} 张示意（页面合成的声音，不算人数）。<RouterLink to="/about">数据从哪来</RouterLink></p>
  </Paper>
</template>

<style scoped>
</style>
