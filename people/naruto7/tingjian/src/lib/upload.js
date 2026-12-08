// 上传一段声音（2026-11-30，组长：声音只能在这个页面录，还是也可以上传？）：
// 浏览器自己解码（WAV、MP3、M4A/AAC、OGG、FLAC，看浏览器支持），混成单声道；馆藏一张盘是十秒，长于十秒的先挑哪十秒（UploadPick.vue，12-02），
// 然后走和「按住刻」完全一样的路：舞台上刻刀把它刻进盘（现场刻盘，按真实时长一块块喂），刻完弹出「它是在哪儿录的」。
// 录下的时刻：文件本身不可靠（拷来拷去就变了），默认用文件的修改时间、不晚于现在；表单里可以改（「什么时候录的」）。
import { markRaw } from 'vue';
import { ui } from './ui.js';
import { say } from './library.js';
import * as stage from '../stage/stage.js';

export const UPLOAD = { maxBytes: 40 * 1024 * 1024, maxSec: 10, minSec: 1, pickMax: 300 };   // pickMax：挑段时最多拿前五分钟

/** 解码一个文件（最多前五分钟）。返回 { pcm, fs, seconds, full, long, name } 或抛出一句给人看的错。 */
export async function decodeFile(file) {
  if (!file) throw new Error('没选到文件。');
  if (file.size > UPLOAD.maxBytes) throw new Error('文件太大了（超过 40 MB）。剪一段十秒左右的再传。');
  if (file.type && !/^audio\/|^video\/(mp4|webm|ogg)/.test(file.type)) throw new Error('这不像一段声音。支持 WAV、MP3、M4A、OGG、FLAC。');
  const buf = await file.arrayBuffer();
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  let ab;
  try { ab = await ctx.decodeAudioData(buf); } catch { throw new Error('这个文件解不开。换成 WAV、MP3 或 M4A 再试。'); } finally { ctx.close(); }
  const fs = ab.sampleRate, n = Math.min(ab.length, Math.round(fs * UPLOAD.pickMax));
  if (ab.length < fs * UPLOAD.minSec) throw new Error('这段太短了，至少要一秒。');
  const pcm = new Float32Array(n);
  for (let c = 0; c < ab.numberOfChannels; c++) { const d = ab.getChannelData(c); for (let i = 0; i < n; i++) pcm[i] += d[i] / ab.numberOfChannels; }
  return { pcm, fs, seconds: n / fs, long: ab.length > n, full: ab.length / fs, name: file.name };
}

/** 把解好的声音按真实时长刻上盘（和麦克风一样一块块喂，刻刀、切屑、镜头都一样），刻完交给 RecordSheet。 */
export function cutUpload(s, label = '上传的一段') {
  return new Promise((resolve) => {
    ui.rec.fs = s.fs; ui.rec.n = 0; ui.rec.state = 'rec'; ui.rec.src = 'upload';
    stage.cutBegin(s.fs, `正在刻　${label}`);
    const block = Math.round(s.fs * 0.02);
    let i = 0;
    const id = setInterval(() => {
      const y = s.pcm.subarray(i, Math.min(s.pcm.length, i + block));
      let pk = 0; for (let k = 0; k < y.length; k += 8) pk = Math.max(pk, Math.abs(y[k]));
      ui.rec.level = pk;
      stage.cutFeed(y);
      i += block; ui.rec.n = i;
      if (i >= s.pcm.length) {
        clearInterval(id);
        ui.rec.state = 'idle'; ui.rec.src = 'mic';
        const r = stage.cutEnd();
        const note = s.from != null ? `这段有 ${s.full.toFixed(0)} 秒，馆藏一张盘是十秒：刻了第 ${s.from.toFixed(1)}–${(s.from + s.seconds).toFixed(1)} 秒。` : '';
        ui.take = { pcm: s.pcm, fs: s.fs, at: s.at || new Date(), seconds: s.seconds, tex: r && r.tex, source: 'upload', name: s.name, note };
        stage.load({ id: `take-${Date.now()}`, pcm: s.pcm, fs: s.fs, seconds: s.seconds }, { autoplay: true, label: '刚传的一张　还没发出去' });
        resolve();
      }
    }, 20);
  });
}

/** 一个文件从选中到刻上盘。 */
export async function uploadFile(file, place = null) {
  import('./vad.js').then((v) => v.warm()).catch(() => {});   // 人声检查要的模型：挑段、刻的时候先载上
  if (ui.rec.state !== 'idle') { say('正在刻，等这一张刻完。'); return; }
  if (ui.take) { say('刚刻的那张还没处理：发出去，或者不要了，再传下一段。'); return; }
  if (ui.pick) { say('上一段还没挑好刻哪十秒。'); return; }
  // 在地点页里传的：地点预选为那里（表单打开时读 ui.recPlace，要在刻之前就定好）
  ui.recPlace = place;
  try {
    const s = await decodeFile(file);
    s.at = file.lastModified ? new Date(Math.min(file.lastModified, Date.now())) : new Date();
    s.label = file.name.replace(/\.[^.]+$/, '').slice(0, 16);
    if (s.seconds > UPLOAD.maxSec + 0.05) { ui.pick = markRaw(s); return; }   // 长于十秒：先挑哪十秒
    await cutUpload(s, s.label);
  } catch (e) { say(e.message || String(e)); }
}

/** 挑好了：从 from 秒起切十秒，刻上盘。 */
export async function cutPicked(from) {
  const s = ui.pick;
  if (!s) return;
  ui.pick = null;
  const i0 = Math.max(0, Math.round(from * s.fs)), len = Math.min(s.pcm.length - i0, Math.round(UPLOAD.maxSec * s.fs));
  await cutUpload({ ...s, pcm: s.pcm.slice(i0, i0 + len), seconds: len / s.fs, from: i0 / s.fs }, s.label);
}
