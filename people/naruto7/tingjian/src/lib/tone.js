// 沙画的单音：全站唯一的 AudioContext（audio.js）上开一个正弦振荡器，不经过放唱片那条路（空间声、隔墙）。
// 默认很轻；拨频率时滑过去，不咔哒；离开页面就停。
import { ensureCtx } from './audio.js';

export const VOL = 0.05;
let osc = null, amp = null;

export async function toneOn(f, vol = VOL) {
  const ctx = await ensureCtx();
  if (!osc) {
    osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = f;
    amp = ctx.createGain(); amp.gain.value = 0;
    osc.connect(amp).connect(ctx.destination); osc.start();
  }
  osc.frequency.setTargetAtTime(f, ctx.currentTime, 0.03);
  amp.gain.setTargetAtTime(vol, ctx.currentTime, 0.08);
}
export function toneTo(f) { if (osc) osc.frequency.setTargetAtTime(f, osc.context.currentTime, 0.03); }
export function toneOff() {
  if (!osc) return;
  const t = osc.context.currentTime;
  amp.gain.setTargetAtTime(0, t, 0.06); osc.stop(t + 0.4);
  osc = amp = null;
}
export const toneOnNow = () => !!osc;
