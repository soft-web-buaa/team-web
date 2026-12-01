// 听见校园 · 此刻电台（2026-11-29，组长：进站以后要自己响起来，但要有暂停，让用户自己选）。
// 一张接一张放「此刻前后 45 分钟」里录下的声音：真实录音先放，史料其次，示意最后；这一次进站放过的先不重复。
// 放完歇 6 秒再换下一张（声场散开、刻槽停稳）。前后 45 分钟里都没有录音时就安静着，不拿别的钟点的来凑，一分钟后再看一次。
// 12-01 组长：自动放的尽量是真的、别放听不清的。史料没有钟点（hour 是空的），原来一张也进不了电台：算「钟点不详」，哪个钟点都能放；
//   真实录音先放，没有了就史料和这个钟点的示意一张换一张（只放史料的话换到哪个钟点都一样）；换盘以后头一张是那个钟点的；
//   示意里合成的人声嘈杂（没有字）和脚步（太轻）不进电台；史料里噪声底压过人声的 6 段也不进（ffmpeg astats 量的，平均电平减噪声底 < 2.5 dB）。手动点开照样能听。
// 电台不拨整站的钟：放的就是此刻的声音，天色一直是此刻的。
// 让开：用户自己放了别的（列表、那一晚、合辑、随手放）或者开始刻，电台就关掉；离开首页时放完手上这张就不再接下一张，回到首页接着放。
import { reactive, watch } from 'vue';
import { L, play, isPublic } from './library.js';
import { clock, goHour, backToNow, cnHour } from './clock.js';
import { Q, stopQueue } from './albums.js';
import * as stage from '../stage/stage.js';

export const WIN = 0.75, GAP = 6000;
// phase：play 正在放一张 / gap 两张之间歇着 / idle 没在排（停了、离开首页、或这个钟点是空的）
// disc：盘心钟点牌上现在是哪个整点；at：用户自己换到的整点（null = 跟着此刻）；swapping：正在换盘
export const R = reactive({ on: false, paused: false, held: false, quiet: false, id: null, hour: null, phase: 'idle', disc: Math.floor(clock.now), at: null, swapping: false });
const heard = new Set();
let timer = 0, seq = 0, swapT = 0;
const tuned = () => (R.at ?? clock.now);   // 电台调在哪个钟点：自己换过盘就是那个整点，不然跟着此刻
const near = (e) => { const x = Math.abs(e.hour - tuned()) % 24; return Math.min(x, 24 - x); };
let lastAlt = 'archival';   // 上一张不是真实录音的那张是史料还是示意：下一张换另一种
const rank = (e) => (e.tier === 'real' ? 0 : e.tier === lastAlt ? 2 : 1);
const MUTE_SYNTH = new Set(['voice', 'move']);
const MUTE_ARC = new Set(['arc-oral-ep5-004', 'arc-oly-o04', 'arc-oly-o03', 'arc-radio-r03', 'arc-oral-ep3-804', 'arc-oly-o06']);
/** 能不能自己放（电台、播放一天）：真实录音都行；史料去掉噪声大的；示意去掉合成人声和脚步 */
export const autoOk = (e) => e.tier === 'real' || (e.tier === 'archival' ? !MUTE_ARC.has(e.id) : !(e.synth && MUTE_SYNTH.has(e.synth.v)));
/** 此刻前后 45 分钟里能放的，加上钟点不详的史料。 */
export const pool = () => L.entries.filter((e) => isPublic(e) && !e.locked && autoOk(e) && (e.tier === 'archival' ? !!e.url : e.hour != null && near(e) <= WIN));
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
  if (e.tier !== 'real') lastAlt = e.tier;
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
  if (c && c.playing && e && e.id === c.id) { clearTimeout(timer); const my = ++seq; heard.add(e.id); R.id = e.id; R.hour = e.hour; R.phase = 'play'; follow(e, my); return; }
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
// —— 换盘（组长 2026-11-29）：整点自己换一张（等手上那张放完）；也可以自己换：换盘键换到下一个整点，拨盘沿拨到哪个整点就换哪张。
//    自己换的时候全站的天色跟着拨过去，电台开起来放那个钟点的；换回此刻所在的整点、或者按「回到此刻」，就又跟着此刻走 ——
async function swapTo(h, { manual = false } = {}) {
  h = ((Math.round(h) % 24) + 24) % 24;
  clearTimeout(timer); clearTimeout(swapT);
  const my = ++seq;
  if (manual) {
    R.on = true; R.paused = false; R.id = null;
    if (h === Math.floor(clock.now)) { R.at = null; backToNow(2400); }
    else { R.at = h; goHour(h, { source: 'pick', label: `换盘 · ${cnHour(h)}`, dur: 4800 }); }
  }
  R.swapping = true; R.disc = h; R.phase = 'idle'; R.quiet = false; lastAlt = 'archival';
  await stage.swapDisc(h);
  R.swapping = false;
  if (my !== seq) return;
  if (R.at == null && Math.floor(clock.now) !== R.disc) { trySwap(); return; }   // 换的这几秒里又过了整点
  step();
}
export const swapNext = () => swapTo(R.disc + 1, { manual: true });
/** 整点到了：手上有一张在放（或者正在刻）就等它完，再换。 */
function trySwap() {
  clearTimeout(swapT);
  if (R.at != null || R.swapping) return;
  const h = Math.floor(clock.now);
  if (h === R.disc) return;
  if (!stage.isBuilt() || stage.cutting() || stage.playing()) { swapT = setTimeout(trySwap, 1000); return; }
  swapTo(h);
}
watch(() => Math.floor(clock.now), trySwap);
watch(() => clock.source, (s) => { if (s === 'now' && R.at != null) { R.at = null; if (!R.swapping && Math.floor(clock.now) !== R.disc && !stage.cutting()) swapTo(Math.floor(clock.now)); } });
stage.on('dial', (h) => swapTo(h, { manual: true }));
watch(() => L.playing && L.playing.id, (id) => { if (R.on && id && id !== R.id) stopRadio(); });
if (typeof window !== 'undefined') window.__radio = R;
