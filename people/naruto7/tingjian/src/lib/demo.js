// 听见校园 · 演示模式（?demo）：给答辩现场的幻灯片当遥控器。
// 父窗口（幻灯片）用 postMessage 发 { tj:'demo', cmd, args }，这里按命令把站里的真流程走一遍，
// 每一步回 ack，看完回 done；录音另回 rec / rec-ready / rec-ok / rec-fail。事件同时 postMessage 给父窗口、
// 并以 CustomEvent('tj-demo') 派到本窗口，走查脚本两种都能听。
// 只在 URL 带 demo 时由 main.js 动态载入，正常访客一个字节都不多下。
import { nextTick } from 'vue';
import router from '../router.js';
import { ui } from './ui.js';
import { L, entryById, play, evenings } from './library.js';
import { Q, stopQueue } from './albums.js';
import { stopRadio } from './radio.js';
import { clock, goHour, backToNow, cnHour } from './clock.js';
import * as stage from '../stage/stage.js';
import * as audio from './audio.js';
import { loudestOfPcm } from './voiceprint.js';
import { SNAP, shoot, close as closeSnap } from './snap.js';
import { seasonOf } from '../kesheng/web/plan3d/model.js';
import { walkBegin, walkStep, walkFinish } from './walk.js';

const PARENT = window.parent !== window;      // 在 iframe 里：键交给幻灯片，不再自己走命令
const LIVE_KEY = 'tj-demo-live';              // 刚刻的那张盘的 id，收尾时放它
const EVENING_PIN = 'ds-sy-paiqiu-1126';      // 11-26 那一晚的锚点
const BELL_UP = 'ds-ltn-zhulou-shangke';
const BELL_DOWN = 'ds-ltn-zhulou-xiake';
const BELL_SPARE = 'ds-sy-zuqiu-1124';
let lastPeak = 0;                             // 最近一次录音最响的频率：沙画没有给 peak 时用它
let recDraft = { place: 'XY16', note: '答辩现场的三下掌声' };   // rec-open 定下的地点和一句话，rec-start 接着用
let token = null;                             // 正在跑的命令；新命令作废旧命令，stop 立刻生效
let keyIdx = -1;                              // 独立全屏时走到第几步

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dead = (t) => !!(t && t.cancelled);
/** 可被 stop 打断的等：停了就马上返回 false，不再往下走。 */
function sleepT(ms, t) {
  return new Promise((r) => {
    const t0 = performance.now();
    const tick = () => {
      if (dead(t)) return r(false);
      const k = performance.now() - t0;
      if (k >= ms) return r(true);
      setTimeout(tick, Math.min(250, ms - k));
    };
    tick();
  });
}
async function waitFor(fn, ms = 8000, t = null) {
  const t0 = performance.now();
  while (performance.now() - t0 < ms) {
    if (dead(t)) return false;
    let ok = false;
    try { ok = !!fn(); } catch { ok = false; }
    if (ok) return true;
    await sleep(80);
  }
  return false;
}
function blur() { try { const a = document.activeElement; if (a && a.blur) a.blur(); } catch { /* 没有焦点 */ } }
function fire(el, type) {
  el.dispatchEvent(new PointerEvent(type, { button: 0, buttons: type === 'pointerdown' ? 1 : 0, bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
}
function stopAll() {
  try { stopQueue(); } catch { /* 没在排队 */ }
  try { stopRadio(); } catch { /* 没开电台 */ }
  try { stage.setMotor(false); } catch { /* 舞台还没搭好 */ }
  try { closeSnap(); } catch { /* 没有相纸 */ }
}
const stageReady = () => !!(window.__stage && window.__stage.revealed);
const frameOk = () => !!(window.__stage && window.__stage.frames > 0);

// ====================================================================================
// 回话：父窗口 + 本窗口的 CustomEvent
// ====================================================================================
function emit(ev) {
  const m = { tj: 'demo', ...ev };
  if (PARENT) { try { window.parent.postMessage(m, '*'); } catch { /* 父窗口不在了 */ } }
  window.dispatchEvent(new CustomEvent('tj-demo', { detail: m }));
}
/** 一页只发一次 ready；刷新会重新载入本模块，自然再发一次。 */
async function boot() {
  const t0 = performance.now();
  while (performance.now() - t0 < 45000) {
    if (L.failed) break;
    if (L.ready && frameOk()) break;
    await sleep(80);
  }
  emit({ ev: 'ready', entered: !ui.screen && stageReady() });
}
boot();

// ====================================================================================
// 屏风 / 路由：所有命令先把站「打开」，再走到该去的地方
// ====================================================================================
/** 屏风还挡着就走快捷路径（不听，直接进去）；进去后把自动电台关掉，免得自己响起别的盘。 */
async function ensureStage(t) {
  if (ui.screen) {
    const skip = document.querySelector('.screen .skip');
    if (skip) skip.click();
    else { ui.screen = false; try { stage.reveal({ quick: true }); } catch { /* 舞台没搭好 */ } }
    await waitFor(() => !ui.screen, 5000, t);
    stopRadio();
  }
  if (!stageReady()) {
    try { stage.reveal({ quick: true }); } catch { /* 舞台没搭好 */ }
    await waitFor(stageReady, 4000, t);
  }
  if (!(await waitFor(frameOk, 5000, t))) return false;
  return !dead(t);
}
async function goRoute(path, mode, t) {
  if (router.currentRoute.value.path !== path) { try { await router.push(path); } catch { /* 同一个路由 */ } }
  await waitFor(() => router.currentRoute.value.path === path, 6000, t);
  await sleep(80);
  await waitFor(() => !window.__stage || window.__stage.mode === mode, 6000, t);
  await waitFor(() => !stage.flying(), 5000, t);
  if (dead(t)) return false;
  await sleep(120);
  return true;
}
async function home(t) { return goRoute('/', 'home', t); }
// 大班展示（12-09）屏风线路：先把钟拨到 a.h，不回此刻，下一站接着拨。wait 为假时不等颜色走完
async function toHour(a, t, wait = true) {
  const h = Number(a.h);
  if (a.h == null || !Number.isFinite(h)) return true;
  goHour(h, { source: 'pick', label: cnHour(h), dur: 1400 });
  return wait ? sleepT(1500, t) : !dead(t);
}
// 进楼会自动放这栋楼的一张盘；线路上只放挑过的史料，等它响起来就关掉（1.5 秒没响也关一次）
async function hush(t) { await waitFor(() => stage.playing(), 1500, t); stopAll(); }

function pick(list) { for (const id of list) { const e = id && entryById(id); if (e) return e; } return null; }
async function startClip(e, t) {
  try { await play(e); } catch { return false; }
  return waitFor(() => { const c = stage.clip(); return !!(c && c.id === e.id && (stage.playing() || stage.ended())); }, 6000, t);
}
/** 等这一张自然放完（唱针到末尾、电机断电）；超时就报错，别让幻灯片一直等。 */
async function waitEnd(e, t) {
  const dur = Math.min(e.seconds || 10, 10);
  const ok = await waitFor(() => {
    const c = stage.clip();
    if (!c || c.id !== e.id) return false;
    return stage.ended() || (!stage.playing() && stage.position() >= Math.max(0, dur - 0.25));
  }, dur * 1000 + 20000, t);
  if (!ok && !dead(t)) throw new Error('这一段没有正常放完');
}

// ====================================================================================
// 命令
// ====================================================================================
async function prep(a, t) {
  if (!(await ensureStage(t))) throw new Error('舞台还没搭好');
  await home(t);
  stopAll();
  const ids = new Set([BELL_UP, BELL_DOWN]);
  for (const ev of evenings()) if (ev.items.some((e) => e.id === EVENING_PIN)) for (const e of ev.items) ids.add(e.id);
  let n = 0, failed = 0;
  for (const id of ids) {
    const e = entryById(id);
    if (!e) continue;
    try { await audio.soundOf(e); n++; } catch { failed++; }
    if (dead(t)) return null;
  }
  stopAll();     // 解码会把 AudioContext 建起来；别让任何东西顺手响
  return { n, failed };
}

async function screen(a, t) {
  if (router.currentRoute.value.name !== 'home') {
    try { await router.push('/'); } catch { /* 已经在首页 */ }
    await waitFor(() => router.currentRoute.value.name === 'home', 6000, t);
  }
  if (!ui.screen) {
    // 重跑：把屏风重新挂上，镜头也退回刻槽（setMode('screen') 的机位就是 grooveClose）
    if (!stageReady()) { if (!(await ensureStage(t))) throw new Error('舞台还没搭好'); }
    ui.screen = true;
    await nextTick();
  }
  const ok = await waitFor(() => { const b = document.querySelector('.screen .hold'); return b && !b.disabled; }, 10000, t);
  if (!ok) throw new Error('屏风没有准备好');
  const b = document.querySelector('.screen .hold');
  const hold = Math.max(500, Math.min(9800, Number(a.hold) || 6000));
  fire(b, 'pointerdown');
  const held = await sleepT(hold, t);
  fire(b, 'pointerup');
  // 松手后 App.enter 会开此刻电台；马上关掉，屏风上那段口述自己放完就好
  stopRadio();
  if (a.quiet) stopAll();     // 线路第一站：屏风上的口述只听几秒，午那一站再完整放
  if (!held) return null;      // 被 stop 打断：松手收场，别再往下走
  if (ui.screen) { const skip = document.querySelector('.screen .skip'); if (skip) skip.click(); }
  await waitFor(() => !ui.screen, 5000, t);
  await sleep(100);
  await waitFor(() => !stage.flying(), 9000, t);
  await waitFor(stageReady, 3000, t);
  return { hold };
}

async function enter(a, t) {
  if (!(await ensureStage(t))) throw new Error('舞台还没搭好');
  await home(t);
  stopRadio();
  await waitFor(() => !ui.screen, 3000, t);
  await sleep(300);
  return { quick: true };
}

async function needle(a, t) {
  if (!(await ensureStage(t))) throw new Error('舞台还没搭好');
  await home(t);
  stopAll();
  const want = a.id ? String(a.id) : '';
  const e = pick([want, BELL_UP, BELL_SPARE]);
  if (!e) throw new Error('没有这张声片，也找不到备用铃声');
  if (!(await startClip(e, t))) throw new Error('这张声片放不出来');
  await waitEnd(e, t);
  return { id: e.id };
}

async function sweep(a, t) {
  if (!(await ensureStage(t))) throw new Error('舞台还没搭好');
  await home(t);
  stopAll();
  const hops = Math.max(1, Math.min(12, Math.round(Number(a.hops) || 4)));
  const stepMs = Math.max(400, Math.min(10000, Math.round(Number(a.stepMs) || 2200)));
  let h = clock.shown;
  for (let i = 0; i < hops; i++) {
    h = (h + 6) % 24;
    goHour(h, { source: 'pick', label: cnHour(h), dur: Math.max(120, Math.round(stepMs * 0.78)) });
    if (!(await sleepT(stepMs, t))) return null;
  }
  backToNow(Math.max(300, Math.round(stepMs * 0.7)));    // 四跳回到原处，再落回此刻，之后钟跟着真实时间走
  await sleepT(Math.max(500, stepMs * 0.7 + 200), t);
  return { hops, stepMs };
}

async function eveningCmd(a, t) {
  if (!(await ensureStage(t))) throw new Error('舞台还没搭好');
  await home(t);
  stopAll();
  const ev = evenings().find((x) => x.items.some((e) => e.id === EVENING_PIN));
  if (!ev) throw new Error('本地没有 11-26 那一晚');
  const cap = Math.max(1, Math.min(10, Number(a.cap) || 4.5));
  const items = ev.items.map((e) => ({ ...e, seconds: Math.min(e.seconds || 10, cap) }));
  walkBegin(ev);
  stage.setWalk(items.map((e) => ({ pid: e.placeId })));
  // 不走 playQueue：上限短时舞台会先于队列的轮询把电机停掉（ended 为真、playing 为假），队列会卡在等 playing。
  // 这里自己一段段放，拿 Q 让首页那张「那一晚」的卡照常显示走到第几处；用户按卡上的「停下」会清空 Q，也就停了。
  Q.list = items; Q.name = '那一晚'; Q.i = -1;
  let ok = true;
  for (let i = 0; i < items.length; i++) {
    if (dead(t) || !Q.list.length || Q.name !== '那一晚') { ok = false; break; }
    Q.i = i;
    walkStep(i); stage.walkTo(i, i ? 1700 : 1);
    try { await play(items[i], { hour: true }); } catch { ok = false; break; }
    if (dead(t)) { ok = false; break; }
    const dur = Math.min(items[i].seconds || 10, 10);
    const moved = await waitFor(() => {
      if (!Q.list.length || Q.name !== '那一晚') return true;          // 卡上按了「停下」
      if (!L.playing || L.playing.id !== items[i].id) return true;     // 被别的盘换掉了
      return stage.ended() || stage.position() >= dur - 0.12;
    }, dur * 1000 + 15000, t);
    if (!moved || !Q.list.length || Q.name !== '那一晚') { ok = false; break; }
    if (!L.playing || L.playing.id !== items[i].id) { ok = false; break; }
  }
  Q.list = []; Q.i = -1; Q.name = '';
  walkFinish(ok); stage.endWalk(); backToNow(ok ? 1600 : 800);
  if (dead(t)) return null;
  if (!ok) throw new Error('那一晚被打断了');
  await sleepT(1800, t);     // 让收尾那句和镜头退回来
  return { items: items.length, cap };
}

async function recOpen(a, t) {
  if (!(await ensureStage(t))) throw new Error('舞台还没搭好');
  await home(t);
  stopAll();
  if (ui.take) { ui.take = null; await nextTick(); }   // 上一张还没处理：重跑时清掉
  const want = String(a.place || 'XY16');
  ui.recPlace = L.placeById.has(want) ? want : 'XY16';
  recDraft = { place: ui.recPlace, note: String(a.note != null ? a.note : '答辩现场的三下掌声').slice(0, 40) };
  await nextTick();
  return { place: ui.recPlace };
}

/** 录音：真的按 Press 那颗钮（pointerdown/up），麦克风、刻槽、时长上限全走原流程。 */
async function recStart(a, t) {
  if (!(await ensureStage(t))) throw new Error('舞台还没搭好');
  await home(t);
  stopAll();
  if (ui.take) { ui.take = null; await nextTick(); }
  const want = String(a.place || recDraft.place || 'XY16');
  const place = L.placeById.has(want) ? want : 'XY16';
  const note = String(a.note != null ? a.note : recDraft.note || '答辩现场的三下掌声').slice(0, 40);
  const sec = Math.max(1, Math.min(10, Number(a.sec) || 10));
  ui.recPlace = place;
  await nextTick();
  const btn = document.querySelector('button.press');
  if (!btn) throw new Error('刻钮不在页面上');
  const fail = (why) => { if (!dead(t)) { emit({ ev: 'rec-fail', why }); t.failed = true; } };
  fire(btn, 'pointerdown');
  if (!(await waitFor(() => ui.rec.state === 'rec', 8000, t))) {
    fail(L.toast || '麦克风没有打开');
    return null;
  }
  const t0 = performance.now();
  const iv = setInterval(() => {
    const s = ui.rec.state === 'rec' ? ui.rec.n / (ui.rec.fs || 48000) : Math.min(sec, (performance.now() - t0) / 1000);
    emit({ ev: 'rec', t: Math.round(Math.max(0, Math.min(sec, s)) * 10) / 10, of: sec });
  }, 200);
  await waitFor(() => ui.rec.state !== 'rec' || ui.rec.n >= sec * ui.rec.fs, sec * 1000 + 6000, t);
  clearInterval(iv);
  if (dead(t) && ui.rec.state === 'opening') { fire(btn, 'pointerup'); await waitFor(() => ui.rec.state === 'rec', 3000); }
  if (ui.rec.state === 'rec') {
    fire(btn, 'pointerup');                      // 正常路径（hold）：松手就停
    await sleep(120);
    if (ui.rec.state === 'rec') { fire(btn, 'pointerdown'); await sleep(150); }   // 开麦期间松过手：已切成再按一次停
    if (ui.rec.state === 'rec') { fire(btn, 'pointerdown'); await sleep(150); }
  }
  if (dead(t)) return null;                      // 被停掉：麦克风已关，不再开录音卡
  if (!(await waitFor(() => !!ui.take, 5000, t))) {
    fail(L.toast || '没有拿到录音');
    return null;
  }
  ui.recPlace = place;
  await nextTick();
  const sheet = document.querySelector('.rec-sheet');
  if (!sheet) { fail('录音卡没有出现'); return null; }
  const pl = L.placeById.get(place);
  const chip = [...sheet.querySelectorAll('.places .chip')].find((b) => pl && b.textContent.trim() === pl.name);
  if (!chip) { fail('地点列表里没有这一处'); return null; }
  if (chip.getAttribute('aria-checked') !== 'true') chip.click();
  const input = sheet.querySelector('input[placeholder^="比如"]');
  if (input && input.value !== note) {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(input, note);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  await nextTick();
  const placed = chip.getAttribute('aria-checked') === 'true';
  const noted = !input || input.value === note;
  if (!placed || !noted) { fail('地点或一句话没有填上'); return null; }
  const peak = Math.round(loudestOfPcm(ui.take.pcm, ui.take.fs) || 0);
  lastPeak = peak;
  emit({ ev: 'rec-ready', peak });
  return { peak, sec };
}

async function recCarve(a, t) {
  const sheet = document.querySelector('.rec-sheet');
  const fail = (why) => { emit({ ev: 'rec-fail', why }); t.failed = true; };
  if (!sheet) { fail('没有刚刻好的这一张'); return null; }
  const before = new Set(L.entries.map((e) => e.id));
  const btn = [...sheet.querySelectorAll('.row .btn')].find((b) => b.textContent.includes('刻进馆藏'));
  if (!btn) { fail('找不到「刻进馆藏」'); return null; }
  btn.click();
  const settled = await waitFor(() => {
    const err = (document.querySelector('.rec-sheet .err') || {}).textContent || '';
    return !ui.take || !!err.trim();
  }, 30000, t);
  if (dead(t)) return null;
  const err = ((document.querySelector('.rec-sheet .err') || {}).textContent || '').trim();
  if (ui.take && err) { fail(err); return null; }
  if (!settled) { fail('发不出去'); return null; }
  const added = L.entries.find((e) => !before.has(e.id) && e.tier === 'real');
  const pending = [...L.pending].reverse().find((p) => p.kind === 'disc' && !before.has(p.id));
  const id = (added && added.id) || (pending && pending.id);
  if (!id) { fail('没有找到刚刻的那一张'); return null; }
  const queued = L.pending.some((p) => p.id === id);
  try { sessionStorage.setItem(LIVE_KEY, id); } catch { /* 隐私模式：收尾就没有现场这一张 */ }
  emit({ ev: 'rec-ok', id, queued });
  await sleep(400);
  return { id, queued };
}

async function routeOf(a, t, path, mode, name) {
  if (!(await ensureStage(t))) throw new Error('舞台还没搭好');
  await goRoute(path, mode, t);
  return { route: name };
}

async function sand(a, t) {
  if (!(await ensureStage(t))) throw new Error('舞台还没搭好');
  let peak = Number(a.peak) || 0;
  if (!peak && a.of) {    // 拿某一段史料最响的频率（和刻声单上「它最响的是」同一个算法）
    const e = entryById(String(a.of));
    if (e) { try { const s = await audio.soundOf(e); peak = Math.round(loudestOfPcm(s.pcm, s.fs)) || 0; } catch { /* 解不出来就用默认 */ } }
    if (dead(t)) return null;
  }
  peak = peak || lastPeak || 802;    // 802 Hz 落在一条清楚的节线上；有录音就用录音最响的频率
  try {
    await router.push({ path: '/sand', query: { peak: String(peak), from: '答辩现场' } });
  } catch { /* 已经在沙画 */ }
  await waitFor(() => router.currentRoute.value.path === '/sand', 6000, t);
  await sleep(120);
  await waitFor(() => !window.__stage || window.__stage.mode === 'sand', 6000, t);
  await waitFor(() => !stage.flying(), 5000, t);
  await sleep(900);     // SandView 是懒加载的：等它把振型表取回来
  return { peak };
}

async function finaleLive(a, t) {
  if (!(await ensureStage(t))) throw new Error('舞台还没搭好');
  await home(t);
  stopAll();
  let id = '';
  try { id = sessionStorage.getItem(LIVE_KEY) || ''; } catch { /* 隐私模式 */ }
  const e = id ? entryById(id) : null;
  if (!e) return { fallback: true };    // 没刻过：不演，马上让幻灯片翻页
  if (!(await startClip(e, t))) throw new Error('刚刻的那张放不出来');
  await waitEnd(e, t);
  return { id: e.id };
}

async function finaleBell(a, t) {
  if (!(await ensureStage(t))) throw new Error('舞台还没搭好');
  await home(t);
  stopAll();
  const e = pick([BELL_DOWN, BELL_UP, BELL_SPARE]);
  if (!e) throw new Error('找不到主楼的铃声');
  if (!(await startClip(e, t))) throw new Error('铃声放不出来');
  await waitEnd(e, t);
  return { id: e.id };
}

// 大班展示（12-09）：放一段史料，声音从 at 那一处传开（史料本身不挂在地点上，声场要一个声源）
// view:'place' 时进楼放（楼的特写，四周有声场的圈）；h 先拨钟
async function arcAt(a, t) {
  if (!(await ensureStage(t))) throw new Error('舞台还没搭好');
  const e = entryById(String(a.id || 'arc-oral-ep1-125'));
  if (!e) throw new Error('没有这段史料');
  const at = L.placeById.has(String(a.at)) ? String(a.at) : 'XY16';
  if (!(await toHour(a, t, false))) return null;
  if (a.view === 'place') { await goRoute(`/place/${at}`, 'place', t); await hush(t); } else await home(t);
  stopAll();
  if (!(await sleepT(600, t))) return null;
  const x = { ...e, placeId: at };
  if (!(await startClip(x, t))) throw new Error('这段史料放不出来');
  await waitEnd(x, t);
  return { id: e.id, at };
}

// 人声保护（12-09 大班展示）：拿一段史料当「刚传上来的一段」，走真的刻、检测、标红；先放原声，再放磨过的那一版。不发出去
let demoTake = false;
async function guardCmd(a, t) {
  if (!(await ensureStage(t))) throw new Error('舞台还没搭好');
  await home(t);
  stopAll();
  if (clock.source === 'pick') { backToNow(800); if (!(await sleepT(900, t))) return null; }   // 屏风线路把钟拨到了夜里：先回此刻
  if (ui.take) { ui.take = null; await nextTick(); }
  const e = entryById(String(a.id || 'arc-oral-ep1-125'));
  if (!e || !e.url) throw new Error('没有这段史料');
  const blob = await (await fetch(e.url)).blob();
  if (dead(t)) return null;
  const { uploadFile, cutPicked } = await import('./upload.js');
  demoTake = true;
  emit({ ev: 'guard', phase: 'carve' });
  await uploadFile(new File([blob], `${e.no || e.id}.mp3`, { type: blob.type || 'audio/mpeg' }), L.placeById.has(String(a.place)) ? String(a.place) : 'XY16');
  if (ui.pick) await cutPicked(0);
  // 刻完纸就出来，原声跟着自己放；人声检查在放的时候做完
  if (!(await waitFor(() => !!document.querySelector('.rec-sheet .vg'), 30000, t))) throw new Error('纸没出来');
  emit({ ev: 'guard', phase: 'orig' });
  if (!(await waitFor(() => !document.querySelector('.rec-sheet .vg.checking'), 40000, t))) throw new Error('人声检查没做完');
  const vg = document.querySelector('.rec-sheet .vg');
  emit({ ev: 'guard', phase: vg.classList.contains('found') ? 'found' : 'none', line: (vg.querySelector('.vg-h') || {}).textContent || '' });
  if (!vg.classList.contains('found')) return { found: false };
  await waitFor(() => !stage.playing(), 13000, t);
  if (!(await sleepT(700, t))) return null;
  const b = [...document.querySelectorAll('.rec-sheet .vg button')].find((x) => x.textContent.includes('听磨过'));
  if (!b) throw new Error('找不到「听磨过的这一版」');
  b.click();
  await waitFor(() => stage.playing(), 3000, t);
  emit({ ev: 'guard', phase: 'blur' });
  await waitFor(() => !stage.playing(), 13000, t);
  emit({ ev: 'guard', phase: 'end' });
  return { found: true };
}

// 夜那一站：拍一张拍立得（和唱机上的快门是同一个 shoot），相纸冲好再回 done；下一条命令或 stop 时收起
async function photo(a, t) {
  if (!(await ensureStage(t))) throw new Error('舞台还没搭好');
  await home(t);
  stopAll();
  if (!(await toHour(a, t))) return null;
  if (a.today) {   // 夜那一站：盘停下四秒，场景回到今天（冬天就下雪）；等雪落满了再按快门
    await waitFor(() => stage.season() === seasonOf(new Date()), 9000, t);
    if (!(await sleepT(2800, t))) return null;
  }
  if (!(await sleepT(Math.max(0, Number(a.wait) || 0), t))) return null;
  shoot().catch(() => { /* 下面等不到 done 会报错 */ });
  if (!(await waitFor(() => SNAP.phase === 'done', 15000, t))) { if (dead(t)) return null; throw new Error('相纸没冲出来'); }
  return { line: SNAP.line };
}
async function hourCmd(a, t) {
  if (!(await ensureStage(t))) throw new Error('舞台还没搭好');
  if (a.now) { backToNow(1600); await sleepT(1700, t); return { now: true }; }
  if (!(await toHour(a, t))) return null;
  return { h: Number(a.h) };
}

async function cmdStop() {
  stopAll();
  return {};
}

// ====================================================================================
// 分发：新命令作废旧命令；stop 立刻生效；未知命令只回 error
// ====================================================================================
const RUN = {
  prep, screen, enter, needle, sweep, evening: eveningCmd,
  'rec-open': recOpen, 'rec-start': recStart, 'rec-carve': recCarve,
  time: (a, t) => routeOf(a, t, '/time', 'time', 'time'),
  community: (a, t) => routeOf(a, t, '/community', 'community', 'community'),
  mine: (a, t) => routeOf(a, t, '/mine', 'mine', 'mine'),
  home: (a, t) => routeOf(a, t, '/', 'home', 'home'),
  place: async (a, t) => {
    if (!(await toHour(a, t, false))) return null;
    const r = await routeOf(a, t, `/place/${L.placeById.has(String(a.id)) ? a.id : 'XY02'}`, 'place', 'place');
    if (a.quiet) await hush(t);
    return r;
  },
  hour: hourCmd, photo,
  arc: arcAt, guard: guardCmd,
  sand, 'finale-live': finaleLive, 'finale-bell': finaleBell, stop: cmdStop,
};
async function run(cmd, args, from) {
  if (cmd === 'stop') {                 // 停：不等前面的长命令，马上断电
    if (token) token.cancelled = true;
    if (demoTake) { demoTake = false; ui.take = null; ui.pick = null; }   // 人声演示传上来的那段：不发出去，收掉
    token = null;
    emit({ ev: 'ack', cmd });
    stopAll();
    emit({ ev: 'done', cmd });
    blur();
    return;
  }
  const fn = RUN[cmd];
  if (!fn) { emit({ ev: 'ack', cmd }); emit({ ev: 'error', cmd, why: '不认识的命令' }); blur(); return; }
  if (from === 'key' && token) return;  // 独立全屏时连按：正在做就不接
  if (token) token.cancelled = true;    // 父窗口来了新命令：旧的不再往下走
  const t = { cmd, cancelled: false, failed: false };
  token = t;
  emit({ ev: 'ack', cmd });
  try {
    const extra = await fn(args || {}, t);
    if (!t.cancelled && token === t && !t.failed) emit({ ev: 'done', cmd, ...(extra || {}) });
  } catch (e) {
    if (!t.cancelled && token === t) emit({ ev: 'error', cmd, why: String((e && e.message) || e || '出错了') });
  } finally {
    if (token === t) token = null;
    blur();
  }
}
window.addEventListener('message', (e) => {
  const d = e.data;
  if (!d || d.tj !== 'demo' || !d.cmd) return;
  if (e.source !== window.parent && e.source !== window) return;
  run(String(d.cmd), d.args || {}, 'msg');
});

// ====================================================================================
// 键：内嵌时全交给幻灯片；独立全屏时自己按顺序走一遍（不给屏幕提示）
// ====================================================================================
const NEXT = new Set(['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', '.']);
const PREV = new Set(['ArrowLeft', 'ArrowUp', 'PageUp']);
const CLICK = new Set(['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', ' ', 'Enter', 'Escape', '.', 'b', 'B', 's', 'S', 'v', 'V', 'l', 'L', 'p', 'P', 'h', 'H', 'f', 'F']);
const KEY_LIST = [
  { cmd: 'screen' }, { cmd: 'enter' }, { cmd: 'needle' }, { cmd: 'sweep' }, { cmd: 'evening' },
  { cmd: 'rec-open' }, { cmd: 'rec-start' }, { cmd: 'rec-carve' }, { cmd: 'time' }, { cmd: 'community' },
  { cmd: 'mine' }, { cmd: 'home' }, { cmd: 'sand' }, { cmd: 'finale-live' }, { cmd: 'finale-bell' },
];
window.addEventListener('keydown', (ev) => {
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;   // 浏览器自己的快捷键不拦
  const k = ev.key;
  if (!CLICK.has(k) && !/^[0-9]$/.test(k)) return;
  if (PARENT) {
    ev.preventDefault(); ev.stopImmediatePropagation();
    emit({ ev: 'key', key: k });
    return;
  }
  if (k === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); run('stop', {}, 'key'); return; }
  let idx = -1;
  if (NEXT.has(k)) idx = Math.min(KEY_LIST.length - 1, keyIdx + 1);
  else if (PREV.has(k)) idx = Math.max(0, keyIdx < 0 ? 0 : keyIdx - 1);
  else if (/^[0-9]$/.test(k)) { const n = Number(k); if (n >= 1 && n <= KEY_LIST.length) idx = n - 1; }
  if (idx < 0) return;    // B/S/V… 在独立模式没有绑定：让它们照常落到页面
  ev.preventDefault(); ev.stopImmediatePropagation();
  if (token) return;
  keyIdx = idx;
  run(KEY_LIST[idx].cmd, {}, 'key');
}, true);
