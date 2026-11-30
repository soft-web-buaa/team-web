// 听见校园 · 手机上抽屉跟手拖（2026-11-30，手机版式第二版，先挂在 ?m=2 后面）。
// 按住抽屉上沿（把手那一条，或者坐在上沿的四个页签）上下拖，抽屉跟着手；松手看甩的方向，甩得不快就落到最近的一档（一点 / 一半 / 全开）。
// 动了不到 8 像素算点：把手照旧轮换三档，页签照旧换板块；拖过了，就把松手后跟着来的那一下点击吞掉。
// 拖的时候只改 --sheet-h（纸、播放条、刻钮、页签都跟着它），松手才改 ui.sheet，舞台的镜头那时才重新取景（App.vue）
import { ui, sheetPx } from './ui.js';

const ORDER = ['min', 'half', 'full'];

export function initSheetDrag() {
  const root = document.documentElement;
  let d = null;
  addEventListener('pointerdown', (ev) => {
    if (!ui.narrow || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    if (!ev.target.closest?.('.paper .grip, .top .nav') || !document.body.classList.contains('has-sheet')) return;
    const h = sheetPx(ui.sheet);
    d = { id: ev.pointerId, y0: ev.clientY, h0: h, h, on: false, y: ev.clientY, t: ev.timeStamp, v: 0 };
  }, true);
  addEventListener('pointermove', (ev) => {
    if (!d || ev.pointerId !== d.id) return;
    const dy = ev.clientY - d.y0;
    if (!d.on && Math.abs(dy) < 8) return;
    if (!d.on) { d.on = true; document.body.classList.add('sheet-drag'); }
    d.h = Math.max(sheetPx('min') - 30, Math.min(sheetPx('full'), d.h0 - dy));
    root.style.setProperty('--sheet-h', `${Math.round(d.h)}px`);
    const dt = Math.max(1, ev.timeStamp - d.t);
    d.v = 0.6 * d.v + 0.4 * ((ev.clientY - d.y) / dt); d.y = ev.clientY; d.t = ev.timeStamp;   // 像素 / 毫秒，往上是负的
    ev.preventDefault();
  }, { passive: false });
  const end = (ev) => {
    if (!d || ev.pointerId !== d.id) return;
    const g = d; d = null;
    if (!g.on) return;
    document.body.classList.remove('sheet-drag');
    const swallow = (e) => { e.stopPropagation(); e.preventDefault(); };
    addEventListener('click', swallow, true);
    setTimeout(() => removeEventListener('click', swallow, true), 0);
    const pick = g.v < -0.45 ? ORDER.find((s) => sheetPx(s) > g.h + 4) || 'full'
      : g.v > 0.45 ? [...ORDER].reverse().find((s) => sheetPx(s) < g.h - 4) || 'min'
      : ORDER.reduce((a, s) => (Math.abs(sheetPx(s) - g.h) < Math.abs(sheetPx(a) - g.h) ? s : a));
    ui.sheet = pick;
    root.style.setProperty('--sheet-h', `${sheetPx(pick)}px`);   // 档位没变的时候 App.vue 的 watch 不会再写一次
  };
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);
}
