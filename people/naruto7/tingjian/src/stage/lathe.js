// 现场刻盘（2026-11-29，组长：录完一段，刻针真的在盘上刻出来——「刻声」的本意）
// 按住刻的时候：
//  · 唱头换成刻头：唱头盒底下伸出一颗蓝宝石刻刀（尖上一点示波黄的热光——刻盘机的刻刀是加热的，切漆更干净），刻刀随声音左右颤，
//    颤的幅度就是这一刻的振幅；刻刀两侧各一道细光，是刻刀把漆面推开时翻起的亮边。
//  · 切屑：刻刀切下来的那条漆丝（真刻盘时是一条连续的细丝，被吸尘管吸走；这里不吸，让它卷起来、在刻刀后头盘成一团再慢慢散）。
//    丝是一串点连成的管子：新的一节从刀尖出来，沿刀的运动方向往后、往上卷，粗细跟着这一刻的响度；节越老越往外飘、越暗。
//    颜色是黄铜偏金（漆丝在灯下其实是黑亮的，这里取示波黄的意思：被刻下来的声音）。夜里自己发光。
//  · 刀尖底下：刚切开的那一小段槽里一道示波黄的余热（由盘面着色器的 uTrail 画，这里不管）。
// 刻完：切屑在两三秒里松开、往外飘、淡掉；刻头收回成唱头。
import * as THREE from 'three';

const NSEG = 520;          // 切屑一共多少节（够十秒、每秒约五十节）
const R_MAX = 0.95;        // 切屑最粗的半径（米，响到头时）：一根丝，不是一条管子

export function buildLathe({ scene, scope }) {
  // —— 刻刀：挂在唱头上（stage 每帧把它摆到针尖的世界位置）——
  const tool = new THREE.Group();
  // 蓝宝石：不用 transmission（那会让整个场景每帧多画一遍，只为一把十米的刀），用清漆 + 半透明近似
  const sapphire = new THREE.MeshPhysicalMaterial({ color: '#9FB8E0', roughness: 0.08, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04, transparent: true, opacity: 0.88 });
  const blade = new THREE.Mesh(new THREE.ConeGeometry(2.6, 11, 4).rotateX(Math.PI).translate(0, 5.5, 0), sapphire);
  const hot = new THREE.Mesh(new THREE.SphereGeometry(1.4, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(scope).multiplyScalar(4), toneMapped: false, transparent: true }));
  const glow = new THREE.Mesh(new THREE.CircleGeometry(16, 32).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { uC: { value: new THREE.Color(scope) }, uK: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uC; uniform float uK; varying vec2 vUv; void main() { float r = length(vUv - 0.5) * 2.0; gl_FragColor = vec4(uC * uK * (exp(-r * r * 9.0) * 1.6 + exp(-r * r * 60.0) * 2.0), 1.0); }',
  }));
  glow.position.y = 0.7;
  tool.add(blade, hot, glow);
  tool.visible = false;
  scene.add(tool);

  // —— 切屑：一条管子，NSEG 节，顶点在着色器里按每节的位置、半径摆 ——
  // 每节存在一张 NSEG × 1 的浮点贴图里：xyz 位置、w 半径；另一张存出生时刻和响度。CPU 每帧只改新的几节和整体的飘散
  const pos = new Float32Array(NSEG * 4), meta = new Float32Array(NSEG * 4);
  const posTex = new THREE.DataTexture(pos, NSEG, 1, THREE.RGBAFormat, THREE.FloatType);
  const metaTex = new THREE.DataTexture(meta, NSEG, 1, THREE.RGBAFormat, THREE.FloatType);
  for (const t of [posTex, metaTex]) { t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; }
  const RAD = 8;   // 管子一圈几个顶点
  const g = new THREE.BufferGeometry();
  const aS = new Float32Array(NSEG * RAD * 2), idx = [];
  for (let s = 0; s < NSEG; s++) for (let k = 0; k < RAD; k++) { const q = s * RAD + k; aS[q * 2] = s; aS[q * 2 + 1] = k; }
  for (let s = 0; s < NSEG - 1; s++) for (let k = 0; k < RAD; k++) {
    const a = s * RAD + k, b = s * RAD + ((k + 1) % RAD), c = a + RAD, d = b + RAD;
    idx.push(a, c, b, b, c, d);
  }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NSEG * RAD * 3), 3));
  g.setAttribute('aS', new THREE.BufferAttribute(aS, 2));
  g.setIndex(idx);
  const U = { uPos: { value: posTex }, uMeta: { value: metaTex }, uN: { value: 0 }, uHead: { value: 0 }, uNow: { value: 0 }, uGold: { value: new THREE.Color(scope) }, uNight: { value: 0 }, uFade: { value: 1 } };
  const chipMat = new THREE.ShaderMaterial({
    uniforms: U, side: THREE.DoubleSide,
    vertexShader: `
      uniform sampler2D uPos, uMeta; uniform float uN, uHead, uNow;
      attribute vec2 aS;
      varying vec3 vN, vW; varying float vAge, vLoud, vOn;
      vec4 P(float s) { return texture2D(uPos, vec2((clamp(s, 0.0, ${NSEG - 1}.0) + 0.5) / ${NSEG}.0, 0.5)); }
      void main() {
        float s = aS.x;
        // 环形缓冲：最老的那节在 uHead，往后数 uN 节是有的
        float age = mod(uHead - s + ${NSEG}.0, ${NSEG}.0);
        vOn = age < uN ? 1.0 : 0.0;
        vec4 a = P(s), b = P(mod(s - 1.0 + ${NSEG}.0, ${NSEG}.0)), c = P(mod(s + 1.0, ${NSEG}.0));
        vec3 T = normalize(b.xyz - c.xyz + 1e-4);
        vec3 up = abs(T.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
        vec3 B = normalize(cross(T, up)), Nn = cross(B, T);
        float ang = aS.y / ${RAD}.0 * 6.2831853;
        // 切屑的截面是扁的（刻刀切下的是一条带子）：宽比厚多一半多
        vec3 n = cos(ang) * B + sin(ang) * Nn * 0.6;
        vec4 m = texture2D(uMeta, vec2((s + 0.5) / ${NSEG}.0, 0.5));
        vAge = uNow - m.x; vLoud = m.y;
        vec3 p = a.xyz + n * a.w * vOn;
        vN = normalize(n); vW = p;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uGold; uniform float uNight, uFade;
      varying vec3 vN, vW; varying float vAge, vLoud, vOn;
      void main() {
        if (vOn < 0.5) discard;
        vec3 V = normalize(cameraPosition - vW), N = normalize(vN);
        if (!gl_FrontFacing) N = -N;
        float ndv = abs(dot(N, V)), fres = pow(1.0 - ndv, 3.0);
        // 黄铜：亮面偏白金，侧面深金；刚切下来的那几节最热（示波黄、发光），一两秒后凉成黄铜
        vec3 brass = mix(vec3(0.42, 0.28, 0.08), vec3(1.0, 0.86, 0.52), 0.35 + 0.65 * pow(ndv, 0.6));
        float heat = exp(-vAge / 0.6);
        vec3 col = brass * (0.5 + 0.9 * fres) + uGold * (heat * (2.4 + 3.0 * uNight) + uNight * 0.35 * (0.5 + vLoud));
        gl_FragColor = vec4(col * uFade, 1.0);
      }`,
  });
  const chip = new THREE.Mesh(g, chipMat);
  chip.frustumCulled = false;
  chip.visible = false;
  chip.castShadow = true;
  scene.add(chip);

  // 每节记下它离开刀尖的那一刻：刀尖在哪、盘往哪走、多响。之后它在哪是算出来的（不积分，不会越算越歪）：
  // 沿一根斜着往后上方伸的轴走，同时绕轴转圈——一节节先后出来，连起来就是一根越拉越长的弹簧。
  // 轴：往盘运动的反方向（刀把漆往后推）、往上、略往盘外；转圈的半径随这一节的响度，响的地方圈大
  const born = new Float32Array(NSEG * 8);   // tip xyz、dir xz、出生时刻、响度、刻完的时刻（没刻完是 0）
  let head = 0, n = 0, now = 0, on = false, fade = 0, acc = 0, endAt = 0, lvS = 0;
  const A = new THREE.Vector3(), E1 = new THREE.Vector3(), E2 = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3();
  function place(i) {
    const q = i * 8, tx = born[q], tz = born[q + 2], dx = born[q + 3], dz = born[q + 4], t0 = born[q + 5], lv = born[q + 6];
    const age = now - t0, L = Math.hypot(tx, tz) || 1;
    A.set(-dx * 0.55 + (tx / L) * 0.25, 1.0, -dz * 0.55 + (tz / L) * 0.25).normalize();
    E1.crossVectors(A, Y).normalize(); E2.crossVectors(E1, A);
    const grow = 1 - Math.exp(-age / 0.25);                  // 刚出刀时贴着刀尖，零点几秒里松成一圈
    const R = (4.0 + 4.5 * lv) * grow, w = 6.8 * age, along = 7.5 * age + 0.5 * age * age;
    P.set(tx, 1.2, tz).addScaledVector(A, along).addScaledVector(E1, Math.cos(w) * R).addScaledVector(E2, Math.sin(w) * R);
    P.x += -dx * 0.25 * age * age; P.z += -dz * 0.25 * age * age;   // 长了以后自己的分量把它往后压弯一点
    if (endAt > 0) {                                          // 刻完：松开，往外、往上飘
      const k = now - endAt, o = Math.hypot(P.x, P.z) || 1, ph = i * 0.37;
      P.x += (P.x / o) * k * k * 6 + Math.sin(ph + now * 0.7) * k * 3;
      P.z += (P.z / o) * k * k * 6 + Math.cos(ph + now * 0.6) * k * 3;
      P.y += k * (6 + 4 * Math.sin(ph));
    }
    pos[i * 4] = P.x; pos[i * 4 + 1] = Math.max(0.8, P.y); pos[i * 4 + 2] = P.z;
    pos[i * 4 + 3] = (0.32 + (R_MAX - 0.32) * Math.min(1, lv * 1.4)) * Math.min(1, age / 0.08 + 0.3) * (endAt > 0 ? Math.max(0, 1 - (now - endAt) / 3) : 1);
  }
  function begin() {
    head = 0; n = 0; on = true; fade = 1; acc = 0; endAt = 0; lvS = 0;
    pos.fill(0); meta.fill(0); born.fill(0);
    chip.visible = tool.visible = true;
  }
  function end() { on = false; endAt = now; }
  /** 每帧：tip 刀尖的世界坐标、dir 盘在刀尖处的运动方向（单位向量）、level 这一刻的响度 0–1、wob 刻刀横颤（−1..1）、night */
  function step(dt, { tip, dir, level, wob, night }) {
    now += dt;
    U.uNow.value = now; U.uNight.value = night;
    if (!on && fade <= 0.001) { chip.visible = tool.visible = false; return; }
    if (tip) {
      // 刻刀：落在刀尖，随声音横颤，刀尖热光跟着响度
      tool.position.set(tip.x, 0.2, tip.z).addScaledVector(new THREE.Vector3(-dir.z, 0, dir.x), wob * 1.2);
      tool.rotation.y = Math.atan2(dir.x, dir.z);
      hot.material.opacity = on ? 0.5 + 0.5 * level : 0;
      glow.material.uniforms.uK.value = on ? (0.35 + 0.9 * level) * (0.6 + 0.8 * night) : 0;
    }
    if (on && tip) {
      // 圈的大小跟着响度走，但要慢一点（0.4 秒）：一节一节跟着瞬时响度跳，丝就成了乱线，不是弹簧
      lvS += (level - lvS) * (1 - Math.exp(-dt / 0.4));
      acc += dt;
      for (; acc >= 1 / 50; acc -= 1 / 50) {
        const q = head * 8;
        born[q] = tip.x; born[q + 1] = 0; born[q + 2] = tip.z; born[q + 3] = dir.x; born[q + 4] = dir.z; born[q + 5] = now - acc; born[q + 6] = lvS;
        meta[head * 4] = now - acc; meta[head * 4 + 1] = level;
        head = (head + 1) % NSEG; n = Math.min(NSEG, n + 1);
      }
    }
    if (!on) { fade = Math.max(0, fade - dt / 3); if (fade <= 0) { hot.material.opacity = 0; glow.material.uniforms.uK.value = 0; } }
    for (let k = 0; k < n; k++) place((head - 1 - k + NSEG * 2) % NSEG);
    // 最新一节压在刀尖上：丝是从刀下长出来的
    if (on && tip && n) { const j = (head - 1 + NSEG) % NSEG; pos[j * 4] = tip.x; pos[j * 4 + 1] = 1.0; pos[j * 4 + 2] = tip.z; }
    U.uN.value = n; U.uHead.value = (head - 1 + NSEG) % NSEG; U.uFade.value = on ? 1 : fade;
    posTex.needsUpdate = metaTex.needsUpdate = true;
  }
  return { begin, end, step, get active() { return on || fade > 0.001; }, get count() { return n; } };
}
