// 图四「同一秒相遇」：那一晚的 11 段录音，和 12-01 晚钉在其中三段某一秒上的回声；第四段是 12-01 刚刻好、5 分钟后就有人回声的台球厅。
// 数据：线上 /api/discs、/api/feed（12-02 01:51 拉取，去掉人名后存成 数据/meet-20261202.json）；波形是这几段录音本身的响度。
// 人名从 03 号 §1.3 现读；读不到（公开仓库里）就写 GitHub 名或角色。一次出两份：本目录是完整版，公开版/ 下是 GitHub 名版。
// 用法（在 _汇报素材/可视化 下）：node src/fig-meet.mjs
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), OUT = path.resolve(HERE, '..');
const REPO = process.env.REPO || path.resolve(HERE, '../../../people/naruto7/tingjian');
const puppeteer = (await import(pathToFileURL(`${REPO}/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js`).href)).default;
const API = 'https://sure-fish-d0gpj5x9pb635dbb5.service.tcloudbase.com/api';

const W = 1920, H = 1080;
const SERIF = "'STFangsong','华文仿宋','FangSong',serif", SANS = "'DengXian','等线','Microsoft YaHei',sans-serif";
const f1 = (v) => v.toFixed(1);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

// —— 谁：GitHub 名 → 公开叫法；完整版再从 03 号 §1.3 换成真名 ——
const LABEL = [['naruto7', '组长'], ['Sh1yuhang2008', 'Sh1yuhang2008'], ['huangtlstar', 'huangtailinstar'], ['ltn5801', 'ltn5801'], ['Confused-Tree', '组员（代码组）'], ['FANTH0M6', '组员（展示组）']];
const REAL = (() => {
  const f = path.resolve(OUT, '../03-团队协作与沟通.md');
  if (!fs.existsSync(f)) return {};
  const L = fs.readFileSync(f, 'utf8').split('\n');
  const a = L.findIndex((l) => l.startsWith('### 1.3')); if (a < 0) return {};
  let b = a + 1; while (b < L.length && !L[b].startsWith('#')) b++;
  const m = {};
  for (const l of L.slice(a + 1, b)) {
    if (!l.startsWith('|')) continue;
    const [n, gh = ''] = l.split('|').slice(1, 3).map((s) => s.trim().replace(/\*/g, ''));
    const hit = LABEL.find(([k]) => gh.includes(k));
    if (hit && /^[\u4e00-\u9fa5]{2,4}$/.test(n)) m[hit[0]] = n;
  }
  const u = (L.slice(a + 1, b).join('\n').match(/材料里统一写「([\u4e00-\u9fa5]{2,4})」/) || [])[1];
  if (u) m['Confused-Tree'] = u;
  return m;
})();
const who = (h, pub) => (pub ? null : REAL[h]) || (LABEL.find(([k]) => k === h) || [h, h])[1];

// —— 数据：先读去掉人名的那份；没有就从拉下来的原始数据生成 ——
const DATA = path.join(OUT, '数据/meet-20261202.json'), RAW = path.join(HERE, '_raw-20261202');
if (!fs.existsSync(DATA)) {
  const discs = JSON.parse(fs.readFileSync(path.join(RAW, 'discs-20261202.json'), 'utf8')).discs;
  const echoes = JSON.parse(fs.readFileSync(path.join(RAW, 'feed-20261202.json'), 'utf8')).echoes;
  const byName = Object.fromEntries(Object.entries(REAL).map(([h, n]) => [n, h]));
  fs.writeFileSync(DATA, JSON.stringify({
    pulledAt: '2026-12-02T01:51+08:00', source: `${API}/discs、${API}/feed`,
    discs: discs.map((d) => ({ id: d.id, place: d.placeId, at: d.at, seconds: d.seconds, tier: d.tier, note: d.note,
      collector: d.src ? (d.src.by === 'ltn' ? 'ltn5801' : d.src.by) : null, spot: d.src ? d.src.spot : null,
      member: d.author ? byName[d.author.name] || null : null, echoes: d.echoes })),
    echoes: echoes.map((e) => ({ discId: e.discId, t: e.t, text: e.text, at: e.at })),
  }, null, 1));
}
const D = JSON.parse(fs.readFileSync(DATA, 'utf8'));
const bj = (iso) => new Date(new Date(iso).getTime() + 8 * 3600e3);
const hm = (iso) => { const d = bj(iso); return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };
const md = (iso) => { const d = bj(iso); return `${d.getUTCMonth() + 1} 月 ${d.getUTCDate()} 日`; };
const disc = Object.fromEntries(D.discs.map((d) => [d.id, d]));
const night = D.discs.filter((d) => d.collector === 'Sh1yuhang2008' && d.at >= '2026-11-26T10:40' && d.at <= '2026-11-26T11:30').sort((a, b) => (a.at < b.at ? -1 : 1));
const echoes = [...D.echoes].sort((a, b) => (a.at < b.at ? -1 : 1));
const nReal = D.discs.filter((d) => d.tier === 'real').length, nCol = D.discs.filter((d) => d.collector).length;

// —— 波形：WAV 读响度包络 ——
async function wav(id) {
  const f = path.join(RAW, `${id}.wav`);
  if (!fs.existsSync(f)) {
    fs.mkdirSync(RAW, { recursive: true });
    const r = await fetch(`${API}/discs/${id}/audio`);
    fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  }
  return fs.readFileSync(f);
}
function envelope(buf, bins) {
  let p = 12, fmt, data;
  while (p < buf.length - 8) {
    const id = buf.toString('ascii', p, p + 4), n = buf.readUInt32LE(p + 4);
    if (id === 'fmt ') fmt = { ch: buf.readUInt16LE(p + 10), sr: buf.readUInt32LE(p + 12) };
    if (id === 'data') { data = [p + 8, Math.min(n, buf.length - p - 8)]; break; }
    p += 8 + n + (n & 1);
  }
  const [o, n] = data, N = Math.floor(n / 2 / fmt.ch), e = new Float32Array(bins);
  for (let i = 0; i < bins; i++) {
    const s0 = Math.floor((i * N) / bins), s1 = Math.max(s0 + 1, Math.floor(((i + 1) * N) / bins));
    let sum = 0; for (let s = s0; s < s1; s++) { const v = buf.readInt16LE(o + s * 2 * fmt.ch) / 32768; sum += v * v; }
    e[i] = Math.sqrt(sum / (s1 - s0));
  }
  return { e, sec: N / fmt.sr };
}
const PX = 114, WX0 = 430;   // 一秒 114 像素
const waves = {};
for (const ec of echoes) { const d = disc[ec.discId]; const w = envelope(await wav(d.id), Math.round((d.seconds * PX) / 2)); waves[d.id] = w; }

function render(pub) {
  const g = [];
  const t = (x, y, s, a) => g.push(`<text x="${f1(x)}" y="${f1(y)}" ${a}>${s}</text>`);
  g.push(`<rect width="${W}" height="${H}" fill="#000"/>`);
  t(80, 100, '同一秒相遇', `font-family="${SERIF}" font-size="60" fill="#F2EDE3"`);
  t(80, 146, esc('录的人和听的人不认识，也不同时在场。听的人说的一句话，钉在录的人那十秒里的某一秒上。'), `font-family="${SANS}" font-size="21" fill="#E9DFC8" fill-opacity=".85"`);

  // —— 上：那一晚的时间线 18:40–19:30 ——
  const AY = 262, TX0 = 400, TX1 = 1840, M0 = 18 * 60 + 40, M1 = 19 * 60 + 30;
  const TX = (iso) => { const d = bj(iso); return TX0 + ((d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60 - M0) / (M1 - M0)) * (TX1 - TX0); };
  t(80, AY + 6, '11 月 26 日晚', `font-family="${SERIF}" font-size="26" fill="#F2EDE3"`);
  t(80, AY + 34, esc(`那一晚：${who('Sh1yuhang2008', pub)}一个人走完，${night.length} 段`), `font-family="${SANS}" font-size="15" fill="#E9DFC8" fill-opacity=".75"`);
  g.push(`<line x1="${TX0}" y1="${AY}" x2="${TX1}" y2="${AY}" stroke="#E9DFC8" stroke-opacity=".35" stroke-width="1.2"/>`);
  for (let m = M0; m <= M1; m += 10) {
    const x = TX0 + ((m - M0) / (M1 - M0)) * (TX1 - TX0);
    g.push(`<line x1="${f1(x)}" y1="${AY - 4}" x2="${f1(x)}" y2="${AY + 4}" stroke="#E9DFC8" stroke-opacity=".35"/>`);
    t(x, AY + 26, `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`, `font-family="${SANS}" font-size="13" fill="#E9DFC8" fill-opacity=".5" text-anchor="middle"`);
  }
  const numOf = Object.fromEntries(echoes.map((e, i) => [e.discId, i + 1]));
  const tierEnd = [];
  for (const d of night) {
    const x = TX(d.at), n = numOf[d.id], s = d.spot + (n ? ` ${'①②③④'[n - 1]}` : ''), w = s.length * 15 + 6;
    let k = 0; while (tierEnd[k] !== undefined && tierEnd[k] > x - w / 2 - 6) k++;
    tierEnd[k] = x + w / 2;
    const ly = AY - 20 - k * 24;
    g.push(`<line x1="${f1(x)}" y1="${AY}" x2="${f1(x)}" y2="${ly + 5}" stroke="${n ? '#E6BE3A' : '#E9DFC8'}" stroke-opacity="${n ? '.8' : '.3'}"/>`);
    g.push(`<circle cx="${f1(x)}" cy="${AY}" r="${n ? 6.5 : 4}" fill="${n ? '#E6BE3A' : '#F2EDE3'}" stroke="#000" stroke-width="1.5"/>`);
    t(x, ly, esc(s), `font-family="${SANS}" font-size="15" fill="${n ? '#E6BE3A' : '#E9DFC8'}" fill-opacity="${n ? 1 : 0.8}" text-anchor="middle"`);
  }

  // —— 中：四段录音的波形，回声钉在那一秒 ——
  const SY0 = 352, SH = 138;
  for (let s = 0; s <= 10; s++) {
    const x = WX0 + s * PX;
    g.push(`<line x1="${x}" y1="${SY0 + 8}" x2="${x}" y2="${SY0 + SH * 4 - 4}" stroke="#E9DFC8" stroke-opacity="${s % 5 ? 0.06 : 0.12}"/>`);
    t(x, SY0 + SH * 4 + 14, s === 0 ? '0 秒' : String(s), `font-family="${SANS}" font-size="12" fill="#E9DFC8" fill-opacity=".45" text-anchor="middle"`);
  }
  echoes.forEach((ec, i) => {
    const d = disc[ec.discId], y = SY0 + i * SH, cy = y + 94, hh = 30, { e } = waves[d.id];
    const mine = d.collector ? `${who(d.collector, pub)}录` : `${who(d.member, pub)}在网站上刻`;
    const spot = d.spot || d.note;
    t(80, y + 62, `<tspan fill="#E6BE3A">${'①②③④'[i]}</tspan> ${esc(spot)}`, `font-family="${SERIF}" font-size="28" fill="#F2EDE3"`);
    t(80, y + 90, esc(`${md(d.at)} ${hm(d.at)} · ${mine}`), `font-family="${SANS}" font-size="15" fill="#E9DFC8" fill-opacity=".75"`);
    const max = Math.max(...e), px = WX0 + ec.t * PX;
    for (let k = 0; k < e.length; k++) {
      const x = WX0 + k * 2 + 1, h = Math.max(0.8, Math.pow(e[k] / max, 0.75) * hh);
      g.push(`<line x1="${x}" y1="${f1(cy - h)}" x2="${x}" y2="${f1(cy + h)}" stroke="#F2EDE3" stroke-opacity="${x < px ? 0.7 : 0.28}" stroke-width="1.3"/>`);
    }
    g.push(`<line x1="${f1(px)}" y1="${y + 50}" x2="${f1(px)}" y2="${cy + hh + 6}" stroke="#E6BE3A" stroke-width="2"/>`);
    g.push(`<path d="M${f1(px)},${y + 42}l6,7l-6,7l-6,-7z" fill="#E6BE3A"/>`);
    t(px + 14, y + 20, esc(`第 ${ec.t} 秒 · ${md(ec.at)} ${hm(ec.at)} 有人钉了一句`), `font-family="${SANS}" font-size="13" fill="#E6BE3A" fill-opacity=".9"`);
    t(px + 14, y + 47, esc(`「${ec.text}」`), `font-family="${SERIF}" font-size="23" fill="#F2EDE3"`);
    const gap = (new Date(ec.at) - new Date(d.at)) / 60e3, dd = Math.floor(gap / 1440), hr = Math.floor((gap % 1440) / 60);
    t(1640, y + 70, '隔了', `font-family="${SANS}" font-size="14" fill="#E9DFC8" fill-opacity=".7"`);
    t(1640, y + 110, dd ? `${dd}<tspan font-size="20" dx="6">天</tspan><tspan dx="10">${hr}</tspan><tspan font-size="20" dx="6">小时</tspan>` : `${Math.round(gap)}<tspan font-size="20" dx="6">分钟</tspan>`, `font-family="${SERIF}" font-size="40" fill="#E6BE3A"`);
  });

  // —— 下：三个数 ——
  const NY = 968, nEchoed = night.filter((d) => numOf[d.id]).length, fast = echoes.find((ec) => !disc[ec.discId].collector);
  const fastMin = Math.round((new Date(fast.at) - new Date(disc[fast.discId].at)) / 60e3);
  [
    [`${nEchoed}<tspan font-size="22" dx="4">/ ${night.length}</tspan>`, `那一晚的 ${night.length} 段里，${nEchoed} 段有人停下来回了话`],
    [`${fastMin}<tspan font-size="20" dx="6">分钟</tspan>`, `最快的一次：${disc[fast.discId].note}刚刻好，${fastMin} 分钟后就有了回声`],
    [`${nReal}<tspan font-size="20" dx="6">段</tspan>`, `线上的真实录音：组员采集 ${nCol} 段，网站上自己刻或传的 ${nReal - nCol} 段`],
  ].forEach(([v, s], i) => {
    const x = 80 + i * 600;
    t(x, NY, v, `font-family="${SERIF}" font-size="46" fill="#E6BE3A"`);
    t(x, NY + 32, esc(s), `font-family="${SANS}" font-size="16" fill="#E9DFC8" fill-opacity=".85"`);
  });
  t(80, 1056, esc('数据：线上 /api/discs、/api/feed，2026-12-02 01:51 拉取 · 回声都没有落款 · 波形是录音本身的响度，针左边是钉回声之前放过的部分 · 北京时间 · 绘制：ClawsGO Science Agent'), `font-family="${SANS}" font-size="12" fill="#E9DFC8" fill-opacity=".45"`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">\n${g.join('\n')}\n</svg>\n`;
}

const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const pg = await browser.newPage();
await pg.setViewport({ width: W, height: H, deviceScaleFactor: 2 });
for (const pub of [false, true]) {
  const dir = pub ? path.join(OUT, '公开版') : OUT;
  fs.mkdirSync(dir, { recursive: true });
  const svg = render(pub);
  fs.writeFileSync(path.join(dir, '04-同一秒相遇.svg'), svg);
  await pg.setContent(`<html><body style="margin:0;background:#000">${svg}</body></html>`, { waitUntil: 'load' });
  await pg.screenshot({ path: path.join(dir, '04-同一秒相遇.png'), clip: { x: 0, y: 0, width: W, height: H } });
}
await browser.close();
console.log('ok', { night: night.length, echoes: echoes.length, nReal, nCol, real: Object.keys(REAL).length });
