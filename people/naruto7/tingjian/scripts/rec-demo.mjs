// 录屏备份（打线上，只看不发）：OUT=<输出目录> node scripts/rec-demo.mjs [段名…]   不写段名就五段都录；OUT 默认 .e2e/rec，FFMPEG 默认用 PATH 里的 ffmpeg
// 画面：puppeteer 的 screencast（1920×1080，webm）。声音：页面里把接到扬声器的每一路另接一份到 MediaRecorder，
// 录的是网站自己放出来的声音（带空间声、隔楼变闷），最后用 ffmpeg 按开始时间对齐，合成 H.264 + AAC 的 mp4。
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import puppeteer from 'puppeteer-core';

const SITE = 'https://sure-fish-d0gpj5x9pb635dbb5-1539820249.tcloudbaseapp.com/';
const FF = process.env.FFMPEG || 'ffmpeg';
const OUT = process.env.OUT || '.e2e/rec', TMP = '.e2e/tmp/rec';
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(TMP, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const W = 1920, H = 1080;
console.log('线上入口', ((await (await fetch(SITE)).text()).match(/index-[\w-]+\.js/) || [])[0]);

// 接到扬声器的那一下，顺手再接一份到录音
const TAP = () => {
  const orig = AudioNode.prototype.connect, taps = new WeakMap();
  window.__tap = { chunks: [], t0: null, rec: null, err: null };
  AudioNode.prototype.connect = function (dest, ...rest) {
    const r = orig.call(this, dest, ...rest);
    try {
      if (dest instanceof AudioDestinationNode) {
        const ctx = this.context;
        let md = taps.get(ctx);
        if (!md) {
          md = ctx.createMediaStreamDestination(); taps.set(ctx, md);
          const rec = new MediaRecorder(md.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 192000 });
          rec.ondataavailable = (e) => { if (e.data.size) window.__tap.chunks.push(e.data); };
          rec.start(1000); window.__tap.rec = rec; window.__tap.t0 = performance.now();
        }
        orig.call(this, md);
      }
    } catch (e) { window.__tap.err = String(e); }
    return r;
  };
};

const ready = (p) => p.waitForFunction(() => window.__stage && window.__stage.frames > 30 && !window.__stage.flying, { timeout: 90000 });
const until = (p, fn, ms = 30000) => p.waitForFunction(fn, { timeout: ms, polling: 250 }).then(() => true, () => false);
const clickText = (p, sel, s) => p.evaluate((sel, s) => { const b = [...document.querySelectorAll(sel)].find((x) => x.textContent.includes(s)); if (b) b.click(); return !!b; }, sel, s);

const SEG = {
  // 屏风：按住听（口述史料），松手屏风折起，进到留声机；歇 6 秒后此刻电台接着响
  '01-屏风开场': { q: '?h=19#/', enter: false, async pre(p) { await p.waitForSelector('.screen', { timeout: 60000 }); await until(p, () => document.querySelector('.hold') && !document.querySelector('.hold[disabled]'), 60000); await sleep(1500); },
    async run(p, log) {
      await sleep(3000);
      const b = await (await p.$('.hold')).boundingBox();
      await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down();
      await sleep(11000); log.clip = await p.evaluate(() => window.__stage && window.__stage.clip);
      await p.mouse.up(); await sleep(16000);
      log.mode = await p.evaluate(() => window.__stage.mode);
    } },
  // 放唱针：下午首页第一行是最近的真录音；声音从录下它的地方传开
  '02-放唱针-声场': { q: '?h=15#/', async pre(p) { await ready(p); await sleep(2500); },
    async run(p, log) {
      await sleep(2500);
      const row = await p.$('.paper .disc-row');
      log.row = row ? (await row.evaluate((el) => el.textContent.trim().replace(/\s+/g, ' ').slice(0, 40))) : null;
      if (row) await row.click();
      await sleep(12000); log.field = await p.evaluate(() => JSON.stringify(window.__stage.field && window.__stage.field()).slice(0, 160));
      await sleep(24000); log.clip = await p.evaluate(() => window.__stage.clip);
    } },
  // 年轮：时针从早上八点拖到夜里十一点半，整站跟着换天色；再回到此刻
  '03-拖时针-整站变色': { q: '?h=8#/time', async pre(p) { await ready(p); await until(p, () => window.__stage.mode === 'time'); await sleep(2500); },
    async run(p, log) {
      await sleep(2500);
      for (let h = 8; h <= 23.5; h += 0.1) { await p.$eval('.dayline input', (el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); }, h.toFixed(2)); await sleep(130); }
      await sleep(4000); log.dark = await p.evaluate(() => document.documentElement.dataset.dark);
      await p.click('.clock .back').catch(() => {}); await sleep(6000);
    } },
  // 进主楼：从留声机飞进主楼群，楼从盘上提起来，镜头落到东面门廊
  '04-进主楼': { q: '?h=10#/', async pre(p) { await ready(p); await sleep(2500); },
    async run(p, log) {
      await sleep(3000);
      await p.evaluate(() => { location.hash = '#/place/XY02'; });
      log.arrived = await until(p, () => window.__stage.place === 'XY02' && window.__stage.heroLift('XY02') > 50 && !window.__stage.flying, 40000);
      await sleep(6000);
      const row = await p.$('.paper .disc-row');
      log.row = row ? (await row.evaluate((el) => el.textContent.trim().replace(/\s+/g, ' ').slice(0, 40))) : null;
      if (row) await row.click();
      await sleep(20000);
    } },
  // 沙画：802 Hz（4 条节径、1 个节圆），再拨到下一个共振 884 Hz、再下一个
  '05-克拉尼沙画': { q: '?h=20#/', async pre(p) { await ready(p); await sleep(2500); },
    async run(p, log) {
      await sleep(2500);
      await p.evaluate(() => { location.hash = '#/sand?f=802.2'; });
      await until(p, () => window.__stage.mode === 'sand' && window.__stage.sand && window.__stage.sand.k && window.__stage.sand.n);
      await sleep(1500); log.sound = await clickText(p, '.paper button', '放出这个音');
      await sleep(12500); log.a = await p.evaluate(() => JSON.stringify(window.__stage.sand.k));
      await clickText(p, '.paper button', '下一个共振'); await sleep(13000);
      log.b = await p.evaluate(() => JSON.stringify(window.__stage.sand.k));
      await clickText(p, '.paper button', '下一个共振'); await sleep(13000);
      log.c = await p.evaluate(() => JSON.stringify(window.__stage.sand.k));
    } },
};

const pick = process.argv.slice(2);
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 180000,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu', '--autoplay-policy=no-user-gesture-required', `--window-size=${W},${H}`] });
for (const [name, s] of Object.entries(SEG)) {
  if (pick.length && !pick.some((k) => name.includes(k))) continue;
  const log = { errs: [] };
  const p = await browser.newPage();
  try {
    p.setDefaultTimeout(90000);
    await p.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
    p.on('pageerror', (e) => log.errs.push(String(e).slice(0, 140)));
    await p.evaluateOnNewDocument((enter) => { try { if (enter) sessionStorage.setItem('tj-entered', '1'); localStorage.setItem('tj-guided', '1'); localStorage.setItem('tj-tier', JSON.stringify({ v: 2, t: 'high', gpu: '' })); } catch { /* */ } }, s.enter !== false);
    await p.evaluateOnNewDocument(TAP);
    await p.goto(SITE + s.q, { waitUntil: 'load', timeout: 90000 });
    await s.pre(p);
    const vpath = `${TMP}/${name}-v.webm`, apath = `${TMP}/${name}-a.webm`;
    const rec = await p.screencast({ path: vpath, ffmpegPath: FF, fps: 30 });
    const v0 = await p.evaluate(() => performance.now());
    await s.run(p, log);
    await rec.stop();
    const a = await p.evaluate(() => new Promise((res) => {
      const t = window.__tap; if (!t || !t.rec) return res({ none: true, err: t && t.err });
      t.rec.onstop = async () => { const buf = new Uint8Array(await new Blob(t.chunks, { type: 'audio/webm' }).arrayBuffer()); let str = ''; for (let i = 0; i < buf.length; i += 32768) str += String.fromCharCode(...buf.subarray(i, i + 32768)); res({ b64: btoa(str), t0: t.t0, err: t.err }); };
      t.rec.stop();
    }));
    const mp4 = `${OUT}/${name}.mp4`, venc = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
    if (a.b64) {
      fs.writeFileSync(apath, Buffer.from(a.b64, 'base64'));
      const d = Math.round(a.t0 - v0);
      const af = d >= 0 ? `[1:a]adelay=${d}:all=1,apad[a]` : `[1:a]atrim=start=${(-d / 1000).toFixed(3)},asetpts=PTS-STARTPTS,apad[a]`;
      execFileSync(FF, ['-y', '-loglevel', 'error', '-i', vpath, '-i', apath, '-filter_complex', af, '-map', '0:v', '-map', '[a]', ...venc, '-c:a', 'aac', '-b:a', '192k', '-shortest', mp4]);
      log.audioOffsetMs = d;
    } else {
      execFileSync(FF, ['-y', '-loglevel', 'error', '-i', vpath, ...venc, '-an', mp4]);
      log.audio = 'none'; log.tapErr = a.err;
    }
    log.mb = (fs.statSync(mp4).size / 1048576).toFixed(1);
    console.log('录好', name, JSON.stringify(log));
  } catch (e) { console.log('没录成', name, String(e).slice(0, 200), JSON.stringify(log)); }
  await p.close();
}
await browser.close();
console.log('录屏：结束');
