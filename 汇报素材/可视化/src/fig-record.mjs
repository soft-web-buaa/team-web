// 图一「开发唱片」：origin/main 的每一次提交刻成唱片上的一道刻痕。一圈一天，方位是钟点（正上方零点，顺时针）。
// 外圈色环直接调用网站的 tokensAt(h)，和网站上盘的纸签是同一套天色。
// 用法（在 _汇报素材/可视化 下）：node src/fig-record.mjs   → 01-开发唱片.svg / .png
// 数据：数据/commits-all-20261201.json（src/export-commits.mjs 导出，git log --all，150 条，截至 428508c；和 02 号文件同一口径）
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), OUT = path.resolve(HERE, '..');
const REPO = process.env.REPO || path.resolve(HERE, '../../../people/naruto7/tingjian');
const { tokensAt } = await import(pathToFileURL(`${REPO}/src/lib/clock.js`).href);
const puppeteer = (await import(pathToFileURL(`${REPO}/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js`).href)).default;

const commits = JSON.parse(fs.readFileSync(path.join(OUT, '数据/commits-all-20261201.json'), 'utf8'));
const H8 = 8 * 3600e3, DAY = 86400e3, T0 = Date.UTC(2026, 10, 20) - H8;   // 11-20 00:00（北京时间）
const TYPES = [
  ['feat', '新功能', '#E6BE3A'], ['fix', '修复', '#E2603F'], ['docs', '文档', '#7FA7D6'], ['chore', '杂项', '#9A9486'],
  ['test', '测试', '#5FC29B'], ['style', '样式与重构', '#C79BDA'], ['other', '其他', '#9A9486'],
];
const typeOf = (c) => {
  if (c.merge) return 'merge';
  const m = (c.s.match(/^(\w+)(\(.*?\))?:/) || [])[1];
  return m === 'refactor' ? 'style' : TYPES.some((t) => t[0] === m) ? m : 'other';
};
const MAXL = Math.max(...commits.map((c) => c.add + c.del));
for (const c of commits) {
  c.t = Date.parse(c.at); c.d = (c.t - T0) / DAY; c.type = typeOf(c);
  const loc = new Date(c.t + H8); c.hour = loc.getUTCHours() + loc.getUTCMinutes() / 60;
  c.label = `${String(loc.getUTCMonth() + 1).padStart(2, '0')}-${String(loc.getUTCDate()).padStart(2, '0')} ${String(loc.getUTCHours()).padStart(2, '0')}:${String(loc.getUTCMinutes()).padStart(2, '0')}`;
}
const last = commits.reduce((a, c) => (c.t > a.t ? c : a));
const DAYS = Math.ceil(last.d);   // 12 圈

// —— 几何 ——
const W = 1920, H = 1080, cx = 560, cy = 540, R0 = 150, R1 = 452, PITCH = (R1 - R0) / DAYS;
const pol = (r, frac) => { const a = frac * 2 * Math.PI; return [cx + r * Math.sin(a), cy - r * Math.cos(a)]; };
const rad = (d) => R0 + d * PITCH;
const f1 = (v) => v.toFixed(1);
const hourColor = (h) => { const t = tokensAt(h); return `rgb(${t.bg0.map((v, i) => Math.round(v * 0.72 + t.bg1[i] * 0.28)).join(',')})`; };
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const SERIF = "'STFangsong','华文仿宋','FangSong',serif", SANS = "'DengXian','等线','Microsoft YaHei',sans-serif";

const g = [];
g.push(`<defs>
  <radialGradient id="bg" cx="30%" cy="50%" r="80%"><stop offset="0" stop-color="#1D1914"/><stop offset="1" stop-color="#0A0907"/></radialGradient>
  <radialGradient id="disc" cx="45%" cy="40%" r="65%"><stop offset="0" stop-color="#1B1A1F"/><stop offset=".7" stop-color="#0D0C10"/><stop offset="1" stop-color="#060509"/></radialGradient>
  <linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".48" stop-color="#fff" stop-opacity=".07"/><stop offset=".52" stop-color="#fff" stop-opacity=".07"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
</defs>
<rect width="${W}" height="${H}" fill="url(#bg)"/>`);

// 外圈色环：网站自己的二十四个钟点的天色；地支每两小时一个
const RING0 = R1 + 30, RING1 = R1 + 52;
for (let h = 0; h < 24; h += 0.25) {
  const a0 = h / 24, a1 = (h + 0.25) / 24 + 0.0004;
  const [x0, y0] = pol(RING0, a0), [x1, y1] = pol(RING1, a0), [x2, y2] = pol(RING1, a1), [x3, y3] = pol(RING0, a1);
  g.push(`<path d="M${f1(x0)},${f1(y0)}L${f1(x1)},${f1(y1)}A${RING1},${RING1} 0 0 1 ${f1(x2)},${f1(y2)}L${f1(x3)},${f1(y3)}A${RING0},${RING0} 0 0 0 ${f1(x0)},${f1(y0)}Z" fill="${hourColor(h + 0.125)}"/>`);
}
g.push(`<circle cx="${cx}" cy="${cy}" r="${RING1 + 0.5}" fill="none" stroke="#C9A24A" stroke-opacity=".55" stroke-width="1"/>`);
const ZHI = '子丑寅卯辰巳午未申酉戌亥';
for (let i = 0; i < 12; i++) {
  const [x, y] = pol(RING1 + 22, (i * 2) / 24);
  g.push(`<text x="${f1(x)}" y="${f1(y + 7)}" text-anchor="middle" font-family="${SERIF}" font-size="20" fill="#E9DFC8">${ZHI[i]}</text>`);
}
for (const h of [0, 6, 12, 18]) {
  const [x, y] = pol(RING0 - 1, h / 24), [x2, y2] = pol(RING1 + 1, h / 24);
  g.push(`<line x1="${f1(x)}" y1="${f1(y)}" x2="${f1(x2)}" y2="${f1(y2)}" stroke="#F2EDE3" stroke-opacity=".8" stroke-width="1.5"/>`);
}

// 盘：黑胶、细纹、一道高光
g.push(`<circle cx="${cx}" cy="${cy}" r="${R1 + 24}" fill="url(#disc)"/>`);
for (let r = R0 + 4; r < R1 + 22; r += 2.6) g.push(`<circle cx="${cx}" cy="${cy}" r="${f1(r)}" fill="none" stroke="#fff" stroke-opacity="${r % 13 < 2.6 ? 0.05 : 0.025}" stroke-width=".6"/>`);
g.push(`<circle cx="${cx}" cy="${cy}" r="${R1 + 24}" fill="url(#sheen)"/>`);

// 刻纹：一条螺旋，从 11-20 零点走到最后一次提交
let sp = '';
for (let d = 0; d <= last.d; d += 1 / 288) { const [x, y] = pol(rad(d), d % 1); sp += `${sp ? 'L' : 'M'}${f1(x)},${f1(y)}`; }
g.push(`<path d="${sp}" fill="none" stroke="#C9A24A" stroke-opacity=".38" stroke-width="1"/>`);

// 日期：沿 07:00 那条半径（那几个钟点一次提交都没有），隔一天写一个
for (let d = 0; d < DAYS - 1; d += 2) {
  const [x, y] = pol(rad(d + 7 / 24), 7 / 24);
  const day = new Date(T0 + H8 + d * DAY);
  g.push(`<text x="${f1(x)}" y="${f1(y + 4)}" text-anchor="middle" font-family="${SANS}" font-size="12" fill="#E9DFC8" fill-opacity=".6">${day.getUTCMonth() + 1}-${day.getUTCDate()}</text>`);
}

// 刻痕
const color = Object.fromEntries(TYPES.map((t) => [t[0], t[2]]));
for (const c of commits) {
  const r = rad(c.d), fr = c.d % 1;
  if (c.type === 'merge') { const [x, y] = pol(r, fr); g.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="3.2" fill="none" stroke="#F2EDE3" stroke-opacity=".85" stroke-width="1.1"/>`); continue; }
  const len = 4 + 18 * Math.log(1 + c.add + c.del) / Math.log(1 + MAXL);
  const [x0, y0] = pol(r - len / 2, fr), [x1, y1] = pol(r + len / 2, fr);
  g.push(`<line x1="${f1(x0)}" y1="${f1(y0)}" x2="${f1(x1)}" y2="${f1(y1)}" stroke="${color[c.type]}" stroke-width="2.4" stroke-linecap="round"/>`);
  if (c.an !== 'naruto7') g.push(`<circle cx="${f1(x1)}" cy="${f1(y1)}" r="2.6" fill="#FFFFFF"/>`);
}

// 盘心纸签
g.push(`<circle cx="${cx}" cy="${cy}" r="${R0 - 14}" fill="#EFE8DA"/><circle cx="${cx}" cy="${cy}" r="${R0 - 22}" fill="none" stroke="#C9A24A" stroke-width="1.2"/>
<circle cx="${cx}" cy="${cy}" r="5" fill="#0D0C10"/>
<text x="${cx}" y="${cy - 66}" text-anchor="middle" font-family="${SANS}" font-size="13" letter-spacing="4" fill="#5B5446">听见校园 · 开发唱片</text>
<text x="${cx}" y="${cy - 16}" text-anchor="middle" font-family="${SERIF}" font-size="46" fill="#1A1712">${commits.length}</text>
<text x="${cx}" y="${cy + 32}" text-anchor="middle" font-family="${SANS}" font-size="14" fill="#3C372E">次提交 · ${DAYS} 圈</text>
<text x="${cx}" y="${cy + 60}" text-anchor="middle" font-family="${SANS}" font-size="12" fill="#6B6455">2026-11-20 → 12-01</text>`);

// 节点：盘上一枚编号，右边一行字
const MS = [
  ['214239f', '创意长名单 v2：49 个点子、12 张卡'],
  ['FIRST1122', '11-22 组会定题，六人各自提交第一批'],
  ['8c86fbb', '原样导入组长的前作「刻声」源码'],
  ['cc25bf1', '浏览器走查入库，一条命令跑完验收'],
  ['1f2041f', '推倒重来后的重做版：屏风、四板块、钟点配色'],
  ['9e43d05', '15 段组员真实录音入馆'],
  ['0f28e45', '主楼门廊立体化'],
  ['ce82c8b', '唱机就是钟：盘沿地支钟、整点换盘'],
  ['f245565', '学号盖章上线（QQ 邮箱验证码，PR #39）'],
  ['37ca288', '进站屏风换成黑漆螺钿屏'],
  ['cb599b0', '克拉尼沙画：圆板振型和沙的模拟'],
  ['5aa59a4', '手机版式第二版：唱机为主、抽屉可拖'],
  ['ee7b17a', '直接打开地点页时主楼不再出画'],
];
const first1122 = commits.filter((c) => c.label.startsWith('11-22') && c.an !== 'naruto7').sort((a, b) => a.t - b.t)[0];
const ms = MS.map(([h, txt], i) => ({ i: i + 1, txt, c: h === 'FIRST1122' ? first1122 : commits.find((c) => c.h === h) }));
for (const m of ms) if (!m.c) throw new Error(`找不到提交 ${m.txt}`);
const CIRC = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬';
for (const m of ms) {
  const [x, y] = pol(rad(m.c.d) - 13, m.c.d % 1);
  g.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="10" fill="#F2EDE3" stroke="#0D0C10" stroke-width="1.5"/><text x="${f1(x)}" y="${f1(y + 4.2)}" text-anchor="middle" font-family="${SANS}" font-size="12" font-weight="700" fill="#14110E">${m.i}</text>`);
}

// —— 右栏 ——
const X = 1150;
const tally = {}; for (const c of commits) tally[c.type] = (tally[c.type] || 0) + 1;
const byDay = {}; for (const c of commits) { const k = c.label.slice(0, 5); byDay[k] = (byDay[k] || 0) + 1; }
const busiest = Object.entries(byDay).sort((a, b) => b[1] - a[1])[0];
const night = commits.filter((c) => c.hour >= 21 || c.hour < 3).length, dawn = commits.filter((c) => c.hour >= 5 && c.hour < 9).length;
const mates = commits.filter((c) => c.an !== 'naruto7').length, authors = new Set(commits.map((c) => c.an)).size;
const t = (x, y, s, o = '') => g.push(`<text x="${x}" y="${y}" ${o}>${s}</text>`);
t(X, 92, '听见校园 · 开发过程', `font-family="${SANS}" font-size="15" letter-spacing="6" fill="#C9A24A"`);
t(X, 168, '这张唱片，刻的是我们自己', `font-family="${SERIF}" font-size="54" fill="#F2EDE3"`);
t(X, 214, `${commits.length} 次提交刻成 ${DAYS} 圈：盘心是 11-20，最外一圈是 12-01`, `font-family="${SANS}" font-size="20" fill="#E9DFC8" fill-opacity=".85"`);
const guide = [
  '一圈是一天。正上方是零点，顺时针走一圈是二十四小时；',
  '外圈的色环就是网站自己的天色，和盘的纸签是同一个函数算出来的。',
  '刻痕的颜色是提交类型，长短是这一次改了多少行（对数）。',
  '白点是组员署名的提交，空心圈是合并进主干的 PR。',
];
guide.forEach((s, i) => t(X, 266 + i * 28, s, `font-family="${SANS}" font-size="16" fill="#E9DFC8" fill-opacity=".72"`));
// 图例
const LEG = [...TYPES.filter((x) => tally[x[0]]).map(([k, n, c]) => ({ n, c, k, v: tally[k] })), { n: '合并 PR', c: null, k: 'merge', v: tally.merge || 0 }];
LEG.forEach((l, i) => {
  const x = X + (i % 4) * 172, y = 410 + Math.floor(i / 4) * 34;
  g.push(l.c ? `<line x1="${x}" y1="${y - 6}" x2="${x + 18}" y2="${y - 6}" stroke="${l.c}" stroke-width="3" stroke-linecap="round"/>` : `<circle cx="${x + 9}" cy="${y - 6}" r="4" fill="none" stroke="#F2EDE3" stroke-width="1.3"/>`);
  t(x + 28, y, `${l.n} <tspan fill="#F2EDE3" font-weight="700">${l.v}</tspan>`, `font-family="${SANS}" font-size="16" fill="#E9DFC8" fill-opacity=".85"`);
});
// 三个数
const FACTS = [
  [`${night}`, `次在晚上九点到凌晨三点（${Math.round((night / commits.length) * 100)}%）`],
  [`${dawn}`, '次在早上五点到九点：这几个钟点一次都没有'],
  [`${busiest[1]}`, `次在最忙的一天（${busiest[0]}，推倒重来那天）`],
];
FACTS.forEach(([v, s], i) => {
  const y = 520 + i * 52;
  t(X, y, v, `font-family="${SERIF}" font-size="40" fill="#E6BE3A"`);
  t(X + 76, y - 4, s, `font-family="${SANS}" font-size="17" fill="#E9DFC8" fill-opacity=".85"`);
});
// 节点表：两列
ms.forEach((m, i) => {
  const col = i < 7 ? 0 : 1, row = col ? i - 7 : i, x = X + col * 360, y = 700 + row * 40;
  g.push(`<circle cx="${x + 10}" cy="${y - 6}" r="10" fill="#F2EDE3"/><text x="${x + 10}" y="${y - 1.8}" text-anchor="middle" font-family="${SANS}" font-size="12" font-weight="700" fill="#14110E">${m.i}</text>`);
  t(x + 28, y - 9, m.c.label, `font-family="${SANS}" font-size="12" fill="#C9A24A"`);
  t(x + 28, y + 8, esc(m.txt), `font-family="${SANS}" font-size="14" fill="#E9DFC8"`);
});
t(X, 1040, `数据：git log --all（全部引用），截至 ${last.label}（${last.h}）；${authors} 位作者，组员署名 ${mates} 次 · 绘制：ClawsGO Science Agent`, `font-family="${SANS}" font-size="12" fill="#E9DFC8" fill-opacity=".45"`);
void CIRC;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">\n${g.join('\n')}\n</svg>\n`;
fs.writeFileSync(path.join(OUT, '01-开发唱片.svg'), svg);
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const p = await browser.newPage();
await p.setViewport({ width: W, height: H, deviceScaleFactor: 2 });
await p.setContent(`<html><body style="margin:0;background:#000">${svg}</body></html>`, { waitUntil: 'load' });
await p.screenshot({ path: path.join(OUT, '01-开发唱片.png'), clip: { x: 0, y: 0, width: W, height: H } });
await p.setViewport({ width: W, height: H, deviceScaleFactor: 0.5 });
await p.screenshot({ path: path.join(OUT, 'src/预览-01.png'), clip: { x: 0, y: 0, width: W, height: H } });
await browser.close();
console.log('ok', { n: commits.length, days: DAYS, night, dawn, busiest, mates, authors, tally, last: last.label });
