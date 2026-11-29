// 听见校园 · 此刻电台（2026-11-29，组长：进站以后要自己响起来，但要有暂停，让用户自己选）。
// 一张接一张放「此刻前后 45 分钟」里录下的声音：真实录音先放，史料其次，示意最后；这一次进站放过的先不重复。
// 放完歇 6 秒再换下一张（声场散开、刻槽停稳）。前后 45 分钟里都没有录音时就安静着，不拿别的钟点的来凑，一分钟后再看一次。
// 电台不拨整站的钟：放的就是此刻的声音，天色一直是此刻的。
// 让开：用户自己放了别的（列表、那一晚、合辑、随手放）或者开始刻，电台就关掉；离开首页时放完手上这张就不再接下一张，回到首页接着放。
import { reactive, watch } from 'vue';
import { L, play, isPublic } from './library.js';
import { clock } from './clock.js';
import { Q, stopQueue } from './albums.js';
import * as stage from '../stage/stage.js';

export const WIN = 0.75, GAP = 6000;
// phase：play 正在放一张 / gap 两张之间歇着 / idle 没在排（停了、离开首页、或这个钟点是空的）
export const R = reactive({ on: false, paused: false, held: false, quiet: false, id: null, hour: null, phase: 'idle' });
const heard = new Set();
let timer = 0, seq = 0;
const near = (e) => { const x = Math.abs(e.hour - clock.now) % 24; return Math.min(x, 24 - x); };
const rank = (e) => (e.tier === 'real' ? 0 : e.tier === 'archival' ? 1 : 2);
/** 此刻前后 45 分钟里能放的。 */
export const pool = () => L.entries.filter((e) => e.hour != null && isPublic(e) && !e.locked && near(e) <= WIN);
function nextOne() {
  const all = pool();
  if (!all.length) return null;
  let fresh = all.filter((e) => !heard.has(e.id));
  if (!fresh.length) { heard.clear(); if (R.id) heard.add(R.id); fresh = all.filter((e) => !heard.has(e.id)); if (!fresh.length) fresh = all; }
  const best = Math.min(...fresh.map(rank)), top = fresh.filter((e) => rank(e) === best);
  return top[Math.floor(Math.random() * top.length)];
}
async function step() {
  clearTimeout(timer);
  const my = ++seq;
  if (!R.on || R.paused || R.held) { R.phase = 'idle'; return; }
  const c = stage.clip();
  if (stage.cutting() || (R.id && c && c.id !== R.id)) { stopRadio(); return; }   // 有人在刻，或者盘上换成了别的
  const e = nextOne();
  R.quiet = !e;
  if (!e) { R.phase = 'idle'; timer = setTimeout(step, 60000); return; }
  heard.add(e.id); R.id = e.id; R.hour = e.hour; R.phase = 'play';
  if (Q.list.length) stopQueue();
  // 先装盘不出声，装好了还轮得到它（没被暂停、没被关掉）再落针：装盘那一两百毫秒里按了暂停，就一声都不出
  await play(e, { hour: false, auto: false });
  if (my !== seq) return;
  await stage.seek(0);
  if (my !== seq) return;
  follow(e, my);
}
/** 盯着正在放的这一张，放完歇 GAP 再换下一张；中途盘上换成了别的就让开。 */
function follow(e, my) {
  const dur = Math.min(e.seconds || 10, 10);
  const tick = () => {
    if (my !== seq) return;
    const k = stage.clip();
    if (!L.playing || L.playing.id !== e.id || !k || k.id !== e.id) { stopRadio(); return; }
    if (stage.ended() || stage.position() >= dur - 0.15) { R.phase = 'gap'; timer = setTimeout(step, GAP); return; }
    timer = setTimeout(tick, 200);
  };
  timer = setTimeout(tick, 500);
}
/** 进站时屏风上按住听的那一段（口述）还在放：先让它放完，歇一会儿再接此刻的声音。 */
export function startRadio() {
  R.on = true; R.paused = false;
  const c = stage.clip(), e = L.playing;
  if (c && c.playing && e && e.id === c.id) { clearTimeout(timer); const my = ++seq; R.id = e.id; R.hour = e.hour; R.phase = 'play'; follow(e, my); return; }
  step();
}
export function stopRadio() { R.on = false; R.paused = false; R.quiet = false; R.phase = 'idle'; clearTimeout(timer); seq++; }
/** 播放条上那颗钮：电台开着时就是电台的暂停。正放着一张就停在这一张里，歇着的时候就不再接下一张。 */
export function toggleRadio() {
  if (!R.on) { startRadio(); return; }
  const c = stage.clip(), mine = !!(c && c.id === R.id);
  if (!R.paused) {
    R.paused = true;
    if (mine && stage.playing()) { stage.toggle(); return; }              // 正放着：停在这一张里
    if (R.phase === 'play' && !mine) heard.delete(R.id);                    // 还在装盘：这张不算放过
    clearTimeout(timer); seq++; R.phase = 'idle';                           // 歇着或在装盘：不再接下一张
    return;
  }
  R.paused = false;
  const dur = Math.min((L.playing && L.playing.seconds) || 10, 10);
  if (mine && R.phase === 'play' && !stage.ended() && stage.position() < dur - 0.15) { stage.toggle(); return; }   // 停在一张里的：接着放
  step();
}
/** 离开首页：手上这张放完就不接了；回到首页接着放。 */
export function holdRadio(v) {
  R.held = !!v;
  if (!R.held && R.on && !R.paused && R.phase === 'idle') { clearTimeout(timer); timer = setTimeout(step, 1200); }
}
watch(() => L.playing && L.playing.id, (id) => { if (R.on && id && id !== R.id) stopRadio(); });
if (typeof window !== 'undefined') window.__radio = R;
