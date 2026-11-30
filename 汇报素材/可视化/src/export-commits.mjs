// 导出图一的数据：git log --all（全部引用）的每一次提交，带改动行数。
// 用法（在 _汇报素材/可视化 下）：node src/export-commits.mjs   → 数据/commits-all-20261201.json
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), OUT = path.resolve(HERE, '..');
const REPO = process.env.REPO || path.resolve(HERE, '../../../people/naruto7/tingjian');
const raw = execFileSync('git', ['-C', REPO, 'log', '--exclude=refs/stash', '--all', '--numstat', '--format=@@%h|%aI|%an|%P|%s'], { encoding: 'utf8', maxBuffer: 64 << 20 });
const out = [];
for (const block of raw.split('@@').slice(1)) {
  const [head, ...rest] = block.split('\n');
  const [h, at, an, parents, ...s] = head.split('|');
  let add = 0, del = 0, files = 0;
  for (const l of rest) {
    const m = l.match(/^(\d+|-)\t(\d+|-)\t/);
    if (!m) continue;
    files++; add += m[1] === '-' ? 0 : Number(m[1]); del += m[2] === '-' ? 0 : Number(m[2]);
  }
  out.push({ h, at, an, merge: parents.trim().split(' ').length > 1, s: s.join('|'), add, del, files });
}
fs.writeFileSync(path.join(OUT, '数据/commits-all-20261201.json'), JSON.stringify(out));
console.log(out.length, '条');
