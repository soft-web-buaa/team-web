// 听见校园 · 飘雪（2026-12-08，组长：做雪景，「这个冬天、那个冬天」都下）。
// 场景是冬天时（正在放冬天录的那张盘，或者没在放、回到今天的冬天），唱片上方落雪。
// 一万多片雪是一组点，每片落到哪儿在着色器里按时间算（下落、左右摆），不占主线程；雪量按种子挑一部分点显示，换季时跟着积雪一起渐变。
// 尺度：模型水平方向一比一的米，从一两公里外看，真雪片看不见、真速度看不出在落，所以片放大、落得快些，只求看得出「在下雪」。
import * as THREE from 'three';
import { TILE_TOP, RP } from './scene.js';

const H = 560;   // 米：雪从盘面以上多高落下

export function buildSnowfall(scene, { n = 14000 } = {}) {
  const pos = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = RP * Math.sqrt(Math.random()), a = Math.random() * Math.PI * 2;
    pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = Math.random() * H; pos[i * 3 + 2] = Math.sin(a) * r;
    seed[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, TILE_TOP + H / 2, 0), RP + H);
  const U = { uT: { value: 0 }, uAmt: { value: 0 }, uNight: { value: 0 }, uPx: { value: 1 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: `
      attribute float aSeed; uniform float uT, uAmt, uPx; varying float vA;
      void main() {
        vec3 p = position;
        float sp = 11.0 + aSeed * 9.0;                                  // 米每秒
        float y = mod(p.y - uT * sp, ${H.toFixed(1)});
        p.y = ${TILE_TOP.toFixed(1)} + y;
        p.x += sin(uT * 0.42 + aSeed * 37.0) * 9.0 + y * 0.05;        // 左右摆，再被风带着往东斜一点
        p.z += cos(uT * 0.31 + aSeed * 23.0) * 9.0;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float show = step(aSeed, uAmt);
        gl_PointSize = show * clamp((2.0 + aSeed * 2.4) * uPx * (2100.0 / max(80.0, -mv.z)), 0.0, 9.0 * uPx);
        vA = show * smoothstep(${H.toFixed(1)}, ${(H * 0.82).toFixed(1)}, y) * smoothstep(0.0, 14.0, y);   // 顶上淡入，落到地面淡出
      }`,
    fragmentShader: `
      uniform float uNight; varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.12, d) * vA;
        if (a < 0.01) discard;
        vec3 col = mix(vec3(0.97, 0.98, 1.0), vec3(1.0, 0.92, 0.78), uNight * 0.55);   // 夜里被窗灯、路灯照得发暖
        gl_FragColor = vec4(col, a * mix(0.82, 0.62, uNight));
      }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.renderOrder = 6;
  pts.visible = false;
  scene.add(pts);
  return {
    /** 每帧：amount 0–1（0 不下），night 0–1，paused 为真时雪停在半空（拍照显影、减少动态效果） */
    update({ dt, amount, night, paused, px }) {
      if (!paused) U.uT.value += dt;
      U.uAmt.value = amount; U.uNight.value = night; U.uPx.value = px || 1;
      pts.visible = amount > 0.002;
    },
  };
}
