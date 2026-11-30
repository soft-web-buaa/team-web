// 图三「一个晚上的协作」：2026-12-01 00:00–01:45，组长、ClawsGO、自动验收、线上站、展示组的素材五条泳道。
// 时间取自会话记录的时间戳和文件的修改时间（北京时间），横轴是线性的分钟。
// 用法（在 _汇报素材/可视化 下）：node src/fig-lanes.mjs   → 03-一个晚上的协作.svg / .png
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), OUT = path.resolve(HERE, '..');
const REPO = process.env.REPO || path.resolve(HERE, '../../../people/naruto7/tingjian');
const puppeteer = (await import(pathToFileURL(`${REPO}/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js`).href)).default;
const nShots = fs.readdirSync(path.resolve(HERE, '../../样机-20261201')).filter((f) => f.endsWith('.png')).length;

const W = 1920, H = 1080, X0 = 250, X1 = 1880, T1 = 105;   // 00:00 → 01:45
const SERIF = "'STFangsong','华文仿宋','FangSong',serif", SANS = "'DengXian','等线','Microsoft YaHei',sans-serif";
const min = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const X = (s) => X0 + (min(s) / T1) * (X1 - X0);
const f1 = (v) => v.toFixed(1);
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const LANES = [
  { id: 'lead', name: '组长', sub: '定方向、拍板', c: '#E6BE3A', h: 150 },
  { id: 'ai', name: 'ClawsGO', sub: '改代码、整理材料', c: '#F2EDE3', h: 228 },
  { id: 'qa', name: '自动验收', sub: '浏览器走查，后台跑', c: '#5FC29B', h: 112 },
  { id: 'live', name: '线上站', sub: 'CloudBase', c: '#7FA7D6', h: 112 },
  { id: 'kit', name: '展示组的素材', sub: '_汇报素材/', c: '#C9A24A', h: 150 },
];
let y = 168;
for (const l of LANES) { l.y = y; l.base = y + 28; y += l.h; }
const lane = Object.fromEntries(LANES.map((l) => [l.id, l]));

// 事件：kind = dot（一般）、gate（拍板）、alert（出问题）
const EV = [
  ['lead', '00:06', ['「社区短期不动了」', '往下走计划'], 'gate'],
  ['lead', '00:22', ['拍板：先主楼', '再做设备适配'], 'gate'],
  ['lead', '00:30', ['加：素材交给展示组，', '结合手上的工作补细节'], 'dot'],
  ['lead', '00:43', ['加：帮展示组找', '故事的中心'], 'dot'],
  ['lead', '01:00', ['加：技术架构', '能不能做成图'], 'dot'],
  ['lead', '01:13', ['补：演示 13 分钟，', '不用砍功能'], 'dot'],
  ['lead', '01:18', ['拍板：做两张图', '加泳道图；答辩 12-02'], 'gate'],
  ['lead', '01:20', ['答：真录、真发帖', '组里能做到'], 'dot'],

  ['ai', '00:10', ['按计划拍 #15 样机'], 'dot'],
  ['ai', '00:14', ['发现：主楼群地点页', '楼不在画面里'], 'alert'],
  ['ai', '00:18', ['报告：只坏主楼一处，', '问现在修不修'], 'dot'],
  ['ai', '00:25', ['本机复现：楼提起 52，', '镜头还对着楼脚下'], 'dot'],
  ['ai', '00:29', ['改一行：按楼提起', '后的高度取景'], 'dot'],
  ['ai', '00:31', ['加一条检查；', '趁走查在跑，读素材'], 'dot'],
  ['ai', '00:46', ['新检查不过，', '单独复跑通过'], 'alert'],
  ['ai', '00:47', ['提交 ee7b17a，', '推 main、部署'], 'dot'],
  ['ai', '00:49', ['写 07 号文件：', '叙事线索与技术底座'], 'dot'],
  ['ai', '01:04', ['又不过：查明是检查', '脚本的问题，改检查'], 'alert'],
  ['ai', '01:15', ['素材按新数字', '更新 8 个文件'], 'dot'],
  ['ai', '01:18', ['交付；给出图的', '方案和点评'], 'dot'],
  ['ai', '01:33', ['画图一、图二', '和这张图'], 'dot'],

  ['qa', '00:46', ['单独复跑这一条：通过'], 'dot'],

  ['live', '00:47', ['部署 ee7b17a', '（99 个文件）'], 'dot'],
  ['live', '00:48', ['线上重拍', '主楼两张'], 'dot'],

  ['kit', '00:13', [`样机-20261201/`, `${nShots} 张，页面报错 0`], 'dot'],
  ['kit', '00:48', ['主楼两张换成', '修好后的'], 'dot'],
  ['kit', '01:04', ['07-叙事线索与', '技术底座-预处理'], 'dot'],
  ['kit', '01:15', ['00–05、总览、数据', '说明换成 12-01 的数'], 'dot'],
  ['kit', '01:21', ['答辩日期', '改成 12-02'], 'dot'],
  ['kit', '01:38', ['可视化/', '三张图'], 'dot'],
];
// 时段：lane, 起, 止, 字, 样式
const BARS = [
  ['live', '00:10', '00:13', '在线上拍样机（9198f9e）', 'solid'],
  ['qa', '00:31', '00:46', '走查 ①：138 过 · 2 不过', 'warn'],
  ['qa', '00:49', '01:04', '走查 ②：138 过 · 2 不过', 'warn'],
  ['qa', '01:05', '01:15', '走查 ③：139 过 · 1 不过', 'ok'],
  ['ai', '00:31', '00:46', '', 'dash'],
  ['ai', '00:49', '01:04', '', 'dash'],
  ['ai', '01:33', '01:45', '', 'dash'],
];
// 跨泳道的箭头：从（lane, 时刻）到（lane, 时刻）
const ARROWS = [
  ['lead', '00:06', 'ai', '00:10'], ['ai', '00:10', 'live', '00:10'], ['live', '00:13', 'kit', '00:13'],
  ['ai', '00:18', 'lead', '00:22'], ['lead', '00:22', 'ai', '00:25'],
  ['ai', '00:31', 'qa', '00:31'], ['qa', '00:46', 'ai', '00:46'], ['ai', '00:47', 'live', '00:47'], ['live', '00:48', 'kit', '00:48'],
  ['lead', '00:30', 'ai', '00:31'], ['lead', '00:43', 'ai', '00:49'], ['ai', '00:49', 'qa', '00:49'],
  ['qa', '01:04', 'ai', '01:04'], ['ai', '01:04', 'kit', '01:04'], ['qa', '01:15', 'ai', '01:15'], ['ai', '01:15', 'kit', '01:15'],
  ['ai', '01:18', 'lead', '01:18'], ['lead', '01:18', 'ai', '01:21'], ['ai', '01:33', 'kit', '01:38'],
];

const g = [];
g.push(`<defs>
  <radialGradient id="bg" cx="40%" cy="40%" r="90%"><stop offset="0" stop-color="#1F1A14"/><stop offset="1" stop-color="#0A0907"/></radialGradient>
  <marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,1L10,5L0,9Z" fill="#C9A24A"/></marker>
</defs>
<rect width="${W}" height="${H}" fill="url(#bg)"/>`);
const t = (x, yy, s, o) => g.push(`<text x="${f1(x)}" y="${f1(yy)}" ${o}>${s}</text>`);

// 标题
t(60, 80, '一个晚上的协作', `font-family="${SERIF}" font-size="50" fill="#F2EDE3"`);
t(60, 118, '2026-12-01 凌晨：拍样机时发现主楼出画，修好、补检查、上线、重拍，同时给展示组整理素材。时间取自会话记录和文件时间', `font-family="${SANS}" font-size="17" fill="#E9DFC8" fill-opacity=".75"`);

// 时间轴
for (let m = 0; m <= T1; m += 5) {
  const x = X0 + (m / T1) * (X1 - X0), major = m % 15 === 0;
  g.push(`<line x1="${f1(x)}" y1="${LANES[0].y - (major ? 10 : 5)}" x2="${f1(x)}" y2="${y}" stroke="#E9DFC8" stroke-opacity="${major ? 0.1 : 0.04}"/>`);
  if (major) t(x, LANES[0].y - 16, `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, `text-anchor="middle" font-family="${SANS}" font-size="13" fill="#E9DFC8" fill-opacity=".6"`);
}

// 泳道底和名字
LANES.forEach((l, i) => {
  g.push(`<rect x="40" y="${l.y}" width="${W - 80}" height="${l.h - 6}" rx="6" fill="${i % 2 ? '#ffffff' : '#000000'}" fill-opacity="${i % 2 ? 0.025 : 0.18}"/>`);
  g.push(`<rect x="40" y="${l.y}" width="4" height="${l.h - 6}" fill="${l.c}"/>`);
  t(60, l.y + 34, l.name, `font-family="${SERIF}" font-size="24" fill="${l.c}"`);
  t(60, l.y + 58, l.sub, `font-family="${SANS}" font-size="13" fill="#E9DFC8" fill-opacity=".6"`);
  g.push(`<line x1="${X0}" y1="${l.base}" x2="${X1}" y2="${l.base}" stroke="${l.c}" stroke-opacity=".25"/>`);
});

// 一圈：发现 → 上线
{
  const a = X('00:14'), b = X('00:48'), yy = lane.ai.y + 8;
  g.push(`<path d="M${f1(a)},${yy + 8} V${yy} H${f1(b)} V${yy + 8}" fill="none" stroke="#E2603F" stroke-opacity=".8" stroke-width="1.4"/>`);
  t((a + b) / 2, yy - 6, '一个问题走完一圈：发现 → 复现 → 修 → 加检查 → 上线 → 重拍，33 分钟', `text-anchor="middle" font-family="${SANS}" font-size="13" fill="#E2603F"`);
}

// 时段
for (const [lid, a, b, s, kind] of BARS) {
  const l = lane[lid], xa = X(a), xb = X(b);
  if (kind === 'dash') { g.push(`<line x1="${f1(xa)}" y1="${l.base}" x2="${f1(xb)}" y2="${l.base}" stroke="${l.c}" stroke-width="5" stroke-opacity=".45" stroke-dasharray="2 4"/>`); continue; }
  const c = kind === 'warn' ? '#E2A23F' : kind === 'ok' ? '#5FC29B' : l.c;
  g.push(`<rect x="${f1(xa)}" y="${l.base - 7}" width="${f1(xb - xa)}" height="14" rx="7" fill="${c}" fill-opacity=".85"/>`);
  t(xa, l.base + 26, esc(s), `font-family="${SANS}" font-size="13.5" fill="#F2EDE3"`);
}

// 事件卡：同一条泳道里按时间排，放进第一个放得下的行
const rows = {};
const dots = {};
for (const [lid, at, lines, kind] of EV) {
  const l = lane[lid], x = X(at), fs = 13.5, lh = 18;
  const w = Math.max(...lines.map((s) => [...s].reduce((a, ch) => a + (ch.charCodeAt(0) > 255 ? fs : fs * 0.56), 0))) + 16;
  const r = (rows[lid] ??= []);
  let k = r.findIndex((right) => right < x - 4);
  if (k < 0) { k = r.length; r.push(0); }
  r[k] = x + w;
  const top = l.base + (lid === 'qa' ? 44 : 16) + k * (lines.length * lh + 12);
  const c = kind === 'alert' ? '#E2603F' : l.c;
  g.push(`<line x1="${f1(x)}" y1="${l.base}" x2="${f1(x)}" y2="${f1(top + 4)}" stroke="${c}" stroke-opacity=".5"/>`);
  g.push(`<rect x="${f1(x)}" y="${f1(top)}" width="2.5" height="${lines.length * lh - 2}" fill="${c}"/>`);
  lines.forEach((s, i) => t(x + 9, top + 13 + i * lh, esc(s), `font-family="${SANS}" font-size="${fs}" fill="${i ? '#E9DFC8' : '#F2EDE3'}" fill-opacity="${i ? 0.8 : 1}"`));
  dots[`${lid}@${at}`] = [x, l.base, kind, c];
}
for (const [x, yy, kind, c] of Object.values(dots)) {
  if (kind === 'gate') g.push(`<path d="M${f1(x)},${yy - 8}L${f1(x + 8)},${yy}L${f1(x)},${yy + 8}L${f1(x - 8)},${yy}Z" fill="${c}" stroke="#0A0907" stroke-width="1.5"/>`);
  else g.push(`<circle cx="${f1(x)}" cy="${yy}" r="${kind === 'alert' ? 6 : 4.5}" fill="${c}" stroke="#0A0907" stroke-width="1.5"/>`);
}
// 箭头
for (const [la, a, lb, b] of ARROWS) {
  const xa = X(a), ya = lane[la].base, xb = X(b), yb = lane[lb].base, dn = yb > ya ? 1 : -1;
  g.push(`<path d="M${f1(xa)},${f1(ya + dn * 8)} C${f1(xa)},${f1((ya + yb) / 2)} ${f1(xb)},${f1((ya + yb) / 2)} ${f1(xb)},${f1(yb - dn * 10)}" fill="none" stroke="#C9A24A" stroke-opacity=".55" stroke-width="1.2" marker-end="url(#ah)"/>`);
}

// 图例
const LX = 1270, LY = 62;
const leg = [['gate', '#E6BE3A', '拍板'], ['dot', '#F2EDE3', '一步'], ['alert', '#E2603F', '出问题'], ['dash', '#F2EDE3', '同时在做的事']];
leg.forEach(([k, c, s], i) => {
  const x = LX + i * 150;
  if (k === 'gate') g.push(`<path d="M${x},${LY - 8}L${x + 8},${LY}L${x},${LY + 8}L${x - 8},${LY}Z" fill="${c}"/>`);
  else if (k === 'dash') g.push(`<line x1="${x - 10}" y1="${LY}" x2="${x + 12}" y2="${LY}" stroke="${c}" stroke-width="5" stroke-opacity=".45" stroke-dasharray="2 4"/>`);
  else g.push(`<circle cx="${x}" cy="${LY}" r="${k === 'alert' ? 6 : 4.5}" fill="${c}"/>`);
  t(x + 18, LY + 5, s, `font-family="${SANS}" font-size="14" fill="#E9DFC8" fill-opacity=".8"`);
});
g.push(`<path d="M${LX - 10},${LY + 30} H${LX + 14}" stroke="#C9A24A" stroke-opacity=".7" stroke-width="1.2" marker-end="url(#ah)"/>`);
t(LX + 18, LY + 35, '交接：一条泳道把事交给另一条', `font-family="${SANS}" font-size="14" fill="#E9DFC8" fill-opacity=".8"`);

// 结论
const SY = y + 34;
const SUM = [
  ['33', '分钟', '从发现主楼出画（00:14）到修好上线（00:47）'],
  ['≈40', '分钟', '三轮走查在后台跑；同一段时间里整理了展示组的素材'],
  ['8', '条', '组长的消息：3 次拍板、4 次中途加要求、1 次答复，都在当轮接住'],
  ['2', '次', '新检查误报：原因在检查脚本，于是改检查，不改代码'],
];
SUM.forEach(([v, u, s], i) => {
  const x = 60 + i * 460;
  t(x, SY + 40, `${v}<tspan font-size="18" dx="6" fill="#E9DFC8">${u}</tspan>`, `font-family="${SERIF}" font-size="44" fill="#E6BE3A"`);
  t(x, SY + 70, esc(s), `font-family="${SANS}" font-size="15" fill="#E9DFC8" fill-opacity=".85"`);
});
t(60, 1058, '这一晚只有组长和 AI；组员的录音、照片、原型和评审见 03 号文件 §1.2 · 时间为北京时间 · 绘制：ClawsGO Science Agent', `font-family="${SANS}" font-size="12" fill="#E9DFC8" fill-opacity=".45"`);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">\n${g.join('\n')}\n</svg>\n`;
fs.writeFileSync(path.join(OUT, '03-一个晚上的协作.svg'), svg);
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const pg = await browser.newPage();
await pg.setViewport({ width: W, height: H, deviceScaleFactor: 2 });
await pg.setContent(`<html><body style="margin:0;background:#000">${svg}</body></html>`, { waitUntil: 'load' });
await pg.screenshot({ path: path.join(OUT, '03-一个晚上的协作.png'), clip: { x: 0, y: 0, width: W, height: H } });
await browser.close();
console.log('ok', { nShots, lanesBottom: y, rows: Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, v.length])) });
