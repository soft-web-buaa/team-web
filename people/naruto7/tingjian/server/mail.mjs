// 寄验证码：SMTP（组里一个邮箱的授权码，环境变量里配），本机开发没配时打印到终端。
//   KS_SMTP_HOST  KS_SMTP_PORT（默认 465）  KS_SMTP_USER  KS_SMTP_PASS（授权码，不是登录密码）  KS_MAIL_FROM（可省，默认同 USER）
// 云函数超时 20 秒：连接、握手、发信都设短时限——邮路卡住时也要在函数被掐之前返回一句能照着改的话。
const LIMIT = { connectionTimeout: 6000, greetingTimeout: 6000, socketTimeout: 12000 };

/** 把 nodemailer 的错误翻成一句能照着改的话（写日志与接口文案都用它）；不带授权码。 */
export function explainMailError(e) {
  const code = Number((e && (e.responseCode || e.code)) || 0);
  const text = String((e && (e.response || e.message)) || '');
  if (code === 535 || /535/.test(text)) return '授权码不对（535）：QQ 邮箱要用「设置 → 账户」里生成的授权码，不是登录密码。';
  if (code === 550 || /550/.test(text)) return '收件地址被拒（550）：学号对应的邮箱可能不存在。';
  if (code === 553 || /553/.test(text)) return '发件地址被拒（553）：KS_MAIL_FROM 要和 KS_SMTP_USER 是同一个邮箱。';
  if (code === 421 || /421/.test(text)) return '对方服务器限流（421）：过一阵再寄。';
  if ((e && e.code === 'ETIMEDOUT') || /ETIMEDOUT|ETIMEOUT/.test(text)) return '连不上 SMTP（超时）：核对 KS_SMTP_HOST 与端口，或这台机器的出网。';
  if (/ENOTFOUND|EAI_AGAIN/.test(text)) return '找不到 SMTP 主机（DNS）：KS_SMTP_HOST 写错了没有？';
  if (/ECONN|ESOCKET|ECONNREFUSED/.test(`${(e && e.code) || ''} ${text}`)) return `连不上 SMTP（${(e && e.code) || '网络'}）：465 走 SSL，587 走 STARTTLS。`;
  if (e && e.code === 'EAUTH') return 'SMTP 登录被拒（EAUTH）：多半是授权码不对，或者这个邮箱没开 SMTP。';
  return `寄信失败：${(e && (e.response || e.message)) || '未知错误'}`.slice(0, 200);
}

export async function smtpMailer(env = process.env) {
  if (!env.KS_SMTP_HOST || !env.KS_SMTP_USER || !env.KS_SMTP_PASS) return null;
  const { default: nodemailer } = await import('nodemailer');
  const port = Number(env.KS_SMTP_PORT || 465);
  const tx = nodemailer.createTransport({ host: env.KS_SMTP_HOST, port, secure: port === 465, ...LIMIT, auth: { user: env.KS_SMTP_USER, pass: env.KS_SMTP_PASS } });
  const from = `听见校园 <${env.KS_MAIL_FROM || env.KS_SMTP_USER}>`;
  return {
    kind: 'smtp', from,
    /** 只登录、不发信：配置对不对，不必真寄一封就能知道（scripts/check-mail.mjs 先打这一枪）。 */
    async verify() { return tx.verify(); },
    async send({ to, subject, text, html }) {
      const info = await tx.sendMail({ from, to, subject, text, html });
      return { messageId: info.messageId, accepted: info.accepted || [], rejected: info.rejected || [] };
    },
  };
}

/** 本机开发：不寄信，把验证码打在终端里（接口也会把它带回去，见 createApi 的 devCodes）。 */
export const consoleMailer = { kind: 'console', send: async ({ to, subject }) => { console.log(`[验证码] ${to}：${subject}`); } };

/** 本机（vite 开发、serve.mjs）用的登记配置：配了 KS_SMTP_* 就真寄，没配就打在终端、接口把码带回去好让页面自己填。
 *  HMAC 密钥：KS_AUTH_SECRET，没有就在数据目录里生成一份（只给本机数据用）。 */
export async function localLogin(dataDir, env = process.env) {
  const fs = await import('node:fs'), path = await import('node:path'), crypto = await import('node:crypto');
  let secret = env.KS_AUTH_SECRET;
  if (!secret) {
    const f = path.join(dataDir, 'auth-secret');
    try { secret = fs.readFileSync(f, 'utf8').trim(); } catch { secret = crypto.randomBytes(32).toString('hex'); fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(f, secret); }
  }
  const smtp = await smtpMailer(env);
  return smtp ? { secret, mailer: smtp } : { secret, mailer: consoleMailer, devCodes: true };
}
