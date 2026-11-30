// 听见校园 · 舞台上的克拉尼沙画（2026-11-30）：sand 模式下，校园收到盘下面，唱片上盖一块中心用螺母夹住、外沿自由的圆板，沙撒在板上。
// 物理和振型表都在 lib/chladni.js（板方程解出，有回归 npm run check:chladni）；这里只把板半径 1 放大到盘半径 RP，每帧走几步，把沙画成点。
// 板是深色阳极氧化铝：浅色的沙在上面才看得清节线。沙不跟着盘转：进 sand 模式时 stage.js 先停马达。
import * as THREE from 'three';
import { table, drive, loudest, sprinkle, step } from '../lib/chladni.js';

const DAY = new THREE.Color('#E8DCC2'), NIGHT = new THREE.Color('#9A8F7A');

export function createSand({ scene, RP, y = 20, n = 14000 }) {
  let T = null, S = null, parts = null, f = 0, info = null, moving = 0, want = false, loading = null, k = 0;
  const group = new THREE.Group();
  group.name = 'sand'; group.visible = false;
  scene.add(group);
  // 板：比唱片小一圈，唱片的黑边还露着，看得出是放上去的
  const plateMat = new THREE.MeshStandardMaterial({ color: '#1C1F25', metalness: 0.75, roughness: 0.42, transparent: true, opacity: 0 });
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(RP * 0.985, RP * 0.985, 4, 192), plateMat);
  plate.position.y = y - 2;
  plate.receiveShadow = true;
  // 螺母：板心夹住那一圈（半径 = 板半径 × eps，表来了再按表放大）
  const nutMat = new THREE.MeshStandardMaterial({ color: '#B9BEC4', metalness: 0.9, roughness: 0.3, transparent: true, opacity: 0 });
  const nut = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 6), nutMat);
  nut.castShadow = true;
  const pos = new Float32Array(n * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color: DAY.clone(), size: 1.5, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false; pts.renderOrder = 5;
  group.add(plate, nut, pts);

  const load = () => loading || (loading = fetch(`${import.meta.env.BASE_URL}data/chladni.json`).then((r) => r.json()).then((j) => {
    T = table(j);
    const a = T.eps * RP * 0.985;
    nut.scale.set(a, 10, a); nut.position.y = y + 5;
    if (f) tune(f);
  }));
  // 撒一层新沙（换频率不重撒：沙画从上一个图形挪到下一个，也是看点）
  const pour = () => { if (T) { S = sprinkle(T, n); paint(); } };
  function tune(freq) {
    f = freq > 0 ? freq : 0;
    if (!T) return;
    parts = f ? drive(T, f) : null;
    info = parts ? loudest(parts) : null;
  }
  function paint() {
    const s = RP * 0.985;
    for (let i = 0; i < S.n; i++) {
      const j = i * 3;
      if (S.on[i]) { pos[j] = S.x[i] * s; pos[j + 1] = y + 0.6; pos[j + 2] = S.y[i] * s; } else pos[j + 1] = -1e5;
    }
    geo.attributes.position.needsUpdate = true;
  }
  // on：舞台在 sand 模式、校园已经收下去；板和沙一起淡入淡出，淡完才停算
  function tick(dt, on, dark) {
    if (on && !want) { want = true; load().then(() => { if (want && !S) pour(); }); }
    if (!on) want = false;
    const goal = on && S ? 1 : 0;
    k += (goal - k) * Math.min(1, dt / 0.4);
    if (Math.abs(goal - k) < 0.01) k = goal;
    group.visible = k > 0;
    plateMat.opacity = nutMat.opacity = mat.opacity = k;
    plateMat.transparent = nutMat.transparent = k < 1;
    mat.color.copy(dark ? NIGHT : DAY);
    if (!group.visible || !S) return;
    moving = 0;
    if (parts) { const m = Math.max(1, Math.min(4, Math.round(dt * 120))); for (let s = 0; s < m; s++) moving = step(T, S, parts); }
    paint();
  }
  // 给页面看的：这个频率落在哪个振型上、第二响的是谁、沙还在不在动
  function state() {
    if (!T) return { ready: false, f };
    let left = 0;
    if (S) for (let i = 0; i < S.n; i++) left += S.on[i];
    const o = { ready: true, f, n: S ? S.n : 0, left, moving };
    if (info) Object.assign(o, { k: { n: info.k.n, m: info.k.m, f: info.k.f }, gain: info.gain, mix: info.mix, with: { n: info.with.n, m: info.with.m, f: info.with.f } });
    return o;
  }
  const modes = () => (T ? T.modes.map((x) => ({ n: x.n, m: x.m, f: x.f })) : []);
  return { load, tune, pour, tick, state, modes, get visible() { return group.visible; } };
}
