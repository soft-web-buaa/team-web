<script setup>
// 广场里的一个帖子：谁、何时、在哪、什么心情、一段话、附的那段声音、#话题，下面是回复数、共鸣、我也是。点正文进楼。
import { computed } from 'vue';
import DiscMini from './DiscMini.vue';
import { countsOf, ago, topicName, react } from '../lib/community.js';
import { L, entryById, play, title, say, signature } from '../lib/library.js';
import { moodName } from '../lib/topics.js';
import { hourColor } from '../lib/wave.js';

const p = defineProps({ post: Object, full: Boolean });
const emit = defineEmits(['open', 'topic']);
const c = computed(() => countsOf(p.post));
const snd = computed(() => (p.post.soundId ? entryById(p.post.soundId) : null));
const place = computed(() => (p.post.placeId ? L.placeById.get(p.post.placeId) : null));
const who = computed(() => {
  const a = p.post.author;
  const s = a ? signature(a) : '';
  return s && s !== '未落款' ? s : '没落款的人';
});
const on = (t) => c.value.my.includes(t);
// 名字前那颗点是发帖那个钟点的天色，和盘的纸签同一套颜色
const dot = computed(() => hourColor(new Date(p.post.at).getHours()));
async function hit(type) {
  try { await react(p.post.id, type, p.post.demo ? c.value : p.post); } catch (e) { say(e.message); }
}
</script>

<template>
  <article class="post" :class="{ full, relay: post.relayIndex }">
    <header>
      <i class="dot" :style="{ background: dot }" aria-hidden="true"></i>
      <span class="who">{{ who }}</span>
      <span v-if="post.demo" class="tier">示例</span>
      <span v-if="post.mine" class="tier real">我</span>
      <span class="m">{{ ago(post.at) }}<template v-if="place"> · {{ place.name }}</template><template v-if="post.mood"> · {{ moodName(post.mood) }}</template></span>
      <span v-if="post.relayIndex" class="baton">第 {{ post.relayIndex }} 棒</span>
    </header>
    <button type="button" class="text" :class="{ clamp: !full }" @click="emit('open', post)">{{ post.text }}</button>
    <button v-if="snd" type="button" class="snd" :class="{ on: L.playing && L.playing.id === snd.id }" @click="play(snd)">
      <DiscMini :e="snd" :size="30" />
      <span><b>{{ title(snd) }}</b><i>{{ snd.place }} · {{ snd.tier === 'real' ? '真实录音' : snd.tier === 'archival' ? '史料' : '示意' }}</i></span>
    </button>
    <div v-if="post.topics.length" class="tags">
      <button v-for="t in post.topics" :key="t" type="button" class="ttag" @click="emit('topic', t)">#{{ topicName(t) }}</button>
    </div>
    <footer>
      <button type="button" class="act" @click="emit('open', post)">回复{{ c.replies ? ` ${c.replies}` : '' }}</button>
      <button type="button" class="act" :class="{ on: on('hug') }" :aria-pressed="on('hug')" @click="hit('hug')">共鸣{{ c.hug ? ` ${c.hug}` : '' }}</button>
      <button type="button" class="act" :class="{ on: on('same') }" :aria-pressed="on('same')" @click="hit('same')">我也是{{ c.same ? ` ${c.same}` : '' }}</button>
    </footer>
  </article>
</template>

<style scoped>
.post { padding: 18px 0 14px; border-top: 1px solid var(--hair); }
.post.relay { box-shadow: inset 3px 0 0 var(--scope); padding-left: 12px; }
/* 头部只占一行：名字、示例、在哪什么心情；写不下就把后面那段截掉 */
header { display: flex; align-items: center; gap: 7px; min-width: 0; font-size: 12px; color: var(--ink-2); }
.dot { flex: none; width: 9px; height: 9px; border-radius: 50%; box-shadow: inset 0 0 0 1px rgb(0 0 0 / .12); }
.who { flex: none; font-weight: 600; color: var(--ink); font-size: 13px; }
header .tier { flex: none; }
header .m { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.baton { flex: none; margin-left: auto; font: 600 12px var(--f-ui); padding: 2px 7px; border-radius: 999px; background: var(--scope); color: #2A2104; }
.text { display: block; width: 100%; text-align: left; border: 0; background: none; padding: 10px 0 0; font: 16px/1.7 var(--f-show); color: var(--ink); white-space: pre-wrap; transition: color .16s; }
.text:hover { color: color-mix(in srgb, var(--ink) 78%, var(--ink-2)); }
.text.clamp { display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
.snd { display: flex; align-items: center; gap: 10px; width: 100%; margin: 12px 0 0; padding: 7px 10px 7px 7px; border-radius: 999px; border: 1px solid var(--hair); background: var(--wash); text-align: left; transition: border-color .16s, background-color .16s; }
.snd:hover { border-color: var(--ink-2); background: color-mix(in srgb, var(--wash) 60%, var(--paper)); }
.snd.on { border-color: var(--scope); }
.snd b { display: block; font: 14px/1.3 var(--f-show); }
.snd i { display: block; font-style: normal; font-size: 12px; color: var(--ink-2); }
/* 话题是小签；回复、共鸣、我也是是带边的小胶囊（原来是一行灰字，看不出能按） */
.tags { display: flex; flex-wrap: wrap; gap: 6px; margin: 12px 0 0; }
.ttag { height: 26px; padding: 0 10px; border-radius: 3px; border: 1px solid var(--hair); background: var(--wash); font-size: 12px; letter-spacing: .02em; color: var(--ink-2); transition: border-color .16s, color .16s; }
.ttag:hover { border-color: var(--ink-2); color: var(--ink); }
footer { display: flex; gap: 6px; margin: 12px 0 0; }
.act { height: 30px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--hair); background: none; font-size: 13px; color: var(--ink-2); transition: transform .16s var(--ease), background-color .16s, border-color .16s, color .16s; }
.act:hover { border-color: var(--hair); background: var(--wash); color: var(--ink); }
.act:active { transform: scale(.98); }
.act.on { background: var(--ink); color: var(--paper); }
@media (max-width: 760px) { .act { height: 44px; padding: 0 14px; } .ttag { height: 32px; } }
</style>
