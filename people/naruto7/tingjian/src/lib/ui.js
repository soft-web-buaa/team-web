// 听见校园 · 页面之间共享的一点状态（不进云、不进本机库）。
import { reactive } from 'vue';

export const ui = reactive({
  clip: null,          // 舞台上正在放的那张：{ id, seconds, dur, env, playing }
  layer: 'all',        // 社区星云的口径：all 全部 / sem 本学期 / hour 这个钟点 / echo 被回应过的
  rec: { state: 'idle', n: 0, fs: 48000, level: 0, src: 'mic' },   // idle / opening / rec；src：mic 按住刻 / upload 传上来的
  take: null,          // 刚刻好、还没发出去的一段：{ pcm, fs, at, tex, seconds }
  pick: null,          // 传上来的一段长于十秒：先挑刻哪十秒（UploadPick.vue）；{ pcm, fs, seconds, full, long, name, label, at }
  recPlace: null,      // 刻的时候预选的地点（在地点页里按就是这里）
  screen: false,       // 屏风开着
  narrow: false,       // 窄屏（手机）
  sheet: 'half',       // 窄屏的纸：half / full / min
  // 手机版式第二版（11-30 组长：原来的手机界面很糟糕；方向 A「唱机为主」）：11-30 组长看过截图换成默认，?m=1 退回旧版
  m2: typeof location !== 'undefined' && new URLSearchParams(location.search).get('m') !== '1',
  attachPlaying: false, // 回帖时附上正在放的那张（用声音回应声音）
  compose: null,       // 社区里写到一半的帖子：{ text, topics, placeId, mood, soundId, relayOf, relayRoot, relayUpIndex, relayStart }。去刻一段再回来时还在
});

/** 手机版式第二版：抽屉三档的高（像素）。一点 = 上沿的把手和页签 + 一行；一半 = 四成；全开 = 顶栏以下 */
export const sheetPx = (s, H = innerHeight) => (s === 'min' ? 118 : s === 'full' ? H - 64 : Math.round(H * 0.42));
