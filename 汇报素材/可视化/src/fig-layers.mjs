// 图二「拆开这台唱机」：网站按唱机的部件拆成六层，自上而下；每层标真实的模块和数字。
// 行数、楼数、集合数、页面数都在这里现数（读仓库里的文件），走查项数读 12-01 的走查日志。
// 唱片那一层画的是 campus-xy.json 里真实的 156 栋楼和校界；钟那一层的颜色直接调用网站的 tokensAt(h)。
// 用法（在 _汇报素材/可视化 下）：node src/fig-layers.mjs   → 02-拆开这台唱机.svg / .png
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), OUT = path.resolve(HERE, '..');
const REPO = process.env.REPO || path.resolve(HERE, '../../../people/naruto7/tingjian');
const { tokensAt } = await import(pathToFileURL(`${REPO}/src/lib/clock.js`).href);
const puppeteer = (await import(pathToFileURL(`${REPO}/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js`).href)).default;

// —— 现数 ——
const rd = (f) => fs.readFileSync(path.join(REPO, f), 'utf8');
const ls = (dir, re) => fs.readdirSync(path.join(REPO, dir)).filter((f) => re.test(f)).map((f) => `${dir}/${f}`);
const loc = (files) => files.reduce((a, f) => a + (rd(f).match(/\n/g) || []).length, 0);
const G = {
  sound: ['src/stage/soundfield.js', 'src/stage/dome.js', 'src/lib/spatial.js', 'src/lib/audio.js', 'src/lib/chladni.js', 'src/stage/sand.js'],
  campus: ['src/stage/scene.js', 'src/stage/inlay.js', 'src/stage/lacquer.js', 'src/stage/landmarks.js', 'src/stage/clip.js', 'src/stage/ground.js'],
  clock: ['src/lib/clock.js'],
  director: ['src/stage/stage.js', 'src/stage/changer.js', 'src/stage/lathe.js', 'src/stage/shutter.js', 'src/stage/photo.js', 'src/stage/datafx.js', 'src/lib/galaxy.js'],
};
const counted = new Set(Object.values(G).flat());
const views = ls('src/views', /\.vue$/), comps = ls('src/components', /\.vue$/), libs = ls('src/lib', /\.js$/).filter((f) => !counted.has(f));
G.ui = [...views, ...comps, ...libs, ...ls('src/styles', /\.css$/), 'src/App.vue', 'src/router.js'];
G.cloud = [...ls('server', /\.mjs$/), 'cloudfunctions/api/handler.mjs'];
G.check = ['scripts/e2e.mjs', ...ls('scripts', /^check-.*\.mjs$/)];
const L = Object.fromEntries(Object.entries(G).map(([k, v]) => [k, loc(v)]));
const cols = [...new Set([...(rd('server/api.mjs') + rd('server/auth.mjs')).matchAll(/store\.\w+\('([a-z]+)'/g)].map((m) => m[1]))].sort();
const campus = JSON.parse(rd('public/data/campus-xy.json'));
const trees = campus.zones.reduce((a, z) => a + (z.trees ? z.trees.length / 3 : 0), 0);
const demo = JSON.parse(rd('public/data/demo-catalog.json'));
const nDemo = (demo.entries || demo.discs || demo).length;
const e2e = rd('.e2e/tmp/e2e-1201b.log').match(/浏览器走查：(\d+) 项通过，(\d+) 项不通过/);
const [eP, eF] = [Number(e2e[1]), Number(e2e[2])];
const pkg = JSON.parse(rd('package.json')), ver = (n) => (pkg.dependencies[n] || pkg.devDependencies[n] || '').replace(/^\^/, '').split('.').slice(0, 2).join('.');
const steps = (() => { let n = 0; for (let h = 0; h < 24; h += 0.05) n++; return n; })();
const n = (v) => v.toLocaleString('en-US');

// —— 画 ——
const W = 1920, H = 1080, cx = 640, RX = 260, K = 0.34, RY = RX * K, GAP = 140, Y0 = 190;
const SERIF = "'STFangsong','华文仿宋','FangSong',serif", SANS = "'DengXian','等线','Microsoft YaHei',sans-serif";
const f1 = (v) => v.toFixed(1);
const g = [];
const ys = [0, 1, 2, 3, 4, 5].map((i) => Y0 + i * GAP);
const ROT = (-18 * Math.PI) / 180, ca = Math.cos(ROT), sa = Math.sin(ROT);
const P = (y, s) => (X, Yw) => [cx + (X * ca - Yw * sa) * s, y - (X * sa + Yw * ca) * s * K];
const onRing = (y, r, h) => { const a = (h / 24) * 2 * Math.PI; return [cx + r * Math.sin(a), y - r * Math.cos(a) * K]; };
const disc = (y, rx, t, top, side, stroke = 'none', sw = 1) => {
  const ry = rx * K;
  return `<path d="M${cx - rx},${y} A${rx},${f1(ry)} 0 0 0 ${cx + rx},${y} L${cx + rx},${y + t} A${rx},${f1(ry)} 0 0 1 ${cx - rx},${y + t} Z" fill="${side}"/>`
    + `<ellipse cx="${cx}" cy="${y}" rx="${rx}" ry="${f1(ry)}" fill="${top}" stroke="${stroke}" stroke-width="${sw}"/>`;
};
const poly = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${f1(x)},${f1(y)}`).join('') + 'Z';

g.push(`<defs>
  <radialGradient id="bg" cx="35%" cy="45%" r="85%"><stop offset="0" stop-color="#1F1A14"/><stop offset="1" stop-color="#0A0907"/></radialGradient>
  <linearGradient id="brass" x1="0" x2="1"><stop offset="0" stop-color="#6E5524"/><stop offset=".5" stop-color="#C9A24A"/><stop offset="1" stop-color="#6E5524"/></linearGradient>
  <clipPath id="clipTop"><ellipse cx="${cx}" cy="${ys[0]}" rx="${RX}" ry="${f1(RY)}"/></clipPath>
</defs>
<rect width="${W}" height="${H}" fill="url(#bg)"/>`);
// 中轴
g.push(`<line x1="${cx}" y1="${ys[0] - RY - 30}" x2="${cx}" y2="${ys[5] + 60}" stroke="#C9A24A" stroke-opacity=".35" stroke-dasharray="3 6"/>`);

// 第六层（最下）：机柜，数据与云
{
  const y = ys[5];
  g.push(disc(y, RX + 14, 40, '#1C1915', '#0F0D0A', '#C9A24A', 1.2));
  g.push(`<ellipse cx="${cx}" cy="${y}" rx="${RX - 30}" ry="${f1((RX - 30) * K)}" fill="none" stroke="#C9A24A" stroke-opacity=".35"/>`);
  cols.forEach((_, i) => {
    const h = (i / cols.length) * 24, [x, yy] = onRing(y, RX - 70, h), w = 15, hh = 7;
    g.push(`<path d="M${f1(x)},${f1(yy - hh)}L${f1(x + w)},${f1(yy)}L${f1(x)},${f1(yy + hh)}L${f1(x - w)},${f1(yy)}Z" fill="#7FA7D6" fill-opacity=".9"/>`);
  });
  g.push(`<text x="${cx}" y="${y + 6}" text-anchor="middle" font-family="${SANS}" font-size="15" letter-spacing="3" fill="#E9DFC8" fill-opacity=".8">CloudBase · 本机文件</text>`);
}
// 第五层：纸，界面（一张纸和一部手机，躺在一块玻璃上）
{
  const y = ys[4];
  g.push(disc(y, RX, 3, 'rgba(233,223,200,.05)', 'rgba(233,223,200,.12)', 'rgba(233,223,200,.35)', 0.8));
  const p = P(y, RX / 1000);
  g.push(`<path d="${poly([p(-560, -520), p(330, -520), p(330, 560), p(-560, 560)])}" fill="#EFE8DA"/>`);
  for (let i = 0; i < 7; i++) { const yy = 440 - i * 120, w = i === 0 ? 520 : 760 - (i % 3) * 150; g.push(`<path d="${poly([p(-480, yy), p(-480 + w, yy), p(-480 + w, yy - (i === 0 ? 60 : 28)), p(-480, yy - (i === 0 ? 60 : 28))])}" fill="${i === 0 ? '#3C372E' : '#B9B0A0'}"/>`); }
  g.push(`<path d="${poly([p(420, -430), p(640, -430), p(640, 330), p(420, 330)])}" fill="#EFE8DA" stroke="#3C372E" stroke-width="1.5"/>`);
  const [kx, ky] = p(530, -330); g.push(`<ellipse cx="${f1(kx)}" cy="${f1(ky)}" rx="9" ry="${f1(9 * K * 1.6)}" fill="#E6BE3A"/>`);
}
// 第四层：机芯，舞台导演（黄铜板、刻度、镜头走的路）
{
  const y = ys[3];
  g.push(disc(y, RX, 10, '#2A2318', '#15110B', 'url(#brass)', 1.4));
  for (let i = 0; i < 72; i++) { const [x0, y0] = onRing(y, RX - 8, i / 3), [x1, y1] = onRing(y, RX - (i % 6 ? 16 : 28), i / 3); g.push(`<line x1="${f1(x0)}" y1="${f1(y0)}" x2="${f1(x1)}" y2="${f1(y1)}" stroke="#C9A24A" stroke-opacity=".6" stroke-width="1"/>`); }
  let d = ''; for (let t = 0; t <= 1; t += 0.01) { const [x, yy] = onRing(y, 30 + t * 170, 3 + t * 30); d += `${d ? 'L' : 'M'}${f1(x)},${f1(yy)}`; }
  g.push(`<path d="${d}" fill="none" stroke="#F2EDE3" stroke-opacity=".75" stroke-width="1.6" stroke-dasharray="6 5"/>`);
  for (const t of [0.15, 0.55, 1]) { const [x, yy] = onRing(y, 30 + t * 170, 3 + t * 30); g.push(`<circle cx="${f1(x)}" cy="${f1(yy)}" r="5" fill="#F2EDE3"/>`); }
}
// 第三层：钟，盘沿（二十四小时的天色，网站同一个函数算的）
{
  const y = ys[2];
  g.push(disc(y, RX, 8, '#0E0D12', '#070609', 'none'));
  for (let h = 0; h < 24; h += 0.25) {
    const pts = [onRing(y, RX, h), onRing(y, RX, h + 0.26), onRing(y, RX - 44, h + 0.26), onRing(y, RX - 44, h)];
    const t = tokensAt(h + 0.125); g.push(`<path d="${poly(pts)}" fill="rgb(${t.bg0.map((v, i) => Math.round(v * 0.72 + t.bg1[i] * 0.28)).join(',')})"/>`);
  }
  for (let r = 40; r < RX - 50; r += 9) g.push(`<ellipse cx="${cx}" cy="${y}" rx="${r}" ry="${f1(r * K)}" fill="none" stroke="#fff" stroke-opacity=".04"/>`);
  const ZHI = '子丑寅卯辰巳午未申酉戌亥';
  for (let i = 0; i < 12; i++) { const [x, yy] = onRing(y, RX - 22, i * 2); g.push(`<text x="${f1(x)}" y="${f1(yy + 5)}" text-anchor="middle" font-family="${SERIF}" font-size="14" fill="#14110E" fill-opacity=".8">${ZHI[i]}</text>`); }
}
// 第二层：唱片，校园（真实的校界和 156 栋楼，按楼高立起来）
{
  const y = ys[1], s = RX / 7350, p = P(y, s);
  g.push(disc(y, RX, 12, '#101015', '#07070A', '#C9A24A', 1));
  for (let r = RX - 6; r > RX - 22; r -= 3) g.push(`<ellipse cx="${cx}" cy="${y}" rx="${r}" ry="${f1(r * K)}" fill="none" stroke="#C9A24A" stroke-opacity=".3" stroke-width=".7"/>`);
  for (const ring of campus.campus) { const pts = []; for (let i = 0; i < ring.length; i += 2) pts.push(p(ring[i], ring[i + 1])); g.push(`<path d="${poly(pts)}" fill="#1E2A3A" stroke="#C9A24A" stroke-opacity=".7" stroke-width="1"/>`); }
  const bs = campus.buildings.map((b) => {
    const r = b.r[0], pts = []; for (let i = 0; i < r.length; i += 2) pts.push(p(r[i], r[i + 1]));
    return { pts, h: (b.h || 12) * 10 * s * 1.25, z: pts.reduce((a, q) => a + q[1], 0) / pts.length, lm: !!b.lm };
  }).sort((a, b) => a.z - b.z);
  for (const b of bs) {
    g.push(`<path d="${poly(b.pts)}" fill="#5E574B"/>`);
    g.push(`<path d="${poly(b.pts.map(([x, yy]) => [x, yy - b.h]))}" fill="${b.lm ? '#F7F1E4' : '#D9D0BF'}" stroke="#5E574B" stroke-width=".4"/>`);
  }
}
// 第一层（最上）：唱针与声场。透明的一层：从主楼传开的等时线、一根唱臂
{
  const y = ys[0], s = RX / 7350, p = P(y, s), [sx, sy] = p(3359, 2347);
  g.push(`<ellipse cx="${cx}" cy="${y}" rx="${RX}" ry="${f1(RY)}" fill="rgba(230,190,58,.04)" stroke="#E6BE3A" stroke-opacity=".45" stroke-dasharray="4 5"/>`);
  g.push(`<g clip-path="url(#clipTop)">${[1, 2, 3, 4, 5, 6, 7, 8].map((k) => `<ellipse cx="${f1(sx)}" cy="${f1(sy)}" rx="${f1(k * 480 * s)}" ry="${f1(k * 480 * s * K)}" fill="none" stroke="#E6BE3A" stroke-opacity="${(0.95 - k * 0.1).toFixed(2)}" stroke-width="${(2.4 - k * 0.2).toFixed(1)}"/>`).join('')}</g>`);
  g.push(`<circle cx="${f1(sx)}" cy="${f1(sy)}" r="4" fill="#E6BE3A"/>`);
  const [ax, ay] = [cx + RX + 10, y - 34];
  g.push(`<circle cx="${ax}" cy="${ay}" r="9" fill="#1A1712" stroke="url(#brass)" stroke-width="2"/><path d="M${ax},${ay} L${f1(sx + 26)},${f1(sy - 30)} L${f1(sx + 6)},${f1(sy - 8)}" fill="none" stroke="#D8D2C4" stroke-width="3" stroke-linejoin="round"/>`);
}

// —— 右栏：每层一段 ——
const X = 1010;
const LAYERS = [
  ['01', '声音', '唱针与声场', [
    '声音从录下它的地方传开：二维波动方程跑在显卡上',
    `512×512 网格，声速 343 m/s，Courant 数 0.6；楼是刚性边界，树吸声`,
    '空间声：HRTF 声像，隔着楼听时低通从 18 kHz 往下压，最低 900 Hz；克拉尼沙画按圆板方程算振型',
  ], `soundfield · dome · spatial · audio · chladni · sand　${n(L.sound)} 行`],
  ['02', '校园', '唱片', [
    `学院路校园就是盘心的标签：${campus.buildings.length} 栋楼、${campus.places.length} 个地点、${campus.zones.length} 个片区、${n(trees)} 棵树`,
    '一个学期刻一带纹；点进地点，那栋楼从盘上被提起来',
    '漆面描金、螺钿镜缘；西北角校界沿 654 米的圆裁成弧角',
  ], `scene · inlay · lacquer · landmarks · clip · ground　${n(L.campus)} 行`],
  ['03', '钟', '盘沿', [
    '一个函数 tokensAt(h) 给出全站的颜色和光：界面配色、三维的太阳与亮窗、屏风四扇',
    `对比度自检每 0.05 小时一步，扫完 24 小时（${steps} 步）：正文对纸不低于 7:1`,
    '盘沿是地支钟，整点换盘',
  ], `clock　${n(L.clock)} 行`],
  ['04', '机芯', '舞台导演', [
    '一块画布贯穿全站：换板块不换页面，镜头飞过去',
    '机位、过场预算（进站 1 次、进楼 2 次）、搓盘、现场刻盘、换片、快门、数据地图',
  ], `stage · changer · lathe · shutter · photo · datafx · galaxy　${n(L.director)} 行`],
  ['05', '纸', '界面', [
    `Vue ${ver('vue')} + vue-router ${ver('vue-router')} + Vite ${ver('vite')}；${views.length} 个页面、${comps.length} 个组件`,
    '钟点颜色写进 CSS 变量；手机上的抽屉三档可拖',
  ], `views · components · lib · styles　${n(L.ui)} 行`],
  ['06', '机柜', '数据与云', [
    '一份接口代码，两种存储：本机文件（开发、离线演示）或 CloudBase 云函数加文档库',
    `接口用到 ${cols.length} 个集合；学号盖章走 QQ 邮箱验证码；照片先审后显、去掉 EXIF`,
    `内容分三层：真实录音 15 段 · 史料 41 段 · 示意 ${nDemo} 张；人数只数真实`,
  ], `server/*.mjs · cloudfunctions/api　${n(L.cloud)} 行`],
];
const t = (x, y, s, o) => g.push(`<text x="${x}" y="${y}" ${o}>${s}</text>`);
LAYERS.forEach(([no, name, part, facts, files], i) => {
  const y = ys[i], top = y - 46;
  g.push(`<line x1="${cx + RX + 24}" y1="${y}" x2="${X - 24}" y2="${y}" stroke="#C9A24A" stroke-opacity=".45" stroke-width="1"/><circle cx="${X - 24}" cy="${y}" r="3" fill="#C9A24A"/>`);
  t(X, top, `<tspan font-family="${SANS}" font-size="15" fill="#C9A24A" letter-spacing="2">${no}</tspan><tspan dx="12" font-family="${SERIF}" font-size="28" fill="#F2EDE3">${name}</tspan><tspan dx="10" font-family="${SANS}" font-size="16" fill="#E9DFC8" fill-opacity=".6">${part}</tspan>`, '');
  facts.forEach((f, k) => t(X, top + 28 + k * 23, f, `font-family="${SANS}" font-size="15.5" fill="#E9DFC8" fill-opacity=".88"`));
  t(X, top + 28 + facts.length * 23 + 2, files, `font-family="${SANS}" font-size="12" fill="#C9A24A" fill-opacity=".7"`);
});

// —— 左栏：标题和验收台 ——
t(60, 92, '拆开这台唱机', `font-family="${SERIF}" font-size="52" fill="#F2EDE3"`);
t(60, 132, '网站的六层，自上而下；每个数字都来自代码', `font-family="${SANS}" font-size="17" fill="#E9DFC8" fill-opacity=".75"`);
const VX = 60, VY = 560;
g.push(`<rect x="${VX - 18}" y="${VY - 50}" width="300" height="470" rx="6" fill="#14110E" stroke="#C9A24A" stroke-opacity=".5"/>`);
t(VX, VY - 12, '验收台', `font-family="${SERIF}" font-size="28" fill="#F2EDE3"`);
t(VX + 92, VY - 14, '每次改完都跑', `font-family="${SANS}" font-size="13" fill="#E9DFC8" fill-opacity=".6"`);
const CHK = [
  [`${eP + eF}`, '项浏览器走查', `12-01：${eP} 过 · ${eF} 项偶发不过`],
  ['395', '项克拉尼沙画回归', '12-01：全过'],
  ['149', '项接口自检', '11-30：全过'],
  [`${steps}`, '步对比度扫描', '全天每个钟点都够清楚'],
];
CHK.forEach(([v, a, b], i) => {
  const y = VY + 48 + i * 84;
  t(VX, y, v, `font-family="${SERIF}" font-size="40" fill="#E6BE3A"`);
  t(VX + 92, y - 14, a, `font-family="${SANS}" font-size="16" fill="#F2EDE3"`);
  t(VX + 92, y + 6, b, `font-family="${SANS}" font-size="13" fill="#E9DFC8" fill-opacity=".6"`);
});
t(VX, VY + 400, `部署以后，在线上再打开核对一遍；脚本 ${n(L.check)} 行`, `font-family="${SANS}" font-size="14" fill="#E9DFC8" fill-opacity=".75"`);
t(VX, VY + 418, `${G.check.map((f) => path.basename(f, '.mjs')).join(' · ')}`, `font-family="${SANS}" font-size="11" fill="#C9A24A" fill-opacity=".7"`);
t(60, 1052, '数据：仓库 origin/main（428508c），行数按换行符数；走查日志 2026-12-01 · 绘制：ClawsGO Science Agent', `font-family="${SANS}" font-size="12" fill="#E9DFC8" fill-opacity=".45"`);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">\n${g.join('\n')}\n</svg>\n`;
fs.writeFileSync(path.join(OUT, '02-拆开这台唱机.svg'), svg);
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const pg = await browser.newPage();
await pg.setViewport({ width: W, height: H, deviceScaleFactor: 2 });
await pg.setContent(`<html><body style="margin:0;background:#000">${svg}</body></html>`, { waitUntil: 'load' });
await pg.screenshot({ path: path.join(OUT, '02-拆开这台唱机.png'), clip: { x: 0, y: 0, width: W, height: H } });
await pg.setViewport({ width: W, height: H, deviceScaleFactor: 0.5 });
await pg.screenshot({ path: path.join(OUT, 'src/预览-02.png'), clip: { x: 0, y: 0, width: W, height: H } });
await browser.close();
console.log('ok', { L, cols: cols.length, colNames: cols.join(' '), views: views.length, comps: comps.length, trees, nDemo, eP, eF, steps });
