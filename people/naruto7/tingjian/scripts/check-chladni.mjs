// 克拉尼沙画回归：npm run check:chladni
// 1. 振型表自洽：每个节径 n 下，节圆数 m 从 0 起连续、频率随 m 升高；表里的节圆半径和 R 的变号处对得上。
// 2. 沙聚在节线上：每个振型正好共振时撒一层沙、跳到停。只看跳过的沙（一开始就落在不到一个 g 处的沙本来就不动，真板也是这样）：
//    九成以上在节线上（还在沿着节线挪的也算：别的振型沾了一点，节线上就不全是零）——离节径、节圆不到 D，或者在板心一带不动的区里（螺母夹住的那一圈；节径多时板心附近振得很轻，这一区会大）。
//    每一条节径、每一圈节圆都聚起了沙：至少拿到按线长该分的三成。
//    这两条只查「干净」的振型。两个振型频率挨得近（第二响的那个超过 MIX）时，沙画本来就是两个叠在一起的，
//    只查跳过的沙八成停住了、不到一个 g 的地方占板面不到四分之一（沙画是线，不是一片）。
// 3. 离共振远（两个相邻振型的几何中点），跳起来的沙不到 5%。最低的几个振型之间隔得近，Q 有限，两边的共振都还沾一点，所以不是一粒不动。
import fs from 'node:fs';
import { table, drive, loudest, nearest, sprinkle, step, offLine, lines, rng, level, GAMMA } from '../src/lib/chladni.js';

const T = table(JSON.parse(fs.readFileSync(new URL('../public/data/chladni.json', import.meta.url), 'utf8')));
const D = 0.035, GRAINS = 3000, STEPS = 600, MIX = 0.1;
let pass = 0, fail = 0;
const t = (name, cond, why = '') => { if (cond) pass++; else { fail++; console.log('不通过 ', name, why); } };

// 1. 表
const byN = new Map();
for (const k of T.modes) byN.set(k.n, [...(byN.get(k.n) || []), k]);
for (const [n, ks] of byN) {
  ks.sort((a, b) => a.f - b.f);
  t(`n=${n} 节圆数从 0 连续`, ks.every((k, i) => k.m === i), ks.map((k) => k.m).join(','));
  for (const k of ks) {
    t(`n=${n} m=${k.m} 表里的节圆数 = 半径个数`, k.nodes.length === k.m);
    t(`n=${n} m=${k.m} 节圆在螺母和板沿之间、由里到外`, k.nodes.every((c, i) => c > T.eps && c < 1 && (!i || c > k.nodes[i - 1])));
    const flips = [];
    for (let i = 1; i < T.NS; i++) if (i / (T.NS - 1) > T.eps && k.R[i - 1] * k.R[i] < 0) flips.push(i / (T.NS - 1));
    t(`n=${n} m=${k.m} 节圆半径和 R 的变号对得上`, flips.length === k.m && flips.every((r, i) => Math.abs(r - k.nodes[i]) < 1.5 / (T.NS - 1)), JSON.stringify([flips, k.nodes]));
  }
}
t('最低的振型是一条节径（n=1 m=0）', T.modes[0].n === 1 && T.modes[0].m === 0);
t('频率不超过 4 kHz、至少 40 个振型', T.modes.length >= 40 && T.modes.at(-1).f <= 4000, `${T.modes.length}`);

// 2. 沙
const worst = [], mixed = [];
for (const k of T.modes) {
  const parts = drive(T, k.f);
  const top = loudest(parts);
  t(`n=${k.n} m=${k.m} 正好共振时最响的就是它`, top.k === k && Math.abs(top.gain - 1) < 1e-9);
  t(`n=${k.n} m=${k.m} 最近的振型是它`, nearest(T, k.f) === k);
  const rnd = rng(k.i + 1), S = sprinkle(T, GRAINS, rnd);
  for (let s = 0; s < STEPS; s++) step(T, S, parts, { rnd });
  // 板心不动区：沿这粒沙所在的半径从螺母往外走，一路都不到一个 g
  const calm = (th, r) => { for (let q = T.eps + 0.002; q < r; q += 0.004) if (GAMMA * level(T, parts, q * Math.cos(th), q * Math.sin(th)) > 1) return false; return true; };
  let on = 0, near = 0, still = 0;
  const L = lines(k), ray = new Array(L.rays.length).fill(0), ring = new Array(L.circles.length).fill(0);
  for (let i = 0; i < S.n; i++) {
    if (!S.on[i]) continue;
    const x = S.x[i], y = S.y[i], r = Math.hypot(x, y);
    if (S.moved[i]) {
      on++;
      if (!S.rest[i]) still++;
      if (offLine(T, k, x, y) < D || calm(Math.atan2(y, x), r)) near++;
    }
    L.circles.forEach((c, j) => { if (Math.abs(r - c) < D) ring[j]++; });
    if (r > T.eps + 0.1) L.rays.forEach((a, j) => { if (Math.abs(r * Math.sin(Math.atan2(y, x) - a)) < D && Math.cos(Math.atan2(y, x) - a) > 0) ray[j]++; });
  }
  const share = near / Math.max(1, on);
  t(`n=${k.n} m=${k.m} 跳过、还在板上的沙够数`, on > GRAINS * 0.1, `${on}`);
  if (top.mix > MIX) {
    let calmArea = 0, cells = 0;
    for (let gx = -1; gx <= 1; gx += 0.02) for (let gy = -1; gy <= 1; gy += 0.02) {
      const r = Math.hypot(gx, gy);
      if (r <= T.eps || r > 1) continue;
      cells++; if (GAMMA * level(T, parts, gx, gy) <= 1) calmArea++;
    }
    mixed.push(`n=${k.n} m=${k.m} 带 n=${top.with.n} m=${top.with.m} ${(top.mix * 100).toFixed(0)}%`);
    t(`n=${k.n} m=${k.m}（叠着 n=${top.with.n} m=${top.with.m}）跳过的沙八成停住`, still < on * 0.2, `${still}/${on}`);
    t(`n=${k.n} m=${k.m}（叠着）不到一个 g 的板面不到四分之一`, calmArea < cells / 4, `${((calmArea / cells) * 100).toFixed(0)}%`);
    continue;
  }
  worst.push([share, `n=${k.n} m=${k.m}`]);
  t(`n=${k.n} m=${k.m} 九成跳过的沙在节线上`, share >= 0.9, `${(share * 100).toFixed(1)}%（${still} 粒没停）`);
  // 一开始均匀撒：每单位面积 GRAINS / π(0.97² − ε²) 粒。节径那一条带子 (ε+0.1, 0.97) × 2D，节圆那一圈 2π·c × 2D
  // 按线长分：节径数 (ε+0.1, 0.97) 那一段，节圆是周长
  const len = [...L.rays.map(() => 0.87 - T.eps), ...L.circles.map((c) => 2 * Math.PI * c)], all = len.reduce((a, b) => a + b, 0);
  const fair = [...ray, ...ring].map((c, j) => +(c / ((near * len[j]) / all)).toFixed(2));
  t(`n=${k.n} m=${k.m} ${L.rays.length / 2} 条节径、${L.circles.length} 圈节圆都聚了沙`, fair.every((x) => x >= 0.3), fair.join(','));
}

// 3. 两个振型中间
for (let i = 1; i < T.modes.length; i++) {
  const [a, b] = [T.modes[i - 1], T.modes[i]];
  if (b.f / a.f < 1.25) continue;
  const f = Math.sqrt(a.f * b.f), rnd = rng(i), S = sprinkle(T, 500, rnd);
  const moved = step(T, S, drive(T, f), { rnd });
  t(`${f.toFixed(0)} Hz（${a.f}–${b.f} 中间）沙几乎不动`, moved < S.n * 0.05, `${moved} 粒在跳`);
}

worst.sort((a, b) => a[0] - b[0]);
console.log(`挨得近、沙画叠着的 ${mixed.length} 个：${mixed.join('；')}`);
console.log(`节线上的沙最少的三个：${worst.slice(0, 3).map(([s, n]) => `${n} ${(s * 100).toFixed(1)}%`).join('，')}（Γ=${GAMMA}，D=${D}）`);
console.log(`克拉尼：通过 ${pass}，不通过 ${fail}`);
process.exit(fail ? 1 : 0);
