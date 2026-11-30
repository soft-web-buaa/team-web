// 听见校园 · 盖章：用学号给刻声卡盖一个北航的章（DESIGN.md §7c）。接口在 server/auth.mjs。
// 没盖章照样能听、能刻；盖了章，换设备时用学号再盖一次，盘、帖子、收藏都认得回来。
// 入口只有一个去处：「我的 · 刻声卡」上的盖章处。顶栏的章（SealChip）、章过期或要盖章才写得进时那条提示，都是 ask() 一下跳过去，不另开登录页、不弹窗。
import { reactive } from 'vue';
import * as cloud from './cloud.js';
import { L, refresh } from './library.js';
import { loadIdentity, saveIdentity, signature } from '../kesheng/web/identity.js';

/** 不盖章能干什么、盖了多什么：顶栏的章、「我的 · 刻声卡」都用这一句，口径一致。 */
export const WHY = '不盖章照样能听、能刻、能回应；盖了章，换手机、换电脑时盘、帖子、收藏都认得回来。';

export const S = reactive({
  open: null,                       // null 还没问过 / true 开了 / false 没开（线上没配寄信）
  account: cloud.seal() ? cloud.seal().account : null,
  dev: '',                          // 本机开发：服务端把验证码带回来，页面替你填上
  need: '',                         // 要盖了章才往下走的那句话（章过期了 / 这张卡盖过章、这台设备没带章）；App.vue 挂一条带「去盖章」的提示
  ask: { n: 0, open: false, handled: 0 },   // 去刻声卡：n 每次加一（App.vue 跳页）；open 时盖章处顺手展开（CardSlip 认过的记在 handled）
});
cloud.whenSealLost((msg) => { S.account = null; S.need = msg || '章过期了，用学号再盖一次。'; });
cloud.whenSealNeeded((msg) => { if (!cloud.seal()) S.need = msg || '这张卡盖过章，用学号再盖一次就能接着写。'; });

/** 去「我的 · 刻声卡」；还没盖章就把盖章处打开。 */
export function ask() { S.need = ''; S.ask.open = !S.account; S.ask.n++; }

/** 和服务端 maskSid 一样的打码：一分钟内重寄被挡回来时，页面自己写出寄到了哪。 */
export function maskSid(raw) {
  const sid = String(raw || '').trim().toLowerCase().replace(/\s+/g, '').replace(/@buaa\.edu\.cn$/, '');
  return sid.length <= 4 ? sid : `${sid.slice(0, sid.length - 6 > 0 ? sid.length - 6 : 2)}****${sid.slice(-2)}`;
}

// 服务端答了话（有 status）就照它的话说：寄信失败分「信箱没配好」和「这次没寄出去」，别都说成连不上
const said = (r, fallback) => (r.status ? r.error : fallback);

let probing = null;
/** 登记开没开；这台设备记着章的话，顺手问一下云上还认不认（过期会走 whenSealLost），拿回别的设备上改过的落款。一次加载只问一回。 */
export function probe() {
  if (!probing) probing = (async () => {
    const r = await cloud.request('GET', '/health');
    S.open = r.ok ? !!r.json.login : false;
    if (cloud.seal()) {
      const m = await cloud.request('GET', '/auth/me');
      if (m.ok && m.json.account && cloud.seal()) {
        const a = m.json.account;
        cloud.setSeal({ ...cloud.seal(), account: a });
        S.account = a;
        if (a.sig && (a.sig.grade || a.sig.dept || a.sig.name) && signature(a.sig) !== signature(loadIdentity() || {})) L.identity = saveIdentity(a.sig);
      }
    }
    return S.open;
  })();
  return probing;
}

/** 寄验证码。返回 { ok, to, wait } 或 { ok: false, error, code, wait }（code 见 server/auth.mjs 开头）。 */
export async function sendCode(sid) {
  const r = await cloud.request('POST', '/auth/code', { sid });
  if (r.ok) { S.dev = r.json.devCode || ''; return { ok: true, to: r.json.to, wait: r.json.wait || 60 }; }
  return { ok: false, error: said(r, '连不上云，等一会儿再寄。'), code: r.code || '', wait: r.wait || 0 };
}

/** 验码、盖章。落款跟着账号走：账号上有就用账号的；账号上没有、这台设备上有，就把这台的存上去。 */
export async function stamp(sid, code) {
  const r = await cloud.request('POST', '/auth/verify', { sid, code }, { create: true });
  if (!r.ok) return { ok: false, error: said(r, '连不上云，等一会儿再试。'), code: r.code || '' };
  const { token, key, account, merged } = r.json;
  const local = loadIdentity();
  if (account.sig && (account.sig.grade || account.sig.dept || account.sig.name)) L.identity = saveIdentity(account.sig);
  cloud.setSeal({ token, key, account });
  if (!account.sig && local && signature(local) !== '未落款') { const s = await pushSig(local); if (s) account.sig = s.sig; }
  S.account = account;
  S.dev = '';
  S.need = '';
  await refresh();
  return { ok: true, merged };
}

/** 改落款时顺手存到账号上（换设备时跟过去）。没盖章就什么都不做。 */
export async function pushSig(f) {
  if (!cloud.seal()) return null;
  const r = await cloud.request('PUT', '/auth/sig', { grade: f.grade || '', dept: f.dept || '', name: f.name || '' });
  if (!r.ok) return null;
  const s = cloud.seal();
  cloud.setSeal({ ...s, account: r.json.account });
  S.account = r.json.account;
  return r.json.account;
}

/** 这台设备退出：令牌作废，刻声卡换一张新的空卡（旧卡的键已经认在学号名下，留着它这台设备还会认出那些盘）。 */
export async function leave() {
  await cloud.request('POST', '/auth/logout');
  cloud.clearSeal();
  try { localStorage.removeItem('ks-identity-v1'); } catch { /* 无 */ }
  location.reload();
}
