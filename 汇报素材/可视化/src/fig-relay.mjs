// 图五「在彼此留下的东西上接着做」：六个人各交出了什么、哪一天进了网站。给讲稿的团队那一段用。
// 日期取自 git 提交（数据/commits-all-20261201.json）、DESIGN.md、决策 0004 和 03 号 §1.2；12-01 晚的自刻和回声取自 数据/meet-20261202.json。
// 只在有证据的地方画进主线的线；没有落点的交付物只画点。一次出两份：本目录是真名版，公开版/ 下是 GitHub 名版。
// 用法（在 _汇报素材/可视化 下）：node src/fig-relay.mjs
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), OUT = path.resolve(HERE, '..');
const REPO = process.env.REPO || path.resolve(HERE, '../../../people/naruto7/tingjian');
const puppeteer = (await import(pathToFileURL(`${REPO}/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js`).href)).default;

const W = 1920, H = 1080, X0 = 400, X1 = 1840, D0 = Date.parse('2026-11-21T00:00+08:00'), DAYS = 12;
const SERIF = "'STFangsong','华文仿宋','FangSong',serif", SANS = "'DengXian','等线','Microsoft YaHei',sans-serif";
const f1 = (v) => v.toFixed(1);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const X = (s) => (s === 'pre' ? 330 : X0 + ((Date.parse(`2026-${s}+08:00`) - D0) / 864e5 / DAYS) * (X1 - X0));

// 真名从 03 号 §1.3 现读（公开仓库里读不到，就只出 GitHub 名版）
const REAL = (() => {
  const f = path.resolve(OUT, '../03-团队协作与沟通.md');
  if (!fs.existsSync(f)) return {};
  const L = fs.readFileSync(f, 'utf8').split('\n');
  const a = L.findIndex((l) => l.startsWith('### 1.3')); let b = a + 1; while (b < L.length && !L[b].startsWith('#')) b++;
  const m = {};
  for (const l of L.slice(a + 1, b)) {
    const [n, gh = ''] = l.split('|').slice(1, 3).map((s) => s.trim().replace(/\*/g, ''));
    const k = ['naruto7', 'Sh1yuhang2008', 'huangtlstar', 'ltn5801', 'Confused-Tree', 'FANTH0M6'].find((k) => gh.includes(k));
    if (k && /^[\u4e00-\u9fa5]{2,4}$/.test(n)) m[k] = n;
  }
  const u = (L.slice(a + 1, b).join('\n').match(/材料里统一写「([\u4e00-\u9fa5]{2,4})」/) || [])[1];
  if (u) m['Confused-Tree'] = u;
  return m;
})();
const meet = JSON.parse(fs.readFileSync(path.join(OUT, '数据/meet-20261202.json'), 'utf8'));
const self = meet.discs.filter((d) => !d.collector && d.at >= '2026-12-01');
const selfCT = self.filter((d) => d.member === 'Confused-Tree').length;

const LANES = [
  { k: 'naruto7', gh: '组长 naruto7', role: '团队协调、项目管理、AI 实现' },
  { k: 'Confused-Tree', gh: 'Confused-Tree', role: '选题、分工方案、3D 原型、评审' },
  { k: 'huangtlstar', gh: 'huangtailinstar', role: '交互原型' },
  { k: 'Sh1yuhang2008', gh: 'Sh1yuhang2008', role: '需求规范、原型、录音、照片' },
  { k: 'ltn5801', gh: 'ltn5801', role: '录音、照片' },
  { k: 'FANTH0M6', gh: 'FANTH0M6', role: '接口协议、《朝花夕拾》' },
];
const LY0 = 214, LH = 96, YM = 838;
LANES.forEach((l, i) => { l.y = LY0 + i * LH + LH / 2; });
const lane = Object.fromEntries(LANES.map((l) => [l.k, l]));

// [lane, 时刻, 第一行, 第二行, 进主线的时刻 | null, 上/下, 是不是雏形]
const EV = [
  ['naruto7', 'pre', '《刻声》（10-27 交的个人作品）', '→ 主句、三维唱机、卡纸校园', '11-24T12:00', 'a'],
  ['naruto7', '11-22T15:00', '线下开会定方向', '', null, 'b'],
  ['naruto7', '11-23T20:00', '雏形：留声机 + 社区层', '→ 回声钉在某一秒', '11-24T20:00', 'a', 1],
  ['Confused-Tree', '11-22T16:26', '选题推荐、分工方案', '', null, 'b'],
  ['Confused-Tree', '11-24T12:27', '雏形：3D 卡纸校园', '搭在《刻声》的卡纸校园上', null, 'a', 1],
  ['Confused-Tree', '11-28T13:44', '四视角评审 4 份 24 条', '→ 采纳 8 条', '11-28T18:00', 'a'],
  ['Confused-Tree', '12-01T22:29', `在网站上自己刻了 ${selfCT} 段`, '', '12-01T23:30', 'b'],
  ['huangtlstar', '11-23T22:43', '雏形：唱片主题的创建与社区', '→ 合辑、社区和「我的」的结构', '11-25T12:00', 'a', 1],
  ['Sh1yuhang2008', '11-23T21:29', '雏形：平面图地图 + 一天时间轴', '采集规范：只录公共环境声', null, 'a', 1],
  ['Sh1yuhang2008', '11-26T18:44', '那一晚：一个人走完 11 段', '→ 入馆（他录的共 15 段）', '11-27T01:12', 'b'],
  ['Sh1yuhang2008', '11-28T16:22', '照片：主楼 99 张、东区、航博', '→ 组长标位，照着搭主楼', '11-29T18:00', 'a'],
  ['ltn5801', '11-28T20:23', '13 段声音 + 49 张照片', '→ 入馆；上课铃、下课铃', '11-28T23:00', 'a'],
  ['FANTH0M6', 'pre', '《朝花夕拾》（个人作品）', '→「后来」', '11-26T12:00', 'a'],
  ['FANTH0M6', '11-22T16:13', '共享接口协议包', 'JSON Schema + 契约校验', null, 'b'],
];
const MILES = [
  ['11-23T12:00', '首版 MVP'], ['11-24T12:00', '留声机定稿'], ['11-26T12:00', '「后来」'], ['11-27T12:00', '真实录音入馆'],
  ['11-28T12:00', '声场'], ['11-29T12:00', '学号盖章'], ['11-30T12:00', '收口'], ['12-01T12:00', '回声 4 句'], ['12-02T12:00', '答辩'],
];

function render(pub) {
  const g = [];
  const t = (x, y, s, a) => g.push(`<text x="${f1(x)}" y="${f1(y)}" ${a}>${s}</text>`);
  g.push(`<rect width="${W}" height="${H}" fill="#000"/>`);
  g.push('<defs><marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,1L9,5L0,9z" fill="#E6BE3A"/></marker></defs>');
  t(80, 92, '在彼此留下的东西上接着做', `font-family="${SERIF}" font-size="56" fill="#F2EDE3"`);
  t(80, 132, esc('六个人各交出了什么、哪一天进了网站。金线是进了主线的，灰点是交了、没有直接长进网站的。'), `font-family="${SANS}" font-size="20" fill="#E9DFC8" fill-opacity=".85"`);

  // 11-24 那一天：同一把尺子比四个雏形
  const b0 = X('11-24T00:00'), b1 = X('11-25T00:00');
  g.push(`<rect x="${f1(b0)}" y="${LY0 - 30}" width="${f1(b1 - b0)}" height="${YM - LY0 + 30}" fill="#E6BE3A" fill-opacity=".07"/>`);
  t((b0 + b1) / 2, LY0 - 38, '11-24 同一把尺子比四个雏形', `font-family="${SANS}" font-size="14" fill="#E6BE3A" text-anchor="middle"`);
  // 日期
  for (let d = 0; d <= DAYS; d++) {
    const x = X0 + (d / DAYS) * (X1 - X0);
    g.push(`<line x1="${f1(x)}" y1="${LY0 - 6}" x2="${f1(x)}" y2="${YM}" stroke="#E9DFC8" stroke-opacity=".07"/>`);
    if (d < DAYS) { const day = new Date(D0 + d * 864e5 + 8 * 3600e3); t(x + (X1 - X0) / DAYS / 2, LY0 - 12, `${day.getUTCMonth() + 1}/${day.getUTCDate()}`, `font-family="${SANS}" font-size="13" fill="#E9DFC8" fill-opacity=".5" text-anchor="middle"`); }
  }
  t(330, LY0 - 12, '之前', `font-family="${SANS}" font-size="13" fill="#E9DFC8" fill-opacity=".5" text-anchor="middle"`);
  g.push(`<path d="M${X0 - 26},${LY0 - 4}l-6,10M${X0 - 18},${LY0 - 4}l-6,10" stroke="#E9DFC8" stroke-opacity=".4"/>`);
  // 泳道
  for (const l of LANES) {
    g.push(`<line x1="300" y1="${l.y}" x2="${X1}" y2="${l.y}" stroke="#E9DFC8" stroke-opacity=".16"/>`);
    t(60, l.y - 2, esc(pub ? l.gh : REAL[l.k] || l.gh), `font-family="${SERIF}" font-size="25" fill="#F2EDE3"`);
    t(60, l.y + 22, esc(pub ? l.role : `${l.gh.replace('组长 ', '')} · ${l.role}`), `font-family="${SANS}" font-size="13" fill="#E9DFC8" fill-opacity=".65"`);
  }
  // 主线
  g.push(`<line x1="300" y1="${YM}" x2="${X1}" y2="${YM}" stroke="#E6BE3A" stroke-width="3"/>`);
  t(60, YM + 8, '听见校园', `font-family="${SERIF}" font-size="25" fill="#E6BE3A"`);
  for (const [s, name] of MILES) {
    const x = X(s);
    g.push(`<circle cx="${f1(x)}" cy="${YM}" r="4" fill="#000" stroke="#E6BE3A" stroke-width="2"/>`);
    t(x, YM + 28, esc(name), `font-family="${SANS}" font-size="14" fill="#E9DFC8" fill-opacity=".8" text-anchor="middle"`);
  }
  // 线：进主线的，和《刻声》到卡纸原型的那一条
  for (const [k, s, , , to] of EV) {
    if (!to) continue;
    const xa = X(s), ya = lane[k].y, xb = X(to);
    g.push(`<path d="M${f1(xa)},${ya + 7} C${f1(xa)},${f1((ya + YM) / 2 + 30)} ${f1(xb)},${f1((ya + YM) / 2)} ${f1(xb)},${YM - 9}" fill="none" stroke="#E6BE3A" stroke-opacity=".5" stroke-width="1.4" marker-end="url(#ah)"/>`);
  }
  { const xa = X('pre'), ya = lane['naruto7'].y, xb = X('11-24T12:27'), yb = lane['Confused-Tree'].y;
    g.push(`<path d="M${xa + 8},${ya + 4} C${xa + 120},${ya + 40} ${xb - 160},${yb} ${xb - 10},${yb}" fill="none" stroke="#F2EDE3" stroke-opacity=".45" stroke-width="1.2" stroke-dasharray="4 4" marker-end="url(#ah)"/>`);
    t(xa + 150, ya + 52, esc('组长把仓库权限给了他'), `font-family="${SANS}" font-size="12" fill="#E9DFC8" fill-opacity=".6"`); }
  // 点和字
  for (const [k, s, l1, l2, to, pos, proto] of EV) {
    const x = X(s), y = lane[k].y, c = to ? '#E6BE3A' : '#9C968A', pre = s === 'pre';
    const anchor = pre ? 'start' : 'middle', tx = pre ? x - 8 : x;
    if (proto) g.push(`<circle cx="${f1(x)}" cy="${y}" r="11" fill="none" stroke="#F2EDE3" stroke-opacity=".7" stroke-width="1.2"/>`);
    g.push(`<circle cx="${f1(x)}" cy="${y}" r="5.5" fill="${c}" stroke="#000" stroke-width="1.5"/>`);
    const [y1, y2] = pos === 'a' ? [y - 34, y - 16] : [y + 30, y + 48];
    t(tx, y1, esc(l1), `font-family="${SANS}" font-size="15" fill="#F2EDE3" text-anchor="${anchor}"`);
    if (l2) t(tx, y2, esc(l2), `font-family="${SANS}" font-size="13" fill="${to ? '#E6BE3A' : '#E9DFC8'}" fill-opacity="${to ? 1 : 0.65}" text-anchor="${anchor}"`);
  }
  // 图例
  const LX = 1290, LG = 92;
  [['#E6BE3A', '进了主线'], ['#9C968A', '交了，没有直接长进网站']].forEach(([c, s], i) => {
    const x = LX + i * 150;
    g.push(`<circle cx="${x}" cy="${LG - 6}" r="5.5" fill="${c}"/>`);
    t(x + 14, LG - 1, esc(s), `font-family="${SANS}" font-size="14" fill="#E9DFC8" fill-opacity=".8"`);
  });
  g.push(`<circle cx="${LX + 380}" cy="${LG - 6}" r="11" fill="none" stroke="#F2EDE3" stroke-opacity=".7" stroke-width="1.2"/><circle cx="${LX + 380}" cy="${LG - 6}" r="4" fill="#E9DFC8"/>`);
  t(LX + 398, LG - 1, '雏形', `font-family="${SANS}" font-size="14" fill="#E9DFC8" fill-opacity=".8"`);

  // 三个数
  const NY = 950;
  [
    ['6<tspan font-size="20" dx="6">人</tspan>', '每个人都有东西长进了网站：作品、原型、录音、照片或评审'],
    ['2<tspan font-size="20" dx="6">份个人作品</tspan>', '《刻声》和《朝花夕拾》，交完以后又在这里接着长'],
    [`${self.length}<tspan font-size="20" dx="6">段</tspan><tspan dx="14">${meet.echoes.length}</tspan><tspan font-size="20" dx="6">句</tspan>`, '12 月 1 日晚，组员和同学在网站上自己刻的声音、钉的回声'],
  ].forEach(([v, s], i) => {
    const x = 80 + i * 600;
    t(x, NY, v, `font-family="${SERIF}" font-size="46" fill="#E6BE3A"`);
    t(x, NY + 32, esc(s), `font-family="${SANS}" font-size="16" fill="#E9DFC8" fill-opacity=".85"`);
  });
  t(80, 1056, esc('代码主线由组长和 AI 写（150 次提交里组员 24 次）；组员的东西以作品、原型、录音、照片、规范和评审的形式进来，见 03 号 §1.2 · 日期取自提交记录和设计文档 · 北京时间 · 绘制：ClawsGO Science Agent'), `font-family="${SANS}" font-size="12" fill="#E9DFC8" fill-opacity=".45"`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">\n${g.join('\n')}\n</svg>\n`;
}

const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const pg = await browser.newPage();
await pg.setViewport({ width: W, height: H, deviceScaleFactor: 2 });
for (const pub of Object.keys(REAL).length ? [false, true] : [true]) {
  const dir = pub ? path.join(OUT, '公开版') : OUT;
  fs.mkdirSync(dir, { recursive: true });
  const svg = render(pub);
  fs.writeFileSync(path.join(dir, '05-彼此留下的东西.svg'), svg);
  await pg.setContent(`<html><body style="margin:0;background:#000">${svg}</body></html>`, { waitUntil: 'load' });
  await pg.screenshot({ path: path.join(dir, '05-彼此留下的东西.png'), clip: { x: 0, y: 0, width: W, height: H } });
}
await browser.close();
console.log('ok', { self: self.length, selfCT, echoes: meet.echoes.length, real: Object.keys(REAL).length });
