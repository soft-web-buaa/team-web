// 实测 QQ 邮箱寄验证码：先验 SMTP 登录，再真寄一封，把能判断的都打出来（授权码只显示「已填」）。
//   node scripts/check-mail.mjs --to 21371234@buaa.edu.cn   真寄一封（默认走 .env 里的 KS_SMTP_*）
//   node scripts/check-mail.mjs --dry                       只看配置读没读到、字段对不对，不发信
// 想不发信只验登录：加 --login-only。
// 退出码：0 = 通了；1 = 配置/网络/认证失败，原因打在最后一行。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { smtpMailer, explainMailError } from '../server/mail.mjs';
import { letter } from '../server/auth.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(root, '.env');
const env = Object.fromEntries((fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8') : '').split(/\r?\n/).filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));

const args = process.argv.slice(2);
const val = (f, d) => (args.includes(f) ? args[args.indexOf(f) + 1] : d);
const dry = args.includes('--dry'), loginOnly = args.includes('--login-only');
const to = val('--to', env.KS_TEST_TO || '').trim();

/** 掩码：保留能认出「是哪个邮箱」的部分，不打出完整地址。 */
const maskMail = (s) => {
  if (!s) return '（空）';
  const [u, d] = String(s).split('@');
  return `${u.slice(0, 2)}***@${d || '?'}`;
};
const maskSid = (s) => (s.length <= 4 ? s : `${s.slice(0, 2)}****${s.slice(-2)}`);
const secs = (ms) => `${(ms / 1000).toFixed(1)}s`;
const out = (s = '') => console.log(s);

out('听见校园 · 验证码邮路实测');
out(`读：${envFile}`);
if (!fs.existsSync(envFile)) { out('× .env 不存在：先 cp .env.example .env 并填 SMTP。'); process.exit(1); }
out(`[1] KS_SMTP_HOST=${env.KS_SMTP_HOST || '（空）'}  PORT=${env.KS_SMTP_PORT || '465（默认）'}  USER=${maskMail(env.KS_SMTP_USER)}  PASS=${env.KS_SMTP_PASS ? `已填（${env.KS_SMTP_PASS.length} 位）` : '（空）'}  FROM=${env.KS_MAIL_FROM ? maskMail(env.KS_MAIL_FROM) : '（默认同 USER）'}`);
const miss = ['KS_SMTP_HOST', 'KS_SMTP_USER', 'KS_SMTP_PASS'].filter((k) => !env[k]);
if (miss.length) { out(`× .env 缺 ${miss.join('、')}——QQ 邮箱要 HOST=smtp.qq.com、USER=QQ邮箱地址、PASS=16 位授权码（不是登录密码）。`); process.exit(1); }
if (!to && !dry) { out('× 没写收件人：用 --to <地址>（比如自己的学号邮箱）。'); process.exit(1); }
if (to && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) { out(`× 收件人不像邮箱：${to}`); process.exit(1); }
if (dry) { out('（--dry：只查配置，不发信）'); process.exit(0); }

const mailer = await smtpMailer(env);
if (!mailer) { out('× smtpMailer 返回 null：三项配置没配齐。'); process.exit(1); }

let ok = true;
const t0 = Date.now();
try {
  await mailer.verify();
  out(`[2] 登录 ${env.KS_SMTP_HOST}:${env.KS_SMTP_PORT || 465} … 通（${secs(Date.now() - t0)}）`);
} catch (e) {
  out(`[2] 登录失败（${secs(Date.now() - t0)}）：${explainMailError(e)}`);
  ok = false;
}
if (ok && !loginOnly) {
  const sid = (to.split('@')[0] || '').trim();
  const code = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
  const t1 = Date.now();
  try {
    const info = await mailer.send({ to, ...letter(maskSid(sid), code) });
    const rej = (info.rejected || []).length;
    out(`[3] 寄给 ${maskMail(to)} … ${rej ? `被拒 ${rej} 个` : '已被服务器收下'}（${secs(Date.now() - t1)}）`);
    out(`    messageId=${info.messageId}`);
    if (rej) ok = false;
    else out(`    这封信的验证码是 ${code}——十分钟内可用它走 /api/auth/verify，顺便验一遍真码换令牌。`);
  } catch (e) {
    out(`[3] 寄信失败（${secs(Date.now() - t1)}）：${explainMailError(e)}`);
    ok = false;
  }
}
out(ok ? '=> 通了。' : '=> 没通，原因见上一行。');
process.exit(ok ? 0 : 1);
