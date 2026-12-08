// 浏览器走查：构建 → 预览服务（自带 /api，本机文件存储，临时目录）→ 用本机 Chrome 走一遍主路径，退出码 0 才算过。
//   npm run e2e
// 麦克风用 Chrome 的假设备（一段 440 Hz 的嘟声）。两个独立的浏览器环境：A 刻一张、钉一句，B 看得到。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
const NP = JSON.parse(fs.readFileSync('public/data/campus-xy.json', 'utf8')).places.length;   // 地点数跟着地点表走（2026-11-29 改成 18 处）

const CHROME = process.env.CHROME_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
process.env.KS_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-e2e-'));
// 走查不寄真信：清掉发件箱配置，本机登记就走终端打码、接口把码带回来（页面自己填上）
for (const k of ['KS_SMTP_HOST', 'KS_SMTP_USER', 'KS_SMTP_PASS']) delete process.env[k];
process.env.KS_ADMIN_TOKEN = 'e2e-' + Math.random().toString(36).slice(2);   // 走查自己的审核口令：只用来种「那一晚」的采集录音
await build({ logLevel: 'error' });
const server = await preview({ preview: { port: 5198, host: '127.0.0.1' }, logLevel: 'error' });
const base = 'http://127.0.0.1:5198/';
const out = path.resolve('.e2e/run');
fs.mkdirSync(out, { recursive: true });
// E2E_GPU=1：用本机显卡画（软件渲染慢到时序走样时用，比如本机正忙）；默认软件渲染，和没有显卡的机器一样
const args = [...(process.env.E2E_GPU ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'];
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args });
let pass = 0, fail = 0;
const problems = [];
let deleted = null;
let allow = null;   // 这一段预期会有的接口报错（错码 400、一分钟内重寄 429、章过期 401）：按「报错文字 + 网址」匹配，不算问题
const t = (name, cond) => { if (cond) { pass++; console.log('通过  ', name); } else { fail++; console.log('不通过', name); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(ctx, url, { screen = false, w = 1440, h = 900, coach = false } = {}) {
  const page = await ctx.newPage();
  page.setDefaultTimeout(90000);
  page.setDefaultNavigationTimeout(90000);
  await page.setViewport({ width: w, height: h });
  // 走查自己在真删之后去取那张的声音，预期就是 404：这一条不算问题
  page.on('console', (m) => { const u = m.location().url || ''; if (m.type() === 'error' && !/favicon/.test(u) && !(deleted && u.includes(deleted)) && !(allow && allow.test(`${m.text()} ${u}`))) problems.push(`[console] ${m.text()} ${m.location().url || ''}`); });
  page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
  page.on('requestfailed', (r) => { if (!/favicon/.test(r.url())) problems.push(`[requestfailed] ${r.url()}`); });
  if (!screen) await page.evaluateOnNewDocument(() => { try { sessionStorage.setItem('tj-entered', '1'); } catch { /* */ } });
  if (!coach) await page.evaluateOnNewDocument(() => { try { localStorage.setItem('tj-guided', '1'); localStorage.setItem('tj-seal-nudge', '1'); } catch { /* */ } });   // 第一次来的三步提示：只在专门那一段看
  await page.goto(base + url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__stage && window.__stage.frames > 2, { timeout: 60000 });
  return page;
}
// 等舞台到某个状态；超时不抛错，打出当时的状态（软件渲染一秒只有两三帧，给足时间）
async function until(page, fn, arg, ms = 60000) {
  try { await page.waitForFunction(fn, { timeout: ms, polling: 300 }, arg); return true; }
  catch { console.log('  等待超时，当时：', await page.evaluate(() => JSON.stringify({ mode: window.__stage && window.__stage.mode, place: window.__stage && window.__stage.place, flying: window.__stage && window.__stage.flying, frames: window.__stage && window.__stage.frames, hash: location.hash }))); return false; }
}
// 同一个标签页换网址（软件渲染时新开标签页会卡住）
async function go(page, url, { w = 1440, h = 900 } = {}) {
  await page.setViewport({ width: w, height: h });
  await page.goto(base + url, { waitUntil: 'load' });
  await until(page, () => window.__stage && window.__stage.frames > 2, null, 90000);
}
const text = (page, sel) => page.$eval(sel, (el) => el.textContent).catch(() => '');

// —— 1. 屏风 ——
console.log('— 1. 屏风');
const A = await browser.createBrowserContext();
let p = await open(A, '?h=18.4', { screen: true });
t('进站先看到屏风，四扇屏', (await p.$$('.screen .leaf')).length === 4);
t('屏风上的主句', (await text(p, '.screen .main')).includes('比我们在这里待得久'));
t('此刻所在的那一扇亮着（18:24 是昏）', (await text(p, '.leaf.now .w')) === '昏');
// 四段「从前」读得全：桌面和手机上，竖排的句子既不被中间那张纸压住，也不被截断
const leafRead = () => p.evaluate(() => {
  const c = document.querySelector('.screen .center').getBoundingClientRect();
  return [...document.querySelectorAll('.screen .leaf .line')].filter((el) => {
    const r = el.getBoundingClientRect(), hit = r.left < c.right && r.right > c.left && r.top < c.bottom && r.bottom > c.top;
    return hit || el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1;
  }).map((el) => el.textContent.slice(0, 6));
});
const leafBad = await leafRead();
await p.setViewport({ width: 390, height: 844 });
await sleep(600);
leafBad.push(...(await leafRead()).map((x) => '手机 ' + x));
await p.setViewport({ width: 1440, height: 900 });
await sleep(400);
t(`屏风：四段从前在桌面和手机上都读得全${leafBad.length ? '（' + leafBad.join(' | ') + '）' : ''}`, leafBad.length === 0);
const css0 = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--paper'));
await p.waitForFunction(() => !document.querySelector('.hold[disabled]'), { timeout: 30000 });
const hold = await p.$('.hold');
const hb = await hold.boundingBox();
await p.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
await p.mouse.down();
await p.waitForFunction(() => window.__stage.playing, { timeout: 20000 }).catch(() => {});
t('按住听：在放史料（口述北航 3）', (await p.evaluate(() => window.__stage.clip)) === 'arc-oral-ep3-043');
await sleep(2200);
t('听的时候字幕换成那句口述', (await text(p, '.screen .sub')).includes('荒地'));
await p.mouse.up();
await p.waitForFunction(() => !document.querySelector('.screen'), { timeout: 8000 }).catch(() => {});
t('松手：屏风折起来，进到留声机', !(await p.$('.screen')) && (await p.evaluate(() => window.__stage.mode)) === 'home');
t('进站一次只秀一次完整的开场', (await p.evaluate(() => window.__stage.shows().intro)) === 1);
// 此刻电台：松手以后接着响，放的是此刻（18.4 时）前后 45 分钟里录的；播放条上那颗钮就是电台的暂停
// 屏风上那段口述先放完，歇 6 秒，电台再接此刻的声音
await until(p, () => window.__radio && window.__radio.phase === 'play' && window.__radio.id !== 'arc-oral-ep3-043' && document.querySelector('.deck .play')?.getAttribute('aria-label') === '停', null, 30000);
{
  const rd = await p.evaluate(() => ({ ...window.__radio })), dh = Math.abs(rd.hour - 18.4) % 24;
  t('此刻电台：松手以后自己响起来，放的是此刻前后 45 分钟里录的', rd.on && !!rd.id && Math.min(dh, 24 - dh) <= 0.75);
  t('此刻电台：播放条上写着「此刻电台」', (await text(p, '.deck')).includes('此刻电台'));
  await p.click('.deck .play'); await sleep(500);
  t('此刻电台：按一下就停', (await p.evaluate(() => window.__radio.paused)) === true && (await p.evaluate(() => document.querySelector('.deck .play').getAttribute('aria-label'))) === '放');
  await p.click('.deck .play'); await sleep(500);
  t('此刻电台：再按一下接着放', (await p.evaluate(() => window.__radio.paused)) === false && (await p.evaluate(() => window.__radio.on)) === true);
}
t('天色是 18:24 的（纸不是白天的颜色）', css0 && css0.trim() !== 'rgb(247 247 244)');

// —— 1b. 唱机就是钟：盘沿的地支钟、换盘（换盘键、拨盘沿、整点自己换）——
console.log('— 1b. 唱机就是钟、换盘');
{
  const st = () => p.evaluate(() => ({ disc: window.__radio.disc, at: window.__radio.at, sw: window.__radio.swapping, hour: window.__radio.hour, phase: window.__radio.phase, plate: window.__stage.plate, dial: window.__stage.dialHour }));
  await go(p, '?h=18.40#/');   // 和上一段只差 #/ 的话浏览器不重新加载，电台还在放、盘沿跟着唱片转；多写个 0 让它整页重来
  await until(p, () => window.__stage.frames > 30 && !window.__stage.flying && !window.__stage.playing, null, 60000);   // 镜头停稳、盘停下，盘沿转回灯下那一格
  await sleep(3000);
  let s = await st();
  t(`盘沿：灯下那一格是此刻（18.4 时），钟点牌是十八时（${s.dial.toFixed(2)} 时、牌 ${s.plate}）`, Math.abs(s.dial - 18.4) < 0.05 && s.plate === 18 && s.disc === 18);
  t('首页写着换盘的两种办法', (await text(p, '.paper .swap')).includes('换到十九时') && (await text(p, '.paper .swap')).includes('地支'));
  // 拨盘沿：从西北那段盘沿往逆时针拨四分之一时辰左右，灯下变成十七时，松手就换十七时那张
  const pts = await p.evaluate(() => [-0.5, -0.45, -0.4, -0.35, -0.3, -0.25].map((d) => window.__stage.rimScreen(d, 1010)));
  await p.mouse.move(pts[0].x, pts[0].y); await p.mouse.down();
  for (const q of pts.slice(1)) { await p.mouse.move(q.x, q.y, { steps: 4 }); await sleep(80); }
  const tag = await text(p, '.tag.is-dial');
  await p.mouse.up();
  t(`拨盘沿：手底下的小签写着拨到的钟点和「松手换这一张」（${tag}）`, tag.includes('十七时·酉时') && tag.includes('松手换这一张'));
  await until(p, () => window.__radio.disc === 17 && !window.__radio.swapping && window.__stage.plate === 17, null, 30000);
  s = await st();
  t('拨盘沿：松手换成十七时那张，钟点牌换字，首页写「换到」', s.at === 17 && s.plate === 17 && (await text(p, '.paper')).includes('学院路 · 换到'));
  // 回到此刻：又跟着此刻走，盘换回十八时
  await p.evaluate(() => [...document.querySelectorAll('.paper .swap button')].find((b) => b.textContent.includes('回到此刻'))?.click());
  await until(p, () => window.__radio.at == null && window.__radio.disc === 18 && !window.__radio.swapping && window.__stage.plate === 18, null, 30000);
  t('回到此刻：盘换回十八时', (await st()).plate === 18);
  // 换盘键：换到下一个整点，播放条写着在换盘；换完放十九点前后的
  await p.evaluate(() => [...document.querySelectorAll('.paper .swap button')].find((b) => b.textContent.includes('换到'))?.click());
  await until(p, () => window.__radio.swapping, null, 5000);
  t('换盘键：正在换盘，播放条写着「换盘」', (await text(p, '.deck')).includes('换盘') && (await st()).disc === 19);
  await until(p, () => !window.__radio.swapping && window.__radio.phase === 'play', null, 40000);
  s = await st();
  const dh = Math.abs(s.hour - 19) % 24;
  t('换盘键：换完钟点牌是十九时，电台放十九点前后 45 分钟里录的', s.plate === 19 && s.at === 19 && Math.min(dh, 24 - dh) <= 0.75);
  // 整点自己换：?from=18.995 从 18:59:42 起走，过了整点自己换成十九时
  await go(p, '?from=18.995#/');
  // 软件渲染下这一页要先建场景（约二十秒）才开始走钟，再加换盘的六秒半：给足九十秒
  const auto = await until(p, () => window.__radio.disc === 19 && !window.__radio.swapping && window.__stage.plate === 19, null, 90000);
  t('整点自己换：过了七点，盘自己换成十九时', auto && (await st()).at == null);
}

// —— 1a. 屏风上「不听，直接进去」：跳过开场，楼要直接立好（11-30 组长：点了以后楼全没了）；西北角校界沿圆裁过，不出镜缘（stage/clip.js）——
console.log('— 1a. 直接进去');
{
  const K = await browser.createBrowserContext();
  // 自己开页面、等久一点：前面几节的页面还开着，软件渲染下舞台起得慢（open() 的 60 秒不够）；出错只记不通过，不打断后面
  const q = await K.newPage();
  q.setDefaultTimeout(150000);
  await q.evaluateOnNewDocument(() => { try { localStorage.setItem('tj-guided', '1'); localStorage.setItem('tj-seal-nudge', '1'); } catch { /* */ } });
  try {
    await q.setViewport({ width: 1440, height: 900 });
    await q.bringToFront();
    await q.goto(base + '?h=15', { waitUntil: 'load' });
    await until(q, () => window.__stage && window.__stage.frames > 2, null, 150000);
    await q.waitForSelector('.skip', { visible: true, timeout: 60000 });
    await q.evaluate(() => document.querySelector('.skip').click());   // 元素自己的 click：鼠标按下会先被「按住听」接走
    await q.waitForFunction(() => !document.querySelector('.screen'), { timeout: 8000 }).catch(() => {});
    const ok = await until(q, () => window.__stage.risen() > 0.99, null, 30000);
    t(`直接进去：屏风收了，楼都立着（最矮那块 ${(await q.evaluate(() => window.__stage.risen())).toFixed(2)}）`, ok && !(await q.$('.screen')) && (await q.evaluate(() => window.__stage.mode)) === 'home');
    const far = await q.evaluate(() => window.__stage.campusR());
    t(`西北角：校界和地块都在镜缘以内（最远 ${far} 米，连珠在 663）`, far <= 655);
  } catch (e) { t(`直接进去：没跑完（${String(e.message).slice(0, 60)}）`, false); }
  await K.close();
}

// —— 1c. 快门与拍立得（stage/shutter.js、photo.js、lib/snap.js）：唱机盘心外圈一颗钮，悬停出取景框，点了相纸退出来显影，收起 ——
console.log('— 1c. 快门与拍立得');
await go(p, '?h=10#/');
const sh = (await until(p, () => window.__stage.shutter(), null, 30000)) ? await p.evaluate(() => window.__stage.shutter()) : null;
t('快门：首页唱机上有一颗钮，四周没被界面压住', !!sh && (await p.evaluate((s) => { const cv = document.querySelector('.stage canvas'); return [[0, 0], [s.r, 0], [-s.r, 0], [0, s.r], [0, -s.r]].every(([dx, dy]) => { const e = document.elementFromPoint(s.x + dx, s.y + dy); return e === cv || (e && e.closest('.labels')); }); }, sh)));
if (sh) {
  await p.mouse.move(sh.x, sh.y); await sleep(700);
  t('快门：鼠标停上去，浮出照片会拍进去的那一块（取景框）', !!(await p.$('.labels .finder.on')));
  await p.mouse.down(); await sleep(150); await p.mouse.up();
  await p.waitForSelector('.polaroid', { timeout: 5000 }).catch(() => {});
  t('快门：点下去，相纸退出来在显影', !!(await p.$('.polaroid.develop')));
  const dev = await p.waitForSelector('.polaroid.done', { timeout: 40000 }).then(() => true, () => false);
  const line = await text(p, '.polaroid .line');
  t(`拍立得：显影完，下面写着这一刻（${line}），叠了 ${await text(p, '.polaroid .meta')}`, dev && /月.*日.*时/.test(line));
  t('拍立得：有「存下来」和「收起」', !!(await p.$('.polaroid .btn:not(.ghost)')) && !!(await p.$('.polaroid .ghost')));
  await p.click('.polaroid .ghost').catch(() => p.keyboard.press('Escape')); await sleep(900);   // 显影超时时没有这颗钮：按 Esc 收起，记不通过，不打断后面
  const moving = await p.evaluate(async () => { const a = window.__stage.frames; await new Promise((r) => setTimeout(r, 1500)); return window.__stage.frames > a; });
  t('拍立得：收起以后相纸和取景框都收了，舞台接着走', !(await p.$('.polaroid')) && !(await p.$('.labels .finder.on')) && moving);
}

// —— 2. 留声机 → 进一栋楼 → 楼被提起来 ——
console.log('— 2. 留声机 → 进一栋楼 → 楼被提起来');
await go(p, '?h=10#/');
await sleep(1500);
t('留声机：纸上列出这个钟点的盘', (await p.$$('.paper .disc-row')).length > 0);
const navs = await p.$$eval('.nav a', (as) => as.map((a) => a.textContent.replace(/\s+/g, '')));
t('四个板块：留声机、社区、年轮、我的', ['留声机', '社区', '年轮', '我的'].every((x, i) => navs[i] && navs[i].startsWith(x)));
await p.evaluate(() => { location.hash = '#/place/XY01'; });
await until(p, () => window.__stage.mode === 'place' && !window.__stage.flying);
await sleep(800);
t('进地点：图书馆那栋楼被提起来了', (await p.evaluate(() => window.__stage.heroLift('XY01'))) > 20);
t('地点页标题', (await text(p, '.paper .h1')) === '图书馆');
t('地点页有年轮', !!(await p.$('.paper .wood svg')));
// 首页以外的快门（ShutterChip.vue，12-02）：地点页纸的左上外沿有一颗，点了一样出拍立得
{
  const c = await p.evaluate(() => { const b = document.querySelector('.shutter-chip'); if (!b || !b.checkVisibility()) return null; const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { x: r.left + r.width / 2, y: r.top + r.height / 2, clear: !!(e && e.closest('.shutter-chip')) }; });
  t('地点页：纸外沿有一颗快门钮，没被界面压住', !!c && c.clear);
  if (c) {
    await p.mouse.click(c.x, c.y);
    t('地点页：点快门钮，相纸退出来', !!(await p.waitForSelector('.polaroid', { timeout: 5000 }).catch(() => null)));
    t('地点页：显影完', await p.waitForSelector('.polaroid.done', { timeout: 40000 }).then(() => true, () => false));
    await p.click('.polaroid .ghost').catch(() => p.keyboard.press('Escape')); await sleep(900);
  }
}
await p.evaluate(() => { location.hash = '#/place/XY06'; });
await until(p, () => window.__stage.mode === 'place' && window.__stage.place === 'XY06' && !window.__stage.flying);
await until(p, () => window.__stage.heroLift('XY01') < 2 && window.__stage.heroLift('XY06') > 20, null, 20000);
t('换到体育馆：图书馆落回去，体育馆提起来', (await p.evaluate(() => window.__stage.heroLift('XY01'))) < 2 && (await p.evaluate(() => window.__stage.heroLift('XY06'))) > 20);
t('体育馆的从前：奥运举重的史料', (await text(p, '.paper')).includes('这里的从前'));
t('进地点的完整过场：每会话最多两次', (await p.evaluate(() => window.__stage.shows().enterPlace)) <= 3);

// —— 2a. 主楼：东面那座门廊是立体的（照片 06/08：六根方墩、门廊顶一道金色斗栱、红匾、七级台阶），进楼的机位对着它 ——
console.log('— 2a. 主楼门廊');
{
  await p.evaluate(() => { location.hash = '#/place/XY02'; });
  await until(p, () => window.__stage.mode === 'place' && window.__stage.place === 'XY02' && !window.__stage.flying && window.__stage.heroLift('XY02') > 20, null, 30000);
  await sleep(600);
  const part = (n) => p.evaluate((n) => window.__stage.part && window.__stage.part('XY02', n), n);
  const pier = await part('portico-pier'), steps = await part('portico-steps'), plaque = await part('portico-plaque'), dg = await part('portico-dougong'), body = await part('portico'), eave = await part('zhulou-dougong');
  console.log('  门廊实测：', JSON.stringify({ pier, steps, plaque, dg: dg && dg.n, body: body && body.size, eave: eave && eave.n }));
  t('主楼门廊：六根方墩、七级台阶', pier && pier.n === 6 && steps && steps.levels === 7);
  t('主楼门廊：红匾写着「为人民服务」，门廊顶一道斗栱', plaque && plaque.text === '为人民服务' && dg && dg.units >= 12);
  t('主楼门廊是立体的：进门廊往外挑 5.6 米、连台阶 7 米以上', body && body.size[0] >= 5 && pier && pier.size[0] > 0 && body.size[2] >= 7);
  t('主楼檐下一整圈立体的斗栱', eave && eave.units >= 150);
  const cam = await p.evaluate(() => window.__stage.cam), box = await p.evaluate(() => window.__stage.partScreen && window.__stage.partScreen('XY02', 'portico'));
  const vw = await p.evaluate(() => { const pp = document.querySelector('.paper'); return { w: innerWidth, paper: pp ? pp.getBoundingClientRect().left : innerWidth }; });
  console.log('  机位：', JSON.stringify({ cam, box, vw }));
  t('进主楼的机位从东面看门廊（偏南一点看得出进深）', cam && cam.az > Math.PI / 2 - 0.65 && cam.az < Math.PI / 2 - 0.15);
  t('门廊在画面里够大、没被纸挡住', box && box.x1 - box.x0 >= vw.paper * 0.22 && box.x0 >= 0 && box.x1 <= vw.paper && box.y0 >= 0 && box.y1 <= 900);
}
// 直接打开主楼地点页：开场那段镜头不每帧重算，原来按楼还没提起来的高度取景，楼提上去以后镜头对着楼脚下（12-01 样机）
// 在同一个标签页里换网址：另开浏览器上下文时，软件渲染下舞台 150 秒都起不来（12-01 走查），量到的是没进楼的画面
try {
  await go(p, '?h=10#/place/XY02');
  await until(p, () => window.__stage.revealed && window.__stage.heroLift('XY02') > 50 && !window.__stage.flying, null, 90000);
  await sleep(800);
  const b = await p.evaluate(() => window.__stage.partScreen('XY02', 'portico'));
  const pl = await p.evaluate(() => { const pp = document.querySelector('.paper'); return pp ? pp.getBoundingClientRect().left : innerWidth; });
  t(`直接打开主楼地点页：门廊在画面里（${b ? [b.x0, b.y0, b.x1, b.y1].map(Math.round).join(',') : '量不到'}）`, !!b && b.x0 >= 0 && b.x1 <= pl && b.y0 >= 0 && b.y1 <= 900 && b.x1 - b.x0 >= pl * 0.22);
} catch (e) { t(`直接打开主楼地点页：没跑完（${String(e.message).slice(0, 60)}）`, false); }

// —— 2b. 那一晚：一个人一晚连录的几处，跟着走，舞台上一处一张字幕卡 ——
console.log('— 2b. 那一晚');
{
  // 种三段：同一位采集人、同一晚 19:00–19:20、两处（体育馆两段、为民楼一段）。WAV 是 6 秒 440 Hz：
  // 1 秒的话软件渲染下第一段常常在点「下一处」之前就放完、自己跳到第二段，再点就跳过了台球室
  const fs8 = 24000, n = fs8 * 6, wav = Buffer.alloc(44 + n * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write('WAVE', 8); wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(fs8, 24); wav.writeUInt32LE(fs8 * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) wav.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / fs8) * 6000), 44 + i * 2);
  const seed = [
    { id: 'ds-e2e-eve-a', placeId: 'XY06', at: '2026-11-20T11:00:00Z', note: '羽毛球馆', spot: '羽毛球馆' },
    { id: 'ds-e2e-eve-b', placeId: 'XY06', at: '2026-11-20T11:06:00Z', note: '台球室', spot: '台球室' },
    { id: 'ds-e2e-eve-c', placeId: 'XY12', at: '2026-11-20T11:20:00Z', note: '唯实园', spot: '唯实园' },
  ];
  let ok = 0;
  for (const s of seed) {
    const r = await fetch(base + 'api/admin/discs', { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8', 'x-ks-admin': process.env.KS_ADMIN_TOKEN },
      body: JSON.stringify({ id: s.id, placeId: s.placeId, at: s.at, note: s.note, audio: wav.toString('base64'), src: { by: '走查', spot: s.spot, consent: true, home: true } }) });
    if (r.status === 201 || r.status === 200) ok++;
  }
  t('那一晚：三段采集录音入馆', ok === 3);
  await go(p, '?h=19#/');
  await p.waitForFunction(() => !!document.querySelector('.evening .btn'), { timeout: 30000 }).catch(() => {});
  t('那一晚：首页有入口，写着谁、几处', /走查/.test(await text(p, '.evening')) && /3 段/.test(await text(p, '.evening')));
  // 那一晚在首屏：纸上第一块就是它，「跟着走一遍」不用滚就点得到（桌面和手机）
  const evFirst = () => p.evaluate(() => { const s = document.querySelector('.paper-scroll'), b = document.querySelector('.evening .btn.go'); if (!s || !b) return false; const r = b.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return s.firstElementChild === document.querySelector('.evening') && r.top >= 0 && r.bottom <= innerHeight && !!hit && b.contains(hit); });
  const evDesk = await evFirst();
  await p.setViewport({ width: 390, height: 844 }); await sleep(800);
  const evPhone = await evFirst();
  await p.setViewport({ width: 1440, height: 900 }); await sleep(600);
  t('那一晚在首屏：纸上第一块，桌面和手机都不用滚就点得到', evDesk && evPhone);
  await p.evaluate(() => document.querySelector('.evening .btn').click());
  await p.waitForFunction(() => !!document.querySelector('.walk-card'), { timeout: 20000 }).catch(() => {});
  const c1 = await text(p, '.walk-card');
  t('那一晚：舞台上出现字幕卡，写着这一处的场地与时刻', /羽毛球馆/.test(c1) && /19:00/.test(c1));
  await p.evaluate(() => { const b = [...document.querySelectorAll('.evening button')].find((x) => x.textContent.includes('下一处')); if (b) b.click(); });
  await p.waitForFunction(() => /台球室/.test((document.querySelector('.walk-card') || {}).textContent || ''), { timeout: 20000 }).catch(() => {});
  t('那一晚：下一处，卡换成下一段', /台球室/.test(await text(p, '.walk-card')));
  t('那一晚：卡上写着第几处 / 共几处', /2\s*\/\s*3/.test(await text(p, '.walk-card')));
  await p.evaluate(() => { const b = [...document.querySelectorAll('.evening button')].find((x) => x.textContent.includes('停下')); if (b) b.click(); });
  await p.waitForFunction(() => !document.querySelector('.walk-card'), { timeout: 20000 }).catch(() => {});
  t('那一晚：停下，字幕卡收走', !(await p.$('.walk-card')));
  // 真录音前置：下午三点附近没有真录音，首页第一行钉上钟点最近的那张；地点页、广场顶上也先说真的
  await go(p, '?h=15#/');
  await sleep(1500);
  t('真录音前置：下午首页第一行是最近的真录音', /最近的真录音/.test(await text(p, '.paper .disc-row')));
  await p.evaluate(() => { location.hash = '#/place/XY06'; });
  await sleep(1500);
  t('真录音前置：地点页标题下写最近一张真录音', /最近一张真录音在 11 月 20 日 19:06/.test(await text(p, '.paper .lede')));
  await p.evaluate(() => { location.hash = '#/community'; });
  await sleep(1500);
  t('真录音前置：广场顶上先摆真刻的', /真刻的 · 3 张/.test(await text(p, '.paper .real-strip')));
}

// —— 3. 社区：原始地图上空是星云 ——
console.log('— 3. 社区：星云');
await p.evaluate(() => { location.hash = '#/community'; });
await until(p, () => window.__stage.mode === 'community');
await sleep(2500);
t('社区：原始地图是星云，数着每处的张数', (await p.evaluate(() => window.__stage.dataForm)) === 'nebula' && (await p.evaluate(() => window.__stage.crowd('XY02'))) > 0);
// 数据地图：只看这个钟点，数跟着变
await p.evaluate(() => { location.hash = '#/community?map=data'; });
await until(p, () => !!document.querySelector('.dp'), null, 20000);
await sleep(1500);
const allH = await p.evaluate(() => window.__stage.crowd('XY02'));
await p.evaluate(() => [...document.querySelectorAll('.dp .chip')].find((x) => x.textContent.startsWith('只看')).click());
await sleep(2000);
t('数据地图：只看这个钟点，图例跟着换', (await text(p, '.dp .legend')).includes('前后一个半小时'));
t('数据地图：舞台上的数跟着变', (await p.evaluate(() => window.__stage.crowd('XY02'))) !== allH);

// —— 3b. 数据地图：四种画法都能切，地面图或小盘出来 ——
console.log('— 3b. 数据地图');
await p.evaluate(() => { location.hash = '#/community?map=data'; });
await sleep(1500);
t('数据地图：有「看什么」和「怎么画」', !!(await p.$('[aria-label="看什么"]')) && !!(await p.$('[aria-label="怎么画"]')));
for (const f of ['星云', '夜景', '声穹', '注满']) {
  await p.evaluate((f) => [...document.querySelectorAll('[aria-label="怎么画"] [role=radio]')].find((x) => x.textContent.includes(f)).click(), f);
  await sleep(700);
}
t('数据地图：图例写了口径和张数', /张/.test(await text(p, '.dp .legend')));
await p.evaluate(() => [...document.querySelectorAll('.dp .link')].find((x) => x.textContent.includes('旧画法')).click());
await sleep(300);
for (const f of ['热力', '等高线', '年轮', '钟面']) {
  await p.evaluate((f) => [...document.querySelectorAll('[aria-label="怎么画"] [role=radio]')].find((x) => x.textContent.includes(f)).click(), f);
  await sleep(600);
}
t('数据地图：旧画法也还能切', (await p.$$('[aria-label="怎么画"] [role=radio]')).length === 8);
await p.evaluate(() => { location.hash = '#/community'; });
await sleep(1200);

// —— 3c. 唱片架：翻、抽出来、放 ——
console.log('— 3c. 唱片架');
await p.evaluate(() => { location.hash = '#/mine'; });
await until(p, () => [...document.querySelectorAll('[role=tab]')].some((x) => x.textContent.includes('唱片架')), null, 20000);
await p.evaluate(() => [...document.querySelectorAll('[role=tab]')].find((x) => x.textContent.includes('唱片架')).click());
await sleep(300);
await p.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.includes('翻我的唱片架')).click());
await until(p, (n) => document.querySelectorAll('.shelf .sleeve').length === n, NP, 20000);
t(`唱片架：${NP} 个地方各一只套子`, (await p.$$('.shelf .sleeve')).length === NP);
await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
await sleep(500);
t('唱片架：方向键往前翻', (await p.evaluate(() => [...document.querySelectorAll('.shelf .sleeve')].findIndex((x) => x.classList.contains('cur')))) === 2);
await p.evaluate(() => document.querySelector('.shelf .sleeve.cur').click());
await until(p, () => !!document.querySelector('.shelf .inner .tracks button'), null, 8000);
const shelfPlace = await p.evaluate(() => document.querySelector('.shelf .inner h2').textContent.trim());
await p.evaluate(() => document.querySelector('.shelf .inner .tracks button').click());
await until(p, () => !!document.querySelector('.shelf .tracks button.on'), null, 15000);
t('唱片架：抽出来点一首就放这里的', !!(await p.$('.shelf .tracks button.on')), shelfPlace);
await p.evaluate(() => { location.hash = '#/'; });
await sleep(1200);

// —— 4. 年轮：拖时针，整站变色 ——
console.log('— 4. 年轮：拖时针，整站变色');
await p.evaluate(() => { location.hash = '#/time'; });
await until(p, () => window.__stage.mode === 'time');
await sleep(1000);
const before = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--paper').trim());
await p.$eval('.dayline input', (el) => { el.value = '22.5'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await p.waitForFunction(() => document.documentElement.dataset.dark === '1', { timeout: 5000 }).catch(() => {});   // 渐变 0.9 秒；慢机器上留余量
const after = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--paper').trim());
t('年轮：拖到 22:30，整站的纸变成夜里的颜色', before !== after && (await p.evaluate(() => document.documentElement.dataset.dark)) === '1');
t('右上角写明在看别的钟点，给「回到此刻」', !!(await p.$('.clock .back')));
await p.click('.clock .back');
await sleep(1500);
t('回到此刻', !(await p.$('.clock .back')));
const tabs = await p.$$('.paper [role=tab]');
await tabs[2].click();
await sleep(400);
t('一代人：校史时间线，每条有出处', (await p.$$('.era li')).length >= 10);

// —— 4b. 沙画（#/sand，不进导航）：唱片上盖一块中心夹住的铝板，放一个单音，沙停在节线上 ——
console.log('— 4b. 沙画');
const CH = JSON.parse(fs.readFileSync('public/data/chladni.json', 'utf8')).modes.filter((k) => k.f >= 120).sort((a, b) => a.f - b.f);
const dialAt = (hz) => Math.round((1000 * Math.log(hz / (CH[0].f * 0.94))) / Math.log((CH[CH.length - 1].f * 1.03) / (CH[0].f * 0.94)));
const dialTo = (hz) => p.$eval('.dial input', (el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); }, dialAt(hz));
await p.evaluate(() => { location.hash = '#/sand?f=802.2'; });
await until(p, () => window.__stage.mode === 'sand' && window.__stage.sand && window.__stage.sand.k && window.__stage.sand.n);
const sd = await p.evaluate(() => window.__stage.sand);
t(`沙画：802 Hz 是 4 条节径、1 个节圆（${sd.k ? `${sd.k.n}/${sd.k.m}` : '没出来'}），沙撒上了 ${sd.n} 粒`, sd.k && sd.k.n === 4 && sd.k.m === 1 && sd.n > 1000);
t('页面写出节径、节圆', (await text(p, '.readout')).includes('4 条节径 · 1 个节圆'));
await p.evaluate(() => [...document.querySelectorAll('.paper button')].find((b) => b.textContent.includes('下一个共振')).click());
await until(p, () => window.__stage.sand.k && window.__stage.sand.k.n === 8, null, 15000);
t('下一个共振：884 Hz，8 条节径', (await p.evaluate(() => window.__stage.sand.k.n)) === 8 && (await text(p, '.readout .freq')).includes('884'));
await dialTo(312); await sleep(800);
t('拨到两个共振中间（312 Hz）：页面照实说没有共振', (await text(p, '.readout')).includes('没有共振') && (await p.evaluate(() => window.__stage.sand.gain * 64)) < 1);
await dialTo(2735.5); await sleep(800);
t('拨到 2735 Hz：两个振型挨着，照实说是叠起来的', (await text(p, '.readout')).includes('叠起来'));
await p.evaluate(() => [...document.querySelectorAll('.paper button')].find((b) => b.textContent.includes('放出这个音')).click());
await sleep(600);
t('放出这个音（按钮按下）', (await p.$eval('.paper button[aria-pressed]', (b) => b.getAttribute('aria-pressed')).catch(() => '')) === 'true');
await p.evaluate(() => { location.hash = '#/about'; });
await until(p, () => window.__stage.mode === 'home');
t('离开沙画：推板的音停了（舞台上的频率归零）', (await p.evaluate(() => window.__stage.sand.f)) === 0);
t('「关于」里有沙画的入口', !!(await p.$('.paper a[href="#/sand"]')));

// —— 5. 刻一张（假麦克风）→ 选地点 → 发出去 → 落到针上 ——
console.log('— 5. 刻一张（假麦克风）→ 选地点 → 发出去 → 落到针上');
await p.evaluate(() => { location.hash = '#/place/XY04'; });
await until(p, () => window.__stage.place === 'XY04' && !window.__stage.flying);
t('晨兴音乐厅页有沙画的入口', !!(await p.$('.paper a[href="#/sand"]')));
const press = await p.$('.press');
const pb = await press.boundingBox();
await p.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2);
await p.mouse.down();
await p.waitForFunction(() => document.querySelector('.press.is-rec') && /秒/.test(document.querySelector('.press span').textContent), { timeout: 15000 }).catch(() => {});
await sleep(2600);
await p.mouse.up();
await p.waitForSelector('.rec-sheet', { timeout: 10000 }).catch(() => {});
t('按住刻：松手后出现「它是在哪儿录的」', !!(await p.$('.rec-sheet')));
t('在地点页里按，地点预选为晨兴音乐厅', (await text(p, '.rec-sheet .chip.on')) === '晨兴音乐厅');
await p.type('.rec-sheet input.input', '排练前调音');
await p.click('.rec-sheet .btn');
await p.waitForFunction(() => !document.querySelector('.rec-sheet'), { timeout: 20000 }).catch(() => {});
await sleep(1500);
const mine = await p.evaluate(async () => { const r = await fetch('/api/discs'); return (await r.json()).discs.filter((d) => d.note === '排练前调音'); });
t('发出去了：云上有这一张（地点、时段、学期由服务端算）', mine.length === 1 && mine[0].placeId === 'XY04' && !!mine[0].slot && !!mine[0].semester);
const discId = mine[0] && mine[0].id;

// —— 5b. 传一段录好的声音（不开麦克风）→ 刻上盘 → 声纹 → 发出去 ——
console.log('— 5b. 传一段');
{
  // 一段 3 秒的 WAV：几阵起伏的两个音（走查里现做，不带任何真实录音）
  const fs0 = 24000, n = fs0 * 3, wav = Buffer.alloc(44 + n * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(fs0, 24); wav.writeUInt32LE(fs0 * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) { const s = i / fs0, env = Math.max(0, Math.sin(s * 3.1)) ** 2; wav.writeInt16LE(Math.round(9000 * env * (Math.sin(2 * Math.PI * 440 * s) + 0.6 * Math.sin(2 * Math.PI * 1320 * s))), 44 + i * 2); }
  const f = path.join(out, 'e2e-upload.wav'); fs.writeFileSync(f, wav);
  const inp = await p.$('.press-up input[type=file]');
  t('传一段：刻钮旁边有「传一段」', !!inp);
  if (inp) {
    // 长于十秒的先挑哪十秒（12-02）：14 秒的一段，后 5 秒响 → 挑段的纸出来，框落在第 4–14 秒；点「不要了」什么都没刻
    const n2 = fs0 * 14, w2 = Buffer.alloc(44 + n2 * 2);
    wav.copy(w2, 0, 0, 44); w2.writeUInt32LE(36 + n2 * 2, 4); w2.writeUInt32LE(n2 * 2, 40);
    for (let i = 0; i < n2; i++) { const s = i / fs0; w2.writeInt16LE(Math.round((s > 9 ? 9000 : 600) * Math.sin(2 * Math.PI * 440 * s)), 44 + i * 2); }
    const f2 = path.join(out, 'e2e-upload-14s.wav'); fs.writeFileSync(f2, w2);
    await inp.uploadFile(f2);
    await p.waitForSelector('.pick .wave', { timeout: 10000 }).catch(() => {});
    const rg = await text(p, '.pick .range').catch(() => '');
    t(`传一段：长于十秒先挑哪十秒，框落在最响那段（${rg}）`, /第 4\.0–14\.0 秒/.test(rg));
    await p.evaluate(() => [...document.querySelectorAll('.pick .btn')].find((b) => b.textContent.includes('不要了')).click());
    await sleep(400);
    t('传一段：挑段时点「不要了」，什么都没刻', !(await p.$('.pick')) && !(await p.$('.rec-sheet')));
    await inp.uploadFile(f);   // 还在晨兴的地点页：地点应预选为晨兴
    await p.waitForFunction(() => /上传/.test(document.querySelector('.press span')?.textContent || ''), { timeout: 8000 }).catch(() => {});
    t('传一段：刻钮写着正在刻上传的那一段', /上传/.test(await text(p, '.press')));
    await p.waitForSelector('.rec-sheet .vp canvas', { timeout: 20000 }).catch(() => {});
    const vp = await text(p, '.rec-sheet .vp');
    t(`传一段：刻完出现表单和声纹（${vp.slice(0, 60)}）`, (await text(p, '.rec-sheet .kicker')).includes('传上来') && /地标峰/.test(vp));
    const sandA = await p.$eval('.rec-sheet .vp a', (a) => [a.getAttribute('href'), a.target]).catch(() => ['', '']);
    const pk = Number((/peak=([\d.]+)/.exec(sandA[0]) || [])[1]);
    t(`声纹旁：按最响的频率去沙画，开新标签页（传的这段是 440 Hz 加一个弱的 1320 Hz，量出 ${pk} Hz）`, Math.abs(pk - 440) < 6 && sandA[1] === '_blank');
    t('传一段：有「什么时候录的」，地点预选为晨兴', !!(await p.$('.rec-sheet input[type=datetime-local]')) && (await text(p, '.rec-sheet .chip.on')) === '晨兴音乐厅');
    await p.type('.rec-sheet input[maxlength="40"]', '走查传的一段');
    await p.screenshot({ path: path.join(out, '5b-before-send.png') });
    console.log('  表单：', await p.evaluate(() => JSON.stringify({ note: document.querySelector('.rec-sheet input[maxlength="40"]')?.value, chip: document.querySelector('.rec-sheet .chip.on')?.textContent, btn: [...document.querySelectorAll('.rec-sheet .btn')].map((b) => b.textContent.trim() + (b.disabled ? '(禁)' : '')) })));
    await p.click('.rec-sheet .btn');
    await sleep(600);
    console.log('  点完：', await p.evaluate(() => JSON.stringify({ sheet: !!document.querySelector('.rec-sheet'), err: document.querySelector('.rec-sheet .err')?.textContent || '' })));
    await p.waitForFunction(() => !document.querySelector('.rec-sheet'), { timeout: 20000 }).catch(() => {});
    await sleep(1500);
    const why = await text(p, '.rec-sheet .err').catch(() => '');
    if (why) console.log('  传一段没发出去：', why);
    // 发件箱是异步发的：等它真上了云（最多十五秒），没上就把纸上那一行的状态和提示打出来
    await until(p, async () => (await (await fetch('/api/discs')).json()).discs.some((d) => d.note === '走查传的一段'), null, 15000).catch(() => {});
    const up = await p.evaluate(async () => { const r = await fetch('/api/discs'); return (await r.json()).discs.filter((d) => d.note === '走查传的一段'); });
    if (!up.length) console.log('  发件箱 outbox：', await p.evaluate(async () => { const u = performance.getEntriesByType('resource').map((r) => r.name).find((n) => n.includes('/lib/library.js')); const lib = u ? await import(u) : null; return lib ? JSON.stringify(lib.L.pending.map((x) => [x.kind, x.state, x.error || '', x.disc && x.disc.note])) : '(拿不到)'; }), '在线', await p.evaluate(async () => { const u = performance.getEntriesByType('resource').map((r) => r.name).find((n) => n.includes('/lib/library.js')); return u ? (await import(u)).L.online : null; }));
    if (!up.length) console.log('  发件箱：', await p.evaluate(() => JSON.stringify([...document.querySelectorAll('.paper .disc-row')].map((r) => r.textContent.trim().slice(0, 50)).filter((t) => t.includes('走查传')))), '提示：', await text(p, '.toast').catch(() => ''));
    t('传一段：发出去了，云上有这一张', up.length === 1 && up[0].placeId === 'XY04' && up[0].seconds > 2.5);
  }
}

// —— 5c. 这段的沙画：正在放的那张，按它最响的频率落到最近的振型 ——
console.log('— 5c. 这段的沙画');
if (await until(p, () => [...document.querySelectorAll('.paper button.link')].some((b) => b.textContent.includes('沙画')), null, 20000)) await p.evaluate(() => [...document.querySelectorAll('.paper button.link')].find((b) => b.textContent.includes('沙画')).click());
await until(p, () => window.__stage.mode === 'sand' && window.__stage.sand && window.__stage.sand.k, null, 30000);
const s5 = await p.evaluate(() => ({ q: decodeURIComponent(location.hash), s: window.__stage.sand }));
t(`正在放的这段 → 沙画：最响在 400–440 Hz（假麦克风的嘟声或传的那段），落到最近的振型 2 条节径 · 1 个节圆（${s5.q.slice(0, 60)}）`, /peak=(39\d|4[0-4]\d)/.test(s5.q) && s5.s && s5.s.k && s5.s.k.n === 2 && s5.s.k.m === 1);
t('沙画页如实写「按…最响的频率合成一个单音」', (await text(p, '.from')).includes('最响的频率'));
await p.evaluate(() => { location.hash = '#/place/XY04'; });
await until(p, () => window.__stage.place === 'XY04' && !window.__stage.flying);

// —— 6. 钉一句话 ——
console.log('— 6. 钉一句话');
await p.evaluate(() => { location.hash = '#/place/XY04'; });
await sleep(1500);
const rows = await p.$$('.paper .disc-row');
for (const r of rows) { if ((await r.evaluate((el) => el.textContent)).includes('排练前调音')) { await r.click(); break; } }
await sleep(1500);
await p.click('.band .btn').catch(() => {});
await sleep(300);
await p.type('.band form input.input', '这一秒是第一个音');
await p.click('.band form button[type=submit]');
await sleep(2500);
const ec = await p.evaluate(async (id) => (await (await fetch(`/api/discs/${id}/echoes`)).json()).echoes, discId);
t('钉一句话：云上有', ec.length === 1 && ec[0].text === '这一秒是第一个音');
t('回声带：波形下面有疏密带，钉子的点按区 44 像素宽', await p.evaluate(() => { const pins = [...document.querySelectorAll('.band .pin')]; return document.querySelectorAll('.band .dens i').length === 48 && pins.length >= 1 && pins.every((b) => Math.round(b.getBoundingClientRect().width) === 44); }));
await p.screenshot({ path: path.join(out, 'a-place.png') });

// —— 6b. 后来：刻下以后，在盘旁边补一句（原声不动）——
console.log('— 6b. 后来');
await p.evaluate(() => [...document.querySelectorAll('.laters .btn')].find((b) => b.textContent.includes('写一句后来'))?.click());
await p.waitForSelector('.later-form textarea', { timeout: 15000 }).catch(() => {});
await p.type('.later-form textarea', '现在才听出来，那天走廊里有人在笑。');
await p.click('.later-form button[type=submit]');
await p.waitForSelector('.paper-slip', { timeout: 20000 }).catch(() => {});
await sleep(1500);
const laterApi = await p.evaluate(async (id) => (await (await fetch(`/api/discs/${id}/echoes`)).json()).echoes.filter((x) => x.later), discId);
t('后来：云上有这一条，带距刻下几天', laterApi.length === 1 && laterApi[0].daysAfter === 0);
t('后来：纸签出现在这张盘旁边，原声的标题没动', (await text(p, '.paper-slip')).includes('现在才听出来') && (await text(p, '.paper .now-title')).includes('排练前调音'));
await p.screenshot({ path: path.join(out, 'a-later.png') });
await go(p, '?h=19#/mine');
await sleep(2500);
t('我的：我刻的那行下面露出最新的后来', (await text(p, '.mine-row')).includes('现在才听出来'));
await p.screenshot({ path: path.join(out, 'a-later-mine.png') });
await go(p, '?h=19#/time');
await p.evaluate(() => [...document.querySelectorAll('.paper [role=tab]')].find((b) => b.textContent.includes('一学年'))?.click());
await sleep(1500);
t('年轮：说明里写了「星外多一圈」', (await text(p, '.paper')).includes('星外多一圈'));
await go(p, `?h=19#/place/XY04?play=${discId}`);
await p.waitForSelector('.paper-slip .del', { timeout: 20000 }).catch(() => {});
await p.evaluate(() => document.querySelector('.paper-slip .del')?.click());
await sleep(2000);
const laterLeft = await p.evaluate(async (id) => (await (await fetch(`/api/discs/${id}/echoes`)).json()).echoes.filter((x) => x.later), discId);
t('后来：作者删掉，云上没了', laterLeft.length === 0);

// —— 7. 另一个人（独立的浏览器环境）看得到 ——
console.log('— 7. 另一个人（独立的浏览器环境）看得到');
await p.goto('about:blank');          // 软件渲染同时开两块三维画布会卡住：A 先让出来
const B = await browser.createBrowserContext();
const q = await open(B, '?h=19#/community?tab=sound');   // 「刚刚有人说」在社区的「声音」页签
await sleep(2500);
t('B 在社区的「刚刚有人说」里看得到 A 钉的话', (await text(q, '.paper')).includes('这一秒是第一个音'));
const heard = await q.evaluate(async (id) => { const k = 'e'.repeat(16); const r = await fetch(`/api/discs/${id}/heard`, { method: 'POST', headers: { 'x-ks-key': k, 'content-type': 'application/json' }, body: '{}' }); return (await r.json()).heard; }, discId);
t('B 点「我也听过」', heard === 1);
await q.close();
await B.close();
// —— 社区：发帖、回楼中楼、共鸣、接一棒 ——
console.log('— 社区');
await go(p, '?h=19#/community');
await until(p, () => document.querySelectorAll('.paper .post').length >= 10, null, 30000);
t('广场：示例帖都在（标「示例」）', (await p.$$('.paper .post')).length >= 12 && (await text(p, '.paper .post .tier')) === '示例');
t('广场：本周精华三条，第一条是 picks.json 挑的', (await p.$$('.paper .picks .pick')).length === 3 && (await text(p, '.paper .picks .pick .q')).startsWith('晨兴音乐厅散场'));
await p.click('.paper .bar .btn');
await p.waitForSelector('.compose textarea');
await p.type('.compose textarea', '图书馆三楼的空调声，比闭馆广播还准时。');
const moodBtn = (await p.$$('.compose [role=radio]'))[0];
await moodBtn.click();
await p.click('.compose .btn');
await until(p, () => /post=ps-/.test(location.hash), null, 20000);
t('发帖：发出去以后进到这个帖子的楼里', (await text(p, '.thread .post .text')).includes('空调声'));
const postApi = await p.evaluate(async () => (await (await fetch('/api/posts')).json()).posts.filter((x) => x.text.includes('空调声')));
t('发帖：云上有，心情是选的那种', postApi.length === 1 && postApi[0].mood === 'calm');
await p.type('.thread .say textarea', '二楼也一样');
await p.click('.thread .say .btn');
await until(p, () => document.querySelectorAll('.thread .floor').length === 1, null, 15000);
t('回复：成了 2 楼', (await text(p, '.thread .floor .m')).startsWith('2 楼'));
await p.click('.thread .floor .act');
await p.type('.thread .say textarea', '楼中楼');
await p.click('.thread .say .btn');
await until(p, () => document.querySelector('.thread .kids'), null, 15000);
t('楼中楼：挂在 2 楼下面', (await text(p, '.thread .kids')).includes('楼中楼'));
const hug = (await p.$$('.thread .post footer .act'))[1];
await hug.click();
await until(p, () => /共鸣 1/.test(document.querySelector('.thread .post footer').textContent), null, 10000);
t('共鸣：计数 1，按钮亮起来', (await text(p, '.thread .post footer')).includes('共鸣 1'));
await go(p, '?h=19#/community?post=ps-demo-r3');
await until(p, () => document.querySelector('.thread .chain'), null, 20000);
t('接力：示例链三棒都在', (await p.$$('.thread .chain li:not(.next)')).length === 3);
await p.evaluate(() => { const e = [...document.querySelectorAll('.disc-row, .snd')][0]; if (e) e.click(); });
await sleep(1200);
await p.click('.thread .chain .next .btn');
await until(p, () => document.querySelector('.compose .relay-up'), null, 15000);
t('接下一棒：写帖子的框里说明接在第 3 棒后面', (await text(p, '.compose .relay-up')).includes('第 3 棒'));
await p.type('.compose textarea', '第四棒：吃完回宿舍');
await p.evaluate(() => { const b = [...document.querySelectorAll('.compose .chip')].find((x) => x.textContent.includes('附上正在放的')); if (b) b.click(); });
await p.click('.compose .btn');
await until(p, () => /post=ps-/.test(location.hash) && !/demo/.test(location.hash), null, 20000);
const relayApi = await p.evaluate(async () => (await (await fetch('/api/posts')).json()).posts.filter((x) => x.relayRoot === 'ps-demo-r1'));
t('接力：接上了，是第 4 棒', relayApi.length === 1 && relayApi[0].relayIndex === 4);
await go(p, '?h=9#/community?tab=board');
await until(p, () => document.querySelectorAll('.heat .cell').length > 300, null, 20000);
t(`看板：心情 6 种、${NP} × 24 的热力格`, (await p.$$('.moods .mood')).length === 6 && (await p.$$('.heat .cell')).length === NP * 24);

await go(p, '?h=19#/mine');
await sleep(2500);
t('A 的「我的」：刻过两张（按住刻的一张 + 传上来的一段）', (await text(p, '.paper .h1')).startsWith('2 张'));
const tabsM = await p.$$('.paper [role=tab]');
await p.evaluate(() => [...document.querySelectorAll('.paper [role=tab]')].find((b) => b.textContent.includes('回应我的')).click());   // 我刻的 / 唱片架 / 收藏 / 我的帖子 / 共建 / 回应我的 / 刻声卡（按字找，加页签不会错位）
await sleep(500);
t('A 的「回应我的」：有人也听过', (await text(p, '.paper')).includes('也听过'));
await tabsM[0].click();
await sleep(300);
// 按那一行的字找刻的那张（写的是「排练前调音」）：原来按第一行找，刻和传跨了分钟就排反（11-30 记下的走查抖动）
const rowLink = async (word) => (await p.evaluateHandle((w) => { const row = [...document.querySelectorAll('.mine-row')].find((r) => r.textContent.includes('排练前调音')); return row && [...row.querySelectorAll('.link')].find((b) => b.textContent.includes(w)); }, word)).asElement();
const listed = () => p.evaluate(async (id) => (await (await fetch('/api/discs', { headers: { 'x-ks-key': '0123456789abcdef' } })).json()).discs.some((d) => d.id === id), discId);
// 谁听得到（12-02）：点两次改成只给自己，别人就列不到；再点两次改回公开
const vis1 = await rowLink('改回只给自己');
if (vis1) { await vis1.click(); await sleep(200); await vis1.click(); await sleep(1500); }
const hidden = !(await listed());
const vis2 = await rowLink('改成公开');
if (vis2) { await vis2.click(); await sleep(200); await vis2.click(); await sleep(1500); }
t('谁听得到：改成只给自己，别人列不到；改回公开，又列得到', !!vis1 && hidden && !!vis2 && await listed());
deleted = discId;
const delBtn = await rowLink('删掉');
await delBtn.click(); await sleep(200); await delBtn.click();
await sleep(2000);
const left = await p.evaluate(async (id) => (await fetch(`/api/discs/${id}/audio`)).status, discId);
t('A 真删：云上的声音取不到了', left === 404);

// —— 7a. 第一次来：三步提示、说明页（12-02）——
console.log('— 7a. 第一次来');
{
  await p.goto('about:blank');   // 同 7b：A 还在软件渲染，新开的页等不到三帧；7b 的 go() 会重新进站
  const G1 = await browser.createBrowserContext();
  const gp = await open(G1, '?h=10#/', { coach: true });
  await until(gp, () => !!document.querySelector('.coach'), null, 30000);
  t('第一次来：揭幕后出三步提示，第一步说按住刻', (await text(gp, '.coach')).includes('按住'));
  await gp.click('.coach .skip');
  await sleep(300);
  t('第一次来：点跳过就收起，这台设备记下了', !(await gp.$('.coach')) && (await gp.evaluate(() => localStorage.getItem('tj-guided'))) === '1');
  await gp.click('.top .help');
  await until(gp, () => document.querySelectorAll('.eggs li').length > 10, null, 20000);
  const n0 = await text(gp, '.paper');
  await gp.evaluate(() => document.querySelector('.eggs li .link').click());
  await sleep(300);
  t('说明页：右上「？」进得去，彩蛋勾上一个，计数跟着变', /找到 0 \//.test(n0) && /找到 1 \//.test(await text(gp, '.paper')));
  await G1.close();
}

// —— 7b. 合辑与共建 ——
console.log('— 7b. 合辑与共建');
await go(p, '?h=19#/community?tab=albums');
await until(p, () => document.querySelectorAll('.shelf .al').length >= 5, null, 20000);
t('合辑：架上有征集的五张', (await p.$$('.shelf .al')).length >= 5);
await p.evaluate(() => document.querySelector('.shelf .al').click());
await until(p, () => document.querySelectorAll('.shelf .tracks li').length >= 8, null, 20000);
t('打开一张：学校用声音报时，8 段示意', (await p.$$('.shelf .tracks li')).length === 8 && (await text(p, '.shelf .h2')).includes('报时'));
await p.evaluate(() => [...document.querySelectorAll('.shelf .acts .btn')].find((b) => b.textContent.includes('一段接一段')).click());
await sleep(1500);
t('一段接一段：按钮写着第几段', (await text(p, '.shelf .acts')).includes('第 1 / 8 段'));
await p.evaluate(() => [...document.querySelectorAll('.shelf .acts .btn')].find((b) => b.textContent.includes('叠成一张')).click());
await until(p, () => (document.querySelector('.deck') || {}).textContent?.includes('叠成一张'), null, 30000);
t('叠成一张：正在放的是 8 个人的十秒', (await text(p, '.deck')).includes('8 个人的十秒'));
await p.evaluate(() => [...document.querySelectorAll('.shelf .link')].find((b) => b.textContent.includes('所有合辑')).click());
await sleep(500);
await p.evaluate(() => [...document.querySelectorAll('.shelf .btn')].find((b) => b.textContent.includes('建一张合辑')).click());
await p.type('.shelf .make input', '走查用的合辑');
await p.click('.shelf .make button[type=submit]');
await until(p, () => (document.querySelector('.shelf .h2') || {}).textContent === '走查用的合辑', null, 15000);
const albumUrl = await p.evaluate(() => location.hash);
t('建一张：进到这张合辑，网址里带着它', /album=al-/.test(albumUrl));
// 两页同时软件渲染会互相拖到超时：开 B 之前让 A 先停下来，回头 go() 会重新进站
await p.goto('about:blank');
const B2 = await browser.createBrowserContext();
const r = await open(B2, `?h=20${albumUrl}`);
await until(r, () => (document.querySelector('.shelf .h2') || {}).textContent === '走查用的合辑', null, 30000);
t('别人点开邀请的网址：直接是这张合辑', (await text(r, '.shelf .h2')) === '走查用的合辑');
await r.evaluate(() => [...document.querySelectorAll('.shelf .acts .btn')].find((b) => b.textContent.includes('放一段进去')).click());
await until(r, () => document.querySelectorAll('.shelf .pick').length > 0, null, 15000);
await r.click('.shelf .pick');
await until(r, () => document.querySelectorAll('.shelf .tracks li').length === 1, null, 15000);
t('B 放了一段进去：写着「我放的」', (await text(r, '.shelf .tracks')).includes('我放的'));
await r.close();
await go(p, '?h=19#/mine');
await sleep(2500);
await p.evaluate(() => [...document.querySelectorAll('.paper [role=tab]')].find((b) => b.textContent.includes('回应我的')).click());
await sleep(500);
t('A 的收件箱：有人往你的合辑里放了一段', (await text(p, '.paper .inbox')).includes('往你的合辑里放了一段'));
await p.evaluate(() => [...document.querySelectorAll('.paper [role=tab]')].find((b) => b.textContent.includes('共建')).click());
await sleep(500);
t('A 的「共建」：列着我建的那张', (await text(p, '.paper .shelf')).includes('走查用的合辑'));

// —— 7c. 学号盖章 ——
console.log('— 7c. 学号盖章');
// 入口在顶栏：停在「我的」别的页签上点顶栏的章，切到刻声卡、盖章处自己打开
await until(p, () => !!document.querySelector('.top .seal-chip'), null, 15000);
t('顶栏有盖章的入口', (await text(p, '.top .seal-chip')).includes('盖章'));
await p.click('.top .seal-chip');
await until(p, () => !!document.querySelector('.stamp .sid input'), null, 15000);
t('点顶栏的章：到「我的 · 刻声卡」，盖章处已经打开', (await p.evaluate(() => location.hash)).includes('card=') && (await text(p, '.paper [role=tab][aria-selected=true]')).includes('刻声卡'));
t('刻声卡：卡上有盖章处，没有弹窗', !!(await p.$('.slip .slot')) && !(await p.$('[role=dialog].login')));
await p.type('.stamp .sid input', '21371234');
await p.click('.stamp button[type=submit]');
await until(p, () => (document.querySelector('.stamp .code') || {}).value?.length === 6, null, 15000);
t('寄验证码：写着寄到打了码的北航邮箱，重寄在倒计时', (await text(p, '.stamp')).includes('21****34@buaa.edu.cn') && /\d+ 秒后可以重寄/.test(await text(p, '.stamp .resend')));
allow = /status of (400|429)\b.*\/api\/auth\//;
const codeA = await p.$eval('.stamp .code', (el) => el.value);
const typeCode = async (pg, c) => { await pg.$eval('.stamp .code', (el) => { el.value = ''; el.dispatchEvent(new Event('input')); }); await pg.type('.stamp .code', c); };
await typeCode(p, codeA === '000000' ? '111111' : '000000');
await until(p, () => /验证码不对/.test((document.querySelector('.stamp .err') || {}).textContent || ''), null, 15000);
t('填错码：说还能再试几次，码选中了好重填', /还能再试 4 次/.test(await text(p, '.stamp .err')) && (await p.$eval('.stamp .code', (el) => el.selectionStart === 0 && el.selectionEnd === 6)));
await p.evaluate(() => [...document.querySelectorAll('.stamp button')].find((b) => b.textContent.includes('换个学号')).click());
await until(p, () => !!document.querySelector('.stamp .sid input'), null, 15000);
await p.click('.stamp button[type=submit]');
await until(p, () => !!document.querySelector('.stamp .code'), null, 15000);
t('一分钟内再寄：不报错，直接去填上一封的码', (await text(p, '.stamp')).includes('一分钟内已经寄过') && !(await text(p, '.stamp .err')));
await sleep(300);
allow = null;
await typeCode(p, codeA);
await until(p, () => !!document.querySelector('.slip .mark'), null, 15000);
t('盖章：卡上出现「北航」小印，学号打了码', (await text(p, '.slip')).includes('21****34') && !!(await p.$('.paper .kicker .seal-mark')));
t('盖章：顶栏的章换成小印和打码的学号', (await text(p, '.top .seal-chip')).includes('21****34') && !!(await p.$('.top .seal-chip .seal-mark')));
const tokA = await p.evaluate(() => JSON.parse(localStorage.getItem('tj-seal-v1')).token);
t('盖章：之后的请求带令牌', (await p.evaluate(async (tk) => (await fetch('/api/auth/me', { headers: { authorization: `Bearer ${tk}` } })).status, tokA)) === 200);
await p.screenshot({ path: path.join(out, 'mine-card.png') });
// 同 B2：A 停在不画三维的接口页上（下面还要用它带令牌问 /api），免得两页一起软件渲染
await p.goto(base + 'api/health');
const B3 = await browser.createBrowserContext();
const s3 = await open(B3, '?h=19#/mine');
await sleep(2500);
await s3.evaluate(() => [...document.querySelectorAll('.paper [role=tab]')].find((b) => b.textContent.includes('刻声卡')).click());
await until(s3, () => document.querySelector('.slip .slot') && !document.querySelector('.slip .slot').disabled, null, 15000);
await s3.click('.slip .slot');
await s3.type('.stamp .sid input', '21371234');
await s3.click('.stamp button[type=submit]');
await until(s3, () => (document.querySelector('.stamp .code') || {}).value?.length === 6, null, 15000);
await s3.click('.stamp button[type=submit]');
await until(s3, () => !!document.querySelector('.slip .mark'), null, 15000);
await s3.evaluate(() => [...document.querySelectorAll('.paper [role=tab]')].find((b) => b.textContent.includes('共建')).click());
await until(s3, () => (document.querySelector('.paper .shelf') || {}).textContent?.includes('走查用的合辑'), null, 15000);
t('另一台设备用同一个学号盖章：A 建的合辑认得回来', (await text(s3, '.paper .shelf')).includes('走查用的合辑'));
await s3.evaluate(() => [...document.querySelectorAll('.paper [role=tab]')].find((b) => b.textContent.includes('刻声卡')).click());
await sleep(300);
const tok3 = await s3.evaluate(() => JSON.parse(localStorage.getItem('tj-seal-v1')).token);
const outBtn = () => s3.evaluate(() => [...document.querySelectorAll('.paper .btn')].find((b) => b.textContent.includes('退出这台设备')).click());
await Promise.all([s3.waitForNavigation({ waitUntil: 'load', timeout: 60000 }), (async () => { await outBtn(); await sleep(150); await outBtn(); })()]);
// 退出会重载页面，纸页回到默认页签：切回刻声卡再等盖章处出来
await until(s3, () => { const t = [...document.querySelectorAll('.paper [role=tab]')].find((b) => b.textContent.includes('刻声卡')); if (t && t.getAttribute('aria-selected') !== 'true') t.click(); return !!document.querySelector('.slip .slot'); }, null, 30000).catch(() => {});
t('退出这台设备：卡上回到盖章处，A 那台不受影响', !!(await s3.$('.slip .slot')) && (await p.evaluate(async (tk) => (await fetch('/api/auth/me', { headers: { authorization: `Bearer ${tk}` } })).status, tokA)) === 200);
const me3 = await fetch(base + 'api/auth/me', { headers: { authorization: `Bearer ${tok3}` } });
t('退出之后：这台的旧令牌问 /auth/me 是 401', me3.status === 401 && (await me3.json()).code === 'session');
// 章过期（作废的令牌还留在设备上）：页面挂一条「去盖章」，顶栏回到「盖章」；点了去刻声卡、盖章处打开
allow = /status of 401\b/;
await s3.evaluate((tk) => localStorage.setItem('tj-seal-v1', JSON.stringify({ token: tk, key: 'a'.repeat(16), account: { sid: '21****34', since: '2026-11-30T00:00:00.000Z', sig: null } })), tok3);
await go(s3, '?h=20#/');   // 换个 ?h= 才是整页重载（只改 # 不会重新问 /auth/me）
await until(s3, () => !!document.querySelector('.toast.need'), null, 30000);
t('章过期：页面挂着「去盖章」，顶栏回到「盖章」，设备上的章清掉', (await text(s3, '.toast.need')).includes('章过期了') && (await text(s3, '.top .seal-chip')).includes('盖章') && !(await s3.evaluate(() => localStorage.getItem('tj-seal-v1'))));
await s3.evaluate(() => [...document.querySelectorAll('.toast.need button')].find((b) => b.textContent.includes('去盖章')).click());
await until(s3, () => !!document.querySelector('.stamp .sid input') && !document.querySelector('.toast.need'), null, 15000);   // 提示有 0.3 秒淡出，软件渲染下更久
t('点「去盖章」：到刻声卡、盖章处打开，提示收起', !!(await s3.$('.stamp .sid input')) && !(await s3.$('.toast.need')));
await sleep(300);
allow = null;
await s3.close();

// —— 8. 手机宽度 ——
console.log('— 8. 手机宽度');
const m = p;
await go(m, '?h=12#/', { w: 390, h: 844 });
await sleep(2000);
const ov = await m.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
t('手机：没有横向滚动', !ov);
t('手机：纸是底部抽屉', (await m.$eval('.paper', (el) => el.getBoundingClientRect().bottom)) >= 843);
const msh = (await until(m, () => window.__stage.shutter(), null, 30000)) ? await m.evaluate(() => window.__stage.shutter()) : null;
t(`手机：唱机上的快门看得见、够大（屏幕上直径 ${msh ? Math.round(msh.r * 2) : 0} 像素），四周没被抽屉和播放条压住`, !!msh && msh.r * 2 >= 30 && (await m.evaluate((s) => { const cv = document.querySelector('.stage canvas'); return [[0, 0], [s.r, 0], [-s.r, 0], [0, s.r], [0, -s.r]].every(([dx, dy]) => { const e = document.elementFromPoint(s.x + dx, s.y + dy); return e === cv || (e && e.closest('.labels')); }); }, msh)));
await m.screenshot({ path: path.join(out, 'm-home.png') });
// 手机第二版（11-30）：唱机露出来的那一块（顶栏底到播放条顶）够高；抽屉按住把手往上拖，落到全开，再拖回一半
const room = await m.evaluate(() => Math.round(document.querySelector('.deck').getBoundingClientRect().top - document.querySelector('.top').getBoundingClientRect().bottom));
t(`手机：唱机露出 ${room} 像素高（原来的版式只有 210）`, room >= 300);
{
  const g = await m.$eval('.paper .grip', (el) => { const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + 10]; });
  await m.mouse.move(g[0], g[1]); await m.mouse.down();
  for (let k = 1; k <= 10; k++) { await m.mouse.move(g[0], g[1] - k * 30); await sleep(40); }
  await sleep(150); await m.mouse.up(); await sleep(900);
  const full = await m.evaluate(() => document.body.classList.contains('sheet-full') && document.querySelector('.paper').getBoundingClientRect().top < 120);
  const g2 = await m.$eval('.paper .grip', (el) => { const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + 10]; });
  await m.mouse.move(g2[0], g2[1]); await m.mouse.down();
  for (let k = 1; k <= 14; k++) { await m.mouse.move(g2[0], g2[1] + k * 30); await sleep(40); }
  await sleep(150); await m.mouse.up(); await sleep(900);
  const half = await m.evaluate(() => !document.body.classList.contains('sheet-full') && !document.body.classList.contains('sheet-min'));
  t('手机：抽屉按住把手拖，往上落到全开、往下落回一半', full && half);
}
// 刻钮不压纸：抽屉里每颗看得见的按钮，中心点点下去落在它自己身上，不落在刻钮上
const pressCovers = () => m.evaluate(() => {
  const press = document.querySelector('.press');
  return [...document.querySelectorAll('.paper button, .paper a, .paper [role=tab], .deck button')].filter((el) => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) return false;
    const hit = document.elementFromPoint(r.left + r.width / 2, Math.min(innerHeight - 1, r.top + r.height / 2));
    return hit && press && press.contains(hit);
  }).map((el) => el.textContent.trim().slice(0, 12) || el.getAttribute('aria-label'));
});
const covered = [];
for (const u of ['?h=12#/', '?h=18.5#/time', '?h=12#/community', '?h=12#/place/XY02', '?h=12#/mine']) {
  await go(m, u, { w: 390, h: 844 });
  await sleep(1500);
  for (const s of ['half', 'min', 'full']) {
    await m.evaluate((s) => { const g = document.querySelector('.paper .grip'); for (let i = 0; i < 3 && g && !document.querySelector(`.paper${s === 'half' ? ':not(.is-min):not(.is-full)' : '.is-' + s}`); i++) g.click(); }, s);
    await sleep(500);
    covered.push(...(await pressCovers()).map((x) => `${u} ${s}：${x}`));
  }
}
t(`手机：刻钮不压抽屉里的按钮${covered.length ? `（${covered.slice(0, 4).join(' | ')}）` : ''}`, covered.length === 0);
await m.close();

await browser.close();
await server.close();
const uniq = [...new Set(problems)];
t(`控制台与网络问题 0 条${uniq.length ? `（${uniq.length} 条：${uniq.slice(0, 6).join(' | ')}）` : ''}`, uniq.length === 0);
console.log(`\n浏览器走查：${pass} 项通过，${fail} 项不通过`);
fs.rmSync(process.env.KS_DATA, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
