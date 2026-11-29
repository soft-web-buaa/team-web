// 换片（2026-11-29，组长：换片从侧面切进来，旧唱机换片都是从侧面；做好做细）
// 像点唱机：底座后沿一排「钟点片仓」，二十四格，一格一个钟点，格里立着那个钟点的片（亚克力，侧边透光，颜色是那个钟点的天色；
// 片的高矮是那个钟点馆里留下了几段——夜里两点到五点、十点那几格是空的）。正在盘上的那个钟点，格是空的，格底亮一粒示波黄的灯。
// 换盘：唱臂抬起回架 → 片仓里要换的那一格的片沉下去（取片）→ 一张玻璃片从西边画外平着滑进来，悬在屋顶上方；
// 片的前沿外面立着一道光幕，光幕扫过的地方，光就换成新钟点的（stage.js 让这一帧画两遍：光幕西边用新钟点的光、东边还是旧的，
// 靠一块全局裁剪面分开，见 scene.js 的 SplitPass）——窗灯一路亮过去、影子一路转过去。片停在盘心上方，落下、化进盘里，
// 钟点牌换字；旧的那张回到它那一格。整点自己换的时候两头的光几乎一样，就不分两遍画，只有片和光幕。
import * as THREE from 'three';

const TAU = Math.PI * 2;
/** 片仓那一排的位置（世界米）：x0 是第 0 格（零点）的中心，dx 格距，z 在底座后沿。scene.js 在底座顶面上印格下的钟点数字 */
export const INDEX = { x0: -506, dx: 25, z: -1136, n: 24 };
const BRANCH = [...'子丑寅卯辰巳午未申酉戌亥'];
const CN = [...'〇一二三四五六七八九'];
const cnNum = (n) => (n < 10 ? CN[n] : n === 10 ? '十' : n < 20 ? `十${CN[n - 10]}` : `${CN[Math.floor(n / 10)]}十${n % 10 ? CN[n % 10] : ''}`);
const FONT = '"Zhuque", "Noto Serif CJK SC", "STFangsong", "FangSong", serif';
const BOX = `
  uniform vec3 uBoxC[3], uBoxU[3], uBoxV[3], uBoxCol[3];
  float boxHit(int i, vec3 P, vec3 R, float soft) {
    vec3 C = uBoxC[i], U = uBoxU[i], V = uBoxV[i], N = normalize(cross(U, V));
    float d = dot(R, N);
    if (abs(d) < 1e-4) return 0.0;
    float t = dot(C - P, N) / d;
    if (t <= 0.0) return 0.0;
    vec3 Q = P + R * t - C;
    float u = abs(dot(Q, U) / dot(U, U)), v = abs(dot(Q, V) / dot(V, V));
    return (1.0 - smoothstep(1.0 - soft, 1.0 + soft, u)) * (1.0 - smoothstep(1.0 - soft * 2.0, 1.0 + soft * 2.0, v));
  }`;

export function buildChanger({ scene, RP, LABEL_R, PLINTH, STUDIO, scope, hourColor, plateText }) {
  const DR = RP - 30, top = PLINTH.top;
  const ease3 = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  const seg = (t, a, b) => ease3(Math.min(1, Math.max(0, (t - a) / (b - a))));

  // —— 片仓：黑玻璃的槽、两条拉丝铝的边、二十四片、一粒灯 ——
  const idx = new THREE.Group();
  const W = INDEX.dx * INDEX.n + 18, cxI = INDEX.x0 + (INDEX.dx * (INDEX.n - 1)) / 2;
  const glassM = new THREE.MeshPhysicalMaterial({ color: '#0A0C11', roughness: 0.1, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 });
  const railM = new THREE.MeshStandardMaterial({ color: '#B9BEC6', metalness: 0.9, roughness: 0.3 });
  const trough = new THREE.Mesh(new THREE.BoxGeometry(W, 1.4, 30), glassM);
  trough.position.set(cxI, top + 0.7, INDEX.z);
  idx.add(trough);
  for (const s of [-1, 1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(W + 6, 3.2, 2.2), railM); r.position.set(cxI, top + 1.6, INDEX.z + s * 16); r.castShadow = true; idx.add(r); }
  const plateGeo = new THREE.BoxGeometry(2.6, 1, 21).translate(0, 0.5, 0);
  const plateMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const plates = new THREE.InstancedMesh(plateGeo, plateMat, INDEX.n);
  plates.frustumCulled = false;
  idx.add(plates);
  const led = new THREE.Mesh(new THREE.SphereGeometry(2.4, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(scope).multiplyScalar(3), toneMapped: false }));
  idx.add(led);
  scene.add(idx);
  const hCol = Array.from({ length: INDEX.n }, (_, h) => hourColor(h));
  let counts = new Array(INDEX.n).fill(0), list = null;
  const hourOf = (e) => { const m = /T(\d\d):/.exec(e.at || ''); return m ? +m[1] : null; };
  const plateH = (h) => { const mx = Math.max(1, ...counts); return counts[h] ? 7 + 30 * Math.sqrt(counts[h] / mx) : 1.6; };

  // —— 玻璃片：一片薄玻璃（刻纹、钟点字是磨砂的），边上一圈黄铜；天色是新钟点的 ——
  const C = 2048, cv = document.createElement('canvas');
  cv.width = cv.height = C;
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 8;
  function paint(h) {
    const g = cv.getContext('2d'), k = C / 2 / DR;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, C, C);
    g.translate(C / 2, C / 2);
    const ring = (r, w, a) => { g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = w; g.beginPath(); g.arc(0, 0, r * k, 0, TAU); g.stroke(); };
    for (let r = LABEL_R + 46; r < DR - 22; r += 5.5) ring(r, 1, 0.06 + 0.035 * Math.sin(r * 0.37));   // 刻纹
    for (const r of [DR - 8, DR - 12, DR - 16]) ring(r, 1.6, 0.5);                                  // 引入纹
    ring(LABEL_R + 40, 2, 0.55); ring(LABEL_R - 6, 1.2, 0.45); ring(LABEL_R - 58, 1.2, 0.45);
    // 二十四道钟点刻度（北边是这张片的钟点，顺时针），每两道一个地支
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < 24; i++) {
      const a = -Math.PI / 2 + (i / 24) * TAU, long = i % 2 === 0;
      g.strokeStyle = `rgba(255,255,255,${long ? 0.8 : 0.45})`; g.lineWidth = long ? 2.4 : 1.4;
      const r0 = LABEL_R + 8, r1 = LABEL_R + (long ? 34 : 22);
      g.beginPath(); g.moveTo(Math.cos(a) * r0 * k, Math.sin(a) * r0 * k); g.lineTo(Math.cos(a) * r1 * k, Math.sin(a) * r1 * k); g.stroke();
      if (long) {
        const hh = (h + i) % 24;
        g.save(); g.rotate(a); g.translate((LABEL_R + 62) * k, 0); g.rotate(Math.PI / 2);
        g.font = `${(i === 0 ? 30 : 17) * k}px ${FONT}`;
        g.fillText(BRANCH[Math.floor(((hh + 1) % 24) / 2)], 0, 0);
        g.restore();
      }
    }
    // 钟点字：沿北边那段弧，和钟点牌同一处、同样大（落下来正好叠在牌上）
    const text = [...plateText(h)], size = 30, gap = size * 1.3, r = LABEL_R - 32;
    g.font = `${size * k}px ${FONT}`;
    text.forEach((ch, i) => {
      const a = -Math.PI / 2 + ((i - (text.length - 1) / 2) * gap) / r;
      g.save(); g.rotate(a); g.translate(r * k, 0); g.rotate(Math.PI / 2); g.fillText(ch, 0, 0); g.restore();
    });
    // 外圈一行小字
    const outer = [...`学院路馆藏 · 二十四片之${cnNum(h)} · ${plateText(h)} · 刻声 · `];
    g.font = `${13 * k}px ${FONT}`; g.fillStyle = 'rgba(255,255,255,0.6)';
    const ro = DR - 30, st = (14 * 1.25) / ro;
    outer.forEach((ch, i) => { const a = -Math.PI / 2 + Math.PI * 0.62 + i * st; g.save(); g.rotate(a); g.translate(ro * k, 0); g.rotate(Math.PI / 2); g.fillText(ch, 0, 0); g.restore(); });
    tex.needsUpdate = true;
  }
  const discU = {
    uTex: { value: tex }, uSky0: { value: new THREE.Color() }, uSky1: { value: new THREE.Color() }, uGold: { value: new THREE.Color(scope) },
    uK: { value: 0 }, uNight: { value: 0 }, uFlash: { value: 0 },
    uBoxC: { value: STUDIO.map((b) => b.C) }, uBoxU: { value: STUDIO.map((b) => b.U) }, uBoxV: { value: STUDIO.map((b) => b.V) },
    uBoxCol: { value: STUDIO.map((b) => new THREE.Vector3(b.color.r, b.color.g, b.color.b).multiplyScalar(b.i)) },
  };
  const discMat = new THREE.ShaderMaterial({
    uniforms: discU, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec2 vUv; varying vec3 vW; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `
      uniform sampler2D uTex; uniform vec3 uSky0, uSky1, uGold; uniform float uK, uNight, uFlash;
      varying vec2 vUv; varying vec3 vW;
      ${BOX}
      void main() {
        vec2 q = vUv * 2.0 - 1.0; float r = length(q);
        if (r > 1.0 || uK < 0.003) discard;
        vec3 V = normalize(cameraPosition - vW), N = vec3(0.0, gl_FrontFacing ? 1.0 : -1.0, 0.0);
        float ct = abs(dot(N, V)), fres = 0.04 + 0.96 * pow(1.0 - ct, 5.0);
        vec3 R = reflect(-V, N), box = vec3(0.0);
        for (int i = 0; i < 3; i++) box += uBoxCol[i] * boxHit(i, vW, R, 0.1);
        float frost = texture2D(uTex, vUv).a;
        // 玻璃的颜色：新钟点的天色，往边上越厚越浓；磨砂的刻纹和字在夜里是亮的（侧边打进来的光被磨砂面散出来）
        vec3 tint = mix(uSky1, uSky0, smoothstep(0.2, 1.0, r));
        float body = 0.035 + 0.16 * smoothstep(0.8, 1.0, r);
        vec3 refl = box * fres * 0.018;
        vec3 col = tint * body * (1.0 - 0.5 * uNight) + refl + vec3(1.0, 0.98, 0.94) * frost * mix(0.55, 1.6, uNight)
                 + uGold * (uFlash * 3.0 + 0.4 * uNight) * smoothstep(0.975, 1.0, r);
        float a = clamp(body * 0.9 + frost * 0.7 + dot(refl, vec3(0.3)) + 0.15 * fres, 0.0, 1.0);
        gl_FragColor = vec4(col, a) * uK;
      }`,
  });
  const disc = new THREE.Group();
  const face = new THREE.Mesh(new THREE.CircleGeometry(DR, 192).rotateX(-Math.PI / 2), discMat);
  face.renderOrder = 7;
  const brass = new THREE.MeshStandardMaterial({ color: '#C9AE72', metalness: 1, roughness: 0.28, emissive: new THREE.Color(scope), emissiveIntensity: 0, transparent: true });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(DR, 3.2, 10, 320).rotateX(Math.PI / 2), brass);
  rim.castShadow = true;
  disc.add(face, rim);
  disc.visible = false;
  scene.add(disc);

  // —— 光幕：一道竖着的光，立在片的前沿外面，从屋顶一直垂到地面；底下贴着地面那一道最亮 ——
  const curU = { uCol: { value: new THREE.Color() }, uK: { value: 0 }, uNight: { value: 0 }, uT: { value: 0 } };
  const curtain = new THREE.Mesh(new THREE.PlaneGeometry(3400, 340).rotateY(Math.PI / 2).translate(0, top + 170, 0), new THREE.ShaderMaterial({
    uniforms: curU, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `
      uniform vec3 uCol; uniform float uK, uNight, uT; varying vec3 vW;
      void main() {
        float y = vW.y, z = vW.z;
        float ends = smoothstep(1250.0, 700.0, abs(z));
        float fall = exp(-max(0.0, y - 10.0) / 18.0) * smoothstep(${(top - 2).toFixed(1)}, ${(top + 6).toFixed(1)}, y);
        float line = exp(-pow((y - 10.5) / 2.2, 2.0)) + 0.6 * exp(-pow((y - ${(top + 1).toFixed(1)}) / 2.0, 2.0));
        float streak = 0.7 + 0.3 * sin(z * 0.043 + uT * 2.7) * sin(z * 0.011 - uT * 1.1);
        float I = uK * ends * (fall * 0.14 * streak + line * 0.9) * mix(0.5, 1.3, uNight);
        gl_FragColor = vec4(uCol * I, 1.0);
      }`,
  }));
  curtain.visible = false;
  curtain.renderOrder = 8;
  scene.add(curtain);

  let st = null, time = 0;
  /** 开始换：to 新钟点、from 旧钟点（在盘上的那张）；B 是新钟点的配色（tokensAt 的样子）。 */
  function begin(to, from, B, nightB) {
    st = { to, from };
    paint(to);
    discU.uSky0.value.setRGB(B.bg0[0] / 255, B.bg0[1] / 255, B.bg0[2] / 255, THREE.SRGBColorSpace);
    discU.uSky1.value.setRGB(B.bg1[0] / 255, B.bg1[1] / 255, B.bg1[2] / 255, THREE.SRGBColorSpace);
    discU.uNight.value = curU.uNight.value = nightB;
    curU.uCol.value.setRGB(B.light.col[0] / 255, B.light.col[1] / 255, B.light.col[2] / 255, THREE.SRGBColorSpace).lerp(new THREE.Color(scope), 0.45);
  }
  function end() { st = null; disc.visible = curtain.visible = false; }
  /** 换盘这一帧：t 是换了多久（毫秒），cx 片心的 x，wipe 光幕的 x */
  function swapStep(t, cx, wipe) {
    if (!st) return;
    const k = Math.min(1, Math.max(0, (t - 900) / 3400));
    const land = seg(t, 4300, 5000);
    disc.visible = t > 900 && land < 1;
    disc.position.set(cx, 110 - 70 * land, 0);
    disc.rotation.set(0, 0.22 * (1 - k) * (1 - k), 0.035 * (1 - k));
    discU.uK.value = Math.min(1, (t - 900) / 300) * (1 - land);
    discU.uFlash.value = Math.exp(-Math.pow((t - 4550) / 220, 2));
    brass.opacity = discU.uK.value;
    brass.emissiveIntensity = 0.4 * discU.uNight.value + 2.4 * discU.uFlash.value;
    curtain.visible = t > 900 && t < 5100;
    curtain.position.x = wipe;
    curU.uK.value = Math.min(1, (t - 900) / 400) * (1 - seg(t, 4500, 5100));
  }
  /** 只在 SplitPass 里用：旧钟点那一遍不画片和光幕（它们是新钟点的东西，只画一遍） */
  function showNew(on) { if (st) { disc.visible = on && discU.uK.value > 0.003; curtain.visible = on && curU.uK.value > 0.003; } }
  /** 每帧：片仓的片（高矮、颜色、换盘时的沉与回）、那粒灯 */
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), T = new THREE.Vector3(), c = new THREE.Color();
  function update({ entries, onPlate, night, dt, t = null }) {
    time += dt;
    curU.uT.value = time;
    if (entries !== list) {
      list = entries; counts = new Array(INDEX.n).fill(0);
      for (const e of entries || []) { const h = hourOf(e); if (h != null) counts[h]++; }
    }
    const glow = 0.75 + 0.9 * night;
    for (let h = 0; h < INDEX.n; h++) {
      let s = 1;
      if (st && t != null) {
        if (h === st.to) s = 1 - seg(t, 300, 900);                       // 取片：这一格的片沉下去
        else if (h === st.from) s = seg(t, 4600, 5400);                  // 旧的那张回到格里
      } else if (h === onPlate) s = 0;
      const ph = plateH(h);
      T.set(INDEX.x0 + h * INDEX.dx, top + 1.4 - (1 - s) * (ph + 1), INDEX.z);
      S.set(1, Math.max(0.01, ph), 1);
      M.compose(T, Q, S);
      plates.setMatrixAt(h, M);
      const pulse = st && t != null && h === st.to ? 1 + 1.6 * Math.exp(-Math.pow((t - 500) / 260, 2)) : 1;
      plates.setColorAt(h, c.copy(hCol[h]).multiplyScalar((counts[h] ? glow : 0.25) * pulse));
    }
    plates.instanceMatrix.needsUpdate = true;
    if (plates.instanceColor) plates.instanceColor.needsUpdate = true;
    const lh = st && t != null ? (t < 4300 ? st.from : st.to) : onPlate;
    led.position.set(INDEX.x0 + lh * INDEX.dx, top + 2.2, INDEX.z + 12.5);
  }
  return { begin, end, swapStep, showNew, update, DR, get active() { return !!st; } };
}
