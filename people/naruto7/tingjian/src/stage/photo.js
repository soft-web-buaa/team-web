// 听见校园 · 拍照（2026-11-30，组长：唱机上一个快门，点了有惊喜）。舞台停在这一刻，用平时那套渲染在原地连画 N 帧再平均，像长曝光。
// 每帧挪三样，叠出来就是照片里才有、平时画面没有的东西：
//   · 镜头在光圈里挪，对焦面不动：焦外是真的虚（越远越虚），代替平时后期加的移轴；
//   · 在一个像素以内挪：边缘没有锯齿；
//   · 太阳在一小片日轮里挪：影子边上有半影。
// 每帧照做到辉光为止，压色（OutputPass）和颗粒只在叠好以后做一次。挪法取 Halton 序列，同一刻拍两次是同一张。
// 拍的时候舞台不画（stage.js 的 frame 每帧交给 step），拍完还原机位、尺寸、太阳、移轴。
// 2026-11-30 先试过真路径追踪（three-gpu-pathtracer）：楼的颜色、窗、地面靠的着色器补丁它认不了，画出来比平时还差，编译还要半分钟，放弃了。
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// 各档：照片边长（像素）、至少叠几帧、最多叠几帧。显影至少演 MIN_MS（组长 11-30 定显影 A：相纸上就是正在叠的那张）：显卡快就在这段时间里多叠，照片更干净
export const SHOT = { high: { px: 2048, n: 128, max: 512 }, mid: { px: 1536, n: 64, max: 256 }, low: { px: 1024, n: 24, max: 64 } };
const MIN_MS = 3200, MAX_MS = 9000;
const CROP = 0.88;   // 照片取没被纸压住那一块正中、边长是短边 0.88 的正方形：四周让出一点，取景框（stage.js）也看得见
// 照片拍进去的那一块，在画布上的位置（像素，左上角起）；stage.js 的取景框和这里用同一个
export function frameOf(w, h, cover = 0, under = 0, crop = CROP) {
  const s = Math.min(w - cover, h - under) * crop;
  return { s, x: (w - cover - s) / 2, y: (h - under - s) / 2 };
}   // 慢设备：叠到 9 秒、至少 8 帧就收
const SUN_DEG = 1.2;      // 日轮的半角：真太阳 0.27°，微缩的影子要更软一点才看得出
const BUDGET = 28;        // 每一帧最多算多少毫秒，页面不卡

const halton = (i, b) => { let f = 1, r = 0; for (let k = i; k > 0; k = Math.floor(k / b)) { f /= b; r += f * (k % b); } return r; };
const disk = (u, v) => { const r = Math.sqrt(u), t = 2 * Math.PI * v; return [r * Math.cos(t), r * Math.sin(t)]; };

const AVG = new THREE.ShaderMaterial({
  uniforms: { tPrev: { value: null }, tCur: { value: null }, k: { value: 1 } },
  vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform sampler2D tPrev, tCur;\nuniform float k;\nvarying vec2 vUv;\nvoid main() { gl_FragColor = mix(texture2D(tPrev, vUv), texture2D(tCur, vUv), k); }',
  depthTest: false, depthWrite: false, blending: THREE.NoBlending,
});

// cover / under：右边那张纸、手机底部抽屉压住画布的像素。照片取没被压住那一块正中的正方形
export function createShot(G, { target, cover = 0, under = 0, tier = 'mid', aperture = 0.02, n, px, minMs = MIN_MS, preview = null, onDone, onFail }) {
  const r = G.renderer, cam = G.camera, comp = G.composer, sun = G.sun, grain = comp.passes.at(-1);
  const spec = SHOT[tier] || SHOT.mid, N = n || spec.n, MAXN = n || spec.max, P = px || spec.px;
  const cv = r.domElement, w = cv.clientWidth, h = cv.clientHeight;
  const keep = {
    pos: cam.position.clone(), view: cam.view ? { ...cam.view } : null, sun: sun.position.clone(),
    pr: comp._pixelRatio, cw: comp._width, ch: comp._height, tilt: [G.tiltH.enabled, G.tiltV.enabled],
    passes: comp.passes.map((p) => p.enabled),
  };
  const float = r.extensions.has('EXT_color_buffer_float') ? THREE.FloatType : THREE.HalfFloatType;
  const rt = (type) => new THREE.WebGLRenderTarget(P, P, { type, depthBuffer: false });
  const acc = [rt(float), rt(float)], ldr = rt(THREE.HalfFloatType), fin = rt(THREE.UnsignedByteType);
  const quad = new FullScreenQuad(AVG), out = new OutputPass();
  // preview：一块 2D 画布，每帧把叠到现在的样子画上去（相纸上的显影）
  const pv = preview ? new THREE.WebGLRenderTarget(preview.width, preview.height, { depthBuffer: false }) : null;
  const pvBuf = pv ? new Uint8Array(preview.width * preview.height * 4) : null;

  // 取景：没被压住那一块的中心，正方形边长取那一块的短边；和平时的视窗偏移叠在一起
  const f = frameOf(w, h, cover, under), s = f.s, x0 = cover / 2 + f.x, y0 = under / 2 + f.y;
  cam.setViewOffset(w, h, x0, y0, s, s);
  cam.updateProjectionMatrix();
  const base = cam.projectionMatrix.clone();
  cam.updateMatrixWorld();
  const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
  const F = Math.max(1, keep.pos.distanceTo(target)), A = F * aperture;
  const sd = keep.sun.clone().normalize(), su = new THREE.Vector3(), sv = new THREE.Vector3();
  su.crossVectors(sd, Math.abs(sd.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
  sv.crossVectors(sd, su);
  const sunR = keep.sun.length() * Math.tan((SUN_DEG * Math.PI) / 180);

  G.tiltH.enabled = G.tiltV.enabled = false;
  comp.passes.forEach((p) => { if (p instanceof OutputPass || p === grain) p.enabled = false; });
  comp.renderToScreen = false;
  comp.setPixelRatio(1); comp.setSize(P, P);
  grain.uniforms.uRes.value.set(P, P);

  let i = 0, t0 = performance.now(), dead = false;
  function sample() {
    const k = i + 1;
    const [lx, ly] = disk(halton(k, 2), halton(k, 3));
    const jx = halton(k, 5) - 0.5, jy = halton(k, 7) - 0.5;
    const [ox, oy] = disk(halton(k, 11), halton(k, 13));
    cam.position.copy(keep.pos).addScaledVector(right, lx * A).addScaledVector(up, ly * A);
    cam.updateMatrixWorld();
    // 镜头平移了，把视锥斜切回来，让对焦面上的点落在原处；再加上像素以内的抖动
    cam.projectionMatrix.copy(base);
    const e = cam.projectionMatrix.elements;
    e[8] -= (lx * A * base.elements[0]) / F + (jx * 2) / P;
    e[9] -= (ly * A * base.elements[5]) / F + (jy * 2) / P;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    sun.position.copy(keep.sun).addScaledVector(su, ox * sunR).addScaledVector(sv, oy * sunR);
    sun.updateMatrixWorld();
    r.shadowMap.needsUpdate = true;
    comp.render();
    const a = acc[i % 2], b = acc[(i + 1) % 2];
    AVG.uniforms.tPrev.value = a.texture; AVG.uniforms.tCur.value = comp.readBuffer.texture; AVG.uniforms.k.value = 1 / k;
    r.setRenderTarget(b); quad.render(r);
    i++;
  }
  function restore() {
    cam.position.copy(keep.pos);
    if (keep.view) cam.setViewOffset(keep.view.fullWidth, keep.view.fullHeight, keep.view.offsetX, keep.view.offsetY, keep.view.width, keep.view.height); else cam.clearViewOffset();
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    sun.position.copy(keep.sun); sun.updateMatrixWorld();
    [G.tiltH.enabled, G.tiltV.enabled] = keep.tilt;
    comp.passes.forEach((p, j) => { p.enabled = keep.passes[j]; });
    comp.renderToScreen = true;
    comp.setPixelRatio(keep.pr); comp.setSize(keep.cw, keep.ch);
    r.setRenderTarget(null);
    r.shadowMap.needsUpdate = true;
  }
  // 叠好的：压色、加颗粒，读回来画到一张 2D 画布上
  function develop() {
    const src = acc[i % 2];
    out.render(r, ldr, src);
    grain.renderToScreen = false;   // 拍的时候它停着，旗子还是上一次当最后一道时的「画到屏幕」
    grain.render(r, fin, ldr);
    const buf = new Uint8Array(P * P * 4);
    r.readRenderTargetPixels(fin, 0, 0, P, P, buf);
    const c = document.createElement('canvas'); c.width = c.height = P;
    toCanvas(buf, P, P, c);
    return c;
  }
  function toCanvas(buf, W, H, c) {
    const g = c.getContext('2d'), img = g.createImageData(W, H), row = W * 4;
    for (let y = 0; y < H; y++) img.data.set(buf.subarray((H - 1 - y) * row, (H - y) * row), y * row);
    for (let j = 3; j < img.data.length; j += 4) img.data[j] = 255;
    g.putImageData(img, 0, 0);
  }
  function drawPreview() {
    if (!pv || !i) return;
    out.render(r, pv, acc[i % 2]);
    r.readRenderTargetPixels(pv, 0, 0, pv.width, pv.height, pvBuf);
    toCanvas(pvBuf, pv.width, pv.height, preview);
  }
  const enough = () => { const el = performance.now() - t0; return i >= MAXN || (i >= N && el >= minMs) || (i >= 8 && el >= MAX_MS); };
  function dispose() { for (const t of [...acc, ldr, fin, pv].filter(Boolean)) t.dispose(); quad.dispose(); out.dispose(); }

  return {
    // 舞台每帧调一次：在时间预算里多叠几帧；叠够了就冲洗出来
    step() {
      if (dead) return;
      try {
        const t = performance.now();
        do sample(); while (!enough() && performance.now() - t < BUDGET);
        drawPreview();
        if (!enough()) return;
        const canvas = develop();
        restore(); dispose(); dead = true;
        onDone({ canvas, px: P, n: i, ms: Math.round(performance.now() - t0), aperture: A, focus: F });
      } catch (err) {
        try { restore(); dispose(); } catch { /* 已经坏了 */ }
        dead = true; onFail(err);
      }
    },
    progress: () => Math.min(1, i / N, (performance.now() - t0) / minMs),
  };
}
