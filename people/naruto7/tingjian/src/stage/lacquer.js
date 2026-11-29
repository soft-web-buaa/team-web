// 屏风的漆面（2026-11-30，组长：屏风要第一眼镇住，提质感、和项目风格统一）：四扇黑漆屏心 + 黄铜屏框 + 每扇一枝螺钿。
// 一块全屏的 WebGL 画布（不进 three 的场景：屏风比三维场景先出来，第一帧要快），一个片元着色器把四扇全画了：
//  · 漆：深黑带一点藏青（和盘面的 LAC 同一种），表面一道长条软箱的倒影随鼠标横移（漆器摆在灯下，人一动，光在漆面上滑）；
//  · 螺钿：每扇一枝缠枝（一张画布画好的藤和叶，和盘面螺钿镜同一套画法），颜色是薄膜干涉（dome.js 的 FILM，和盘面同一个公式），
//    膜厚 = 画布给的底厚 + 一缕缕生长纹；看的角度用鼠标位置近似，鼠标一动，四扇贝片一起流光；
//  · 屏框：黄铜，内外两道细线，四角包角；扇与扇之间一道缝，缝里透出后面那台唱机的光（暗黄）。
//  · 按住听的时候，level（那段口述此刻的响度）让贝片自己发一点光。
// 手机上只画两扇（上下）；prefers-reduced-motion 时不跟鼠标，光停在一处。
import { FILM } from './dome.js';

const LEAF = 'M50 100 L48.5 74 C28 69 5 49 3 22 C14 13 29 10 41 16 C45 18 48 21 50 25 C52 21 55 18 59 16 C71 10 86 13 97 22 C95 49 72 69 51.5 74 L50 100 Z';

/** 画四扇的螺钿图样：R = 贝面（0/1），G = 膜厚底值，B = 毛雕刻线。每扇一枝，四扇的枝势各不同（晨上扬、午平展、昏下垂、夜盘卷） */
function paintNacre(W, H, n) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  let s = 20261130; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const leaf = new Path2D(LEAF);
  const pw = W / n;
  for (let k = 0; k < n; k++) {
    const x0 = k * pw, cx = x0 + pw / 2;
    // 一枝藤：从屏心下方偏一侧起，往上弯过去；四扇各自一个弯法
    const bend = [0.9, 0.35, -0.6, 1.4][k % 4], sway = [1, -1, 1, -1][k % 4];
    const pts = [];
    for (let t = 0; t <= 1.0001; t += 0.01) {
      const y = H * (0.88 - 0.7 * t), x = cx + sway * pw * (0.22 * Math.sin(t * Math.PI * bend + 0.4) - 0.1 + 0.08 * Math.sin(t * 9));
      pts.push([x, y]);
    }
    const th = () => Math.round(60 + 160 * rnd());
    // 藤：一节节贝片（每节膜厚不同），节与节之间一道刻线
    for (let i = 1; i < pts.length; i++) {
      const w = 4.2 - 2.8 * (i / pts.length);
      g.strokeStyle = `rgb(255,${th()},0)`; g.lineWidth = w; g.lineCap = 'round';
      g.beginPath(); g.moveTo(...pts[i - 1]); g.lineTo(...pts[i]); g.stroke();
    }
    // 叶：沿藤左右交替，越往上越小；每片一个膜厚，叶脉是刻线
    for (let i = 8; i < pts.length - 4; i += 11) {
      const [x, y] = pts[i], [x1, y1] = pts[i + 1], a = Math.atan2(y1 - y, x1 - x), side = Math.round(i / 11) % 2 ? 1 : -1, sc = (0.3 - 0.16 * (i / pts.length)) * pw / 100;
      g.save(); g.translate(x, y); g.rotate(a + side * 1.05 + Math.PI / 2); g.scale(sc, sc); g.translate(-50, -100);
      g.fillStyle = `rgb(255,${th()},0)`; g.fill(leaf);
      g.strokeStyle = 'rgb(255,0,255)'; g.lineWidth = 2.2 / sc * 0.5;
      for (let v = -1.1; v <= 1.11; v += 0.275) { g.beginPath(); g.moveTo(50, 74); g.lineTo(50 + Math.sin(v) * 70, 74 - Math.cos(v) * 70); g.stroke(); }
      g.restore();
    }
    // 花：枝头一朵（八瓣），膜厚最薄（金绿）
    const [hx, hy] = pts[pts.length - 1];
    for (let p = 0; p < 8; p++) {
      g.save(); g.translate(hx, hy); g.rotate((p / 8) * Math.PI * 2); g.fillStyle = `rgb(255,${40 + Math.round(30 * rnd())},0)`;
      g.beginPath(); g.ellipse(0, -pw * 0.05, pw * 0.026, pw * 0.05, 0, 0, Math.PI * 2); g.fill(); g.restore();
    }
    g.fillStyle = 'rgb(255,200,0)'; g.beginPath(); g.arc(hx, hy, pw * 0.022, 0, Math.PI * 2); g.fill();
  }
  return c;
}

const VS = 'attribute vec2 p; varying vec2 vUv; void main() { vUv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }';
const FS = `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D uN;
  uniform vec2 uRes, uM;
  uniform float uT, uLevel, uN_, uNight, uGone;
  ${FILM}
  float h21(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  void main() {
    vec2 px = vUv * uRes;
    float n = uN_, pw = uRes.x / n, k = floor(px.x / pw), lx = px.x - k * pw;
    // 屏框：每扇四周一圈黄铜（外 14 像素，内一道细线），扇与扇之间 3 像素的缝
    float edge = min(min(lx, pw - lx), min(px.y, uRes.y - px.y));
    float gap = step(lx, 1.5) + step(pw - 1.5, lx);
    float frame = 1.0 - smoothstep(13.0, 14.5, edge), inner = smoothstep(17.0, 18.0, edge) * (1.0 - smoothstep(18.6, 19.6, edge));
    // 光：一盏长条软箱，跟着鼠标横移；漆面越光滑倒影越窄
    vec2 m = uM;
    float band = exp(-pow((vUv.x - m.x) * 3.2 + (vUv.y - 0.5) * 0.9, 2.0) * 9.0);
    float glint = exp(-pow((vUv.x - m.x) * 3.2 + (vUv.y - 0.5) * 0.9, 2.0) * 120.0);
    // 漆：深黑偏藏青，带极细的刷纹
    vec3 lac = vec3(0.012, 0.014, 0.022) + vec3(0.006, 0.007, 0.012) * h21(floor(px * vec2(0.4, 3.0)));
    vec3 col = lac + vec3(0.36, 0.38, 0.42) * band * 0.10 + vec3(1.0) * glint * 0.18;
    // 螺钿：画布给贝面 R、膜厚 G、刻线 B
    vec4 nc = texture2D(uN, vec2(vUv.x, 1.0 - vUv.y));
    float shell = smoothstep(0.4, 0.6, nc.r) * (1.0 - frame) * (1.0 - gap);
    if (shell > 0.0) {
      float grow = 0.5 + 0.5 * sin(px.x * 0.11 + px.y * 0.05 + sin(px.y * 0.013) * 3.0);
      float d = 300.0 + 340.0 * nc.g + 60.0 * grow;
      // 看的角度：鼠标离这一点越远越斜；贝片的颜色随它流
      float cosI = clamp(0.92 - 0.75 * length(vUv - m), 0.05, 1.0);
      vec3 irid = film(cosI, d, 1.53);
      vec3 pearl = mix(vec3(0.78, 0.8, 0.82), irid * 1.1, 0.42) * (0.42 + 0.5 * band) + vec3(1.0) * glint * 0.35;
      pearl *= 1.0 - 0.75 * smoothstep(0.4, 0.6, nc.b);              // 毛雕：刻线是暗的
      pearl += irid * uLevel * 0.55 + vec3(0.9, 0.75, 0.3) * uLevel * 0.15;   // 按住听：贝片跟着声音亮
      col = mix(col, pearl, shell);
    }
    // 黄铜屏框与包角
    vec3 brass = mix(vec3(0.42, 0.3, 0.12), vec3(0.95, 0.8, 0.48), 0.35 + 0.65 * band) + vec3(1.0, 0.9, 0.6) * glint * 0.6;
    float corner = step(max(abs(lx - pw * 0.5) - pw * 0.5 + 40.0, abs(px.y - uRes.y * 0.5) - uRes.y * 0.5 + 40.0), 0.0) * frame;
    col = mix(col, brass * (0.75 + 0.25 * corner), frame);
    col = mix(col, brass * 0.7, inner * 0.8);
    // 缝：透出后面唱机的那盏灯（暗金），屏风收起时这道光先亮
    col = mix(col, vec3(0.9, 0.7, 0.25) * (0.25 + 0.6 * uGone), gap);
    gl_FragColor = vec4(col, 1.0);
  }`;

/** 在一块画布上挂屏风的漆面。返回 { set({ level, gone }), stop() } */
export function mountLacquer(canvas, { leaves = 4, reduced = false } = {}) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: false, premultipliedAlpha: false });
  if (!gl) return null;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = (n) => gl.getUniformLocation(pr, n);
  const tex = gl.createTexture();
  let nW = 0, nH = 0;
  const upload = (w, h) => {
    nW = w; nH = h;
    const c = paintNacre(Math.min(2048, w), Math.min(1400, h), leaves);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  const m = { x: 0.32, y: 0.45 }, mGoal = { x: 0.32, y: 0.45 };
  const move = (ev) => { if (reduced) return; mGoal.x = ev.clientX / innerWidth; mGoal.y = 1 - ev.clientY / innerHeight; };
  addEventListener('pointermove', move);
  let level = 0, gone = 0, raf = 0, t0 = performance.now();
  const frame = () => {
    raf = requestAnimationFrame(frame);
    const dpr = Math.min(2, devicePixelRatio || 1), W = Math.round(canvas.clientWidth * dpr), H = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    if (Math.abs(W - nW) > 64 || Math.abs(H - nH) > 64) upload(W, H);
    // 没人动鼠标时，光自己在屏上慢慢游一个来回（第一眼也是活的）
    const t = (performance.now() - t0) / 1000;
    if (!reduced && Math.abs(mGoal.x - m.x) < 0.002) mGoal.x = 0.5 + 0.38 * Math.sin(t * 0.23);
    m.x += (mGoal.x - m.x) * 0.06; m.y += (mGoal.y - m.y) * 0.06;
    gl.viewport(0, 0, W, H);
    gl.uniform2f(U('uRes'), W, H); gl.uniform2f(U('uM'), m.x, m.y);
    gl.uniform1f(U('uT'), t); gl.uniform1f(U('uLevel'), level); gl.uniform1f(U('uN_'), leaves); gl.uniform1f(U('uGone'), gone);
    gl.uniform1i(U('uN'), 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  raf = requestAnimationFrame(frame);
  return {
    set(o) { if (o.level != null) level = o.level; if (o.gone != null) gone = o.gone; },
    stop() { cancelAnimationFrame(raf); removeEventListener('pointermove', move); const ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); },
  };
}
