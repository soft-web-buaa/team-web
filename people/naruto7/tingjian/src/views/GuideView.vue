<script setup>
// 说明（组长 12-02：有的东西我们不交代，用户并不知道）：两个动作、四个板块、藏起来的东西。
// 藏起来的那些像游戏里的彩蛋提示：只说在哪附近、怎么起个头，不说穿。找到了自己勾上，勾的只记在这台设备上
import { ref, computed } from 'vue';
import Paper from '../components/Paper.vue';

const EGGS = [
  { id: 'shutter', name: '不写字的钮', hint: '唱机上有一颗钮，一个字都没写。偶尔会有一道光从它身上扫过，那是在叫你。' },
  { id: 'hour', name: '整点', hint: '整点那一下别眨眼，唱机会自己换一张盘。等不及的话，去拨唱片最外面那一圈字。' },
  { id: 'lathe', name: '刻刀', hint: '按住刻的时候，凑近看唱头底下。它真的在切，切下来的东西还是热的。' },
  { id: 'scratch', name: '倒着放', hint: '唱片转着的时候，试试用手按住它。往回拽也行。' },
  { id: 'inlay', name: '贝片', hint: '进站那四扇屏风上的贝片，会跟着你的鼠标换颜色。老先生开口说话的时候，再盯着它们看一会儿。' },
  { id: 'planes', name: '三架飞机', hint: '航空航天博物馆南边的空地上停着三架飞机。很小，要凑得很近。', to: '/place/XY05', go: '去博物馆' },
  { id: 'sand', name: '沙', hint: '这台唱机还藏着一块铝板和一把沙。音乐厅那一页知道怎么叫它出来，你刚录完的那段声音也知道。', to: '/sand', go: '不找了，直接去' },
  { id: 'ears', name: '耳机', hint: '戴上耳机放一段声音，转一转视角。再躲到一栋楼后面去听听。' },
  { id: 'evening', name: '那一晚', hint: '有人在一个晚上走了好几个地方，一路都录了下来。首页偶尔会出现一张卡片，请你跟着走一遍。' },
  { id: 'later', name: '后来', hint: '刻一张，过几天再回来听。你可以在它下面续一句「后来」，年轮里那颗星会多长一圈。' },
  { id: 'capsule', name: '封起来', hint: '刻完的时候，可以把它封到某一天。在那之前，连你自己也打不开。' },
  { id: 'mix', name: '叠成一张', hint: '社区的合辑里有一颗按钮，能把好几个人的十秒压进同一道刻纹，一起响。', to: '/community', go: '去社区' },
  { id: 'stars', name: '星星往哪飞', hint: '社区里有一张数据地图。从星云换成声穹的时候，看那些星星飞去了哪。', to: '/community?map=data', go: '去数据地图' },
  { id: 'crate', name: '木箱', hint: '「我的」里有一只木箱，可以像在唱片店里那样一张一张地翻。', to: '/shelf', go: '直接去' },
  { id: 'dial', name: '拨钟', hint: '在网址最后加上 ?h=21，整座校园会被拨到晚上九点。别的钟点也行。', href: '?h=21#/', go: '拨到九点' },
];
const KEY = 'tj-eggs';
const load = () => { try { return new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { return new Set(); } };
const got = ref(load());
const n = computed(() => EGGS.filter((e) => got.value.has(e.id)).length);
function toggle(id) {
  const s = new Set(got.value);
  if (s.has(id)) s.delete(id); else s.add(id);
  got.value = s;
  try { localStorage.setItem(KEY, JSON.stringify([...s])); } catch { /* 隐私模式 */ }
}
</script>

<template>
  <Paper label="说明">
    <p class="kicker">说明 · 怎么用这台留声机</p>
    <h1 class="h1">会两个动作<br>就够了</h1>
    <p class="lede">校园坐在唱片中间，外圈的刻纹一个学期一带。每一张盘，是某个人在某个地方、某个钟点留下的十秒。</p>

    <p class="h3">两个动作</p>
    <dl class="two">
      <dt>听</dt><dd>点一栋楼，或者点纸上的任何一张盘。首页的电台会自己放此刻前后的声音。</dd>
      <dt>刻</dt><dd>按住底下那颗钮，录十秒，松手就刻好了。手里有录好的，点旁边的「传一段」。地点、一句话、落款都可以刻完再补。</dd>
    </dl>

    <p class="h3">四个板块</p>
    <dl class="two">
      <dt>留声机</dt><dd>何处：此刻这个钟点，校园各处留下了什么声音。</dd>
      <dt>社区</dt><dd>众人：别人听见了什么，帖子、合辑、接力，还有一张会变形的数据地图。</dd>
      <dt>年轮</dt><dd>何时：一天、一学年、一代人，三种尺度看声音怎么堆起来。</dd>
      <dt>我的</dt><dd>我：我刻的盘、收藏、谁回应了我。想换设备，就用学号盖个章。</dd>
    </dl>

    <p class="h3">人声</p>
    <p class="fine">刻好、发出去之前，网站在你的设备上听一遍有没有人在说话。有，就默认把那几段磨掉：听得出有人在说话，听不出是谁、说了什么，原声不出这台设备。要留原声，得自己确认说话的人都同意。别人的盘录到了不该录的，点「举报这张」，三个人举报先收起。</p>

    <p class="h3">藏起来的东西 · 找到 {{ n }} / {{ EGGS.length }}</p>
    <p class="fine">下面只给提示，不说穿。找到了，自己勾上。</p>
    <ol class="eggs">
      <li v-for="(e, i) in EGGS" :key="e.id" :class="{ got: got.has(e.id) }">
        <span class="no">{{ String(i + 1).padStart(2, '0') }}</span>
        <div>
          <b>{{ e.name }}</b>
          <p>{{ e.hint }}</p>
          <p class="acts">
            <button type="button" class="link fine" :aria-pressed="got.has(e.id)" @click="toggle(e.id)">{{ got.has(e.id) ? '找到了 ✓' : '找到了？' }}</button>
            <RouterLink v-if="e.to" class="link fine" :to="e.to">{{ e.go }}</RouterLink>
            <a v-else-if="e.href" class="link fine" :href="e.href">{{ e.go }}</a>
          </p>
        </div>
      </li>
    </ol>
    <hr class="rule">
    <p class="fine">数据从哪来、声音存在哪、怎么删，见<RouterLink to="/about">关于</RouterLink>。</p>
  </Paper>
</template>

<style scoped>
.two { display: grid; grid-template-columns: 4.5em 1fr; gap: 8px 12px; margin: 0; }
.two dt { font: 15px/1.6 var(--f-show); letter-spacing: .08em; }
.two dd { margin: 0; font-size: 14px; line-height: 1.65; color: var(--ink-2); }
.eggs { list-style: none; padding: 0; margin: 12px 0 0; display: grid; gap: 14px; }
.eggs li { display: grid; grid-template-columns: 2.2em 1fr; gap: 10px; }
.eggs .no { font: 13px/1.6 var(--f-ui); font-variant-numeric: tabular-nums; color: var(--ink-2); }
.eggs b { font: 15px/1.5 var(--f-show); letter-spacing: .06em; }
.eggs p { margin: 2px 0 0; font-size: 14px; line-height: 1.65; color: var(--ink-2); }
.eggs .acts { display: flex; gap: 14px; margin-top: 4px; }
.eggs li.got b { color: var(--scope-ink); }
.eggs li.got .no { color: var(--scope-ink); }
</style>
