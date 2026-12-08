// 听见校园 · 拍立得（2026-11-30，组长：显影 A，做成拍立得）。按快门：一张相纸退出来，相纸上就是 photo.js 正在叠的那张，从重影一帧帧变清楚；
// 叠好了写上这一刻（日子、钟点、季节、正在放的那段），可以存下来（存的是带白边和字的整张相纸）。
// 相纸由灰转出颜色那一层是装饰（Polaroid.vue 的 .chem）；画面变清楚是真的在叠。
import { reactive, markRaw } from 'vue';
import * as stage from '../stage/stage.js';
import { ensureCtx, shutterClick } from './audio.js';
import { clock, cnHour } from './clock.js';
import { L, title } from './library.js';
import { seasonOf } from '../kesheng/web/plan3d/model.js';

export const SNAP = reactive({ phase: 'idle', preview: null, photo: null, line: '', sub: '', meta: null, at: null });
const PV = 512;

export async function shoot() {
  if (SNAP.phase === 'develop') return;
  ensureCtx().then(shutterClick).catch(() => {});
  const pv = document.createElement('canvas'); pv.width = pv.height = PV;
  const g = pv.getContext('2d'); g.fillStyle = '#1B1E24'; g.fillRect(0, 0, PV, PV);
  const d = new Date();
  Object.assign(SNAP, { preview: markRaw(pv), photo: null, meta: null, at: d, phase: 'develop' });
  // 季节按拍的这一天算（12-08 组长：要对得上真实的日期）。场景里的树跟着正在放的那张盘走，放 2008 年 8 月那张时是夏天
  SNAP.line = `${d.getMonth() + 1} 月 ${d.getDate()} 日 · ${cnHour(clock.shown)} · ${seasonOf(d) || stage.season()}`;
  SNAP.sub = L.playing ? `正在放：${title(L.playing)}` : '学院路 · 听见校园';
  try {
    const x = await stage.takePhoto({ preview: pv });
    SNAP.photo = markRaw(x.canvas); SNAP.meta = { px: x.px, n: x.n, ms: x.ms };
    SNAP.phase = 'done';
  } catch { SNAP.phase = 'idle'; }
}
export function close() { if (SNAP.phase === 'done') SNAP.phase = 'idle'; }

// 存下来：照片 + 白边 + 两行字，和屏幕上那张相纸一样
export function save() {
  const p = SNAP.photo;
  if (!p) return;
  const P = p.width, m = Math.round(P * 0.055), foot = Math.round(P * 0.22);
  const c = document.createElement('canvas'); c.width = P + 2 * m; c.height = P + m + foot;
  const g = c.getContext('2d');
  g.fillStyle = '#F3F0E8'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(p, m, m);
  g.textBaseline = 'middle';
  g.fillStyle = '#262B35'; g.font = `${Math.round(P * 0.034)}px "Zhuque", "STFangsong", "FangSong", serif`;
  g.fillText(SNAP.line, m, P + m + foot * 0.4);
  g.fillStyle = 'rgba(38,43,53,0.62)'; g.font = `${Math.round(P * 0.021)}px "Zhuque", "STFangsong", "FangSong", serif`;
  g.fillText(SNAP.sub, m, P + m + foot * 0.68);
  const d = SNAP.at || new Date(), pad = (n) => String(n).padStart(2, '0');
  c.toBlob((b) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = `听见校园-${d.getMonth() + 1}月${d.getDate()}日-${pad(d.getHours())}${pad(d.getMinutes())}.jpg`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, 'image/jpeg', 0.92);
}
