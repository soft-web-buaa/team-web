// 听见校园 · 快门（2026-11-30，组长：唱机上一个快门，不说话，点了有惊喜；要有质感，也许是全站质感的入口）。
// 坐在盘心标签外圈（校园和刻纹带之间那一圈）：宽屏放正东（组长定的 9 号位），手机和窄桌面放东南（各种屏幕都不被界面压住的那一段，
// .e2e/tmp/ring-scan.mjs 在 7 种屏幕上量的）。位置和大小由 stage.js 按版式挑，这里只管样子和动作。
// 样子：一圈深色阳极氧化的座 + 一颗缎面铝的车削钮（顶面一圈圈走刀纹、侧面一段滚花，和盘沿同一套铝）+ 正中一颗示波黄珐琅点 + 座沿一道示波黄细线。
// 按下去沉 2.4，松手弹回。不写字。把人领过去靠三样（组长 11-30 定一起用）：光（一道高光从钮面扫过，是画面里唯一会自己闪的金属件）、
// 时机（stage.js：开场立起来以后、整点换完盘以后、没人动的时候）、取景框（stage.js：鼠标停在钮上浮出照片那一块；手机没有悬停，扫光时闪一下）。
import * as THREE from 'three';

export const SHUTTER_R = 15;

// 钮的车削轮廓（半径, 高），从下往上排（LatheGeometry 按这个方向定正面朝外；11-30 第一版从上往下排，面朝里，看着像个洞）：
// 底下收一点进座里，侧面直上，外沿圆角，顶面微微鼓起，正中一口浅井放珐琅点
const PROF = [[15.6, 0], [15, 1.2], [15, 6.8], [14.6, 7.6], [13.2, 8.3], [9, 8.8], [3.8, 8.9], [3.4, 8.0]];

// 车削纹（凹凸贴图）：LatheGeometry 的 uv 是 u 绕一圈、v = 轮廓第 k 个点 / (点数 − 1)；贴图 v 朝上
function turned() {
  const n = PROF.length - 1, W = 1024, H = 512, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d'), Y = (v) => (1 - v) * H;
  g.fillStyle = '#808080'; g.fillRect(0, 0, W, H);
  // 顶面（第 4–6 点）：一圈圈走刀纹
  for (let k = 0, y = Y(6 / n); y < Y(4 / n); k++, y += 3) { g.fillStyle = k % 2 ? '#9C9C9C' : '#646464'; g.fillRect(0, y, W, 2); }
  // 侧面（第 1–2 点）：滚花
  const y0 = Y(2 / n) + 2, y1 = Y(1 / n) - 2;
  for (let i = 0; i < 160; i++) {
    const x = (i / 160) * W;
    g.fillStyle = '#E8E8E8'; g.fillRect(x, y0, W / 320, y1 - y0);
    g.fillStyle = '#202020'; g.fillRect(x + W / 320, y0, W / 320, y1 - y0);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

export function buildShutter({ scene, r = 712, y = 0.5, scope = '#E6BE3A' }) {
  const R = SHUTTER_R, group = new THREE.Group();
  group.name = 'shutter'; group.visible = false;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(R + 7, R + 8.5, 3.2, 72), new THREE.MeshStandardMaterial({ color: '#1B1E24', metalness: 0.8, roughness: 0.38 }));
  collar.position.y = 1.6; collar.castShadow = collar.receiveShadow = true;
  const lineMat = new THREE.MeshStandardMaterial({ color: scope, emissive: scope, emissiveIntensity: 0.18, metalness: 0.6, roughness: 0.3 });
  const line = new THREE.Mesh(new THREE.TorusGeometry(R + 6.2, 0.45, 8, 120), lineMat);
  line.rotation.x = -Math.PI / 2; line.position.y = 3.25;
  const U = { uG: { value: -30 }, uGk: { value: 0 } };
  // 缎面铝：和盘沿（scene.js 的 lip）同一个金属度和粗糙度，偏亮一点，深色的盘心上一眼看得出是一颗钮
  const alu = new THREE.MeshPhysicalMaterial({ color: '#E3E6EA', metalness: 0.7, roughness: 0.3, clearcoat: 0.3, clearcoatRoughness: 0.2, bumpMap: turned(), bumpScale: 0.6 });
  // 扫过的高光：钮的本地坐标里一条斜着的亮带，从一边移到另一边；顶面亮、侧面淡一点
  alu.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec3 vLoc;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLoc = position;');
    sh.fragmentShader = 'varying vec3 vLoc;\nuniform float uG, uGk;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n  float sB = vLoc.x * 0.8 + vLoc.z * 0.6;\n  totalEmissiveRadiance += vec3(1.0, 0.96, 0.88) * uGk * exp(-pow(sB - uG, 2.0) / 14.0) * (0.35 + 0.65 * smoothstep(4.0, 8.0, vLoc.y));');
  };
  const btn = new THREE.Mesh(new THREE.LatheGeometry(PROF.map(([a, b]) => new THREE.Vector2(a, b)), 120), alu);
  btn.position.y = 2.6; btn.castShadow = true;
  // 珐琅点：示波黄（全站「能动、正在」的那个颜色），夜里亮一点，暗处也找得到
  const dotMat = new THREE.MeshStandardMaterial({ color: scope, emissive: scope, emissiveIntensity: 0.35, metalness: 0.1, roughness: 0.22 });
  const dot = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 1, 40), dotMat);
  dot.position.y = 7.8;
  btn.add(dot);
  group.add(collar, line, btn);
  scene.add(group);

  let psi = null, rad = r, pressed = false, sink = 0, shownK = 0, glintT = null, size = 1;
  return {
    group,
    get shown() { return shownK > 0.5; },
    get glinting() { return glintT != null; },
    get size() { return size; },
    setPsi(p, rr = r) { if (p === psi && rr === rad) return; psi = p; rad = rr; group.position.set(Math.sin(p) * rad, y, -Math.cos(p) * rad); },
    press(on) { pressed = !!on; },
    // 手机上盘面小：钮放大才看得见（点的范围另按屏幕像素算，stage.js 的 hitShutter）
    setSize(k) { size = k; },
    glint(now) { if (glintT == null) glintT = now; },
    // show：该不该在（首页、开场立起来以后、不在拍）；reduced：减少动效时不扫光、不弹。返回这一帧钮有没有变（出现、按下）：变了 stage.js 要重画阴影
    update(now, dt, { show, reduced, night = 0 }) {
      const k0 = shownK, s0 = sink;
      shownK += ((show ? 1 : 0) - shownK) * (reduced ? 1 : Math.min(1, dt / 0.3));
      if (Math.abs(shownK - (show ? 1 : 0)) < 0.01) shownK = show ? 1 : 0;
      group.visible = shownK > 0;
      group.scale.setScalar(Math.max(0.001, shownK) * size);
      sink += ((pressed ? 2.4 : 0) - sink) * (reduced ? 1 : Math.min(1, dt / (pressed ? 0.035 : 0.09)));
      btn.position.y = 2.6 - sink;
      dotMat.emissiveIntensity = 0.35 + 1.2 * night;
      lineMat.emissiveIntensity = 0.18 + 0.5 * night;
      if (glintT != null) {
        const k = (now - glintT) / 900;
        if (k >= 1 || reduced) { glintT = null; U.uGk.value = 0; }
        else { U.uG.value = -24 + 48 * k; U.uGk.value = Math.sin(Math.PI * k) * 1.8; }
      }
      return Math.abs(shownK - k0) > 1e-4 || Math.abs(sink - s0) > 1e-3;
    },
  };
}
