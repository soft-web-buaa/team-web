// 空间声（2026-11-30，组长定的亮点之一：「听见校园」这几个字是真的听得见的）——戴耳机听：
//  · 方向：声音从正在放的那个地点来。镜头是耳朵：地点在画面左边，声音就在左耳；镜头转过去，声音跟着转（浏览器自带的 HRTF 声像）。
//  · 远近：镜头离那一处越远越轻（按真实米数衰减，但压过：整张盘一千多米，不压的话首页机位几乎听不见）。
//  · 隔墙：从耳朵（镜头）到声源这条三维的线上，低于屋顶（世界 y < 30 米，楼高已乘过竖向放大）的那一段穿过几栋楼——
//    用声场的墙图（soundfield.js 的 wall 那张，楼是 1）。高处俯看时视线从屋顶上越过去，不算隔墙；镜头压低到街上，才被楼挡住，
//    穿过一层墙高频就少一截（低通从 18 kHz 往下压，最低 900 Hz），像隔着楼听，「闷」。
//  · 进楼特写（地点页）、凑近看刻槽、刻的时候：声音就在眼前，回到正中、不压不滤（那时候听的是这段声音本身，不是它在校园里的位置）。
// 不是这个项目的录音本来就带的空间信息（单声道十秒），是按舞台此刻的样子实时摆出来的。
import * as THREE from 'three';

const EAR_H = 1.7;          // 米：耳朵离地多高
const ROOF = 30;            // 米（世界 y）：视线低于这个高度才可能被楼挡住

export function createSpatial(ctx, input, { wallAt }) {
  // 播放器 → 低通（隔墙）→ 声像（HRTF）→ 干声；另一路不过声像（正中时用），两路交叉淡入淡出
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 18000; lp.Q.value = 0.5;
  const pan = new PannerNode(ctx, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 1, rolloffFactor: 0, coneInnerAngle: 360 });
  const wet = ctx.createGain(), dry = ctx.createGain(), out = ctx.createGain();
  wet.gain.value = 0; dry.gain.value = 1; out.gain.value = 1;
  input.connect(lp);
  lp.connect(pan).connect(wet).connect(out);
  lp.connect(dry).connect(out);
  // 下雪（12-08）：新雪吸声，高频压下去一截，听着闷（audio.snowStep 每帧给雪量）
  const shelf = ctx.createBiquadFilter(); shelf.type = 'highshelf'; shelf.frequency.value = 2000; shelf.gain.value = 0;
  out.connect(shelf).connect(ctx.destination);
  const L = ctx.listener, f = new THREE.Vector3(), u = new THREE.Vector3(), tmp = new THREE.Vector3();
  const set = (p, v) => { if (p && p.setTargetAtTime) p.setTargetAtTime(v, ctx.currentTime, 0.06); };
  let k = 0, walls = 0, gain = 1;
  /** 每帧：camera、src（声源世界坐标，没有就 null）、near（true = 声音就在眼前，回正中）、dt */
  function step({ camera, src, near, dt }) {
    const want = src && !near ? 1 : 0;
    k += (want - k) * (1 - Math.exp(-dt / 0.6));
    set(wet.gain, k); set(dry.gain, 1 - k);
    if (!src) { set(lp.frequency, 18000); set(out.gain, 1); return; }
    // 耳朵：镜头的位置；朝向：镜头看的方向（声像左右跟着画面左右）
    camera.getWorldDirection(f); u.copy(camera.up).applyQuaternion(camera.quaternion);
    const c = camera.position;
    if (L.positionX) { set(L.positionX, c.x); set(L.positionY, c.y); set(L.positionZ, c.z); set(L.forwardX, f.x); set(L.forwardY, f.y); set(L.forwardZ, f.z); set(L.upX, u.x); set(L.upY, u.y); set(L.upZ, u.z); }
    else { L.setPosition(c.x, c.y, c.z); L.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); }
    // 声源：拉到离耳朵不远的一个点上（方向是真的，距离另算增益），HRTF 才有清楚的左右
    tmp.copy(src).sub(c);
    const d = tmp.length(), dir = tmp.normalize();
    const px = c.x + dir.x * 4, py = c.y + dir.y * 4, pz = c.z + dir.z * 4;
    if (pan.positionX) { set(pan.positionX, px); set(pan.positionY, py); set(pan.positionZ, pz); } else pan.setPosition(px, py, pz);
    // 远近：1 / (1 + d / 900)，再不低于 0.35（首页机位两千多米，原样衰减就听不见了）
    gain = Math.max(0.35, 1 / (1 + d / 900));
    // 隔墙：沿耳朵到声源的三维线每 6 米（水平）查一次墙图；只算这条线低于屋顶的那几段，连续是墙的算一栋；声源自己那栋楼不算
    const ex = c.x, ez = c.z, sx = src.x, sz = src.z, L2 = Math.hypot(sx - ex, sz - ez), n = Math.min(240, Math.ceil(L2 / 6));
    let w = 0, inWall = false;
    for (let i = 1; i < n; i++) {
      const t = i / n, y = c.y + (src.y - c.y) * t, x = ex + (sx - ex) * t, z = ez + (sz - ez) * t;
      const on = y < ROOF && Math.hypot(x - sx, z - sz) > 24 && wallAt(x, z);
      if (on && !inWall) w++;
      inWall = on;
    }
    walls += (w - walls) * (1 - Math.exp(-dt / 0.35));
    const cut = 18000 * Math.pow(0.42, walls * k);
    set(lp.frequency, Math.max(900, cut));
    set(out.gain, 1 - k + k * gain * (1 - 0.06 * Math.min(4, walls)));
  }
  return { step, snow: (s) => set(shelf.gain, -9 * s), get walls() { return walls; }, get k() { return k; }, get cutoff() { return lp.frequency.value; } };
}
export { EAR_H };
