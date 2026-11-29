// 声穹（2026-11-29）：把地面上的等时线立起来。点声源在空气里传出去是一个半球面：此刻半径 R = 343 米每秒 × 过了多久；
// 地面上一点离声源的「声程」D = 343 × 它的到达时刻（soundfield.js 的 a 通道：绕楼的路已经算在里面），
// 那一点头顶上的波前就在 √(R² − D²) 高处。楼背后声程比直线长，壳在那里往里瘪；楼缝里声程短，壳从缝里鼓出来。
//
// 做法：先算「多走的路」E = D − 直线距离（楼背后为正），在 256 格的网格上做高斯模糊（σ ≈ 28 米，一栋楼宽），
// 壳就是 ρ + E(ρ) = R·sin θ 的那一圈抬到 R·cos θ 高：顶点按经纬铺（经度是方位，纬度 θ 从顶到脚），每个顶点沿自己的方位迭代几步解出 ρ。
// 不模糊时每条射线各撞各的墙，壳脚碎成一片片；模糊后瘪和鼓都是顺的，量级还是真的（楼背后多绕几十米就瘪进几十米）。
// 纬线就是等时线：每 48 米一道（一个载波波长），壳脚和地面上那一圈圈纹接在一起。
// 录音每响一下（响度陡升）就从声源再发一层壳，最多六层同时在走；后发的只画壳脚那一圈和泡面（不画经纬），一层套一层也看得清。
// 白天是肥皂泡：薄膜干涉的虹彩只在掠射的边上看得见，墨线勾经纬；夜里是示波黄的光（过泛光）。背面（隔着壳看到的远侧）压暗，分得出里外。
// 高度不是一比一：一千米的半球会把镜头整个罩住，壳顶压到 R / (1 + R / 450)，像一只扣在盘上的碗。
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { FIELD, SOUND_C } from './soundfield.js';

const NA = 192, NL = 72, MAXSH = 6, LAMBDA = 48, RH = 450, LIFE = 920, NE = 256, SIG = 5;
const C = SOUND_C.toFixed(1);

/** 薄膜干涉（反射光）：cosI 入射角余弦，d 膜厚（纳米），n 膜的折射率。上表面反射有半波损失，反射率 ∝ sin²(δ/2)。螺钿和肥皂泡共用。 */
export const FILM = `
  vec3 film(float cosI, float d, float n) {
    float cosT = sqrt(max(0.0, 1.0 - (1.0 - cosI * cosI) / (n * n)));
    vec3 ph = 6.2831853 * (2.0 * n * d * cosT) / vec3(650.0, 532.0, 450.0);
    return 0.5 - 0.5 * cos(ph);
  }`;

// 多走的路：两遍可分离高斯（先横后竖），只在已到达的格子里平均。r = ΣE·w，g = Σw
const BLUR = `
  precision highp float;
  uniform sampler2D uS;
  uniform vec3 uFE;
  uniform vec2 uSrc, uDir;
  uniform float uFirst;
  varying vec2 vUv;
  void main() {
    float a0 = texture2D(uS, (uSrc - uFE.xy) * uFE.z).a;
    vec2 acc = vec2(0.0);
    float ws = 0.0;
    for (int i = -${3 * SIG}; i <= ${3 * SIG}; i++) {
      vec2 q = vUv + uDir * float(i);
      float w = exp(-float(i * i) / ${(2 * SIG * SIG).toFixed(1)});
      ws += w;
      if (uFirst > 0.5) {
        float a = texture2D(uS, q).a;
        vec2 p = uFE.xy + q / uFE.z;
        float on = a > 0.0 && q.x > 0.0 && q.y > 0.0 && q.x < 1.0 && q.y < 1.0 ? 1.0 : 0.0;
        acc += w * on * vec2(${C} * (a - a0) - distance(p, uSrc), 1.0);
      } else acc += w * texture2D(uS, q).rg;
    }
    gl_FragColor = vec4(acc / ws, 0.0, 1.0);
  }`;

const VS = `
  uniform sampler2D uE, uFM;
  uniform vec3 uFE;
  uniform vec2 uSrc;
  uniform float uR, uY0;
  attribute vec2 aP;
  varying vec3 vW, vO, vN;
  varying float vT, vPhi, vA, vU, vTh;
  vec2 ex(vec2 p) { vec2 e = texture2D(uE, (p - uFE.xy) * uFE.z).rg; return vec2(e.g > 0.02 ? e.r / e.g : 0.0, e.g); }
  void main() {
    float phi = aP.x * 6.2831853, th = aP.y * 1.5707963, u = sin(th), T = u * uR;
    vec2 dir = vec2(sin(phi), -cos(phi));
    float rho = T;
    vec2 e;
    for (int i = 0; i < 5; i++) { e = ex(uSrc + dir * rho); rho = mix(rho, max(0.0, T - clamp(e.x, 0.0, 0.45 * T + 8.0)), 0.75); }
    vec2 g = uSrc + dir * rho;
    float outside = texture2D(uFM, (g - uFE.xy) * uFE.z).b;
    vA = (1.0 - smoothstep(0.15, 0.7, outside)) * smoothstep(0.04, 0.3, e.y);
    float H = uR / (1.0 + uR / ${RH.toFixed(1)});
    vW = vec3(g.x, uY0 + H * cos(th), g.y);
    vN = normalize(vec3((g.x - uSrc.x) / (uR * uR + 1.0), (vW.y - uY0) / (H * H + 1.0), (g.y - uSrc.y) / (uR * uR + 1.0)));   // 扁球面的法线（瘪处不细算）
    vO = normalize(vec3(g.x - uSrc.x, (vW.y - uY0) * uR / max(H, 1.0), g.y - uSrc.y) + 1e-5);
    vT = T; vPhi = aP.x; vU = u; vTh = aP.y;
    gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
  }`;
const FS = `
  uniform float uAmp, uNight, uK, uTime, uFull;
  uniform vec3 uInk, uGold, uBoxC[3], uBoxU[3], uBoxV[3], uBoxCol[3];
  varying vec3 vW, vO, vN;
  varying float vT, vPhi, vA, vU, vTh;
  ${FILM}
  // 影棚三盏长条软箱在泡上的倒影（和 scene.js 盘面的 boxHit 同一套几何）
  float boxHit(int i, vec3 P, vec3 R, float soft) {
    vec3 C = uBoxC[i], U = uBoxU[i], V = uBoxV[i], N = normalize(cross(U, V));
    float d = dot(R, N);
    if (abs(d) < 1e-4) return 0.0;
    float t = dot(C - P, N) / d;
    if (t <= 0.0) return 0.0;
    vec3 Q = P + R * t - C;
    float u = abs(dot(Q, U) / dot(U, U)), v = abs(dot(Q, V) / dot(V, V));
    return (1.0 - smoothstep(1.0 - soft, 1.0 + soft, u)) * (1.0 - smoothstep(1.0 - soft * 2.0, 1.0 + soft * 2.0, v));
  }
  // 线宽取「w 个像素」和「m（一个周期的几分之几）」里大的那个：远看不细到断，近看是 2.8 米宽的一道
  float line(float v, float w, float m) { float f = abs(fract(v + 0.5) - 0.5), fw = fwidth(v), e = max(w * fw, m); return 1.0 - smoothstep(e, e + 1.3 * fw, f); }
  void main() {
    float k = uK * uAmp * vA;
    if (k < 0.004) discard;
    vec3 V = normalize(cameraPosition - vW);
    float c = dot(vO, V), near = c > 0.0 ? 1.0 : 0.38, ac = abs(c);
    float fres = pow(1.0 - ac, 3.0);
    float lat0 = line(vT / ${LAMBDA.toFixed(1)}, 0.6, ${(1.4 / LAMBDA).toFixed(4)}), lat = lat0 * uFull;
    float mer = line(vPhi * 24.0, 0.5, 0.0) * smoothstep(0.05, 0.3, vU) * uFull;
    float foot = smoothstep(0.93, 1.0, vU);                 // 壳脚：此刻声音正走到的那一圈
    // 肥皂泡：顶上膜薄（排液），往下变厚，再带一点慢慢转的涡
    float d = 200.0 + 300.0 * vTh + 70.0 * sin(vPhi * 18.85 + vTh * 9.0 + uTime * 0.6) * sin(vTh * 14.0 - uTime * 0.4);
    vec3 irid = film(ac, d, 1.33);
    float day = k * (1.0 - uNight) * near;
    float aInk = day * (0.78 * lat + 0.42 * mer) * (1.0 - 0.6 * foot);
    float aSheen = day * (0.03 + 0.3 * fres), aFoot = day * foot * lat0;
    vec3 col = uInk * aInk + mix(vec3(0.95), irid * 1.2, 0.55) * aSheen + uGold * 1.3 * aFoot;
    // 倒影：膜的反射率本身就是虹彩（薄膜两面反射叠起来，峰值约 15%），照着软箱就是一条条带彩边的亮带
    vec3 Nf = gl_FrontFacing ? vN : -vN, Rf = reflect(-V, Nf);
    vec3 box = vec3(0.0);
    for (int i = 0; i < 3; i++) box += uBoxCol[i] * boxHit(i, vW, Rf, 0.12);
    vec3 refl = box * mix(vec3(0.55), irid, 0.75) * 0.011 * k * (1.0 - 0.85 * uNight) * near;
    col += refl;
    vec3 glow = uGold * k * uNight * near * (1.15 * lat + 0.42 * mer + 0.16 * fres + 1.4 * foot * lat0 + 0.03);
    gl_FragColor = vec4(col + glow, min(1.0, aInk + aSheen * 0.6 + aFoot * 0.8 + dot(refl, vec3(0.1))));
  }`;

/** 建声穹：挂在 scene 上，跟着 field（createField 的返回值）走。y0 是壳脚的高度（区块地面）。 */
export function createDome(renderer, scene, field, { y0 = 10, night, studio = [] } = {}) {
  if (!field.ok) return { ok: false, pulse() {}, step() {}, shells: () => [] };
  const n = (NA + 1) * (NL + 1), aP = new Float32Array(n * 2), idx = [];
  for (let j = 0; j <= NL; j++) for (let i = 0; i <= NA; i++) { const q = j * (NA + 1) + i; aP[q * 2] = i / NA; aP[q * 2 + 1] = j / NL; }
  for (let j = 0; j < NL; j++) for (let i = 0; i < NA; i++) { const a = j * (NA + 1) + i, b = a + 1, c = a + NA + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute('aP', new THREE.BufferAttribute(aP, 2));
  geo.setIndex(idx);
  const rtOpt = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false };
  const rtE = [new THREE.WebGLRenderTarget(NE, NE, rtOpt), new THREE.WebGLRenderTarget(NE, NE, rtOpt)];
  const blur = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: BLUR,
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { uS: { value: null }, uFE: FIELD.ext, uSrc: { value: new THREE.Vector2() }, uDir: { value: new THREE.Vector2() }, uFirst: { value: 1 } },
  });
  const quad = new FullScreenQuad(blur);
  const time = { value: 0 };
  const shells = Array.from({ length: MAXSH }, () => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        uE: { value: rtE[1].texture }, uFE: FIELD.ext, uFM: { value: field.mask }, uK: FIELD.k, uGold: FIELD.col, uNight: night || { value: 0 }, uTime: time,
        uSrc: { value: new THREE.Vector2() }, uR: { value: 0 }, uY0: { value: y0 }, uAmp: { value: 0 }, uFull: { value: 1 },
        uInk: { value: new THREE.Color('#24304A') },
        uBoxC: { value: studio.map((b) => b.C) }, uBoxU: { value: studio.map((b) => b.U) }, uBoxV: { value: studio.map((b) => b.V) },
        uBoxCol: { value: studio.map((b) => new THREE.Vector3(b.color.r, b.color.g, b.color.b).multiplyScalar(b.i)) },
      },
    });
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false; m.visible = false; m.renderOrder = 6;
    scene.add(m);
    return { m, u: mat.uniforms, t: 0, amp: 0, on: false };
  });
  let gen = -1;
  /** 从声源再发一层壳（a：这一下的响度 0–1）。六层都在走时顶掉走得最远的那层。 */
  function pulse(a, full = false) {
    const s = shells.find((x) => !x.on) || shells.reduce((p, x) => (x.t < p.t ? x : p));
    Object.assign(s, { t: FIELD.now.value, amp: a, on: true });
    s.u.uFull.value = full ? 1 : 0;
  }
  function step(dt) {
    if (field.gen !== gen) { gen = field.gen; for (const s of shells) s.on = false; if (field.active) pulse(1, true); }
    const at = field.at, now = FIELD.now.value;
    time.value += dt;
    let any = false;
    for (const s of shells) {
      // 半径从声源那一格起跳算起（探测脉冲要一会儿才过门槛）：壳脚才正好落在地面的波前上
      const R = SOUND_C * (now - s.t - 0.1);
      if (!field.active || R > LIFE) s.on = false;
      s.m.visible = s.on && !!at && FIELD.k.value > 0.01 && R > 0;
      if (!s.m.visible) continue;
      any = true;
      s.u.uSrc.value.set(at[0], at[1]);
      s.u.uR.value = R;
      s.u.uAmp.value = s.amp * THREE.MathUtils.smoothstep(R, 0, 60) * (1 - THREE.MathUtils.smoothstep(R, LIFE * 0.6, LIFE));
    }
    if (!any) return;
    // 多走的路每帧重算一次（头五秒到达时刻还在长）：两遍 256² 的模糊，很便宜
    const prev = renderer.getRenderTarget();
    blur.uniforms.uSrc.value.set(at[0], at[1]);
    blur.uniforms.uFirst.value = 1; blur.uniforms.uS.value = FIELD.tex.value; blur.uniforms.uDir.value.set(1 / NE, 0);
    renderer.setRenderTarget(rtE[0]); quad.render(renderer);
    blur.uniforms.uFirst.value = 0; blur.uniforms.uS.value = rtE[0].texture; blur.uniforms.uDir.value.set(0, 1 / NE);
    renderer.setRenderTarget(rtE[1]); quad.render(renderer);
    renderer.setRenderTarget(prev);
  }
  return { ok: true, pulse, step, shells: () => shells.filter((s) => s.on).map((s) => ({ R: SOUND_C * (FIELD.now.value - s.t - 0.1), amp: s.amp })) };
}
