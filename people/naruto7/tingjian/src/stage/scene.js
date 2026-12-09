// 听见校园 · 三维舞台的场景：一台唱机，学院路校园是盘心的标签。
// 移植自刻声 plan3d.js（第十轮）：唱片、刻纹、机座、唱臂、卡纸校园、钉点、后期。这里只「搭」，不「演」：
// 每帧的光、机位、播放、过场都在 stage.js。和刻声的差别：
//   1. 地点所在的那栋楼单独成一个网格（hero），点进地点时它能被从模型里提起来，落在一只纸台座上（DESIGN.md §4）。
//   3. 画布与页面解耦：画布由外面传进来，画质、可见性由 stage.js 管。
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { HorizontalTiltShiftShader } from 'three/addons/shaders/HorizontalTiltShiftShader.js';
import { VerticalTiltShiftShader } from 'three/addons/shaders/VerticalTiltShiftShader.js';
import { TURN, TEX_W, BANDS, R0, R1, PITCH, MAX_SEC } from '../kesheng/web/groove.js';
import { buildLandmarks, paintStreets } from './landmarks.js';
import { TEX, loadCampusTex } from './campusTex.js';
import { FIELD } from './soundfield.js';
import { INDEX } from './changer.js';
import { FUNC_CARD, ERA, ROOF_PAPER, POOL_STONE, STYLE, tintOf, facadeOf, offsetRing, ringArea, obbOf, segFrame, bridgeBands, SCENERY } from '../kesheng/web/plan3d/model.js';

export const EX = 1.6;                       // 竖向放大（楼高是作者估算，放大只为看得清体量）
export const BASE_TOP = 6, TILE_TOP = 10;    // 校园底座、区块地块的顶面高度（米）
export const RIN = 775, ROUT = 935, RP = 965; // 刻纹带内外半径、盘半径（米）
export const LABEL_R = RIN - 40;
// 唱机就是钟（组长 2026-11-29 定 A）：唱片外面露出来的那圈金属盘沿刻着一天，正北一盏示波黄的灯，灯下那一格就是此刻。BZ = 盘沿露出来的宽度（米）
export const BZ = 84, PR = RP + BZ;
// 灯在正北偏东 8°：首页镜头里正北那一格刚好挨着左上角的站名，挪开一点
// ?hand=line：B 的样品——盘沿不转，一根细黄线从标签边横过刻纹指到钟点（像年轮的时针），给组长比
export const LAMP_PSI = 0.14;
export const PLATE_SPAN = 0.62;   // 盘心标签北边空出来的那一段（弧度），放钟点牌（setPlate）
export const HAND = typeof location !== 'undefined' && new URLSearchParams(location.search).get('hand') === 'line';
export const WAVE_FS = 8000, WAVE_W = 1024, WAVE_H = 80;
export const TAU = Math.PI * 2;
export const COL = { paper: '#F2F4F3', alu: '#D3D7DA', lathe: '#515C6A', ink: '#24304A', scope: '#E6BE3A' };
// 盘面的三套做法（2026-11-28 组里对比后定了漆面）：默认漆面；?disc=card 是原来的彩色卡纸，?disc=ivory 是白模。只换颜色与材质，几何一样。
// 两套都只让五十年代那批楼留着暗红出檐和黄椽：整盘一色，老楼自己跳出来
const DISCS = {
  // 白模：象牙白的楼、略深一档的地，形体全靠日影和接触影读出来；路是压低的亮纸
  ivory: { base: '#A59D8E', side: '#D6CEBD', wall: '#ECE6D8', roof: '#F4EFE5', stone: '#E4DDCD', trunk: '#A39A8A', water: '#5B6B78',
    pitch: '#BCC2A6', track: '#CDB1A0', road: { color: '#F1ECE1' },
    scene: { tile: '#D3CCBC', road: '#F1ECE1', green: '#C6C5AF', crown: [['#C9CEBD', 0.4], ['#B8BFAC', 0.32], ['#D9D6C6', 0.28]] } },
  // 藏青漆面：地块刷成标签那种藏青，路是黄铜，楼是奶白——和外圈的金刻度、藏青标签同一套颜色
  lacquer: { base: '#12151C', side: '#2B3349', wall: '#EAE2D0', roof: '#D6CEBE', stone: '#E2D8C4', trunk: '#3A3530', water: '#0C1322',
    pitch: '#3D5C4C', track: '#6E3E35', line: '#C9A85E', road: { color: '#B99A55', metalness: 0.85, roughness: 0.34 },
    scene: { tile: '#222B42', road: '#B99A55', green: '#2E4842', crown: [['#5E7B63', 0.36], ['#4B6858', 0.34], ['#71896A', 0.3]] } },
};
const discQ = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('disc') : null;
export const DISC_PAL = discQ === 'card' ? null : DISCS[discQ] || DISCS.lacquer;
if (DISC_PAL) for (const k of Object.keys(SCENERY)) Object.assign(SCENERY[k], DISC_PAL.scene);
export const MAXB = 32;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

let campus = null, canvasEl = null, renderer = null;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, 1, 20, 12000);
const zoneObj = new Map();            // id → { group, tile, tints, bldMat, ... }
const pinObj = new Map();             // placeId → { group, needle, discs, head, top }
const heroObj = new Map();            // placeId → { group, pivot, base, size, pedestal }
const pickables = [];
let waveTex = null, inscTex = null, inscCanvas = null;
let platterMat = null, grooveTex = null, carriage = null, needleTip = null, ripples = [];
let arm = null, contact = null, rim = null, lip = null, dial = null, hand = null, lampPool = null;
let pmrem = null;
let composer = null, gtao = null, bloom = null, tiltH = null, tiltV = null, sun = null, hemi = null, labelMat = null, labelTop = null;
const U = { uNight: { value: 0 }, uLit: { value: 0 } };
// —— 换片那一帧画两遍（changer.js、stage.js 的 stepSwap）：CLIP 是全站唯一一块全局裁剪面，建渲染器时就挂上，平时放在一千万米外、不裁任何东西
//    （个数不变，换片时才不会让全站的着色器重编）。split 不为空时：先把裁剪面摆成「留东边」，套旧钟点的光画一遍（连背景）；
//    再翻成「留西边」，套新钟点的光、不清屏不画背景再画一遍。两遍各重算一次阴影（太阳方向不同）。自定义着色器要 clipping: true 并带裁剪片段 ——
export const CLIP = new THREE.Plane(new THREE.Vector3(1, 0, 0), 1e7);
class SplitPass extends RenderPass {
  constructor(s, c) { super(s, c); this.split = null; }
  render(r, w, rb, dt, m) {
    const s = this.split;
    if (!s) { super.render(r, w, rb, dt, m); return; }
    CLIP.normal.set(1, 0, 0); CLIP.constant = -s.x;
    s.apply('A'); r.shadowMap.needsUpdate = true;
    super.render(r, w, rb, dt, m);
    const bg = this.scene.background, clear = this.clear;
    this.scene.background = null; this.clear = false;
    CLIP.normal.set(-1, 0, 0); CLIP.constant = s.x;
    s.apply('B'); r.shadowMap.needsUpdate = true;
    super.render(r, w, rb, dt, m);
    this.scene.background = bg; this.clear = clear;
    CLIP.normal.set(1, 0, 0); CLIP.constant = 1e7;
  }
}
let renderPass = null;
const nightMats = [];
const forest = [];
const seasonal = [];
const snowU = { value: 0 };
const m = (v) => v / 10;              // 分米 → 米
function shapeFrom(rings) {
  const toV = (r) => { const v = []; for (let i = 0; i < r.length; i += 2) v.push(new THREE.Vector2(m(r[i]), m(r[i + 1]))); return v; };
  const s = new THREE.Shape(toV(rings[0]));
  for (const h of rings.slice(1)) s.holes.push(new THREE.Path(toV(h)));
  return s;
}

/** 平面形状挤出成体：底在 y=0，高 h；地图北 = −z。 */
function extrude(rings, h) {
  const g = new THREE.ExtrudeGeometry(shapeFrom(rings), { depth: h, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  return g;
}

function flat(rings, y) {
  const g = new THREE.ShapeGeometry(shapeFrom(rings));
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return g.toNonIndexed();
}

/** 道路：折线按宽度铺成带子（端头不做圆角）。 */
function ribbon(line, y) {
  const w = m(line[0]) / 2, pos = [];
  const pts = [];
  for (let i = 1; i < line.length; i += 2) pts.push([m(line[i]), m(line[i + 1])]);
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1;
    const nx = (-dy / L) * w, ny = (dx / L) * w;
    const q = [[ax + nx, ay + ny], [ax - nx, ay - ny], [bx - nx, by - ny], [bx + nx, by + ny]];
    for (const k of [0, 1, 2, 0, 2, 3]) pos.push(q[k][0], y, -q[k][1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}
// —— 展柜底：屏幕空间的径向渐变（颜色跟天光走），盘下一圈软影 ——
let shadowDisc = null;
const bgCanvas = document.createElement('canvas');
bgCanvas.width = bgCanvas.height = 256;
const bgTex = new THREE.CanvasTexture(bgCanvas);
bgTex.colorSpace = THREE.SRGBColorSpace;
function paintBackdrop(c0, c1) {
  const g = bgCanvas.getContext('2d');
  const gr = g.createRadialGradient(96, 70, 0, 128, 120, 210);
  gr.addColorStop(0, `#${c0.getHexString()}`);
  gr.addColorStop(1, `#${c1.getHexString()}`);
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 256);
  bgTex.needsUpdate = true;
}
// 走进去的白天：背景换成一张竖向渐变的天（上深下浅；顶上的色取自 720yun「二层平台5」的晴天，下面往白里化六成）
function paintSky(top, bottom) {
  const g = bgCanvas.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, top); gr.addColorStop(1, bottom);
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  bgTex.needsUpdate = true;
}
function buildBackdrop() {
  scene.background = bgTex;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(256, 256, 0, 256, 256, 256);
  gr.addColorStop(0, 'rgba(3,5,10,0.9)');
  gr.addColorStop(0.66, 'rgba(3,5,10,0.6)');
  gr.addColorStop(1, 'rgba(3,5,10,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 512, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  disc.rotation.x = -Math.PI / 2;
  disc.scale.setScalar((RP + 250) * 3.4);
  disc.position.y = PLINTH.top - PLINTH.h - 36;
  disc.renderOrder = -1;
  shadowDisc = disc;
  scene.add(disc);
}

// —— 后期：环境光遮蔽（楼脚、树下、天井压暗，体量才立得住）→ 泛光（只让窗灯、路灯、示波黄发亮）
//      → 移轴（只在拉近时明显，总览几乎不虚）→ 色调 → 纸纹与暗角。场景先画进 4× 多重采样的缓冲，边线不起锯齿。
const GrainShader = {
  uniforms: { tDiffuse: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uGrain: { value: 0.022 }, uVig: { value: 0.74 }, uTint: { value: new THREE.Vector3(0.5, 0.5, 0.5) }, uTintK: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uGrain, uVig, uTintK; uniform vec3 uTint; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 q = (vUv - vec2(0.48, 0.5)) * vec2(uRes.x / uRes.y, 1.0);
      c.rgb *= mix(uVig, 1.0, smoothstep(1.05, 0.32, length(q)));
      // 进地点时，盘和校园褪进这个钟点的天色里，只剩轮廓（被提起的那栋楼另画一遍，不经过这里）
      c.rgb = mix(c.rgb, uTint, uTintK);
      c.rgb += (h(floor(vUv * uRes)) - 0.5) * uGrain;
      gl_FragColor = c;
    }`,
};
// —— 画质档：同一台唱机，三档只差像素比、抗锯齿、环境光遮蔽、阴影贴图（2026-11-25 在 AMD 610M 核显上实测）——
//   high：像素比 ≤1.5、4× MSAA、环境光遮蔽、4096 阴影（独显）
//   mid ：像素比 ≤1.25、无 MSAA、无环境光遮蔽、2048 阴影（核显：1440×900 下 50–60 帧；high 在同一台上只有 8–20 帧）
//   low ：像素比 0.75、1024 阴影（软渲染、很弱的手机）
//   像素比是 1440×900 上的值；画布小时按总像素折算往上提（dprOf，最多 2）：手机 390×844 上 low≈1.5、mid/high 到 2（12-01 组长：手机画质降得太多）
export const TIERS = {
  high: { dpr: 1.5, msaa: 4, ao: true, shadow: 4096 },
  mid: { dpr: 1.25, msaa: 0, ao: false, shadow: 2048 },
  low: { dpr: 0.75, msaa: 0, ao: false, shadow: 1024 },
};
let tierNow = 'mid';
function buildComposer(t) {
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: t.msaa });
  composer = new EffectComposer(renderer, rt);
  renderPass = new SplitPass(scene, camera);
  composer.addPass(renderPass);
  gtao = new GTAOPass(scene, camera, 1, 1, undefined,
    { radius: 14, distanceExponent: 1.4, thickness: 12, scale: 1.25, samples: 16, screenSpaceRadius: false },
    { lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
  gtao.blendIntensity = 0.9;
  gtao.enabled = t.ao;
  composer.addPass(gtao);
  bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.3, 0.35, 1.6);
  composer.addPass(bloom);
  tiltH = new ShaderPass(HorizontalTiltShiftShader);
  tiltV = new ShaderPass(VerticalTiltShiftShader);
  composer.addPass(tiltH);
  composer.addPass(tiltV);
  composer.addPass(new OutputPass());
  composer.addPass(new ShaderPass(GrainShader));
}
const dprOf = (t) => { const a = canvasEl ? canvasEl.clientWidth * canvasEl.clientHeight : 0; return Math.min(2, Math.max(0.75, devicePixelRatio || 1), t.dpr * Math.max(1, Math.sqrt((1440 * 900) / (a || innerWidth * innerHeight)))); };
/** 画布尺寸变了（转屏、窗口缩放）时按新尺寸重算像素比；stage.js 的 resize 先叫它 */
export function fitDpr() { const p = dprOf(TIERS[tierNow]); if (Math.abs(p - renderer.getPixelRatio()) > 0.01) { renderer.setPixelRatio(p); composer.setPixelRatio(p); } }
/** 换画质档（不重建场景）：像素比、MSAA、环境光遮蔽、阴影贴图。调用方负责之后重设尺寸。 */
export function setTier(name) {
  const t = TIERS[name];
  if (!t || name === tierNow) return tierNow;
  tierNow = name;
  gtao.enabled = t.ao;
  for (const rt of [composer.renderTarget1, composer.renderTarget2]) if (rt.samples !== t.msaa) { rt.samples = t.msaa; rt.dispose(); }
  if (sun.shadow.mapSize.x !== t.shadow) { sun.shadow.mapSize.set(t.shadow, t.shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  renderer.setPixelRatio(dprOf(t));
  composer.setPixelRatio(dprOf(t));
  return tierNow;
}
export const tier = () => tierNow;
// —— 立面：窗是印在卡纸上的（不开洞）。每个顶点带 aFac = [层高, 开间, 样式, 种子]（cardBuilding 写），按 OSM 的层数排窗。
//      白天是灰蓝的油墨窗；入夜按比例亮起暖光。整张纸带一层很淡的纤维纹（轻微不均）。
//      样式：0 普通窗格 / 1 五十年代（窄高窗 + 壁柱 + 勒脚）/ 2 新主楼（横向带窗）/ 3 住宅（小窗 + 阳台线）/ 4 不印窗
// detail：地点楼（会被提起来特写的那 16 栋）多一层细节，进楼时由 stage.js 把 uDetail 从 0 推到 1：
//   窗洞有深度（过梁下一道影、窗樘一道影）、白色窗框（中梃 + 上亮子横档）、浅色窗台、每层一道楼板线；玻璃变光滑、反出影棚的软箱
function windowize(mat, { detail = false } = {}) {
  mat.userData.win = { value: 1 };
  if (detail) mat.userData.detail = { value: 0 };
  mat.onBeforeCompile = (sh) => {
    if (detail) sh.uniforms.uDetail = mat.userData.detail;
    sh.uniforms.uNight = U.uNight;
    sh.uniforms.uLit = U.uLit;
    sh.uniforms.uWin = mat.userData.win;
    sh.uniforms.uCope = COPE;
    sh.uniforms.uSnow = snowU;
    sh.uniforms.uWallT = TEX.wall; sh.uniforms.uRoofT = TEX.roof;
    sh.uniforms.uWallOn = TEX.wallOn; sh.uniforms.uRoofOn = TEX.roofOn;
    sh.uniforms.uFT = FIELD.tex; sh.uniforms.uFE = FIELD.ext; sh.uniforms.uFK = FIELD.k; sh.uniforms.uFC = FIELD.col; sh.uniforms.uFG = FIELD.gain; sh.uniforms.uFN = FIELD.now; sh.uniforms.uFI = FIELD.iso;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aFac; attribute vec3 aGrow; uniform float uCope; varying vec4 vFac; varying vec3 vLoc; varying vec3 vGN; varying vec2 vFW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLoc = position; vGN = normal; vFac = aFac; vFW = (modelMatrix * vec4(position, 1.0)).xz;\ntransformed += aGrow * uCope * smoothstep(700.0, 2200.0, distance(cameraPosition, (modelMatrix * vec4(position, 1.0)).xyz));');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        ${detail ? '#define KS_DETAIL\n        uniform float uDetail;' : ''}
        varying vec4 vFac; varying vec3 vLoc; varying vec3 vGN; varying vec2 vFW; uniform float uNight, uLit, uWin, uSnow;
        uniform sampler2D uWallT, uRoofT; uniform float uWallOn, uRoofOn;
        uniform sampler2D uFT; uniform vec3 uFE, uFC; uniform float uFK, uFG, uFN, uFI;
        float wHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        float box1(float x, float a, float b, float aa) { return smoothstep(a - aa, a + aa, x) * (1.0 - smoothstep(b - aa, b + aa, x)); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          // 纸纹：两层低频噪声，±3%
          vec3 wp = vLoc * vec3(0.9, 1.7, 0.9);
          float fib = wHash(floor(wp)) * 0.5 + wHash(floor(wp * 3.1 + 7.0)) * 0.5;
          diffuseColor.rgb *= 0.97 + 0.06 * fib;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.94, 0.95), uSnow * smoothstep(0.6, 0.9, vGN.y));
          // 墙与屋面的材质：一张灰度图集，按楼型挑一路（R 砖 / G 粉刷 / B 混凝土），只调明暗和粗糙度，色相不动。
          // 远看糊了（fwidth 大了）就淡出，不出摩尔纹；近处（uDetail）再拿它的梯度当凹凸，窗下那道砖缝就有影了
          if (uWallOn > 0.5 || uRoofOn > 0.5) {
            float style = floor(vFac.z + 0.5);
            float sideW = 1.0 - smoothstep(0.3, 0.5, abs(vGN.y));
            float upW = smoothstep(0.55, 0.85, vGN.y);
            if (sideW > 0.01 && uWallOn > 0.5) {
              vec2 tw = normalize(vec2(-vGN.z, vGN.x) + 1e-5);
              vec2 uvw = vec2(dot(vLoc.xz, tw), vLoc.y) * (1.0 / 3.2);
              float e = max(fwidth(uvw.x), fwidth(uvw.y));
              vec4 tx = texture2D(uWallT, uvw);
              vec4 txl = texture2D(uWallT, uvw * 0.085 + 0.31);        // 大片的雨痕、返潮：三十几米一块
              float ch = (style > 0.5 && style < 1.5) ? 0.0 : ((style > 1.5 && style < 2.5) ? 2.0 : mix(1.0, 2.0, step(0.58, fract(vFac.w * 13.7))));
              float v = ch < 0.5 ? tx.r : (ch < 1.5 ? tx.g : tx.b);
              float vl = ch < 0.5 ? txl.r : (ch < 1.5 ? txl.g : txl.b);
              float keep = sideW * (1.0 - smoothstep(0.2, 0.5, e));
              diffuseColor.rgb *= 1.0 + ((v - 0.5) * 0.34 + (vl - 0.5) * 0.14) * keep;   // 11-26 晚：原来 0.6/0.4，绿墙被染成迷彩，收到只见颗粒、不见脏
              roughnessFactor = clamp(roughnessFactor + (0.5 - v) * 0.16 * keep, 0.1, 1.0);
              #ifdef KS_DETAIL
              if (uDetail > 0.001) normal = normalize(normal - vec3(dFdx(v), dFdy(v), 0.0) * 22.0 * uDetail * keep * (1.0 - smoothstep(0.004, 0.012, e)));
              #endif
            } else if (upW > 0.01 && uRoofOn > 0.5) {
              vec2 uvr = vLoc.xz * (1.0 / 2.4);
              float e = max(fwidth(uvr.x), fwidth(uvr.y));
              float rv = texture2D(uRoofT, uvr).r;
              float rmac = texture2D(uRoofT, vLoc.xz * (1.0 / 23.0) + 0.21).r;   // 大片的污渍、补过的防水层
              float keep = upW * (1.0 - smoothstep(0.2, 0.5, e));
              diffuseColor.rgb *= 1.0 + ((rv - 0.5) * 0.38 + (rmac - 0.5) * 0.26) * keep;
              roughnessFactor = clamp(roughnessFactor + (0.56 - rv) * 0.3 * keep, 0.1, 1.0);
            }
          }
          // 楼脚一圈接触阴影：最底下两三米压暗，楼看着才是坐在了地上，不是浮着
          diffuseColor.rgb *= mix(0.68, 1.0, smoothstep(0.0, 2.8, vLoc.y));
          float style = floor(vFac.z + 0.5);
          float side = 1.0 - smoothstep(0.3, 0.5, abs(vGN.y));
          if (style < 3.5 && side > 0.01) {
            vec2 t = normalize(vec2(-vGN.z, vGN.x) + 1e-5);
            float cs = dot(vLoc.xz, t) / vFac.y + vFac.w * 7.0, cy = vLoc.y / vFac.x;
            vec2 f = fract(vec2(cs, cy));
            float aa = clamp(fwidth(cs) * 0.9, 0.0, 0.5), ab = clamp(fwidth(cy) * 0.9, 0.0, 0.5);
            float fade = 1.0 - smoothstep(0.32, 0.5, max(aa, ab));      // 远看糊成一片时只留一层淡灰，不出摩尔纹
            float win = 0.0, line = 0.0;
            vec4 wb = vec4(0.22, 0.78, 0.3, 0.8);     // 窗在一格里的范围：x0, x1, y0, y1
            if (style < 0.5) win = box1(f.x, 0.22, 0.78, aa) * box1(f.y, 0.3, 0.8, ab);
            else if (style < 1.5) {
              wb = vec4(0.3, 0.7, 0.24, 0.84);
              win = box1(f.x, 0.3, 0.7, aa) * box1(f.y, 0.24, 0.84, ab) * step(0.6, cy);
              float pil = fract(cs / 3.0);
              line = box1(pil, 0.0, 0.05, aa / 3.0) * 0.6 + (1.0 - smoothstep(0.55, 0.6, vLoc.y / vFac.x)) * 0.35;   // 壁柱 + 勒脚
            } else if (style < 2.5) {
              wb = vec4(0.04, 1.0, 0.38, 0.86);
              win = box1(f.y, 0.38, 0.86, ab) * (1.0 - box1(f.x, 0.0, 0.04, aa));
            } else {
              wb = vec4(0.3, 0.7, 0.34, 0.76);
              win = box1(f.x, 0.3, 0.7, aa) * box1(f.y, 0.34, 0.76, ab);
              line = box1(f.y, 0.08, 0.14, ab) * step(0.5, fract(cs * 0.5)) * 0.7;
            }
            win *= side * step(0.25, cy);
            float ink = win * fade;
            #ifdef KS_DETAIL
            if (uDetail > 0.001) {
              float d = uDetail * side * fade;
              float u = (f.x - wb.x) / (wb.y - wb.x), v = (f.y - wb.z) / (wb.w - wb.z);
              float lintel = win * smoothstep(0.8, 1.0, v);
              float jamb = win * (1.0 - smoothstep(0.0, 0.1, u));
              float frame = win * max(box1(u, 0.485, 0.515, aa * 2.0), box1(v, 0.68, 0.71, ab * 2.0));
              float sill = box1(f.x, wb.x - 0.03, wb.y + 0.03, aa) * box1(f.y, wb.z - 0.05, wb.z, ab) * step(0.25, cy) * step(style, 3.5);
              float slab = box1(f.y, 0.0, 0.03, ab) * step(0.6, cy);
              diffuseColor.rgb *= 1.0 - d * (0.5 * lintel + 0.28 * jamb + 0.12 * slab);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.94, 0.94, 0.91), d * max(frame * 0.9, sill * 0.55));
              roughnessFactor = mix(roughnessFactor, 0.22, d * win * (1.0 - frame));
              metalnessFactor = mix(metalnessFactor, 0.18, d * win * (1.0 - frame));
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.5, 0.58), d * win * (1.0 - frame) * 0.35);
              ink *= 1.0 - 0.6 * frame * uDetail;
            }
            #endif
            vec3 cell = vec3(floor(cs), floor(cy), floor(dot(vLoc.xz, normalize(vGN.xz + 1e-5)) * 0.5));
            // 玻璃：靠上那截映着天光（越往上越亮），每扇窗深浅还不太一样——有的拉着帘，有的敞着；粗糙度调低，软箱才反得上
            vec3 glass = mix(vec3(0.26, 0.33, 0.41), vec3(0.47, 0.53, 0.61), clamp(0.1 + 0.55 * (f.y - wb.z) / max(0.01, wb.w - wb.z), 0.0, 1.0));
            glass *= 0.9 + 0.2 * wHash(cell + 5.3);
            diffuseColor.rgb = mix(diffuseColor.rgb, glass, ink * 0.66 * (1.0 - uNight * 0.55));
            roughnessFactor = mix(roughnessFactor, 0.34, ink * 0.7);
            metalnessFactor = mix(metalnessFactor, 0.1, ink * 0.5);
            {
              // 凹窗（构件库 KIT.win，2026-11-29）：窗洞缩进墙 KIT.win.depth，太阳从高处来，窗顶一截和一侧窗套落在影里，窗台那一道受光
              float d = side * fade * ${KIT.win.k.toFixed(2)};
              #ifdef KS_DETAIL
              d *= 1.0 - uDetail;                                        // 地点楼拉近时换成下面那套更细的
              #endif
              float u = (f.x - wb.x) / (wb.y - wb.x), v = (f.y - wb.z) / (wb.w - wb.z);
              float lintel = win * smoothstep(${(1 - KIT.win.lintel).toFixed(2)}, 1.0, v);
              float jamb = win * (1.0 - smoothstep(0.0, ${KIT.win.jamb.toFixed(2)}, u));
              float sill = box1(f.x, wb.x - 0.03, wb.y + 0.03, aa) * box1(f.y, wb.z - 0.06, wb.z, ab) * step(0.25, cy) * step(style, 3.5);
              diffuseColor.rgb *= 1.0 - d * (0.62 * lintel + 0.34 * jamb + 0.18 * win);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.94, 0.9), d * sill * 0.55);
            }
            diffuseColor.rgb *= 1.0 - line * side * fade * 0.16 - (1.0 - fade) * 0.06 * side;
            // 亮窗（2026-11-27 夜景写实）：原来每扇都是同一种橙、均匀撒开，像点阵。真的楼夜里是——
            //  · 一层一层地亮：同一层的几间常常一起开着（自习、同一个课题组），按「层 + 四间一段」再掷一次骰子，亮的聚成一串；
            //  · 灯不一样：宿舍（住宅样式）是暖的台灯与白炽，教学办公楼是冷白的日光灯管；每栋里再混一点另一种；
            //  · 有的拉着帘：只透一层很淡的琥珀色。
            float run = wHash(vec3(floor(cs / 4.0), cell.y, cell.z) + vFac.w * 3.7);
            // 阈值按这一段的骰子在 0.4–1.6 倍 uLit 之间：run 均匀，阈值的期望仍是 uLit（uLit ≤ 0.625 时不截断），
            // 所以整城亮窗的比例还是 clock.js 里的 lit，只是聚成了串
            float lit = step(wHash(cell + vFac.w), uLit * (0.4 + 1.2 * run)) * win;
            float home = step(0.1, fract(vFac.z));                       // 住人的楼（dress 时在 style 上加了 0.25）
            float warmK = mix(0.18, 0.86, home);                          // 这栋楼的灯有多大比例是暖的
            float warm = step(wHash(cell + 9.7), warmK);
            float drawn = step(0.72, wHash(cell + 1.9));                  // 拉帘
            vec3 lampC = mix(vec3(0.78, 0.88, 1.0), vec3(1.0, 0.72, 0.4), warm);
            lampC = mix(lampC, vec3(0.95, 0.6, 0.32), drawn);
            float lampI = (2.0 + 2.4 * wHash(cell + 3.1)) * mix(1.0, 0.32, drawn) * mix(1.0, 0.86, 1.0 - warm);
            totalEmissiveRadiance += lampC * lit * uNight * uWin * lampI;
          }
          // 声场打在墙上：取墙外三米那一格的振幅，墙脚最亮、往上淡掉（波撞到这面墙、弹回去）
          float sideF = 1.0 - smoothstep(0.3, 0.5, abs(vGN.y));
          if (uFK > 0.001 && sideF > 0.01) {
            vec4 fq = texture2D(uFT, (vFW + normalize(vGN.xz + 1e-5) * 3.0 - uFE.xy) * uFE.z);
            float lit = fq.b * uFG / (fq.b * uFG + 0.6) * smoothstep(0.0012, 0.005, fq.b);
            float age = uFN - fq.a, band = fq.a > 0.0 ? exp(-max(age, 0.0) * 14.0) * step(0.0, age) : 0.0;
            totalEmissiveRadiance += uFC * (lit * 0.9 + band * 1.4) * sideF * exp(-vLoc.y / 10.0) * uFK;   // 墙脚被照亮：声音撞在这面墙上
          }
        }`);
  };
  mat.customProgramCacheKey = () => (detail ? 'ks-card-v3-d' : 'ks-card-v3');
}

// —— 地面的接触影：楼脚、树下的一圈柔和变暗。把楼底轮廓和树冠画进一张 1024 的图，模糊几遍，当 AO 贴在地面材质上（世界坐标采样）。
//      总览时楼和地的分界就靠它：没有它，楼像是浮在一张米色纸上。
const GD = { tex: { value: null }, ext: { value: new THREE.Vector3(0, 0, 1) } };
function boxBlur(a, N, r) {
  const b = new Float32Array(N * N), w = 2 * r + 1;
  for (let y = 0; y < N; y++) {                 // 横向滑动求和
    let sum = 0;
    for (let x = -r; x <= r; x++) sum += a[y * N + Math.min(N - 1, Math.max(0, x))];
    for (let x = 0; x < N; x++) { b[y * N + x] = sum / w; sum += a[y * N + Math.min(N - 1, x + r + 1)] - a[y * N + Math.max(0, x - r)]; }
  }
  for (let x = 0; x < N; x++) {                 // 纵向
    let sum = 0;
    for (let y = -r; y <= r; y++) sum += b[Math.min(N - 1, Math.max(0, y)) * N + x];
    for (let y = 0; y < N; y++) { a[y * N + x] = sum / w; sum += b[Math.min(N - 1, y + r + 1) * N + x] - b[Math.max(0, y - r) * N + x]; }
  }
}
function buildGroundDetail() {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const b of campus.buildings) for (const ring of b.r) for (let i = 0; i < ring.length; i += 2) {
    const x = m(ring[i]), z = -m(ring[i + 1]);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  x0 -= 14; z0 -= 14;
  const size = Math.max(x1 + 14 - x0, z1 + 14 - z0), N = 1024, px = N / size;
  const paint = (draw) => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const g = cv.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, N, N); g.fillStyle = '#fff';
    draw(g);
    const d = g.getImageData(0, 0, N, N).data, a = new Float32Array(N * N);
    for (let i = 0; i < a.length; i++) a[i] = d[i * 4] / 255;
    return a;
  };
  const bld = paint((g) => {
    for (const b of campus.buildings) {
      g.beginPath();
      for (const ring of b.r) { for (let i = 0; i < ring.length; i += 2) { const X = (m(ring[i]) - x0) * px, Z = (-m(ring[i + 1]) - z0) * px; if (i) g.lineTo(X, Z); else g.moveTo(X, Z); } g.closePath(); }
      g.fill('evenodd');
    }
  });
  const tre = paint((g) => {
    for (const z of campus.zones) for (let i = 0; i < z.trees.length; i += 3) { g.beginPath(); g.arc((m(z.trees[i]) - x0) * px, (-m(z.trees[i + 1]) - z0) * px, Math.max(1, m(z.trees[i + 2]) * 0.9 * px), 0, 6.2832); g.fill(); }
  });
  const wide = Float32Array.from(bld), tight = Float32Array.from(bld);
  for (let k = 0; k < 3; k++) { boxBlur(wide, N, 3); boxBlur(tight, N, 1); boxBlur(tre, N, 2); }
  const out = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    const ao = Math.max(0.5, 1 - 0.5 * wide[i] - 0.32 * tight[i] - 0.3 * tre[i]);
    out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = Math.round(ao * 255); out[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(out, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.needsUpdate = true;
  GD.tex.value = tex; GD.ext.value.set(x0, z0, 1 / size);
}

// —— 地面：路、铺地、草、球场。同一张灰度图集（R 沥青 / G 铺地砖 / B 草），各取一路，
//      再按十分之一的比例采一次当大尺度的斑驳（一处磨损、一片深草）。同样远看淡出，只管明暗和粗糙度。
function surfaceTex(mat, chan, scale, { amt = 0.4, rgh = 0.14, stripe = 0, ao = 0, snow = 0 } = {}) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSurfT = TEX.ground; sh.uniforms.uSurfOn = TEX.groundOn;
    sh.uniforms.uChan = { value: chan }; sh.uniforms.uScl = { value: scale };
    sh.uniforms.uAmt = { value: amt }; sh.uniforms.uRgh = { value: rgh }; sh.uniforms.uStripe = { value: stripe };
    sh.uniforms.uGD = GD.tex; sh.uniforms.uGDe = GD.ext; sh.uniforms.uAOk = { value: ao };
    sh.uniforms.uSnow = snowU; sh.uniforms.uSnowK = { value: snow };
    sh.uniforms.uFT = FIELD.tex; sh.uniforms.uFE = FIELD.ext; sh.uniforms.uFK = FIELD.k; sh.uniforms.uFC = FIELD.col; sh.uniforms.uFG = FIELD.gain; sh.uniforms.uFN = FIELD.now; sh.uniforms.uFI = FIELD.iso;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSLoc;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSLoc = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vSLoc; uniform sampler2D uSurfT, uGD; uniform vec3 uGDe;
        uniform float uSurfOn, uChan, uScl, uAmt, uRgh, uStripe, uAOk;
        uniform float uSnow, uSnowK;
        float snH(vec2 i) { return fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453); }
        float snN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(snH(i), snH(i + vec2(1.0, 0.0)), f.x), mix(snH(i + vec2(0.0, 1.0)), snH(i + vec2(1.0, 1.0)), f.x), f.y); }
        uniform sampler2D uFT; uniform vec3 uFE, uFC; uniform float uFK, uFG, uFN, uFI;
        float surfCh(vec4 c) { return uChan < 0.5 ? c.r : (uChan < 1.5 ? c.g : c.b); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (uAOk > 0.001) diffuseColor.rgb *= mix(1.0, texture2D(uGD, (vSLoc.xz - uGDe.xy) * uGDe.z).r, uAOk);   // 楼脚、树下的接触影
        if (uSnow > 0.001 && uSnowK > 0.0) {   // 积雪（12-08）：大块盖白，薄的地方露底色；路上碾过、踩过，留得少些（uSnowK）
          float sn = snN(vSLoc.xz * 0.045) * 0.65 + snN(vSLoc.xz * 0.23) * 0.35;
          float cover = uSnow * uSnowK * smoothstep(0.2, 0.56, sn + (uSnow - 0.5) * 0.45);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.87, 0.895, 0.93), cover);   // 雪偏一点冷，和奶白的楼分得开
          roughnessFactor = mix(roughnessFactor, 0.92, cover);
        }
        if (uSurfOn > 0.5) {
          vec2 uv = vSLoc.xz * uScl;
          float e = max(fwidth(uv.x), fwidth(uv.y));
          float keep = 1.0 - smoothstep(0.22, 0.5, e);
          float v = surfCh(texture2D(uSurfT, uv));
          float d = (v - 0.5) * uAmt * keep;
          if (keep > 0.02) d += (surfCh(texture2D(uSurfT, uv * 0.115 + 0.37)) - 0.5) * uAmt * 0.85 * keep;
          diffuseColor.rgb *= 1.0 + d;
          roughnessFactor = clamp(roughnessFactor + (0.5 - v) * uRgh * keep, 0.2, 1.0);
          if (uStripe > 0.5) {   // 球场割草条纹：一道一道反着倒
            float s = smoothstep(-0.06, 0.06, fract(vSLoc.x / 8.0 + vSLoc.z / 13.0) - 0.5);
            diffuseColor.rgb *= 1.0 + 0.1 * (s - 0.5) * keep;
          }
        }
        // 声场：波峰是一道亮的黄铜色，波谷把地面压暗一点（soundfield.js）
        if (uFK > 0.001) {
          vec4 fq = texture2D(uFT, (vSLoc.xz - uFE.xy) * uFE.z);
          float lit = fq.b * uFG / (fq.b * uFG + 0.6) * smoothstep(0.0012, 0.005, fq.b);   // 此刻被这段声音照到多少
          if (fq.a > 0.0) {
            // 等时线：到达时刻每过 uFI 秒一道细线；远处线挤在一起时淡掉，不出摩尔纹
            float g = fq.a / uFI, w = fwidth(g);
            float ln = (1.0 - smoothstep(0.5 * w, 1.5 * w + 0.02, abs(fract(g + 0.5) - 0.5))) * (1.0 - smoothstep(0.22, 0.45, w));
            float age = uFN - fq.a;                                   // 探测脉冲走过这里多久了
            ln *= smoothstep(0.0, 0.04, age);                          // 线是脉冲走过时刻下的
            float band = exp(-max(age, 0.0) * 18.0) * step(0.0, age);  // 脉冲本身：一道约 20 米宽的亮带往外扫
            totalEmissiveRadiance += uFC * (ln * (0.07 + 1.6 * lit + 1.0 * exp(-age * 3.0)) + band * 0.5) * uFK;
            diffuseColor.rgb *= 1.0 - 0.22 * ln * uFK;              // 白天：纹是刻进地面的一道暗线
          }
          totalEmissiveRadiance += uFC * lit * lit * 0.05 * uFK;
        }`);
  };
  mat.customProgramCacheKey = () => 'ks-surf-v4';
  return mat;
}

/** 树冠积雪（12-08）：冠顶朝上的那一面盖白，雪量和屋顶同一个 uSnow。叠在 mat() 原来的 onBeforeCompile 后面 */
function snowCap(m) {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(m, sh, r);
    sh.uniforms.uSnow = snowU;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vUpN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvUpN = normal.y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vUpN; uniform float uSnow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.935, 0.955), uSnow * 0.92 * smoothstep(0.1, 0.7, vUpN));');
  };
  m.customProgramCacheKey = () => (key ? key.call(m) : '') + '|snowcap';
  return m;
}

/** 水面：两道交叉的细波纹把法线弄皱一点，影棚的软箱就碎成一片一片的反光；不引入时间，特写里也不会「动」得不自然。 */
function waterize(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSnow = snowU;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWLoc;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWLoc = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWLoc; uniform float uSnow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ndiffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.69, 0.77), uSnow);')
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        normal = normalize(normal + vec3(
          sin(vWLoc.x * 0.55 + vWLoc.z * 0.21) * 0.16 + sin(vWLoc.x * 1.7 - vWLoc.z * 0.9) * 0.06, 0.0,
          cos(vWLoc.z * 0.63 - vWLoc.x * 0.27) * 0.16 + cos(vWLoc.z * 1.3 + vWLoc.x * 1.1) * 0.06));`);
  };
  mat.customProgramCacheKey = () => 'ks-water-v2';
  return mat;
}

// —— 影棚：三盏长条软箱（世界坐标，米）。黑胶上的镜面反射、各向异性高光，和楼、金属件的环境反射，都来自同这三盏 ——
// 颜色（r10）：三盏和太阳同一个色度，只在亮度上分主次（light-rig.js）；时段一换，环境贴图跟着重烘一次
// c = 中心，at = 朝向哪一点，u = 长边方向的粗略指向，hu / hv = 半长、半宽，col × i = 亮度（线性，HDR），env = 进环境贴图时的倍数
const STUDIO = [
  { c: [-1500, 2200, -900], at: [0, 0, 200], u: [1, 0, 1], hu: 1300, hv: 170, col: [1, 1, 1], i: 34, env: 0.32 },
  { c: [2300, 1100, 300], at: [0, 0, 0], u: [0, 1, 0], hu: 520, hv: 1300, col: [1, 1, 1], i: 16, env: 0.22 },
  { c: [-600, 1300, -2700], at: [0, 0, -200], u: [1, 0, 0], hu: 2400, hv: 190, col: [1, 1, 1], i: 26, env: 0.26 },
].map((b) => {
  const C = new THREE.Vector3(...b.c), N = new THREE.Vector3(...b.at).sub(C).normalize();
  const g = new THREE.Vector3(...b.u), Uh = g.sub(N.clone().multiplyScalar(g.dot(N))).normalize(), Vh = new THREE.Vector3().crossVectors(N, Uh);
  return { ...b, C, N, U: Uh.clone().multiplyScalar(b.hu), V: Vh.clone().multiplyScalar(b.hv), Uh, Vh, color: new THREE.Color(...b.col) };
});

/** 环境贴图：一间暗的影棚（上亮下暗的球面）+ 三盏软箱。换掉 RoomEnvironment 那间灰白的屋子：金属件、玻璃、楼的高光都落在同几盏灯上。 */
function studioEnv(pmrem, tintC = [1, 1, 1]) {
  const k = 1 / 40;                          // PMREM 的远裁剪面只到几百：整间屋子按比例缩进去，方向不变
  const s = new THREE.Scene();
  const sph = new THREE.SphereGeometry(90, 48, 24), pos = sph.attributes.position, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 90, t = Math.max(0, y);
    const v = 0.012 + 0.12 * Math.pow(t, 2.0) + (y < 0 ? 0.006 * (1 + y) : 0);
    col[i * 3] = v * tintC[0]; col[i * 3 + 1] = v * tintC[1]; col[i * 3 + 2] = v * tintC[2];
  }
  sph.setAttribute('color', new THREE.BufferAttribute(col, 3));
  s.add(new THREE.Mesh(sph, new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true })));
  for (const b of STUDIO) {
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(tintC[0], tintC[1], tintC[2]).multiplyScalar(b.i * b.env), side: THREE.DoubleSide }));
    pl.matrix.makeBasis(b.Uh.clone().multiplyScalar(b.hu * k), b.Vh.clone().multiplyScalar(b.hv * k), b.N.clone());
    pl.matrix.setPosition(b.C.clone().multiplyScalar(k));
    pl.matrixAutoUpdate = false;
    s.add(pl);
  }
  return pmrem.fromScene(s, 0.02, 0.1, 400).texture;
}
// —— 唱片：黑漆面。外圈刻纹按学期分带（bands.js）：最外是最早的学期，挨着校园的是最近的；带里一道细环 = 一张盘。
//      正在放的那张所在的学期，那一带展开，刻的是这张声片自己的频谱螺旋（groove.js，和刻声盘同一套）；唱针落在那一带里。
//      带与带之间是没刻纹的光面：软箱在光面上照得清清楚楚，在刻纹上被拉成一道道径向的光——黑胶在灯下就是这个样子。
function buildPlatter() {
  grooveTex = new THREE.DataTexture(new Uint8Array(TEX_W * BANDS), TEX_W, BANDS, THREE.RedFormat, THREE.UnsignedByteType);
  grooveTex.minFilter = grooveTex.magFilter = THREE.LinearFilter;
  grooveTex.needsUpdate = true;
  waveTex = new THREE.DataTexture(new Uint8Array(WAVE_W * WAVE_H).fill(128), WAVE_W, WAVE_H, THREE.RedFormat, THREE.UnsignedByteType);
  waveTex.minFilter = waveTex.magFilter = THREE.NearestFilter;
  waveTex.needsUpdate = true;
  inscCanvas = document.createElement('canvas');
  inscCanvas.width = 8192; inscCanvas.height = 64;
  inscTex = new THREE.CanvasTexture(inscCanvas);
  inscTex.minFilter = THREE.LinearMipmapLinearFilter;
  inscTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  platterMat = new THREE.ShaderMaterial({
    clipping: true,
    uniforms: {
      uG: { value: grooveTex }, uAngle: { value: 0 }, uPlay: { value: 0 }, uCut: { value: 0 }, uDur: { value: MAX_SEC },
      uTrail: { value: 0 }, uHas: { value: 0 }, uBright: { value: 1 },
      uCam: { value: new THREE.Vector3() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Vector3(1, 1, 1) },
      uB: { value: Array.from({ length: MAXB }, () => new THREE.Vector4()) }, uNB: { value: 0 },
      uAct: { value: new THREE.Vector2(ROUT, RIN) }, uActOn: { value: 0 },
      uW: { value: waveTex }, uInsc: { value: inscTex },
      uBoxC: { value: STUDIO.map((b) => b.C) }, uBoxU: { value: STUDIO.map((b) => b.U) }, uBoxV: { value: STUDIO.map((b) => b.V) },
      uBoxCol: { value: STUDIO.map((b) => new THREE.Vector3(b.color.r, b.color.g, b.color.b).multiplyScalar(b.i)) },
    },
    vertexShader: `varying vec2 vP; varying vec3 vW;
      #include <clipping_planes_pars_vertex>
      void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vP = vec2(w.x, -w.z); vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
      #include <clipping_planes_vertex>
      }`,
    fragmentShader: `
      precision highp float;
      varying vec2 vP; varying vec3 vW;
      #include <clipping_planes_pars_fragment>
      uniform sampler2D uG;
      uniform float uAngle, uPlay, uCut, uDur, uTrail, uHas, uBright, uActOn;
      uniform vec3 uCam, uSunDir, uSunCol;
      uniform vec4 uB[${MAXB}];
      uniform int uNB;
      uniform vec2 uAct;
      uniform vec3 uBoxC[3], uBoxU[3], uBoxV[3], uBoxCol[3];
      uniform sampler2D uW, uInsc;
      const float TAU = 6.28318530718;
      // 刻槽里的波形（-1..1）：tau 秒处，8 kHz 的点之间线性插值
      float wtex(float i) { return texture2D(uW, vec2((mod(i, ${WAVE_W}.0) + 0.5) / ${WAVE_W}.0, (floor(i / ${WAVE_W}.0) + 0.5) / ${WAVE_H}.0)).r * 255.0 / 127.0 - 128.0 / 127.0; }
      float wave(float tau) { float x = clamp(tau, 0.0, 9.9999) * ${WAVE_FS}.0, i0 = floor(x); return mix(wtex(i0), wtex(i0 + 1.0), x - i0); }
      const float TURN_S = ${TURN.toFixed(4)};
      const float R0 = ${R0.toFixed(4)}, R1 = ${R1.toFixed(4)}, P = ${PITCH.toFixed(6)};
      const float TEX_SEC = ${MAX_SEC.toFixed(1)};
      const float RIN = ${RIN.toFixed(1)}, ROUT = ${ROUT.toFixed(1)}, RP = ${RP.toFixed(1)}, RLAB = ${LABEL_R.toFixed(1)};
      const vec3 LAC = vec3(0.010, 0.010, 0.012);           // 黑漆
      const vec3 SCOPE = vec3(0.79, 0.51, 0.04);             // 示波黄（线性）
      float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
      // 镜面方向 R 打到第 i 盏软箱上的亮度（0..1，soft = 边缘羽化，按软箱半边长的比例）
      float boxHit(int i, vec3 Pw, vec3 R, float soft) {
        vec3 C = uBoxC[i], U = uBoxU[i], V = uBoxV[i];
        vec3 N = normalize(cross(U, V));
        float d = dot(R, N);
        if (abs(d) < 1e-4) return 0.0;
        float t = dot(C - Pw, N) / d;
        if (t <= 0.0) return 0.0;
        vec3 Q = Pw + R * t - C;
        float u = abs(dot(Q, U) / dot(U, U)), v = abs(dot(Q, V) / dot(V, V));
        return (1.0 - smoothstep(1.0 - soft, 1.0 + soft, u)) * (1.0 - smoothstep(1.0 - soft * 2.0, 1.0 + soft * 2.0, v));
      }
      // 刻纹的各向异性高光：纹沿圆周走，槽壁的法线只往径向歪——只有半程向量 H 落在「法线 × 径向」那个面里（T·H ≈ 0）的地方才反光，
      // 所以高光是一条过盘心、指向灯的径向光带（黑胶在灯下的那个「领结」）。w = 光带的宽（软箱越大越宽）；V 形槽的壁是 45°，再斜就照不到
      float kk(vec3 T, vec3 L, vec3 V, float w) {
        vec3 H = normalize(L + V);
        float t = dot(T, H);
        float tilt = acos(clamp(H.y / max(1e-4, length(H - T * t)), -1.0, 1.0));
        return exp(-t * t / (w * w)) * (1.0 - smoothstep(0.62, 0.78, tilt)) * smoothstep(0.0, 0.3, H.y);
      }
      void main() {
        #include <clipping_planes_fragment>
        float rho = length(vP);
        float px = max(fwidth(rho), 1e-3);
        vec3 V = normalize(uCam - vW);
        vec3 Nn = vec3(0.0, 1.0, 0.0);
        vec3 rad = normalize(vec3(vW.x, 0.0, vW.z) + 1e-5);
        vec3 T = vec3(-rad.z, 0.0, rad.x);
        vec3 R = reflect(-V, Nn);
        float fres = 0.04 + 0.96 * pow(1.0 - max(dot(Nn, V), 0.0), 5.0);

        // 这一点是光面（land，0）还是刻纹（groove，1）；sheen = 刻纹把光散开的程度
        float groove = 0.0, sheen = 0.6, dimK = 1.0, glow = 0.0, edgeScope = 0.0, edgeHover = 0.0, wallLit = 0.0, insc = 0.0;
        float fineZ = 1.0 - smoothstep(0.08, 0.5, px);
        // 引入槽与外沿：三道引入纹
        if (rho > ROUT && rho < RP) {
          float lead = 1.0 - smoothstep(0.0, px * 1.5, min(min(abs(rho - ROUT - 5.0), abs(rho - ROUT - 9.0)), abs(rho - ROUT - 13.0)) - 0.5);
          groove = lead * 0.8; sheen = 0.5;
        }
        // 走出槽：一道锁纹（locked groove：针走到这里就在同一圈里一直转）
        if (rho < RIN && rho > RLAB - 2.0) {
          groove = (1.0 - smoothstep(0.0, px * 1.5, abs(rho - RIN + 5.0) - 0.6)) * 0.8;
          // 死蜡刻字：这张盘的号和学期，手刻的细划痕。只有斜光扫过才读得出（见下面 insc 的光照）
          float r0 = RLAB + 2.0, r1 = RIN - 10.0;
          if (rho > r0 && rho < r1) insc = texture2D(uInsc, vec2(fract((atan(vP.x, vP.y) - uAngle) / TAU + 0.62), (rho - r0) / (r1 - r0))).r;
        }
        bool spiral = uHas > 0.5 && ((uActOn > 0.5 && rho <= uAct.x && rho >= uAct.y) || (uActOn < 0.5 && rho <= ROUT && rho >= RIN));
        if (!spiral && rho >= RIN - 0.5 && rho <= ROUT + 0.5) {
          for (int i = 0; i < ${MAXB}; i++) {
            if (i >= uNB) break;
            vec4 b = uB[i];
            float fl = b.w;
            float act = step(3.5, mod(fl, 8.0)), hov = step(1.5, mod(fl, 4.0)), dim = step(0.5, mod(fl, 2.0));
            // 带边的细线：正在放的那一带是示波黄，悬停的那一带是亮灰
            float eL = 1.0 - smoothstep(0.0, px * 1.2, min(abs(rho - b.x), abs(rho - b.y)));
            edgeScope = max(edgeScope, eL * act * uHas);
            edgeHover = max(edgeHover, eL * hov);
            if (rho <= b.x && rho >= b.y) {
              float t = (b.x - rho) / max(1e-3, b.x - b.y) * b.z;   // 带里第几张盘
              float k = floor(t), f = fract(t);
              float w = (b.x - b.y) / max(1.0, b.z);                  // 一道细环的宽（米）
              float aa = clamp(px / max(w * 0.12, 1e-3), 0.0, 1.0);    // 远看细环糊成一片：按像素尺度淡出
              float micro = mix(step(0.08, f) * step(f, 0.95), 0.87, aa);
              groove = 1.0;
              float fine = 1.0 - smoothstep(0.3, 1.2, px);
              float ripple = 0.5 + 0.5 * sin(rho * 5.3 + hash(k + b.z) * 6.28);
              sheen = (0.32 + 0.6 * hash(k * 7.13 + b.x)) * mix(1.0, 0.75 + 0.5 * ripple, fine) * mix(0.25, 1.0, micro);
              dimK = mix(1.0, 0.28, dim) * (1.0 + 0.7 * hov);
              break;
            }
          }
        }
        if (spiral) {
          float a0 = uActOn > 0.5 ? uAct.x : ROUT, a1 = uActOn > 0.5 ? uAct.y : RIN;
          float rn = R1 + (rho - a1) / max(1e-3, a0 - a1) * (R0 - R1);
          float psi = atan(vP.x, vP.y);
          float g = fract((uAngle - psi) / TAU);
          float u = (R0 - rn) / P - g;
          float k = floor(u), f = u - k;
          float tau = (g + k) * TURN_S;
          if (k >= 0.0 && tau <= uCut && rn >= R1 - P) {
            float aa = fwidth(u) * 1.2;
            float cut = 1.0 - smoothstep(0.86 - aa, 0.86 + aa, f);
            float e = texture2D(uG, vec2(tau / TEX_SEC, clamp(f / 0.86, 0.0, 1.0))).r;
            groove = cut;
            // 贴近看（一个像素不到半米）：刻槽收成一道 V 形细槽，沿着声音的波形左右摆——留声机的刻槽本来就是这样存声音的
            if (fineZ > 0.0) {
              // V 形槽的横截面（2026-11-30 组长：凑近看不到具体的刻槽）：s 从槽心 0 到槽沿 1；两壁 45°，
              // 朝外的那面壁接住软箱的光（亮）、朝里的那面背光（暗），槽底一道最黑，两沿各一道细亮边（刀切开漆面翻起的唇）
              float c = 0.43 + 0.25 * wave(tau);
              float hw = 0.2, sd = f - c, dd = abs(sd), a2 = fwidth(u) * 1.2;
              float g2 = 1.0 - smoothstep(hw - a2, hw + a2, dd);
              float s = clamp(dd / hw, 0.0, 1.0);
              float lip = exp(-pow((dd - hw) / max(a2 * 1.5, hw * 0.12), 2.0));
              groove = mix(groove, g2, fineZ);
              wallLit = (g2 * (sd > 0.0 ? 1.0 : 0.12) * smoothstep(0.08, 0.6, s) + 0.7 * lip) * fineZ;
              dimK *= mix(1.0, 0.25 + 0.75 * s, g2 * fineZ);   // 越往槽底越黑
            }
            sheen = 0.18 + 1.5 * smoothstep(0.03, 0.9, e);          // 响的地方纹更宽，灯下更亮：这一圈就是这张声片的频谱
            float d = mod(uPlay - tau, uDur);
            glow = (d < 0.3 ? 1.0 - d / 0.3 : 0.0) * uTrail * cut * (0.35 + 0.65 * smoothstep(0.02, 0.6, e));
          }
        }

        // 光：软箱 + 太阳（入夜是月光）
        vec3 mirror = vec3(0.0), aniso = vec3(0.0), blur = vec3(0.0);
        for (int i = 0; i < 3; i++) {
          vec3 L = normalize(uBoxC[i] - vW);
          mirror += uBoxCol[i] * boxHit(i, vW, R, 0.03);
          blur += uBoxCol[i] * boxHit(i, vW, R, 0.6);
          aniso += uBoxCol[i] * kk(T, L, V, 0.035) * 0.05;
        }
        aniso += uSunCol * kk(T, normalize(uSunDir), V, 0.012) * 0.12;
        vec3 envR = mix(vec3(0.004, 0.0045, 0.006), vec3(0.03, 0.032, 0.036), smoothstep(0.0, 0.9, R.y));
        vec3 land = (mirror + envR) * fres;
        vec3 grv = (aniso * sheen + blur * 0.006 * (0.4 + sheen) * fres + envR * (1.2 + 2.5 * sheen) * (0.3 + fres)) * dimK;
        vec3 col = LAC * (0.5 + 0.5 * max(dot(Nn, normalize(uSunDir)), 0.0)) * (uSunCol.r * 0.12 + 0.4);
        col += mix(land, grv, groove);
        // 刻字：划痕把镜面打碎——灯在镜面里时字是暗的；灯从斜里扫过时，划痕沿径向把光散回来，字是亮的
        if (insc > 0.01) {
          vec3 sc = vec3(0.0);
          for (int i = 0; i < 3; i++) sc += uBoxCol[i] * kk(rad, normalize(uBoxC[i] - vW), V, 0.09) * 0.03;
          sc += uSunCol * kk(rad, normalize(uSunDir), V, 0.05) * 0.08 + blur * 0.0025 + envR * 1.5;
          col = mix(col, sc, insc * 0.9);
        }
        col += normalize(uBoxCol[0] + 1e-4) * 0.75 * wallLit;
        col *= uBright;
        // 外沿倒角：一道细亮边
        float bevel = smoothstep(RP - 3.0, RP - 0.5, rho);
        col += vec3(0.5, 0.5, 0.52) * bevel * uBright * (0.25 + 0.75 * fres);
        col = mix(col, SCOPE * (1.6 + 2.2 * (1.0 - uBright)), max(glow, edgeScope * 0.85));
        col = mix(col, vec3(0.32, 0.33, 0.35) * uBright, edgeHover * 0.6 * (1.0 - edgeScope));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const top = new THREE.Mesh(new THREE.CircleGeometry(RP, 256), platterMat);
  top.rotation.x = -Math.PI / 2;
  top.name = 'platter';
  scene.add(top);
  scene.add(buildLabel());
  buildPlate();
  // 唱片的边：薄薄一圈黑漆
  const lacquer = new THREE.MeshPhysicalMaterial({ color: '#050506', metalness: 0, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12 });
  const edge = new THREE.Mesh(new THREE.CylinderGeometry(RP, RP, 6, 256, 1, true), lacquer);
  edge.position.y = -3;
  scene.add(edge);
  // 唱片下面的转盘：车削铝。顶面露出来的那圈宽边是钟面（paintBezel），侧面一圈刻度和它对齐；两样装在 dial 里一起转（stage.js 的 stepDial）
  const tex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t; };
  dial = new THREE.Group();
  scene.add(dial);
  rim = new THREE.Mesh(new THREE.CylinderGeometry(PR, PR - 8, 34, 256, 1, true), new THREE.MeshStandardMaterial({ color: '#FFFFFF', map: tex(paintRimSide()), metalness: 0.9, roughness: 0.26 }));
  rim.position.y = -6 - 17;
  dial.add(rim);
  lip = new THREE.Mesh(polarRing(RP, PR, 512), new THREE.MeshStandardMaterial({ color: '#D9DDE1', map: tex(paintBezel()), metalness: 0.62, roughness: 0.34 }));   // 缎面：镜面铝只映出四周的暗，刻字就看不见了
  lip.rotation.x = -Math.PI / 2;
  lip.position.y = -6;
  dial.add(lip);
  if (HAND) buildHand(); else buildLamp();
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(RP - 120, RP - 110, 22, 128), new THREE.MeshStandardMaterial({ color: '#0C0D10', metalness: 0.6, roughness: 0.5 }));
  collar.position.y = -51;
  scene.add(collar);
  buildPlinth();
}

/** 一圈平环，uv 换成极坐标：u 沿圆周走（psi = psi0 + u·dpsi，psi 从正北顺时针），v 从内沿到外沿。贴一张长条图就是一圈刻度。 */
function polarRing(r0, r1, seg, psi0 = 0, dpsi = TAU) {
  const g = new THREE.RingGeometry(r0, r1, seg, 1, Math.PI / 2 - psi0 - dpsi, dpsi), uv = g.attributes.uv;
  for (let j = 0; j <= 1; j++) for (let i = 0; i <= seg; i++) uv.setXY(j * (seg + 1) + i, 1 - i / seg, j);
  return g;
}
/** 盘沿顶面的钟面，展开成长条：横着是一圈（钟点 h 在 x = h/24·宽），竖着是外沿（上）到内沿（下）。
 *  十二地支各管两小时，字摆在时辰正中（子在零点）；时辰交界的单数整点一道长刻，双数整点一道短刻，每 15 分钟一个点。拉丝铝上填黑漆，字头朝外 */
function paintBezel() {
  const W = 8192, H = 256, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d'), ky = H / BZ, kx = (r) => W / (TAU * r), Y = (r) => H - (r - RP) * ky;
  const each = (x, f) => { for (const o of [-W, 0, W]) f(x + o); };   // 接缝两边都画一次
  g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < H; i += 2) { g.fillStyle = `rgba(0,0,0,${0.02 + 0.04 * Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1)})`; g.fillRect(0, i, W, 1); }   // 车削的同心细纹
  g.fillStyle = '#1C2027';
  for (const r of [RP + 5, PR - 2]) g.fillRect(0, Y(r + 0.5), W, ky);
  for (let q = 0; q < 96; q++) {
    const x = (q / 96) * W, r = PR - 13;
    if (q % 4) { each(x, (x) => { g.beginPath(); g.ellipse(x, Y(r), 2.6 * kx(r), 2.6 * ky, 0, 0, TAU); g.fill(); }); continue; }
    const r0 = (q / 4) % 2 ? PR - 27 : PR - 19;   // 单数整点是时辰的交界：长刻
    each(x, (x) => g.fillRect(x - 1.6 * kx(PR), Y(PR - 4), 3.2 * kx(PR), (PR - 4 - r0) * ky));
  }
  const rg = RP + 31, size = 44 * ky;
  g.font = `${size}px "Zhuque", "Noto Serif CJK SC", "STFangsong", "FangSong", serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.strokeStyle = '#1C2027'; g.lineWidth = 1.4 * ky;   // 仿宋笔画细，远看会断：描一道边加粗
  [...'子丑寅卯辰巳午未申酉戌亥'].forEach((ch, i) => each(((i * 2) / 24) * W, (x) => { g.save(); g.translate(x, Y(rg)); g.scale(kx(rg) / ky, 1); g.fillText(ch, 0, 0); g.strokeText(ch, 0, 0); g.restore(); }));
  return c;
}
/** 转盘侧面：和钟面对齐的 96 个刻度点、整点一道竖刻（侧面的 uv 从正南起逆时针：钟点 h 在 u = 0.5 − h/24）。 */
function paintRimSide() {
  const W = 4096, c = document.createElement('canvas');
  c.width = W; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#C9CDD1'; g.fillRect(0, 0, W, 64);
  g.fillStyle = '#15171B';
  for (let q = 0; q < 96; q++) { const x = ((((0.5 - q / 96) % 1) + 1) % 1) * W; for (const o of [-W, 0, W]) { if (q % 4) g.fillRect(x + o - 4, 26, 8, 12); else g.fillRect(x + o - 4, 14, 8, 36); } }
  g.fillRect(0, 54, W, 2);
  g.fillRect(0, 8, W, 1);
  return c;
}
/** 那盏灯（A）：立在盘的北边——首页的镜头里唱机前沿出了画，只有北边那一段盘沿看得见，正北也正好是表盘十二点的位置。
 *  一根石墨小柱，灯头探到盘沿上方，示波黄的灯罩朝着盘心；灯下那一小段盘沿被照亮（lampPool，不跟盘转），那一格就是此刻 */
function buildLamp() {
  const g = new THREE.Group(), graph = new THREE.MeshStandardMaterial({ color: '#17191D', metalness: 0.6, roughness: 0.42 }), z0 = -(PR + 40);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(15, 17, 74, 32), graph);
  post.position.set(0, -62 + 37, z0);
  const head = new THREE.Mesh(new THREE.BoxGeometry(24, 13, 62), graph);
  head.position.set(0, 14, z0 + 22);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(6.5, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(COL.scope).multiplyScalar(3.2), toneMapped: false }));
  lens.position.set(0, 12, z0 + 53.2);
  lens.rotation.x = 0.55;   // 斜着朝下照
  g.add(post, head, lens);
  g.rotation.y = -LAMP_PSI;
  scene.add(g);
  lampPool = new THREE.Mesh(polarRing(RP + 1, PR - 0.5, 96, LAMP_PSI - 0.22, 0.44), new THREE.ShaderMaterial({
    uniforms: { uK: { value: 0.6 }, uC: { value: new THREE.Color(COL.scope) } },
    clipping: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: 'varying vec2 vUv;\n#include <clipping_planes_pars_vertex>\nvoid main() { vUv = uv; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <clipping_planes_vertex>\n}',
    fragmentShader: `uniform float uK; uniform vec3 uC; varying vec2 vUv;
      #include <clipping_planes_pars_fragment>
      void main() {
        #include <clipping_planes_fragment>
        float a = (vUv.x - 0.5) * 0.44, core = exp(-pow(a / 0.016, 2.0)), spill = exp(-pow(a / 0.07, 2.0));
        float edge = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.8, vUv.y);
        gl_FragColor = vec4(uC * uK * (0.55 * spill + 0.9 * core) * edge, 1.0);
      }`,
  }));
  lampPool.rotation.x = -Math.PI / 2;
  lampPool.position.y = -5.6;
  scene.add(lampPool);
}
/** B 的样品：一根细黄线从标签边横过刻纹带，一直指到盘沿上的钟点（不跟盘转，stage.js 每帧把它转到钟点上）。 */
function buildHand() {
  hand = new THREE.Group();
  const yel = new THREE.MeshBasicMaterial({ color: new THREE.Color(COL.scope).multiplyScalar(1.8), toneMapped: false });
  const bar = (r0, r1, y, w) => new THREE.Mesh(new THREE.PlaneGeometry(w, r1 - r0).rotateX(-Math.PI / 2).translate(0, y, -(r0 + r1) / 2), yel);
  const dot = (r, y, s) => { const m = new THREE.Mesh(new THREE.CircleGeometry(s, 24).rotateX(-Math.PI / 2), yel); m.position.set(0, y, -r); return m; };
  hand.add(bar(LABEL_R + 8, RP, 0.9, 4), bar(RP, PR - 6, -5.4, 4), dot(LABEL_R + 8, 0.95, 6), dot(PR - 13, -5.3, 7));
  scene.add(hand);
}

// —— 机座：一块圆角方的阳极氧化石墨铝，拉丝顶面、抛光倒角；四只脚。唱片机该有的体量 ——
const PLINTH = { half: RP + 250, r: 150, top: -62, h: 78 };
let powerLed = null;
function buildPlinth() {
  const { half, r } = PLINTH, s = new THREE.Shape();
  s.moveTo(-half + r, -half);
  s.lineTo(half - r, -half); s.quadraticCurveTo(half, -half, half, -half + r);
  s.lineTo(half, half - r); s.quadraticCurveTo(half, half, half - r, half);
  s.lineTo(-half + r, half); s.quadraticCurveTo(-half, half, -half, half - r);
  s.lineTo(-half, -half + r); s.quadraticCurveTo(-half, -half, -half + r, -half);
  const bev = 9;
  const g = new THREE.ExtrudeGeometry(s, { depth: PLINTH.h - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 4, curveSegments: 24 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, PLINTH.top - PLINTH.h + bev, 0);
  // 顶面：一张 2048 的拉丝纹（横向细丝）+ 丝印。ExtrudeGeometry 顶面的 uv 就是形状坐标（米），按机座尺寸换成 0..1
  const N = 2048, c = document.createElement('canvas');
  c.width = c.height = N;
  const x2 = c.getContext('2d');
  x2.fillStyle = '#3B3F47'; x2.fillRect(0, 0, N, N);
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 9000; i++) {
    const y = rnd() * N, l = 80 + rnd() * 900, x = rnd() * N, a = 0.025 + rnd() * 0.05;
    x2.fillStyle = rnd() < 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.4})`;
    x2.fillRect(x, y, l, 1);
  }
  const k = N / (2 * half), P = (x, z) => [(x + half) * k, (z + half) * k];   // 世界 (x, z) → 贴图像素（贴图 v 朝 −z）
  x2.fillStyle = 'rgba(214,218,222,0.78)';
  x2.textBaseline = 'alphabetic';
  // 左前角：铭牌字
  let [px, py] = P(-half + 120, half - 150);
  x2.font = `${46 * k}px "Zhuque", "Noto Serif CJK SC", "STFangsong", "FangSong", serif`;
  x2.fillText('刻 声', px, py);
  x2.font = `${15 * k}px "Zhuque", "Noto Serif CJK SC", "STFangsong", "FangSong", serif`;
  x2.fillText('学院路馆藏 · 十秒声片柜', px, py + 30 * k);
  // 右前角：转速。刻声的盘一圈两秒，就是每分钟三十转（只有这一档，不画 45：没有的档位不印）
  [px, py] = P(half - 330, half - 150);
  x2.font = `${15 * k}px "Zhuque", "Noto Serif CJK SC", "STFangsong", "FangSong", serif`;
  x2.fillText('转速', px, py - 48 * k);
  x2.font = `${30 * k}px "Zhuque", "Noto Serif CJK SC", "STFangsong", "FangSong", serif`;
  x2.fillStyle = 'rgba(230,190,58,0.95)';
  x2.fillText('30', px, py);
  x2.font = `${12 * k}px "Zhuque", "Noto Serif CJK SC", "STFangsong", "FangSong", serif`;
  x2.fillStyle = 'rgba(214,218,222,0.6)';
  x2.fillText('每分钟转数', px, py + 24 * k);
  // 后沿：钟点片仓（changer.js 的 INDEX），格前印钟点，左头一行小字
  x2.fillStyle = 'rgba(214,218,222,0.55)';
  x2.textAlign = 'center';
  x2.font = `${9 * k}px "Zhuque", "Noto Serif CJK SC", "STFangsong", "FangSong", serif`;
  for (let h = 0; h < INDEX.n; h++) { [px, py] = P(INDEX.x0 + h * INDEX.dx, INDEX.z + 27); x2.fillText(String(h), px, py); }
  x2.textAlign = 'right';
  x2.font = `${13 * k}px "Zhuque", "Noto Serif CJK SC", "STFangsong", "FangSong", serif`;
  [px, py] = P(INDEX.x0 - 24, INDEX.z + 5); x2.fillText('钟点片仓', px, py);
  x2.textAlign = 'start';
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  // 形状坐标 → uv：ExtrudeGeometry 的顶面 uv = 形状的 (x, y)；rotateX(−90°) 之后形状的 y 是 −z
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + half) / (2 * half), (uv.getY(i) + half) / (2 * half));
  const mat = new THREE.MeshPhysicalMaterial({ color: '#FFFFFF', map: tex, metalness: 0.88, roughness: 0.34, anisotropy: 0.8, anisotropyRotation: 0, clearcoat: 0.3, clearcoatRoughness: 0.25 });
  const slab = new THREE.Mesh(g, mat);
  slab.receiveShadow = true;
  slab.castShadow = true;
  scene.add(slab);
  // 电源灯：电机转着时亮示波黄（frame 里跟着 motorOn 走）
  powerLed = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 3, 24), new THREE.MeshStandardMaterial({ color: '#1A1A1A', emissive: COL.scope, emissiveIntensity: 0, roughness: 0.3 }));
  powerLed.position.set(half - 360, PLINTH.top + 1.5, half - 150 - 20);
  scene.add(powerLed);
  const footMat = new THREE.MeshStandardMaterial({ color: '#0B0C0E', metalness: 0.7, roughness: 0.4 });
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const f = new THREE.Mesh(new THREE.CylinderGeometry(70, 82, 36, 48), footMat);
    f.position.set(x * (half - 190), PLINTH.top - PLINTH.h - 18, z * (half - 190));
    scene.add(f);
  }
}

/** 盘心标签：石墨蓝的纸面，外沿一圈仿宋印字，像唱片中间那张标签。校园模型就摆在它上面。 */
let labelPaint = null;
// —— 钟点牌：盘心标签北边那一段（外圈印字在这里空出来），示波黄的字写着这张盘是哪个钟点的，和北边那盏灯对着。换盘时换字（stage.js 的 swapDisc）——
let hourPlate = null;
function buildPlate() {
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 192;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  hourPlate = new THREE.Mesh(polarRing(LABEL_R - 58, LABEL_R - 6, 96, -PLATE_SPAN / 2, PLATE_SPAN), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.2, transparent: true, depthWrite: false, roughness: 0.62, metalness: 0 }));
  hourPlate.rotation.x = -Math.PI / 2;
  hourPlate.position.y = 0.6;
  hourPlate.userData = { c, tex };
  scene.add(hourPlate);
}
function setPlate(text) {
  const { c, tex } = hourPlate.userData, g = c.getContext('2d'), W = c.width, H = c.height;
  const ky = H / 52, kx = W / (PLATE_SPAN * (LABEL_R - 32)), size = 30, gap = size * 1.3, chars = [...text], x0 = (-gap * (chars.length - 1)) / 2;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, W, H);
  g.translate(W / 2, H / 2);
  g.scale(kx / ky, 1);   // 之后横竖都按 ky 像素/米：字沿着弧排，不被拉宽
  g.font = `${size * ky}px "Zhuque", "Noto Serif CJK SC", "STFangsong", "FangSong", serif`;
  g.fillStyle = COL.scope;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  chars.forEach((ch, i) => g.fillText(ch, (x0 + gap * i) * ky, 0));
  tex.needsUpdate = true;
}
/** 在盘心标签的内圈加盖一行字（沿圆周，示波黄）：第一位落款的人和日子。只盖一次，刷新后由馆藏数据决定还在不在。 */
function stampLabel(text) {
  if (!labelPaint) return;
  const { g, k, tex } = labelPaint;
  const r = (LABEL_R - 84) * k, size = 22 * k, chars = [...text];
  g.save();
  g.font = `${size}px "Zhuque", "Noto Serif CJK SC", "STFangsong", "FangSong", serif`;
  g.fillStyle = COL.scope;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const step = (size * 1.15) / r, a0 = Math.PI / 2 + (step * (chars.length - 1)) / 2;   // 摆在南侧（离观者最近），字头朝外
  chars.forEach((ch, i) => { const a = a0 - step * i; g.save(); g.rotate(a); g.translate(r, 0); g.rotate(-Math.PI / 2); g.fillText(ch, 0, 0); g.restore(); });
  g.restore();
  tex.needsUpdate = true;
}
function buildLabel() {
  const N = 4096, c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d');
  const k = N / 2 / LABEL_R;                  // 像素 / 米
  g.translate(N / 2, N / 2);
  g.fillStyle = COL.ink;
  g.beginPath(); g.arc(0, 0, LABEL_R * k, 0, Math.PI * 2); g.fill();
  // 两道细线夹住印字
  g.strokeStyle = 'rgba(211,215,218,0.55)';
  g.lineWidth = 0.9 * k;
  for (const r of [LABEL_R - 6, LABEL_R - 58]) { g.beginPath(); g.arc(0, 0, r * k, 0, Math.PI * 2); g.stroke(); }
  // 印字：沿圆周排，字头朝外
  const text = '北京航空航天大学学院路校区　刻声馆藏　二〇二六年秋季学期　每分钟三十转　';
  const r = (LABEL_R - 32) * k, size = 30 * k;
  g.font = `${size}px "Zhuque", "Noto Serif CJK SC", "STFangsong", "FangSong", serif`;
  g.fillStyle = COL.paper;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const chars = [...text], step = (Math.PI * 2 - PLATE_SPAN) / chars.length;   // 北边空出一段给钟点牌
  chars.forEach((ch, i) => {
    const a = -Math.PI / 2 + PLATE_SPAN / 2 + step * (i + 0.5);
    g.save();
    g.rotate(a);
    g.translate(r, 0);
    g.rotate(Math.PI / 2);
    g.fillText(ch, 0, 0);
    g.restore();
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  // 校园四边外面的四条路（OpenStreetMap）：认得出是学院路上的这一块。路名牌和后来盖的落款画在另一张透明图上，
  // 压在螺钿（inlay.js，0.46 米）上面
  const T = 2048, top = document.createElement('canvas');
  top.width = top.height = T;
  const tg = top.getContext('2d'), tk = T / 2 / LABEL_R;
  tg.translate(T / 2, T / 2);
  paintStreets(tg, tk, '"Zhuque", "Noto Serif CJK SC", "STFangsong", "FangSong", serif');
  const topTex = new THREE.CanvasTexture(top);
  topTex.colorSpace = THREE.SRGBColorSpace;
  topTex.anisotropy = 8;
  labelPaint = { c: top, g: tg, k: tk, tex: topTex };
  // 夜里只让印字自己微微亮：另画一张只有字的图做自发光
  const e = document.createElement('canvas');
  e.width = e.height = 2048;
  const ge = e.getContext('2d');
  ge.scale(0.5, 0.5);
  ge.drawImage(c, 0, 0);
  const img = ge.getImageData(0, 0, 2048, 2048), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const v = Math.max(0, d[i] - 120) * 1.9; d[i] = d[i + 1] = d[i + 2] = Math.min(255, v); }
  ge.putImageData(img, 0, 0);
  const etex = new THREE.CanvasTexture(e);
  etex.colorSpace = THREE.SRGBColorSpace;
  labelMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0, emissiveMap: etex, emissive: 0xffe6c4, emissiveIntensity: 0 });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(LABEL_R, 256), labelMat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.4;
  mesh.receiveShadow = true;
  labelTop = new THREE.MeshStandardMaterial({ map: topTex, transparent: true, depthWrite: false, roughness: 0.62, metalness: 0, emissiveMap: topTex, emissive: 0xffe6c4, emissiveIntensity: 0 });
  const over = new THREE.Mesh(new THREE.CircleGeometry(LABEL_R, 128), labelTop);
  over.position.z = 0.32;
  over.receiveShadow = true;
  mesh.add(over);
  return mesh;
}
// —— 校园：底座 + 十个区块（地块、道路、绿地、场地、楼、树、路灯）+ 体育馆一组地标 ——
// 楼按校方导览图的五类用途着色（色相取自导览图图例，压低了饱和度，和盘的五色放在一起不打架）；
// 地面压成中灰，路是浅色——白天靠「浅路 + 彩楼 + 深树」分出层次，不再是一片白。
const POOL_WALL = 13;                  // 游泳馆石材墙身高（米，已含竖向放大），拱顶另做

// —— 卡纸模型：一栋楼 = 墙身（0.35 米的细倒角）+ 檐口 + 女儿墙 + 屋顶小房。颜色走顶点色，立面（印在纸上的窗）走 aFac ——
// 不做屏幕空间描边：边缘的倒角自己会接住软箱的光，那一道细亮线就是卡纸的切边。
const ringM = (r) => { const v = []; for (let i = 0; i < r.length; i += 2) v.push([m(r[i]), m(r[i + 1])]); return v; };
const shapeM = (pts, holes = []) => {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  return s;
};
/** 平面环挤出成一块板：底 y0、顶 y1；bevel > 0 时先内缩再倒角，外轮廓不变。 */
function slab(pts, y0, y1, { bevel = 0, holes = [] } = {}) {
  const b = holes.length ? 0 : Math.min(bevel, (y1 - y0) / 3);
  const g = new THREE.ExtrudeGeometry(shapeM(b ? offsetRing(pts, -b) : pts, holes),
    { depth: Math.max(0.02, y1 - y0 - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: 1, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0 + b, 0);
  return g;
}
/** 刷顶点色（朝上的面用 roof，其余用 wall）并写立面参数。返回非索引几何（各种来路的几何才合得起来）。 */
function dress(g0, wall, roof, fac) {
  const g = g0.index ? g0.toNonIndexed() : g0;
  const n = g.attributes.normal, N = n.count, col = new Float32Array(N * 3), f = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    const c = n.getY(i) > 0.5 ? roof : wall;
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    f.set(fac, i * 4);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aFac', new THREE.BufferAttribute(f, 4));
  g.setAttribute('aGrow', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(N * 2), 2));
  return g;
}
/** 一张纸的颜色：底色 + 这一栋自己的一点偏差（同一种纸，裁的批次不同）。 */
function paperOf(hex, seed) {
  const c = new THREE.Color(hex), t = tintOf(seed), hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.min(0.95, Math.max(0.05, hsl.l + t.dl)));
  c.r = Math.max(0, c.r + t.dw * 0.5); c.b = Math.max(0, c.b - t.dw * 0.5);
  return c;
}
// —— 人的尺度：几样小物件（米，真实尺寸；摆的时候整体放大 1.6 倍）——
const UPY = new THREE.Vector3(0, 1, 0);
const tint = new THREE.Color();
const BIKE_COL = ['#E9C33B', '#3D82C4', '#4FA36A'].map((c) => new THREE.Color(c));   // 共享单车三家的车身色
const BIKE_GEO = (() => {
  // 两只轮（六边形的环，不封口）+ 车架、车座、车筐三块：每辆 60 个三角形左右（1679 辆，面数要省）
  const w = new THREE.CylinderGeometry(0.33, 0.33, 0.06, 6, 1, true).rotateX(Math.PI / 2);
  const a = w.clone().translate(-0.52, 0.36, 0), b = w.clone().translate(0.52, 0.36, 0);
  const frame = new THREE.BoxGeometry(1.0, 0.1, 0.06).translate(0, 0.6, 0);
  const seat = new THREE.BoxGeometry(0.24, 0.3, 0.12).translate(-0.24, 0.78, 0);
  const basket = new THREE.BoxGeometry(0.28, 0.42, 0.4).translate(0.62, 0.8, 0);
  return mergeGeometries([a, b, frame, seat, basket].map((g) => g.toNonIndexed()));
})();
const BENCH_GEO = mergeGeometries([new THREE.BoxGeometry(1.8, 0.08, 0.45).translate(0, 0.45, 0), new THREE.BoxGeometry(1.8, 0.4, 0.06).translate(0, 0.7, -0.2),
  new THREE.BoxGeometry(0.08, 0.45, 0.4).translate(-0.8, 0.22, 0), new THREE.BoxGeometry(0.08, 0.45, 0.4).translate(0.8, 0.22, 0)].map((g) => g.toNonIndexed()));
const GOAL_GEO = mergeGeometries([new THREE.BoxGeometry(0.12, 2.44 * 1.6, 0.12).translate(0, 1.22 * 1.6, -3.66), new THREE.BoxGeometry(0.12, 2.44 * 1.6, 0.12).translate(0, 1.22 * 1.6, 3.66),
  new THREE.BoxGeometry(0.12, 0.12, 7.44).translate(0, 2.44 * 1.6, 0)].map((g) => g.toNonIndexed()));
const HOOP_GEO = mergeGeometries([new THREE.BoxGeometry(0.15, 3.05 * 1.6, 0.15).translate(0.6, 1.52 * 1.6, 0), new THREE.BoxGeometry(0.08, 1.05 * 1.6, 1.8).translate(0, 3.2 * 1.6, 0),
  new THREE.BoxGeometry(1.0, 0.12, 0.15).translate(0.15, 2.6 * 1.6, 0)].map((g) => g.toNonIndexed()));
const NET_GEO = (W) => mergeGeometries([new THREE.BoxGeometry(0.1, 1.1 * 1.6, 0.1).translate(0, 0.55 * 1.6, -W / 2 + 0.6), new THREE.BoxGeometry(0.1, 1.1 * 1.6, 0.1).translate(0, 0.55 * 1.6, W / 2 - 0.6),
  new THREE.BoxGeometry(0.04, 0.5, W - 1.2).translate(0, 1.4, 0)].map((g) => g.toNonIndexed()));
// TD 体锻打卡走廊的障碍（组长 2026-11-29：和操场长边一样长、宽约 7 米、露天，一路是要打卡的障碍，器材最高 4 米左右）。
// x 沿走廊、z 横过走廊、y 朝上；高度和球门、球网一样乘 1.6。一站一件，沿走廊轮着摆
const bx = (sx, sy, sz, x, y, z) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z).toNonIndexed();
const pair = (f) => [f(-1), f(1)];
const COURSE_GEO = [
  [...pair((s) => bx(0.08, 0.9 * 1.6, 0.08, 0, 0.45 * 1.6, s * 1.5)), bx(0.06, 0.08, 3.1, 0, 0.9 * 1.6, 0)],                                  // 跨栏
  [bx(5, 0.14, 0.16, 0, 0.5 * 1.6, 0), ...pair((s) => bx(0.12, 0.5 * 1.6, 0.12, s * 2.2, 0.25 * 1.6, 0))],                                     // 平衡木
  [bx(0.3, 1.6 * 1.6, 4, 0, 0.8 * 1.6, 0)],                                                                                                    // 翻越矮墙
  [...pair((s) => bx(0.1, 2.4 * 1.6, 0.1, 0, 1.2 * 1.6, s * 1.2)), bx(0.06, 0.06, 2.5, 0, 2.4 * 1.6, 0)],                                       // 单杠
  [...pair((s) => pair((t) => bx(0.1, 2.2 * 1.6, 0.1, s * 2, 1.1 * 1.6, t * 0.6))).flat(), ...pair((t) => bx(4.1, 0.08, 0.08, 0, 2.2 * 1.6, t * 0.6)),
    ...[-1.5, -0.75, 0, 0.75, 1.5].map((x) => bx(0.05, 0.05, 1.2, x, 2.2 * 1.6, 0))],                                                           // 云梯
  [...pair((s) => pair((t) => bx(0.14, 4 * 1.6, 0.14, s * 1.6, 2 * 1.6, t * 2))).flat(), ...pair((t) => bx(3.3, 0.1, 0.1, 0, 4 * 1.6, t * 2)),
    ...[1, 2, 3].map((h) => bx(0.05, 0.05, 4, 1.6, h * 1.6, 0))],                                                                               // 攀爬架（最高的一件，4 米）
  [...pair((s) => pair((t) => bx(0.08, 0.6 * 1.6, 0.08, s * 1.5, 0.3 * 1.6, t * 1.4))).flat(), bx(3.1, 0.04, 2.9, 0, 0.6 * 1.6, 0)],           // 钻网
].map((parts) => mergeGeometries(parts));

/** 一块印着字的纸牌（Canvas 贴图，仿宋）：模型上贴的园名、主楼屋顶的校名。w×h 米，平放（flat）或立着。 */
function plate(text, w, h, { color = '#24304A', bg = null, flat = true, size = 0.72, weight = '' } = {}) {
  const K = 64, c = document.createElement('canvas');
  c.width = Math.round(w * K); c.height = Math.round(h * K);
  const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); }
  g.fillStyle = color;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  let fs = c.height * size;
  g.font = `${weight}${fs}px "Zhuque", "Noto Serif CJK SC", "STFangsong", "FangSong", serif`;
  const tw = g.measureText(text).width;
  if (tw > c.width * 0.94) { fs *= (c.width * 0.94) / tw; g.font = `${weight}${fs}px "Zhuque", "Noto Serif CJK SC", "STFangsong", "FangSong", serif`; }
  g.fillText(text, c.width / 2, c.height / 2 + fs * 0.04);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, transparent: !bg, roughness: 0.8, alphaTest: bg ? 0 : 0.05, side: THREE.DoubleSide }));
  if (flat) mesh.rotation.x = -Math.PI / 2;
  mesh.castShadow = !flat;
  return mesh;
}

// —— 主楼东立面：照着照片描的一张线稿（中青网 2022-10-17 老主楼正面照，out/r6/ref/zhulou-cyol-20221017.png）——
// 不贴照片：照片带透视、树、天光，贴在卡纸模型上一眼就是「照片糊上去的」（out/r6/exp/facade/ 里试过，见回执）。
// 从照片量出来的只有比例：窗宽 = 开间 × 0.57、窗高 = 层高 × 0.55、檐口一道深灰、底层石材。
// 门廊不再印在这张纸上：2026-11-28 起立在模型里（见 zhulouPortico），它把那一段墙整个挡住。
function elevation(wM, hM, { floors = 6 } = {}) {
  const K = 12, c = document.createElement('canvas');
  c.width = Math.min(2048, Math.round(wM * K)); c.height = Math.round(hM * K);
  const g = c.getContext('2d'), kx = c.width / wM, ky = c.height / hM;
  g.fillStyle = '#E8E4DA'; g.fillRect(0, 0, c.width, c.height);
  const fl = hM / floors, bay = 3.6, nb = Math.max(1, Math.round(wM / bay)), bw = wM / nb;
  // 底层石材 + 檐口
  g.fillStyle = '#D3CCBE'; g.fillRect(0, c.height - fl * ky, c.width, fl * ky);
  g.fillStyle = '#85827C'; g.fillRect(0, 0, c.width, 1.1 * ky);
  g.fillStyle = '#A5A197'; g.fillRect(0, 1.1 * ky, c.width, 0.35 * ky);
  for (let f = 0; f < floors; f++) {
    const y0 = (hM - (f + 1) * fl + fl * 0.24) * ky, wh = fl * 0.55 * ky;
    for (let b = 0; b < nb; b++) {
      const x0 = (b * bw + bw * 0.215) * kx, ww = bw * 0.57 * kx;
      g.fillStyle = '#566F86'; g.fillRect(x0, y0, ww, wh);
      g.strokeStyle = '#24304A'; g.lineWidth = Math.max(1, 0.12 * kx); g.strokeRect(x0, y0, ww, wh);
      g.beginPath(); g.moveTo(x0 + ww / 2, y0); g.lineTo(x0 + ww / 2, y0 + wh); g.moveTo(x0, y0 + wh * 0.32); g.lineTo(x0 + ww, y0 + wh * 0.32); g.stroke();
      g.fillStyle = '#F4F1EA'; g.fillRect(x0 - 0.15 * kx, y0 + wh, ww + 0.3 * kx, 0.22 * ky);   // 窗台
    }
  }
  // 纸纹：极淡的横向纤维
  g.globalAlpha = 0.05; g.fillStyle = '#000';
  for (let i = 0; i < 600; i++) g.fillRect(((i * 7919) % 997) / 997 * c.width, ((i * 104729) % 991) / 991 * c.height, 6 + (i % 13) * 3, 1);
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}
// —— 主楼的门廊与檐口（照片：_素材/主楼 原图 13/14/15 正面与两个斜侧、44 檐口近景；照片只在本机做参考，不进仓库）——
// 门廊就是 OSM 轮廓东面那段 6 米的外凸：最东边 25.5 米、往外挑 5.6 米，七级台阶；
// 照片上量的比例：六根方墩在 ±0.473 / ±0.297 / ±0.097 个门廊宽处，各 1.4 米见方；三门两窗；
// 门廊顶一道浅色斗栱挂在暗色檐下；朱红匾「为人民服务」宽 ≈ 门廊 0.28、高宽比 1:3.1。
// 局部坐标：x 沿立面（北为正），y 上，z 往东出挑（墙面在 z=0）。
const ZL = { wall: '#DDD7CA', stone: '#C9C3B4', step: '#B4ADA0', door: '#2A2E33', gold: '#C9A46A', tooth: '#CFC3A8', dark: '#6B675F' };
function zhulouPortico(q, mat) {
  const g = new THREE.Group(), F = NONE_FAC(0.42), M = mat();
  const W = q.L, D = 5.6, FL = 1.05, TOP = 10.4;
  const cWall = paperOf(ZL.wall, '门廊'), cStone = paperOf(ZL.stone, '门廊石'), cStep = paperOf(ZL.step, '门廊台阶');
  const cGold = paperOf(ZL.gold, '门廊斗栱'), cTooth = paperOf(ZL.tooth, '门廊栱'); const cDoor = new THREE.Color(ZL.door), cDark = new THREE.Color(ZL.dark);
  const put = (geo, c, part, extra) => {
    const m = new THREE.Mesh(dress(geo, c, c, F), M);
    if (part) m.userData.part = part;
    if (extra) Object.assign(m.userData, extra);
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
    return m;
  };
  const bx = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  // 台基（顶面 1.05 米）与七级台阶（级高 0.15、级深 0.30）
  put(bx(W, FL, D, 0, FL / 2, D / 2), cStone, 'portico');
  const st = [];
  for (let k = 0; k < 7; k++) st.push(bx(W, (k + 1) * 0.15, 0.30, 0, (k + 1) * 0.15 / 2, D + (6 - k) * 0.30 + 0.15));
  put(mergeGeometries(st), cStep, 'portico-steps');
  // 台阶两端各接一段矮石台 + 望柱栏板（照片 13：栏杆在台前，方形望柱顶着圆头）
  for (const s of [-1, 1]) {
    const x0 = s * (W / 2 + 2.3), zr = 3.25;
    put(bx(4.6, 1.05, 3.4, x0, 0.525, 1.7), cStone, 'portico');
    put(bx(4.6, 0.26, 0.3, x0, 1.2, zr), cStone, 'portico');                          // 扶手
    put(bx(4.6, 0.5, 0.18, x0, 0.82, zr), cStone, 'portico');                         // 栏板
    for (let i = 0; i < 4; i++) {
      const px = x0 + s * (-2.1 + i * 1.4);
      put(bx(0.34, 0.62, 0.34, px, 1.36, zr), cStone, 'portico');
      put(new THREE.SphereGeometry(0.2, 10, 8).translate(px, 1.75, zr), cStone, 'portico');
    }
  }
  // 门廊后墙：一整面石材，把纸上的窗挡在后面；门与匾挂在这面墙上
  put(bx(W - 0.3, TOP + 1.45, 0.4, 0, (TOP + 1.45) / 2, 0.2), cWall, 'portico');
  // 六根方墩（柱础、柱身、柱头）
  for (const f of [-0.473, -0.297, -0.097, 0.097, 0.297, 0.473]) {
    const x = f * W, z = D - 0.75;
    put(bx(1.4, TOP - FL - 0.2, 1.4, x, (TOP + FL) / 2, z), cWall, 'portico-pier');
    put(bx(1.62, 0.2, 1.62, x, TOP - 0.1, z), cWall, 'portico');
    put(bx(1.6, 0.2, 1.6, x, FL + 0.1, z), cWall, 'portico');
  }
  // 三个门洞（中间三开间）+ 两端各一扇窗（照片 13）：外面一圈深色门套，里面深木门
  for (const x of [-5.02, 0, 5.02]) {
    put(bx(3.36, 4.66, 0.1, x, FL + 2.15, 0.42), cDark, 'portico');                   // 门套
    put(bx(3.0, 4.3, 0.16, x, FL + 2.15, 0.46), cDoor, 'portico');
    put(bx(3.2, 0.34, 0.3, x, FL + 5.45, 0.5), cDark, 'portico');                    // 门楣
    put(bx(2.7, 0.9, 0.06, x, FL + 4.75, 0.56), cGold, 'portico');                    // 亮窗格栅
  }
  for (const x of [-9.82, 9.82]) {
    put(bx(2.76, 3.36, 0.1, x, FL + 3.5, 0.42), cDark, 'portico');
    put(bx(2.4, 3.0, 0.14, x, FL + 3.5, 0.46), cDoor, 'portico');
  }
  // 门廊的顶：一块压在天花下的板，把檐下压暗，门廊才有进深（照片 08：里面有筒灯与格顶，这里只做体块）
  put(bx(W, 0.3, D, 0, TOP - 0.15, D / 2), cWall, 'portico');
  // 匾额：朱底金字「为人民服务」，挂在门廊最外面：柱子前面、顶边贴着檐口下沿（照片 13；组长 12-09：原来挂在后墙上，被柱子和天花挡在里面）
  const plaque = plate('为人民服务', 7.2, 2.3, { bg: '#B7353B', color: '#E9CF8C', flat: false, size: 0.6 });
  plaque.position.set(0, TOP + 0.85 - 1.15, D + 0.1);
  g.add(plaque);
  plaque.userData.part = 'portico-plaque'; plaque.userData.text = '为人民服务';
  // 门廊顶：暗色檐槽里挂一排金色斗栱，上面一道出挑的檐口
  put(bx(W - 1.6, 0.9, 0.5, 0, TOP + 0.45, D - 0.9), cDark, 'portico');
  {
    const teeth = [];
    const add = (x, z, along) => {
      const t = mergeGeometries([new THREE.BoxGeometry(along ? 0.9 : 0.32, 0.34, along ? 0.32 : 0.9).translate(0, 0.17, 0),
        new THREE.BoxGeometry(along ? 0.62 : 0.5, 0.3, along ? 0.5 : 0.62).translate(0, -0.13, 0),
        new THREE.BoxGeometry(along ? 0.9 : 0.3, 0.16, along ? 0.3 : 0.9).translate(0, 0.42, 0)]);
      t.translate(x, 0, z);
      teeth.push(t);
    };
    const nf = Math.round((W - 1.4) / 0.85), nb = Math.round((D - 1.4) / 0.85);
    for (let i = 0; i < nf; i++) add(-W / 2 + 0.7 + (i + 0.5) * ((W - 1.4) / nf), D - 0.15, true);   // 正面
    for (const s of [-1, 1]) for (let i = 0; i < nb; i++) add(s * (W / 2 - 0.15), 0.7 + (i + 0.5) * ((D - 1.4) / nb), false);   // 两侧转角
    const mesh = put(mergeGeometries(teeth).translate(0, TOP, 0), cTooth, 'portico-dougong');
    mesh.userData.units = nf + 2 * nb;
  }
  put(bx(W + 1.0, 0.45, D + 1.0, 0, TOP + 1.12, D / 2 + 0.5), cGold, 'portico');
  put(bx(W + 1.1, 0.16, D + 1.1, 0, TOP + 1.42, D / 2 + 0.55), cTooth, 'portico');
  // 门廊自己算进「楼」的外接盒里：枢轴还在楼心，镜头要对准这里（见 stage.js 的 h.focus）
  return g;
}
/** 主楼檐下一圈斗栱（照片 44：浅色栱头一格格挂在暗色檐下，整圈都有）。用整圈轮廓撒，东面门廊那段也在内。 */
function zhulouDougong(b, H, mat) {
  const pts = ringM(b.r[0]), F = NONE_FAC(0.66), M = mat();
  const cTooth = paperOf(ZL.tooth, '主楼栱'), cDark = paperOf(ZL.dark, '主楼檐下');
  const geos = [];
  let units = 0;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx2, by2] = pts[(i + 1) % pts.length];
    const dx = bx2 - ax, dy = by2 - ay, L = Math.hypot(dx, dy);
    if (L < 1.5) continue;
    const nx = dy / L, ny = -dx / L, th = Math.atan2(-dy, dx);        // 外法线在行进方向右手边
    const n = Math.max(1, Math.round(L / 1.5));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, t2 = mergeGeometries([
        new THREE.BoxGeometry(0.95, 0.4, 0.34).translate(0, -0.2, 0),
        new THREE.BoxGeometry(0.5, 0.3, 0.5).translate(0, -0.55, 0),
      ]);
      t2.rotateY(th);
      t2.translate(ax + dx * t + nx * 0.22, H - 1.5 - 0.42, -(ay + dy * t + ny * 0.22));
      geos.push(t2); units++;
    }
  }
  const g = new THREE.Group();
  const dark = new THREE.Mesh(dress(slab(offsetRing(pts, 0.3), H - 1.5 - 1.05, H - 1.5 + 0.02, { holes: [offsetRing(pts, -0.5).reverse()] }), cDark, cDark, F), M);
  const teeth = new THREE.Mesh(dress(mergeGeometries(geos), cTooth, cTooth, F), M);
  teeth.userData.part = 'zhulou-dougong'; teeth.userData.units = units;
  for (const m of [dark, teeth]) { m.castShadow = true; m.receiveShadow = true; g.add(m); }
  return g;
}
/** 主楼朝东（朝学院路）的几段墙：每段贴一张线稿；最东那一段立起 3D 门廊。 */
function zhulouFront(b, mat) {
  const pts = ringM(b.r[0]), H = b.h * EX, g = new THREE.Group();
  const segs = [];
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length], L = Math.hypot(bx - ax, by - ay);
    if (L < 8 || (by - ay) / L < 0.9) continue;              // 外环逆时针、外法线在右手边：朝东的边是自南往北走（y 递增）
    segs.push({ ax, ay, bx, by, L, x: (ax + bx) / 2 });
  }
  if (!segs.length) return g;
  const east = Math.max(...segs.map((q) => q.x));
  for (const q of segs) {
    const wmat = new THREE.MeshStandardMaterial({ map: elevation(q.L, H, { floors: 6 }), roughness: 0.85 });
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(q.L, H), wmat);
    pl.rotation.y = Math.PI / 2;
    pl.position.set(q.x + 0.12, H / 2, -(q.ay + q.by) / 2);
    pl.scale.x = -1;                                          // 平面的正面朝 +x 时纹理是反的：翻回来
    pl.receiveShadow = true;
    pl.userData.zone = b.zone;
    g.add(pl);
    if (q.x === east) {
      const po = zhulouPortico(q, mat);
      po.userData.walkTrue = true;   // 走进去（walkin.js）时按真实高度：门廊是照着照片的真实米数做的，楼竖向缩回 1 / EX 时它不跟着缩
      po.position.set(q.x + 0.12, 0, -(q.ay + q.by) / 2);
      po.rotation.y = Math.PI / 2;
      g.add(po);
    }
  }
  g.add(zhulouDougong(b, H, mat));
  return g;
}

// —— 校园南路北侧三栋（逸夫科学馆、航空航天博物馆、晨兴音乐厅）：一条街墙，三栋分开雕，共用一套底子 ——
// 共用的规矩（组长 2026-11-30 定的方向）：改轮廓、投出影子的（半米以上的进退）做成卡纸实体；平面上的花样画线稿，
// 每米 12 像素、墨线 0.12 米、纸纹，和主楼东立面同一套；颜色在卡纸色系里取；夜里窗跟着钟亮（线稿另出一张窗的遮罩，
// 亮哪几扇按楼名掷骰子，和别的楼一样不是全亮）。比例从组长自摄的照片量（_素材/{逸夫楼,博物馆,晨兴音乐厅}，照片不进仓库）。
// 不贴照片：2026-11-30 拿逸夫楼正射试过，夜里那一面是一张调暗的白天照片、窗不亮；竖向放大 1.6 还得把照片拉长 1.3 倍
const INK = '#24304A', WIN_LAMP = new THREE.Color('#E0B880');
/** 一栋楼最朝南的那条边当正面：局部 x 沿立面（从外面看自左往右，0 在左端）、y 朝上、z 朝外，墙面在 z=0。put 把局部几何搬到世界里 */
function faceFrame(b) {
  const pts = ringM(b.r[0]);
  let s = null;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length], L = Math.hypot(bx - ax, by - ay), ny = -(bx - ax) / L;
    if (L > 6 && (!s || ny < s.ny)) s = { ax, ay, bx, by, L, ny, nx: (by - ay) / L };
  }
  const th = Math.atan2(s.nx, -s.ny), mx = (s.ax + s.bx) / 2, mz = -(s.ay + s.by) / 2;
  return { L: s.L, pts, put: (g) => g.translate(-s.L / 2, 0, 0).rotateY(th).translate(mx, 0, mz) };
}
/** 正面那张线稿：draw(d) 里用米作单位、y 从地面往上。返回贴图材质（白天是线稿，夜里窗的遮罩发光）。
 * alpha：纸是镂空的（没画的地方透明，看得见后面那一层），用在往外凸的那一层前脸上 */
function faceCard(wM, hM, wall, key, draw, alpha = false) {
  const W = Math.min(2048, Math.round(wM * 12)), Hp = Math.round(hM * 12), kx = W / wM, ky = Hp / hM;
  const mk = () => Object.assign(document.createElement('canvas'), { width: W, height: Hp });
  const c = mk(), e = mk(), g = c.getContext('2d'), ge = e.getContext('2d');
  if (!alpha) { g.fillStyle = wall; g.fillRect(0, 0, W, Hp); }
  ge.fillStyle = '#000'; ge.fillRect(0, 0, W, Hp);
  const X = (x) => x * kx, Y = (y) => (hM - y) * ky;
  let nw = 0, na = 0;
  const archPath = (ctx, cx, ys, r, y0) => { ctx.moveTo(X(cx - r), Y(y0)); ctx.lineTo(X(cx - r), Y(ys)); ctx.arc(X(cx), Y(ys), r * kx, Math.PI, 0); ctx.lineTo(X(cx + r), Y(y0)); };
  const d = {
    g, ge, X, Y, kx, wM, hM, wall, archPath, rnd: () => hrand(key + '拱' + na++),
    // 挖掉一块（透明）：path(ctx) 在 ctx 上画路径
    cut: (path) => { g.save(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); path(g); g.fill(); g.restore(); },
    rect: (x0, y0, x1, y1, col) => { g.fillStyle = col; g.fillRect(X(x0), Y(y1), X(x1) - X(x0), Y(y0) - Y(y1)); },
    box: (x0, y0, x1, y1, col = INK, w = 0.12) => { g.strokeStyle = col; g.lineWidth = Math.max(1, w * kx); g.strokeRect(X(x0), Y(y1), X(x1) - X(x0), Y(y0) - Y(y1)); },
    lines: (segs, col = INK, w = 0.12) => { g.strokeStyle = col; g.lineWidth = Math.max(1, w * kx); g.beginPath(); for (const [x0, y0, x1, y1] of segs) { g.moveTo(X(x0), Y(y0)); g.lineTo(X(x1), Y(y1)); } g.stroke(); },
    // 窗：玻璃 + 一圈墨线；lit 是夜里亮的几率
    win: (x0, y0, x1, y1, { glass = '#3B4757', frame = INK, lit = 0.5 } = {}) => {
      d.rect(x0, y0, x1, y1, glass); d.box(x0, y0, x1, y1, frame);
      const r = hrand(key + '窗' + nw++);
      if (r < lit) { ge.fillStyle = `rgba(255,255,255,${(0.5 + 0.5 * r / lit).toFixed(2)})`; ge.fillRect(X(x0), Y(y1), X(x1) - X(x0), Y(y0) - Y(y1)); }
    },
    // 拱：圆心 (cx, ys)、半径 r，两条腿落到 y0；fill / stroke 任选，glow 是夜里这一块亮多少
    arch: (cx, ys, r, y0, { fill, stroke, w = 0.12, glow = 0 } = {}) => {
      for (const [ctx, on] of [[g, true], [ge, glow > 0]]) {
        if (!on) continue;
        ctx.beginPath(); archPath(ctx, cx, ys, r, y0);
        if (ctx === ge) { ge.fillStyle = `rgba(255,255,255,${glow})`; ge.fill(); continue; }
        if (fill) { g.fillStyle = fill; g.fill(); }
        if (stroke) { g.strokeStyle = stroke; g.lineWidth = Math.max(1, w * kx); g.stroke(); }
      }
    },
  };
  draw(d);
  g.save(); if (alpha) g.globalCompositeOperation = 'source-atop';      // 纸纹只落在纸上
  g.globalAlpha = 0.05; g.fillStyle = '#000';
  for (let i = 0; i < 600; i++) g.fillRect(((i * 7919) % 997) / 997 * W, ((i * 104729) % 991) / 991 * Hp, 6 + (i % 13) * 3, 1);
  g.restore();
  const tx = (cv) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t; };
  const mt = new THREE.MeshStandardMaterial({ map: tx(c), emissiveMap: tx(e), emissive: WIN_LAMP, roughness: 0.85, alphaTest: alpha ? 0.5 : 0 });
  mt.onBeforeCompile = (sh) => { sh.uniforms.uNight = U.uNight; sh.fragmentShader = 'uniform float uNight;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= uNight;'); };
  return mt;
}

// 博物馆南立面（量自 博物馆/立面-南立面_接片.jpg 与 全景-04）：七段 9/20/4/34/4/20/9 %（端部、三道长窗、一列小窗的窄间、门头）；
// 高度按立面高的比例：基座层顶 0.16、长窗顶 0.86、饰带底 0.887、檐口 0.96。拱照片上是正圆，竖向放大以后仍画正圆、把拱脚拉长，
// 拱顶留在照片上的 0.656 处；外券宽是立面的 19%（约 11 米）
function museumDims(L, H) {
  const R1 = 0.095 * L;
  return { P: 1.3 * EX, x: [0, 0.09, 0.29, 0.33, 0.67, 0.71, 0.91, 1].map((t) => t * L), yB: 0.16 * H, yT: 0.86 * H, yF: 0.887 * H, yC: 0.96 * H, R1, ys: 0.656 * H - R1, cx: L / 2 };
}
function museumFace(d, L, H) {
  const { P, x, yB, yT, yF, yC, R1, ys, cx } = museumDims(L, H), WOOD = '#6B4B3A';
  d.rect(0, 0, L, P, '#C3BBA8');
  d.rect(0, yB - 0.35, L, yB + 0.35, '#E6E0D2');                                            // 基座层顶上一道腰线
  d.rect(0, yF, L, yC, '#CFC7B6');                                                          // 檐下饰带：一格一格的浅框，再下一排齿饰
  for (let s = 0.6; s + 3.2 < L; s += 4.0) d.box(s, yF + 0.6, s + 3.2, yC - 1.1, '#A9A190', 0.1);
  for (let s = 0.2; s < L; s += 0.9) d.rect(s, yC - 0.75, s + 0.45, yC - 0.1, '#B3AB99');
  d.lines([[0, H - 0.25, L, H - 0.25]], '#A9A190', 0.2);
  // 端部的浅壁柱（不到半米的进退，画出来：亮边 + 影边）
  for (const [a, b] of [[0.4, 2.0], [x[1] - 2.0, x[1] - 0.4], [x[6] + 0.4, x[6] + 2.0], [L - 2.0, L - 0.4]]) { d.lines([[a, yB, a, yF]], '#F1ECE1', 0.25); d.lines([[b, yB, b, yF]], '#A9A190', 0.25); }
  // 两翼：各三道竖向长窗，贯穿上面三层，层间一道深色窗下墙；基座层每道下面一扇小窗
  for (const [a, b] of [[x[1], x[2]], [x[5], x[6]]]) {
    const m = (b - a) / 3, sw = m * 0.46, fh = (yT - yB - 0.8) / 3;
    for (let i = 0; i < 3; i++) {
      const x0 = a + i * m + (m - sw) / 2;
      for (let f = 0; f < 3; f++) { const y0 = yB + 0.8 + f * fh; d.win(x0, y0 + 0.9, x0 + sw, y0 + fh); d.rect(x0, y0, x0 + sw, y0 + 0.9, '#4A4F55'); d.lines([[x0 + sw / 2, y0 + 0.9, x0 + sw / 2, y0 + fh]], WOOD, 0.1); }
      d.win(x0 + sw * 0.15, P + 1.0, x0 + sw * 0.85, yB - 1.0, { lit: 0.3 });
    }
  }
  for (const [a, b] of [[x[2], x[3]], [x[4], x[5]]]) { const fh = (yT - P) / 4; for (let f = 0; f < 4; f++) d.win(a + (b - a) * 0.25, P + f * fh + fh * 0.3, a + (b - a) * 0.75, P + f * fh + fh * 0.75, { lit: 0.4 }); }
  // 拱洞里（前面立着门头，这一层退在后面 1.1 米）：扇形窗 + 圆徽 + 内拱窗 + 两侧小窗 + 横匾 + 三樘门
  const ri = R1 * 0.55, yPl = 0.13 * H, yPl1 = 0.185 * H;
  d.arch(cx, ys, R1, P, { fill: '#2E3742' });
  const lines = [];
  for (let k = 1; k < 8; k++) { const a = (Math.PI * k) / 8; lines.push([cx + Math.cos(a) * ri, ys + Math.sin(a) * ri, cx + Math.cos(a) * (R1 - 0.3), ys + Math.sin(a) * (R1 - 0.3)]); }
  d.arch(cx, ys, R1 - 0.3, ys, { stroke: WOOD, w: 0.15, glow: 0.35 }); d.lines(lines, WOOD, 0.15);
  d.arch(cx, ys, ri, yPl1, { fill: '#56687A', stroke: WOOD, w: 0.2, glow: 0.8 });
  const mul = [];
  for (let xx = cx - ri + 0.9; xx < cx + ri; xx += 0.9) mul.push([xx, yPl1, xx, ys + Math.sqrt(Math.max(0, ri * ri - (xx - cx) ** 2))]);
  for (let yy = yPl1 + 1.4; yy < ys; yy += 1.4) mul.push([cx - ri, yy, cx + ri, yy]);
  d.lines(mul, WOOD, 0.1);
  d.g.fillStyle = '#8C7650'; d.g.beginPath(); d.g.arc(d.X(cx), d.Y(ys + 0.15 * R1), 0.24 * R1 * d.kx, 0, Math.PI * 2); d.g.fill(); d.g.strokeStyle = INK; d.g.lineWidth = 0.12 * d.kx; d.g.stroke();
  for (const s of [-1, 1]) { const a = cx + s * (ri + 0.35), b = cx + s * (R1 - 0.35), fh = (ys - P) / 5; for (let f = 1; f < 5; f++) d.win(Math.min(a, b), P + f * fh + 0.4, Math.max(a, b), P + (f + 1) * fh - 0.4, { lit: 0.4 }); }
  d.rect(cx - ri - 0.5, yPl, cx + ri + 0.5, yPl1, '#C9BFA9'); d.box(cx - ri - 0.5, yPl, cx + ri + 0.5, yPl1);
  const dw = (2 * ri + 1) / 3;
  for (let k = 0; k < 3; k++) { const x0 = cx - ri - 0.5 + k * dw + 0.3; d.win(x0, P, x0 + dw - 0.6, yPl - 0.3, { glass: '#2A2E33', frame: WOOD, lit: 1 }); }
}

/** 博物馆立起来的部分：台基、台阶、两侧坡道和扶手、带拱洞的门头、外石券、拱脚线脚、出挑檐口、屋面上门厅的采光体。返回世界坐标的几何 */
function museumParts(f, H, seed) {
  const L = f.L, M = museumDims(L, H), out = [], F = NONE_FAC(seed);
  const stone = paperOf('#DAD3C3', '博物馆石'), base = paperOf('#C3BBA8', '博物馆台基'), dark = new THREE.Color('#5F6873'), rail = new THREE.Color('#7C8289');
  const put = (g, c, top = c) => out.push(dress(f.put(g), c, top, F));
  const box = (w, h, dz, x, y, z) => new THREE.BoxGeometry(w, h, dz).translate(x, y + h / 2, z);
  const ext = (s, depth, z) => new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, z);
  out.push(dress(slab(offsetRing(f.pts, 1.2), 0, M.P), base, base, F));                     // 整栋坐在 1.3 米高的石台上（竖向乘 EX）
  const sw = 2 * M.R1 + 4, n = 7;
  for (let k = 0; k < n; k++) put(box(sw, (M.P * (k + 1)) / n, 0.55, M.cx, 0, 1.2 + (n - k - 0.5) * 0.55), base);
  for (const s of [-1, 1]) {                                                                  // 坡道贴着台基前沿，从外往里升到台基顶
    const len = 11, ang = Math.atan2(M.P, len), xc = M.cx + s * (sw / 2 + len / 2 + 0.3), l = len / Math.cos(ang);
    put(box(l, 0.3, 1.6, 0, -0.15, 0).rotateZ(-s * ang).translate(xc, M.P / 2, 2.0), base);
    put(box(l, 0.08, 0.08, 0, 1.6, 0).rotateZ(-s * ang).translate(xc, M.P / 2, 2.75), rail);
  }
  // 门头：中间那块往外凸 1.1 米，开一个通高的拱洞；外石券再凸 0.45 米。拱洞是卡纸上挖出来的洞，后面那张线稿退在洞里
  const notch = new THREE.Shape();
  notch.moveTo(M.x[3], M.P); notch.lineTo(M.cx - M.R1, M.P); notch.lineTo(M.cx - M.R1, M.ys); notch.absarc(M.cx, M.ys, M.R1, Math.PI, 0, true);
  notch.lineTo(M.cx + M.R1, M.P); notch.lineTo(M.x[4], M.P); notch.lineTo(M.x[4], M.yF); notch.lineTo(M.x[3], M.yF); notch.lineTo(M.x[3], M.P);
  put(ext(notch, 1.1, 0.15), stone);
  const r1 = M.R1 + 0.8, band = new THREE.Shape();
  band.moveTo(M.cx - r1, M.P); band.lineTo(M.cx - r1, M.ys); band.absarc(M.cx, M.ys, r1, Math.PI, 0, true); band.lineTo(M.cx + r1, M.P);
  band.lineTo(M.cx + M.R1, M.P); band.lineTo(M.cx + M.R1, M.ys); band.absarc(M.cx, M.ys, M.R1, 0, Math.PI, false); band.lineTo(M.cx - M.R1, M.P);
  put(ext(band, 0.45, 1.25), stone.clone().multiplyScalar(1.04));
  const wi = (M.x[4] - M.x[3]) / 2 - r1;
  for (const s of [-1, 1]) put(box(wi, 0.45, 0.4, M.cx + s * (r1 + wi / 2), M.ys - 0.45, 1.45), stone);
  put(box(L + 1.2, 0.8, 1.5, L / 2, M.yC - 0.8, 0.75), stone.clone().multiplyScalar(1.05));   // 出挑檐口：齿饰画在纸上，檐口的影子落在齿饰上
  put(box(14, 4, 12, L / 2 - 4, H, -41), dark);                                               // 屋面上那块深色凸起（卫星：偏北、略偏西）
  put(box(16, 3, 1.2, L / 2 - 4, H, -34.4), stone.clone().multiplyScalar(1.05));              // 它南边那道带拱洞的构造带
  return out;
}
// 晨兴音乐厅（量自 晨兴音乐厅/街景-02、街景-03、A正立面 02；三张都是斜拍，比例是在透视里估的）：
// 西边一长段翼楼三层（首层高），东头一块高起来：券廊、三扇高拱窗、齿饰檐口、六扇小拱窗的阁楼、三角山花。
// 高块宽是立面的 31%（街景-03 量的，和卫星上东头那块浅色屋面对得上）；竖向按街景-02：首层 : 高窗层 : 阁楼 : 山花 = 210 : 225 : 125 : 82，
// 翼楼栏杆顶齐高块的檐口。参数表的「5 扇高拱窗」其实是阁楼 6 扇小拱窗 + 下面 3 扇大拱窗；翼楼是 3 层，不是规格里的 2 层
function concertDims(L, H) {
  const x0 = 0.69 * L, bw = L - x0, e = bw * 0.19, a = (bw - 2 * e) / 3, gT = 0.519 * H, yc = H + 1.32, pn = yc - gT, ra = a * 0.33;
  return { x0, bw, e, a, gT, yc, u: yc + pn * 0.556, pH: pn * 0.364, P: 2.4, D: 30, ra, ys: gT * 0.83 - ra };
}
const CX = { LT: '#F1ECE1', SH: '#A9A190', WOOD: '#6B4B3A', BAND: '#E8E2D4', PIER: '#E6E0D2' };
function concertFace(d, w, H, C) {
  const n = 8, bw = w / n, { LT, SH, WOOD, BAND, PIER } = CX;
  d.rect(0, 0, w, 0.9, '#CFC8B8');
  for (let i = 0; i <= n; i++) { const a = Math.max(0, i * bw - 0.45), b = Math.min(w, i * bw + 0.45); d.rect(a, 0.9, b, H - 0.7, PIER); d.lines([[a, 0.9, a, H - 0.7]], LT, 0.15); d.lines([[b, 0.9, b, H - 0.7]], SH, 0.18); }
  for (let i = 0; i < n; i++) { const cx = (i + 0.5) * bw, hw = bw * 0.21; d.win(cx - hw, 1.5, cx + hw, C.gT - 1.3, { frame: WOOD }); d.lines([[cx, 1.5, cx, C.gT - 1.3], [cx - hw, C.gT - 3.2, cx + hw, C.gT - 3.2]], WOOD, 0.12); }
  d.rect(0, C.gT - 0.4, w, C.gT + 0.6, BAND); d.lines([[0, C.gT - 0.4, w, C.gT - 0.4]], SH, 0.2);
  const fh = (H - 0.7 - C.gT - 0.6) / 2;
  for (let f = 0; f < 2; f++) for (let i = 0; i < n; i++) { const cx = (i + 0.5) * bw, hw = bw * 0.15, y0 = C.gT + 0.6 + f * fh + fh * 0.28; d.win(cx - hw, y0, cx + hw, y0 + fh * 0.5, { frame: WOOD }); d.lines([[cx, y0, cx, y0 + fh * 0.5]], WOOD, 0.1); }
  d.rect(0, H - 1.6, w, H - 0.7, '#D6CFBF'); for (let s = 0.2; s < w; s += 0.7) d.rect(s, H - 1.4, s + 0.35, H - 0.8, SH);
  // 栏杆女儿墙：开间中间一段宝瓶柱（缝里是影子），壁柱头上是实心墩
  d.rect(0, H, w, H + 1.1, '#8C8778');
  for (let i = 0; i <= n; i++) d.rect(Math.max(0, i * bw - 0.6), H, Math.min(w, i * bw + 0.6), H + 1.1, PIER);
  for (let x = 0.7; x < w - 0.6; x += 0.45) { const m = x % bw; if (m > 0.75 && m < bw - 0.95) d.rect(x, H + 0.1, x + 0.2, H + 1.0, PIER); }
  d.rect(0, H, w, H + 0.15, PIER);
}
/** 券廊里那面墙：三樘门对着三个拱洞 */
function concertLoggia(d, w, C) {
  d.rect(0, 0, w, C.gT, '#BFB8A8');
  for (let k = 0; k < 3; k++) { const cx = C.e + C.a * (k + 0.5), hw = C.ra * 0.7; d.win(cx - hw, 0.3, cx + hw, C.ys + C.ra * 0.3, { glass: '#2A2E33', frame: CX.WOOD, lit: 1 }); }
}
/** 高块的前脸（镂空：拱洞挖穿、山花外面透明） */
function concertBlock(d, w, H, C) {
  const { e, a, gT, yc, u, pH, ra, ys } = C, { LT, SH, WOOD, BAND, PIER } = CX, g = d.g, ky = d.Y(0) - d.Y(1);
  d.rect(0, 0, w, u, d.wall);
  g.fillStyle = d.wall; g.beginPath(); g.moveTo(d.X(0), d.Y(u)); g.lineTo(d.X(w / 2), d.Y(u + pH)); g.lineTo(d.X(w), d.Y(u)); g.closePath(); g.fill();
  d.rect(0, 0, w, 0.9, '#CFC8B8');
  const cxs = [0, 1, 2].map((k) => e + a * (k + 0.5));
  for (const x of [0.55, e, e + a, e + 2 * a, e + 3 * a, w - 0.55]) { d.rect(x - 0.55, 0.9, x + 0.55, yc - 1.0, PIER); d.lines([[x - 0.55, 0.9, x - 0.55, yc - 1.0]], LT, 0.15); d.lines([[x + 0.55, 0.9, x + 0.55, yc - 1.0]], SH, 0.2); }
  d.cut((ctx) => { for (const cx of cxs) d.archPath(ctx, cx, ys, ra, 0); });
  for (const cx of cxs) d.arch(cx, ys, ra + 0.2, 0, { stroke: LT, w: 0.3 });
  d.rect(0, gT - 0.4, w, gT + 0.7, BAND); d.lines([[0, gT - 0.4, w, gT - 0.4]], SH, 0.2);
  // 高拱窗：三扇，木框，窗下一块栏板
  const pn = yc - gT, wb = gT + pn * 0.11, wt = gT + pn * 0.8, rw = a * 0.3, wy = wt - rw;
  for (const cx of cxs) {
    d.arch(cx, wy, rw + 0.25, wb, { fill: PIER });
    d.arch(cx, wy, rw, wb, { fill: '#3B4757', stroke: WOOD, w: 0.18, glow: d.rnd() < 0.7 ? 0.8 : 0 });
    const mul = [];
    for (let x = cx - rw / 2; x < cx + rw - 0.1; x += rw / 2) mul.push([x, wb, x, wy + Math.sqrt(Math.max(0, rw * rw - (x - cx) ** 2))]);
    for (let y = wb + 1.2; y < wy; y += 1.2) mul.push([cx - rw, y, cx + rw, y]);
    d.lines(mul, WOOD, 0.1);
    d.rect(cx - rw - 0.2, wb - 1.0, cx + rw + 0.2, wb, BAND);
    const bal = []; for (let x = cx - rw; x <= cx + rw; x += 0.35) bal.push([x, wb - 0.9, x, wb - 0.1]); d.lines(bal, SH, 0.12);
  }
  for (const cx of [e / 2, w - e / 2]) d.win(cx - 0.6, gT + pn * 0.35, cx + 0.6, gT + pn * 0.55, { frame: WOOD, lit: 0.4 });
  d.win(e / 2 - 0.6, gT * 0.45, e / 2 + 0.6, gT * 0.65, { frame: WOOD, lit: 0.3 });     // 西头开间首层一扇（东头是竖牌）
  d.rect(0, yc - 1.0, w, yc, '#D6CFBF'); for (let s = 0.2; s < w; s += 0.6) d.rect(s, yc - 0.85, s + 0.3, yc - 0.35, SH);
  // 阁楼：六扇小拱窗，两扇一组
  const at = u - yc, sb = yc + at * 0.22, st = yc + at * 0.82, sr = a * 0.11;
  for (const cx of cxs) for (const s of [-1, 1]) { const x = cx + s * a * 0.22; d.arch(x, st - sr, sr, sb, { fill: '#3B4757', stroke: WOOD, w: 0.12, glow: d.rnd() < 0.5 ? 0.7 : 0 }); d.lines([[x, sb, x, st]], WOOD, 0.08); }
  d.rect(0, u - 0.5, w, u, BAND);
  // 山花：两道斜檐线，山花里一圈花环
  d.lines([[0, u, w / 2, u + pH], [w / 2, u + pH, w, u]], SH, 0.35);
  d.lines([[0.8, u + 0.3, w / 2, u + pH - 0.45], [w / 2, u + pH - 0.45, w - 0.8, u + 0.3]], LT, 0.2);
  g.strokeStyle = LT; g.lineWidth = 0.18 * d.kx;
  g.beginPath(); g.ellipse(d.X(w / 2), d.Y(u + pH * 0.38), w * 0.09 * d.kx, pH * 0.22 * ky, 0, 0, Math.PI * 2); g.stroke();
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(d.X(w / 2 + s * w * 0.09), d.Y(u + pH * 0.42)); g.quadraticCurveTo(d.X(w / 2 + s * w * 0.18), d.Y(u + pH * 0.12), d.X(w / 2 + s * w * 0.28), d.Y(u + pH * 0.3)); g.stroke(); }
}
/** 晨兴立起来的部分：高块（券廊上那一截往外凸 2.4 米、翼楼屋面以上那一块）、带三个拱洞的券廊前脸、山花（三角挤出，屋脊沿进深）、三道出挑的檐 */
function concertParts(f, H, seed, wall, roof) {
  const L = f.L, C = concertDims(L, H), out = [], F = NONE_FAC(seed), lite = wall.clone().multiplyScalar(1.04);
  const put = (g, c, top = c) => out.push(dress(f.put(g), c, top, F));
  const box = (x0, x1, y0, y1, z0, z1) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const X0 = C.x0, cxs = [0, 1, 2].map((k) => X0 + C.e + C.a * (k + 0.5));
  put(box(X0, L, C.gT, H, 0, C.P), wall);
  put(box(X0, L, H - 0.05, C.u, -C.D, C.P), wall, roof);
  const s = new THREE.Shape(); s.moveTo(X0, 0);
  for (const cx of cxs) { s.lineTo(cx - C.ra, 0); s.lineTo(cx - C.ra, C.ys); s.absarc(cx, C.ys, C.ra, Math.PI, 0, true); s.lineTo(cx + C.ra, 0); }
  s.lineTo(L, 0); s.lineTo(L, C.gT); s.lineTo(X0, C.gT); s.lineTo(X0, 0);
  put(new THREE.ExtrudeGeometry(s, { depth: 0.8, bevelEnabled: false, curveSegments: 16 }).translate(0, 0, C.P - 0.8), wall);
  const t = new THREE.Shape(); t.moveTo(X0 - 0.3, C.u); t.lineTo((X0 + L) / 2, C.u + C.pH); t.lineTo(L + 0.3, C.u); t.lineTo(X0 - 0.3, C.u);
  put(new THREE.ExtrudeGeometry(t, { depth: C.D + C.P, bevelEnabled: false }).translate(0, 0, -C.D), wall, roof);
  for (const [y0, y1, dz] of [[C.gT - 0.2, C.gT + 0.5, 0.5], [C.yc - 0.4, C.yc, 0.7], [C.u - 0.45, C.u, 0.6]]) put(box(X0 - 0.3, L + 0.3, y0, y1, C.P, C.P + dz), lite);
  return out;
}

// 逸夫科学馆（量自 逸夫楼/立面-正射_南立面_裁切.jpg）：一整片红褐陶砖，十二列方窗，凸框深洞（窗洞一圈影子、上沿一道亮边）；
// 窗中心在立面宽的 0.083 + 0.0755 i，窗宽 0.039、窗高是立面高的 0.09，四排窗底在 0.859 / 0.658 / 0.446 / 0.237，首层 0.025。
// 中段偏右是玻璃幕墙（立面宽 0.31–0.77，高到 0.33，是两层；参数表写的「一个层高」不对）：砖面在它上头往外挑 1.8 米，幕墙退在里面
function yifuDims(L, H) { return { P: 1.8, T: H + 1.1, cx0: 0.309 * L, cx1: 0.769 * L, cy: 0.331 * H }; }
function yifuFront(d, L, H, Y) {
  d.rect(0, 0, L, Y.T, d.wall);
  const joints = []; for (let y = 0.6; y < Y.T; y += 0.6) joints.push([0, y, L, y]); for (let x = 1.2; x < L; x += 1.2) joints.push([x, 0, x, Y.T]);
  d.g.globalAlpha = 0.12; d.lines(joints, '#6E3A30', 0.05); d.g.globalAlpha = 1;           // 陶砖的分缝
  d.cut((ctx) => ctx.rect(d.X(Y.cx0), d.Y(Y.cy), d.X(Y.cx1) - d.X(Y.cx0), d.Y(0) - d.Y(Y.cy)));
  const ww = 0.039 * L, wh = 0.09 * H, FR = '#C8CCD0';
  const win = (cx, y0, h) => {
    const x0 = cx - ww / 2, x1 = cx + ww / 2, r = 0.2;
    d.rect(x0 - r, y0 - r, x1 + r, y0 + h + r, '#2A1E1C');
    d.rect(x0 - r, y0 + h + r, x1 + r, y0 + h + r + 0.12, '#C98A74');
    d.win(x0, y0, x1, y0 + h, { glass: '#56636F', frame: FR });
    d.lines([[cx, y0, cx, y0 + h], [x0, y0 + h * 0.62, x1, y0 + h * 0.62]], FR, 0.08);
  };
  for (let i = 0; i < 12; i++) {
    const cx = (0.083 + 0.0755 * i) * L, side = cx < Y.cx0 - ww || cx > Y.cx1 + ww;
    for (const y of [0.859, 0.658, 0.446]) win(cx, y * H, wh);
    if (side) { win(cx, 0.237 * H, wh); win(cx, 0.025 * H, wh * 0.85); }
  }
  d.rect(0, Y.T - 0.3, L, Y.T, '#B58272');
}
function yifuGlass(d, w, h) {
  d.rect(0, 0, w, h, '#3E4A4A');
  const m = [], n = Math.round(w / 1.25);
  for (let i = 0; i <= n; i++) m.push([(i * w) / n, 0, (i * w) / n, h]);
  for (const t of [0.12, 0.33, 0.52, 0.76]) m.push([0, t * h, w, t * h]);
  d.lines(m, '#8A6A45', 0.12);
  d.ge.fillStyle = 'rgba(255,255,255,0.45)'; d.ge.fillRect(0, 0, d.X(w), d.Y(0));          // 门厅夜里亮着
  for (let k = 0; k < 3; k++) { const x = 0.15 * w + k * 1.6; d.win(x, 0, x + 1.4, h * 0.3, { glass: '#2A2E33', frame: '#A07A48', lit: 1 }); }
}
/** 逸夫立起来的部分：挑出 1.8 米的砖面（底下挖掉幕墙那一块）、一道薄压顶、女儿墙后面压得很低的坡屋面 */
function yifuParts(f, H, seed, wall, roof, b) {
  const L = f.L, Y = yifuDims(L, H), out = [], F = NONE_FAC(seed), cop = paperOf('#C9B8A6', '逸夫压顶');
  const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(Y.cx0, 0); s.lineTo(Y.cx0, Y.cy); s.lineTo(Y.cx1, Y.cy); s.lineTo(Y.cx1, 0); s.lineTo(L, 0); s.lineTo(L, Y.T); s.lineTo(0, Y.T); s.lineTo(0, 0);
  out.push(dress(f.put(new THREE.ExtrudeGeometry(s, { depth: Y.P, bevelEnabled: false })), wall, wall, F));
  out.push(dress(f.put(new THREE.BoxGeometry(L + 0.24, 0.22, Y.P + 0.24).translate(L / 2, Y.T + 0.11, Y.P / 2)), cop, cop, F));
  out.push(dress(hipRoof([b.o[0], b.o[1], b.o[2], b.o[3] - 24, b.o[4] - 24], H, 3.0), roof, roof, F));
  return out;
}
/** 三栋的正面线稿：每张贴在它那一层墙面前 0.15 米（c.z 是那一层往外凸了多少）。返回网格的数组 */
function streetFace(b, H, wall) {
  const f = faceFrame(b);
  const ch = STREET[b.n];
  const cards = ch.cards(f.L, H).map((c, i) => {
    const w = c.x1 - c.x0;
    const pl = new THREE.Mesh(f.put(new THREE.PlaneGeometry(w, c.h).translate(c.x0 + w / 2, c.h / 2, c.z + 0.15)), faceCard(w, c.h, wall, b.n + i, c.draw, c.alpha));
    pl.receiveShadow = true;
    return pl;
  });
  // 馆名：用牌面（plate）做，不画在立面那张纸上
  const signs = (ch.signs ? ch.signs(f.L, H) : []).map((s) => { const m = plate(s.text, s.w, s.h, { flat: false, ...s.o }); f.put(m.geometry.translate(s.x, s.y, s.z)); m.castShadow = false; return m; });
  return [...cards, ...signs];
}
export const CLUSTER = new Set(['XY03']);     // 整片楼一起提起来的地点（见 buildZones 里 heroOf）
const STREET = {
  北京航空航天博物馆: { wall: '#DAD3C3', style: STYLE.grid, bay: 4.2, parts: museumParts, cards: (L, H) => [{ x0: 0, x1: L, z: 0, h: H, draw: (d) => museumFace(d, L, H) }],
    signs: (L, H) => { const M = museumDims(L, H), ri = M.R1 * 0.55; return [{ text: '航空航天博物馆', x: M.cx, y: 0.1575 * H, z: 0.35, w: 2 * ri + 0.4, h: 0.055 * H * 0.85, o: { bg: '#5B4636', color: '#E2C27A', size: 0.66 } }]; } },
  晨兴音乐厅: { wall: '#DED8C9', style: STYLE.grid, bay: 3.6, parts: concertParts,
    cards: (L, H) => { const C = concertDims(L, H); return [
      { x0: 0, x1: C.x0, z: 0, h: H + 1.1, draw: (d) => concertFace(d, C.x0, H, C) },
      { x0: C.x0, x1: L, z: 0, h: C.gT, draw: (d) => concertLoggia(d, C.bw, C) },
      { x0: C.x0, x1: L, z: C.P, h: C.u + C.pH, alpha: true, draw: (d) => concertBlock(d, C.bw, H, C) }]; },
    signs: (L, H) => { const C = concertDims(L, H), ch = C.gT * 0.086; return [...'晨兴音乐厅'].map((s, i) => ({ text: s, x: L - C.e / 2, y: C.gT * 0.64 - (i + 0.5) * ch, z: C.P + 0.2, w: 0.9, h: ch * 0.95, o: { color: '#5A5E66', size: 0.9 } })); } },
  '第九馆 / 逸夫楼': { wall: '#8E4C40', style: STYLE.grid, bay: 3.2, parts: yifuParts,
    cards: (L, H) => { const Y = yifuDims(L, H); return [
      { x0: Y.cx0, x1: Y.cx1, z: 0.1, h: Y.cy, draw: (d) => yifuGlass(d, Y.cx1 - Y.cx0, Y.cy) },
      { x0: 0, x1: L, z: Y.P, h: Y.T, alpha: true, draw: (d) => yifuFront(d, L, H, Y) }]; },
    signs: (L, H) => [{ text: '逸夫科学馆', x: 0.46 * L, y: 0.381 * H, z: yifuDims(L, H).P + 0.2, w: 0.25 * L, h: 0.052 * H, o: { color: '#C9A227', size: 0.86 } }] },
};

/** 四坡屋顶（OSM roof:shape=hipped）：按外接矩形起坡，屋脊沿长轴。 */
function hipRoof(o, y0, rise0) {
  const q = obb(o), L = q.L, W = q.W, rise = rise0 ?? W * 0.32 * (EX / 1.6), r = Math.max(0, (L - W) / 2);
  const P = (u, v, h) => new THREE.Vector3(u, y0 + h, v);
  const a = P(-W / 2, -L / 2, 0), b = P(W / 2, -L / 2, 0), c = P(W / 2, L / 2, 0), d = P(-W / 2, L / 2, 0), e = P(0, -r, rise), f = P(0, r, rise);
  const g = tris([a, e, b, b, e, f, b, f, c, c, f, d, d, f, e, d, e, a]);
  g.rotateY(q.rotY);
  g.translate(q.x, 0, q.z);
  return g;
}
const NONE_FAC = (seed) => [1, 1, STYLE.none, seed];
// 构件库（2026-11-29）：全校的楼共用这一套构件和尺寸（米，竖向已乘过 EX 的就写明）。地点楼在这之上另加入口、雨篷、台阶
export const KIT = {
  win: { depth: 0.3, lintel: 0.28, jamb: 0.16, k: 0.85 },      // 凹窗：进深 0.3；窗顶 28% 高、靠左 16% 宽落在影里（着色器里画，不建几何）
  plinth: { out: 0.18, h: 2.2 },                              // 勒脚：外凸 0.18，高至多 2.2 或一层的 0.6
  parapet: { h: 1.1, t: 0.5 },                                // 女儿墙：高 1.1（再乘 EX/1.6），厚 0.5
  coping: { out: 0.12, in: 0.65, h: 0.22 },                   // 压顶：外挑 0.12，压进屋面 0.65，厚 0.22；漆面盘上是黄铜色
  tank: { w: 3.4, h: 2.8 }, ac: { w: 2.2, h: 1.3, d: 1.4 },   // 屋顶设备：水箱一只、外机二到四台
  stair: { w: 5.5, l: 7.5, h: 3.2 },                          // 楼梯间：屋面上一间小房（再乘 EX/1.6），压顶同色
};
// 压顶按距离夸大（2026-11-29 试）：首页约 1 像素 / 米，0.22 米的压顶看不见。压顶的顶点带 aGrow（拉满时的位移，米），
// 着色器按机位距离把它从 0 推到 1（700 米以内是真实尺寸，2200 米以外拉满）：外沿往外 0.7、顶面往上 0.9，首页看是约 1.5 米一道亮边。?cope=real 关掉
export const COPE = { value: typeof location !== 'undefined' && new URLSearchParams(location.search).get('cope') === 'real' ? 0 : 1 };
const COPE_GROW = { out: 0.7, up: 0.9 };
function growCoping(g, ring, top) {
  const p = g.attributes.position, gr = g.attributes.aGrow.array, far = offsetRing(ring, 1);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    let best = 0.05, k = -1;
    for (let j = 0; j < ring.length; j++) { const d = Math.hypot(ring[j][0] - x, -ring[j][1] - z); if (d < best) { best = d; k = j; } }   // 环上 [a, b] 在世界里是 (a, -b)
    if (k >= 0) { gr[i * 3] = (far[k][0] - ring[k][0]) * COPE_GROW.out; gr[i * 3 + 2] = -(far[k][1] - ring[k][1]) * COPE_GROW.out; }
    if (p.getY(i) > top - 1e-3) gr[i * 3 + 1] = COPE_GROW.up;
  }
  return g;
}
const hrand = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) / 4294967296; };
/** 一栋楼的全部卡片。返回几何的数组（同一区块里合并成一个网格）。 */
// 屋面的颜色：真实的屋顶不会家家一张奶油纸。平屋顶多是浅灰的防水层，也有深灰的、旧的、偏暖的；坡屋顶（五十年代那批）是灰瓦。
// 按楼名取哈希，同一栋楼永远是同一种；比例大致是 浅灰 40 / 灰 28 / 深灰 14 / 原来的奶油 12 / 偏暖 6
const ROOF_TONES = [['#CFCBC1', 0.4], ['#B6B4AE', 0.28], ['#9C9B98', 0.14], ['#DEDAD0', 0.12], ['#B7A494', 0.06]];
function roofHex(key, hipped) {
  if (hipped) return '#9A9690';
  let u = (tintOf(key + '瓦').dl + 0.04) / 0.08;
  for (const [hex, w] of ROOF_TONES) { if (u < w) return hex; u -= w; }
  return ROOF_TONES[0][0];
}
// 运动场看台（组员 12-02：建成了一栋楼）：一级一级朝东面的跑道低下去。地块四个角按 西北、西南、东南、东北 排，
// 第 k 级从西沿铺到离东沿还差 k/N 的地方；最高处只取数据楼高的一半，一整根 26 米高的长条看着像楼
function grandstand(pts, H, wall, roof, seed) {
  const [w0, w1, e1, e0] = pts, N = 9, top = H * 0.5;
  const at = (a, c, t) => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t];
  const out = [];
  for (let k = 0; k < N; k++) {
    const t = 1 - k / N;
    out.push(dress(slab([w0, w1, at(w1, e1, t), at(w0, e0, t)], top * k / N, top * (k + 1) / N), wall, roof, NONE_FAC(seed)));
  }
  // 最高一级后面立一道矮墙，背面不是一刀切的台阶
  out.push(dress(slab([w0, w1, at(w1, e1, 0.06), at(w0, e0, 0.06)], top, top + 1.6), wall, wall, NONE_FAC(seed)));
  return out;
}
// 新主楼北面的大台阶（组长 12-02：照片上 G 座和 A 座之间一道蓝踏面的宽台阶，从地面一口气上到二层平台，不做就出戏）。
// 从会议中心北沿往北伸 L 米、宽 W 米，中线对着 G、A 两座之间的空当（x = 381 米）；踏面蓝，踢面和两侧挡墙是浅石色。
// 会议中心轮廓从西北角起、经西南、东南绕到东北角，北沿是第一个点到最后一个点（12-09 轮廓加了通 D 座的连廊，不止四个角了；
// 原来取第四个点，台阶斜着跑到了连廊西边，组长看到「连廊下面西侧支出来蓝色的物块」，北面反倒没了台阶）
function grandStair(cc) {
  const ps = ringM(cc.r[0]), p0 = ps[0], p3 = ps[ps.length - 1], H = cc.h * EX, N = 21, L = 30, W = 52, CX = 381.2;   // N：720yun「大台阶4」数得出 16–21 道蓝踏面
  const dl = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]), u = [(p3[0] - p0[0]) / dl, (p3[1] - p0[1]) / dl], n = [-u[1], u[0]];
  const s0 = (CX - p0[0]) / u[0], c = [p0[0] + u[0] * s0, p0[1] + u[1] * s0];
  const at = (a, d) => [c[0] + u[0] * a + n[0] * d, c[1] + u[1] * a + n[1] * d];
  const blue = new THREE.Color('#4F6FA6'), stone = new THREE.Color('#DCD6CA'), F = NONE_FAC(0.5), out = [];
  for (let k = 0; k < N; k++) {
    const d = L * (1 - k / N), y0 = (H * k) / N, y1 = (H * (k + 1)) / N;
    out.push(dress(slab([at(-W / 2, -0.6), at(W / 2, -0.6), at(W / 2, d), at(-W / 2, d)], y0, y1), stone, blue, F));
    for (const sd of [-1, 1]) out.push(dress(slab([at(sd * W / 2, -0.6), at(sd * (W / 2 + 1.4), -0.6), at(sd * (W / 2 + 1.4), d), at(sd * W / 2, d)], y0, y1 + 0.9), stone, stone, F));
  }
  return out;
}
// 看台提起来时，台座上铺一段跑道、跑道外一片草皮：一眼看得出是面朝跑道的看台。坐标是枢轴里的（地块坐标减楼心）
function standField(b, ctr, R, trackMat, pitchMat) {
  const [w0, w1, e1, e0] = ringM(b.r[0]).map(([x, y]) => [x - ctr.x, y + ctr.z]);
  const mid = (a, c) => [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], unit = (a, c) => { const d = Math.hypot(c[0] - a[0], c[1] - a[1]); return [(c[0] - a[0]) / d, (c[1] - a[1]) / d]; };
  const mw = mid(w0, w1), me = mid(e0, e1), c = mid(mw, me), u = unit(w0, w1), n = unit(mw, me), W = Math.hypot(me[0] - mw[0], me[1] - mw[1]);
  const band = (a, b2, y1, mt) => {
    const hl = Math.sqrt(Math.max(0, (R - 3) ** 2 - b2 * b2));
    const p = (d, s2) => [c[0] + n[0] * d + u[0] * hl * s2, c[1] + n[1] * d + u[1] * hl * s2];
    const o = new THREE.Mesh(slab([p(a, -1), p(a, 1), p(b2, 1), p(b2, -1)], -0.05, y1), mt);
    o.receiveShadow = true;
    return o;
  };
  return [band(W / 2 + 0.5, W / 2 + 10.5, 0.1, trackMat), band(W / 2 + 10.5, W / 2 + 46, 0.06, pitchMat)];   // 八条道约 10 米宽
}
// 楼顶连廊（新主楼：矮楼上空把两座塔连起来的那道细梁，720yun 平台帧和「新主楼楼顶A」）：断面和每道的高见 model.js 的 bridgeBands
function bridgeParts(F, br, wall, roof, seed) {
  return bridgeBands(F, br).map(({ q, z0, z1 }, i) => dress(slab(q, z0 * EX, z1 * EX), wall, i ? wall : roof, NONE_FAC(seed)));
}
function cardBuilding(b, zi, { detail = false } = {}) {
  const out = [];
  const pts = ringM(b.r[0]), holes = b.r.slice(1).map(ringM);
  const pool = b.n === '游泳馆';
  const H = pool ? POOL_WALL : b.h * EX;
  const era = b.era && ERA[b.era], ch = STREET[b.n];                  // ch：校园南路三栋，墙色、开间、立起来的部件另给
  const key = b.n || `${zi}:${b.o[0]}:${b.o[1]}`;
  const P = DISC_PAL;
  const wall = paperOf(pool ? (P ? P.stone : POOL_STONE) : era ? era.wall : ch ? ch.wall : P ? P.wall : FUNC_CARD[b.f ?? 0], key);
  // 新主楼会议中心的顶面就是二层平台（大台阶上去的那片铺地），不是屋面
  const roof = paperOf(b.n === '新主楼会议中心' ? '#DAD4C6' : P ? P.roof : roofHex(key, b.rf === 'hipped'), key + '屋');
  // b.seg：分段的楼（见 model.js 的 segFrame），每段当一栋楼画（名字、颜色不变），再加 b.br 的楼顶连廊
  if (b.seg) {
    const F = segFrame(pts, b.seg), dm = (q) => q.flatMap(([x, y]) => [Math.round(x * 10), Math.round(y * 10)]);
    for (const [s0, s1, h, ins, zt] of F.seg) {
      // 凹进去的那段（ins、zt）画两块：后半截满高；凹口上悬着的顶上那截从 zt 起（和 H 座一样用 zb）
      const parts = ins ? [[[F.a(s0), F.a(s1), F.c(s1, ins), F.c(s0, ins)], 0], [[F.c(s0, ins), F.c(s1, ins), F.b(s1), F.b(s0)], zt]] : [[[F.a(s0), F.a(s1), F.b(s1), F.b(s0)], 0]];
      for (const [q, zb] of parts) {
        const c = q.reduce((t, [x, y]) => [t[0] + x / 4, t[1] + y / 4], [0, 0]);
        out.push(...cardBuilding({ ...b, seg: null, br: null, r: [dm(q)], h, zb: zb || b.zb, L: Math.round((h * (b.L || 11)) / b.h), o: [c[0] * 10, c[1] * 10, b.o[2], (s1 - s0) * 10, b.o[4]] }, zi, { detail }));
      }
    }
    const seed = Math.min(0.999, Math.max(0, tintOf(key + '窗').dw * 16 + 0.5));
    for (const br of b.br || []) out.push(...bridgeParts(F, br, wall, roof, seed));
    return out;
  }
  const fc = facadeOf(b, H);
  if (ch) { fc.style = ch.style; fc.bay = ch.bay; }
  // 地点楼：名字以「馆」结尾的不全是体育馆（图书馆、博物馆、音乐厅都有窗）。特写时按公开照片给一种立面：
  // 图书馆是普通窗格，博物馆、音乐厅是横向带窗（照片上是成片的玻璃）。体育馆、游泳馆、看台另做，不在这里
  if (detail && fc.style === STYLE.none) {
    if (/图书馆|校医院/.test(b.n)) { fc.style = STYLE.grid; fc.bay = 3.6; }
    else if (/博物馆|音乐厅/.test(b.n)) { fc.style = STYLE.ribbon; fc.bay = 4.2; }
  }
  const seed = Math.min(0.999, Math.max(0, tintOf(key + '窗').dw * 16 + 0.5));
  if (b.n === '运动场看台') return grandstand(pts, H, wall, roof, seed);
  // b.zb：悬空的楼（新主楼 H 座，A、G 两座之间顶上两层的连桥）从 zb 米起拉高，底下是空的
  const thin = b.o[4] < 90;                         // 宽不到 9 米的小房子：不倒角、不起女儿墙
  out.push(dress(slab(pts, (b.zb || 0) * EX, H, { bevel: thin ? 0 : 0.35, holes }), wall, roof, [fc.floor, fc.bay, (pool ? STYLE.none : fc.style) + (b.f === 1 || b.f === 4 ? 0.25 : 0), seed]));   // +0.25：住人的楼（学生公寓、家属住宅），夜里灯偏暖；着色器取整 style 用 floor(z+0.5)，不受影响
  if (pool) return out;
  // 檐口：普通楼挑 0.45 米的一道纸边；五十年代那批挑 1.5 米，暗红的出檐下面一道黄
  const eOut = era ? (b.era === 'eave' ? 1.5 : 1.0) : 0.45, eH = era ? 1.5 : 0.7;
  const eCol = era ? paperOf(era.eave, key + '檐') : wall.clone().multiplyScalar(0.9);
  if (!holes.length) {
    // 檐口是一圈纸边（中间镂空，屋面露出来）：外沿挑出 eOut，里沿缩进墙里 1 米
    const rim = (d0, d1, y0, y1, c) => { const inn = offsetRing(pts, -d1); if (Math.abs(ringArea(inn)) > 8) out.push(dress(slab(offsetRing(pts, d0), y0, y1, { holes: [inn.slice().reverse()] }), c, c, NONE_FAC(seed))); };
    rim(eOut, 1.0, H - eH, H, eCol);
    if (era) rim(eOut * 0.55, 0.6, H - eH - 0.7, H - eH, paperOf(era.under, key + '椽'));
  }
  if (detail && !holes.length && !b.zb) out.push(...detailParts(b, pts, H, wall, roof, fc, seed, thin));
  if (ch) out.push(...ch.parts(faceFrame(b), H, seed, wall, roof, b));
  if (b.rf === 'hipped') {
    out.push(dress(hipRoof(b.o, H), roof, roof, NONE_FAC(seed)));
  } else if (!thin && !holes.length && b.n !== '新主楼会议中心') {   // 会议中心顶上是能走的平台：栏杆在人眼高度另做（facade.js 的 rail）
    // 女儿墙：沿屋面一圈 1.1 米高、0.5 米厚的纸条
    const inner = offsetRing(pts, -0.5);
    const pTop = H + KIT.parapet.h * (EX / 1.6);
    if (Math.abs(ringArea(inner)) > 20) out.push(dress(slab(pts, H, pTop, { holes: [inner.slice().reverse()] }), wall.clone().multiplyScalar(0.96), wall, NONE_FAC(seed)));
    if (!detail) out.push(...kitParts(b, pts, H, pTop, wall, fc, seed, key));
    // 屋顶小房（楼梯间 / 机房）：五层以上、够长够宽的楼才有
    if (fc.L >= 5 && b.o[3] > 300 && b.o[4] > 110 && !ch) {
      const q = obb(b.o), w = Math.min(7, q.W * 0.34), l = Math.min(14, q.L * 0.14), h = 3.0 * EX * 0.8;
      const bx = new THREE.BoxGeometry(w, h, l);
      bx.rotateY(q.rotY);
      const off = (tintOf(key + '房').dl * 4) * q.L * 0.6;
      bx.translate(q.x + Math.sin(q.rotY) * off, H + h / 2, q.z + Math.cos(q.rotY) * off);
      out.push(dress(bx, wall.clone().multiplyScalar(0.94), roof, NONE_FAC(seed)));
    }
  }
  return out;
}

/** 构件库里普通楼那几样：勒脚、压顶、屋顶设备。位置按楼名掷骰子，同一栋每次一样。 */
function kitParts(b, pts, H, pTop, wall, fc, seed, key) {
  const out = [], F = NONE_FAC(seed), K = KIT;
  out.push(dress(slab(offsetRing(pts, K.plinth.out), 0, Math.min(fc.floor * 0.6, K.plinth.h)), wall.clone().lerp(STONE, 0.45), wall.clone().lerp(STONE, 0.35), F));
  const inn = offsetRing(pts, -K.coping.in);
  const cop = DISC_PAL && DISC_PAL.line ? new THREE.Color(DISC_PAL.line).multiplyScalar(0.92) : CANOPY;
  const cOut = offsetRing(pts, K.coping.out);
  if (Math.abs(ringArea(inn)) > 20) out.push(growCoping(dress(slab(cOut, pTop, pTop + K.coping.h, { holes: [inn.slice().reverse()] }), cop, cop, F), cOut, pTop + K.coping.h));
  const q = obb(b.o);
  if (q.L < 14 || q.W < 9 || STREET[b.n]) return out;          // 三栋的屋面另做（逸夫是坡屋面）
  const ax = [Math.sin(q.rotY), Math.cos(q.rotY)], px = [Math.cos(q.rotY), -Math.sin(q.rotY)];
  const put = (w, h, d, u, v, c = KIT_D, top = c.clone().multiplyScalar(1.12)) => { const g = new THREE.BoxGeometry(w, h, d); g.rotateY(q.rotY); g.translate(q.x + ax[0] * u * q.L + px[0] * v * q.W, H + h / 2, q.z + ax[1] * u * q.L + px[1] * v * q.W); out.push(dress(g, c, top, F)); };
  const r = (i) => hrand(key + '设' + i);
  // 楼梯间：已经有屋顶小房（cardBuilding 里五层以上的大楼）的不再加
  if (!(fc.L >= 5 && b.o[3] > 300 && b.o[4] > 110) && q.L > 20 && q.W > 11) put(Math.min(K.stair.w, q.W * 0.4), K.stair.h * (EX / 1.6), Math.min(K.stair.l, q.L * 0.25), (r(20) - 0.5) * 0.6, 0, wall.clone().multiplyScalar(0.97), cop);
  put(K.tank.w, K.tank.h * (EX / 1.6), K.tank.w, (r(0) - 0.5) * 0.5, (r(1) - 0.5) * 0.4);
  const n = 2 + Math.floor(r(2) * 3);
  for (let i = 0; i < n; i++) put(K.ac.w, K.ac.h, K.ac.d, (r(3 + i) - 0.5) * 0.7, (r(9 + i) > 0.5 ? 1 : -1) * 0.3);
  return out;
}

/** 地点楼的细节（拉近才看得见）：勒脚、入口（门洞 + 雨篷）、屋顶设备、女儿墙压顶。入口放在最朝南的那条长边上（北方的楼多朝南；是示意，不是测绘）。 */
const STONE = new THREE.Color('#8E8A82'), DOOR = new THREE.Color('#2B3242'), CANOPY = new THREE.Color('#EDEBE4'), KIT_C = new THREE.Color('#B9BDC1'), KIT_D = new THREE.Color('#6F716F');
function detailParts(b, pts, H, wall, roof, fc, seed, thin) {
  const out = [], F = NONE_FAC(seed);
  const base = Math.min(fc.floor * 0.75, 3.2);
  if (!STREET[b.n]) out.push(dress(slab(offsetRing(pts, 0.28), 0, base), wall.clone().lerp(STONE, 0.55), wall.clone().lerp(STONE, 0.4), F));
  // 入口：外法线最朝南、又够长的那条边
  let best = null;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length], L = Math.hypot(bx - ax, by - ay);
    if (L < 6) continue;
    const ny = -(bx - ax) / L, score = L * Math.max(0.05, -ny);
    if (!best || score > best.score) best = { ax, ay, bx, by, L, score, nx: (by - ay) / L, ny };
  }
  if (best && !STREET[b.n]) {                    // 三栋自己做台基和入口
    const { ax, ay, bx, by, L, nx, ny } = best, th = Math.atan2(by - ay, bx - ax), mx = (ax + bx) / 2, my = (ay + by) / 2;
    const at = (geo, off, y) => { geo.rotateY(th); geo.translate(mx + nx * off, y, -(my + ny * off)); return geo; };
    const dw = Math.min(L * 0.22, 5.5), dh = Math.min(fc.floor * 0.92, 4.2);
    out.push(dress(at(new THREE.BoxGeometry(dw, dh, 0.5), 0.05, dh / 2), DOOR, DOOR, F));
    const cw = Math.min(L * 0.34, 10), cd = 3.0;
    out.push(dress(at(new THREE.BoxGeometry(cw, 0.45, cd), cd / 2, dh + 0.25), CANOPY, CANOPY, F));
    for (const s of [-1, 1]) out.push(dress(at(new THREE.BoxGeometry(0.35, dh, 0.35).translate(s * (cw / 2 - 0.4), 0, 0), cd - 0.4, dh / 2), CANOPY, CANOPY, F));
    // 台阶两级
    for (let k = 0; k < 2; k++) out.push(dress(at(new THREE.BoxGeometry(cw * (0.9 - k * 0.12), 0.32, cd + 1.6 - k * 0.9), (cd + 1.6 - k * 0.9) / 2, 0.16 + k * 0.32), STONE, STONE, F));
  }
  if (!thin && b.rf !== 'hipped') {
    // 女儿墙压顶：一道比墙浅的细边
    const inner = offsetRing(pts, -0.65), top = H + 1.1 * (EX / 1.6);
    const cOut = offsetRing(pts, 0.12);
    if (Math.abs(ringArea(inner)) > 20) out.push(growCoping(dress(slab(cOut, top, top + 0.22, { holes: [inner.slice().reverse()] }), CANOPY, CANOPY, F), cOut, top + 0.22));
    // 屋顶设备：几台空调外机、一只水箱
    const q = obb(b.o), ax = [Math.sin(q.rotY), Math.cos(q.rotY)], px = [Math.cos(q.rotY), -Math.sin(q.rotY)];
    const spots = [[-0.3, -0.22], [-0.18, 0.2], [0.26, -0.18], [0.34, 0.16]];
    spots.forEach(([u, v], k) => {
      const w = k === 3 ? 3.2 : 1.8, hh = k === 3 ? 2.4 : 1.2, d = k === 3 ? 3.2 : 1.1;
      const g = new THREE.BoxGeometry(w, hh, d);
      g.rotateY(q.rotY);
      g.translate(q.x + ax[0] * u * q.L + px[0] * v * q.W, H + hh / 2, q.z + ax[1] * u * q.L + px[1] * v * q.W);
      out.push(dress(g, KIT_C, KIT_C.clone().multiplyScalar(1.08), F));
    });
  }
  return out;
}

/** 地图上的外接矩形 o=[cx, cy, 长轴角(毫弧度), 长, 宽]（分米）→ 世界坐标的中心与朝向。 */
function obb(o) {
  const a = o[2] / 1000;
  return { x: m(o[0]), z: -m(o[1]), L: m(o[3]), W: m(o[4]), rotY: Math.atan2(Math.cos(a), -Math.sin(a)) };
}

/** 一串三角形（世界坐标的 Vector3，每三个一组）→ 平面法线的几何体。 */
function tris(pts) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap((p) => [p.x, p.y, p.z]), 3));
  g.computeVertexNormals();
  return g;
}

/** 两点之间一根细杆（屋架、竖梃）。 */
function beam(a, b, r) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  const g = new THREE.CylinderGeometry(r, r, L, 6);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

// —— 体育馆：参照六张公开照片（造型与配色参照，不是测绘）——
// 十字形平面；玻璃底座往里缩，上面是往外斜挑的银色铝壳（倒梯形），东西两翼的壳沿往上翘；
// 屋顶正中一座金字塔天窗；北立面（对着广场）两道心形深色凹口，中间一道尖翼从天窗顶斜插下来；
// 北面是花岗岩大台阶和花池，台阶东北角立着不锈钢雕塑。
const GYM = { G1: 9, H1: 28, LIFT: 3.5 };   // 玻璃底座顶、壳沿、两翼上翘（米）
function gymModel(b, mats) {
  const G = campus.gym, P = (r) => { const v = []; for (let i = 0; i < r.length; i += 2) v.push([m(r[i]), m(r[i + 1])]); return v; };
  const base = P(G.base), top = P(G.top), core = P(G.core), N = base.length;
  const W = (p, y) => new THREE.Vector3(p[0], y, -p[1]);
  const cross = N === 12;                  // 十字形：0-1 南端，2-5 东翼，6-7 北端（正面），8-11 西翼
  const hTop = (i) => GYM.H1 + (cross && [3, 4, 9, 10].includes(i) ? GYM.LIFT : 0);
  const cx = core.reduce((s, p) => s + p[0], 0) / core.length, cy = core.reduce((s, p) => s + p[1], 0) / core.length;
  const apexH = b.h * EX + 6;
  const g = new THREE.Group();
  const add = (geo, mat, shadow = true) => { const o = new THREE.Mesh(geo, mat); o.castShadow = shadow; o.receiveShadow = true; g.add(o); return o; };

  // 玻璃底座 + 壳底的挑檐板
  add(extrude([G.glass], GYM.G1), mats.glass);
  add(flat([G.base, G.glass], GYM.G1), mats.soffit, false);

  // 铝壳：底圈（壳底）到顶圈（壳沿）的直纹面
  const shell = [];
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    const b0 = W(base[i], GYM.G1), b1 = W(base[j], GYM.G1), t0 = W(top[i], hTop(i)), t1 = W(top[j], hTop(j));
    shell.push(b0, b1, t1, b0, t1, t0);
  }
  // 屋面：主体平，两翼朝外抬起
  const roof = [];
  const quad = (a, b2, c, d) => roof.push(W(top[a], hTop(a)), W(top[b2], hTop(b2)), W(top[c], hTop(c)), W(top[a], hTop(a)), W(top[c], hTop(c)), W(top[d], hTop(d)));
  if (cross) { quad(0, 1, 6, 7); quad(2, 3, 4, 5); quad(8, 9, 10, 11); }
  else for (const [a, b2, c] of THREE.ShapeUtils.triangulateShape(top.map(([x, y]) => new THREE.Vector2(x, y)), [])) roof.push(W(top[a], hTop(a)), W(top[b2], hTop(b2)), W(top[c], hTop(c)));
  const shellGeo = tris(shell), roofGeo = tris(roof);
  add(shellGeo, mats.shell);
  add(roofGeo, mats.roof);

  // 壳面上的竖肋（照片里挑檐下一格一格的肋），正面留给凹口和尖翼
  const fins = [];
  for (let i = 0; i < N; i++) {
    if (cross && i === 6) continue;
    const j = (i + 1) % N;
    const b0 = W(base[i], GYM.G1), b1 = W(base[j], GYM.G1), t0 = W(top[i], hTop(i)), t1 = W(top[j], hTop(j));
    const nf = new THREE.Vector3().crossVectors(b1.clone().sub(b0), t0.clone().sub(b0)).normalize();
    const mid = b0.clone().add(b1).multiplyScalar(0.5);
    if (nf.x * (mid.x - cx) + nf.z * (mid.z + cy) < 0) nf.negate();
    const n = Math.max(1, Math.round(b0.distanceTo(b1) / 6.5));
    for (let k = 1; k < n; k++) {
      const u = k / n, pb = b0.clone().lerp(b1, u), pt = t0.clone().lerp(t1, u);
      const pb2 = pb.clone().addScaledVector(nf, 1.3), pt2 = pt.clone().addScaledVector(nf, 1.3);
      fins.push(pb, pt, pt2, pb, pt2, pb2);
    }
  }
  if (fins.length) add(tris(fins), mats.fin, false);

  // 正面（北端 6→7）：参数面 F(u, v)，u 自西向东，v 自壳底到壳沿
  if (cross) {
    const A0 = W(base[7], GYM.G1), A1 = W(base[6], GYM.G1), B0 = W(top[7], hTop(7)), B1 = W(top[6], hTop(6));
    const nf = new THREE.Vector3().crossVectors(A1.clone().sub(A0), B0.clone().sub(A0)).normalize();
    if (nf.z > 0) nf.negate();               // 朝北 = −z
    const F = (u, v, out = 0) => A0.clone().lerp(A1, u).lerp(B0.clone().lerp(B1, u), v).addScaledVector(nf, out);
    // 两道心形凹口：圆鼓的上半在外侧，尖头朝下往中间收
    const notch = [];
    for (const s of [-1, 1]) {
      const cu = 0.5 + s * 0.215, ring = [];
      for (let k = 0; k <= 22; k++) {
        const a = (s < 0 ? -0.2 : 1.2) * Math.PI + ((s < 0 ? 1.4 : -1.4) * Math.PI * k) / 22;
        ring.push(new THREE.Vector2(cu + Math.cos(a) * 0.17, 0.6 + Math.sin(a) * 0.3));
      }
      ring.push(new THREE.Vector2(0.5 + s * 0.06, 0.12));
      for (const [a, b2, c] of THREE.ShapeUtils.triangulateShape(ring, [])) notch.push(...[a, b2, c].map((q) => F(ring[q].x, ring[q].y, 0.3)));
    }
    add(tris(notch), mats.notch, false);
    // 尖翼：从天窗顶斜插下来，越过正面，在入口上方收成尖
    const apex = W([cx, cy], apexH), M = F(0.5, 1, 3), T = F(0.5, 0.05, 11);
    const e = A1.clone().sub(A0).normalize().multiplyScalar(1.6);
    const L = [apex, M, T].map((p) => p.clone().sub(e)), R = [apex, M, T].map((p) => p.clone().add(e));
    const blade = [L[0], L[1], L[2], R[0], R[2], R[1]];
    for (let k = 0; k < 3; k++) { const k2 = (k + 1) % 3; blade.push(L[k], R[k], R[k2], L[k], R[k2], L[k2]); }
    add(tris(blade), mats.shell);
    // 北面大台阶 + 平台 + 花池（台阶从广场往南升到入口平台）
    const [x0, x1, y0, y1] = G.stairs.map(m), n = 9, rise = 0.42, d = (y1 - y0) / n, back = Math.min(...base.map((p) => p[1]).filter((y) => y > y0 - 12)) - 3;
    const steps = [];
    for (let k = 0; k < n; k++) {
      const yA = y1 - k * d, h = (k + 1) * rise;
      const bx = new THREE.BoxGeometry(x1 - x0, h, yA - back);
      bx.translate((x0 + x1) / 2, h / 2, -(yA + back) / 2);
      steps.push(bx);
    }
    add(mergeGeometries(steps), mats.granite);
    const bed = (xa, xb, top_) => { const bx = new THREE.BoxGeometry(xb - xa, 1.1, 4.6); const k = 4.6, ym = y1 - d * k; const o = add(bx, [mats.granite, mats.granite, top_, mats.granite, mats.granite, mats.granite]); o.position.set((xa + xb) / 2, (k + 1) * rise + 0.55, -ym); };
    bed(x0 + 4, x0 + 10, mats.planter); bed(x1 - 10, x1 - 4, mats.planter); bed((x0 + x1) / 2 - 7, (x0 + x1) / 2 + 7, mats.flowers);
  }

  // 金字塔天窗：四条斜脊 + 四条中脊
  const C = core.map((p) => W(p, GYM.H1)), A = W([cx, cy], apexH), pyr = [];
  for (let i = 0; i < C.length; i++) pyr.push(C[i], C[(i + 1) % C.length], A);
  add(tris(pyr), mats.sky);
  const ridges = [];
  for (let i = 0; i < C.length; i++) { ridges.push(beam(C[i], A, 0.5)); ridges.push(beam(C[i].clone().lerp(C[(i + 1) % C.length], 0.5), A, 0.3)); }
  add(mergeGeometries(ridges), mats.fin);

  g.position.y = 0;
  g.traverse((o) => { if (o.isMesh) o.userData.zone = b.zone; });
  return { group: g };
}

/** 馆前雕塑：黑色基座上三道不锈钢旋环、一片斜插的尖刃、几颗四角星（参照照片，尺度按地标放大）。 */
function sculpture(p, mats) {
  const g = new THREE.Group();
  const add = (geo, mat) => { const o = new THREE.Mesh(geo, mat); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
  add(new THREE.BoxGeometry(3.6, 4.4, 3.6).translate(0, 2.2, 0), mats.plinth);
  for (let k = 0; k < 3; k++) {
    const R = 5 - 0.75 * k;
    const ring = add(new THREE.TorusGeometry(R, 0.55, 10, 56, Math.PI * 1.62), mats.steel);
    ring.position.set((k - 1) * 1.5, 4.4 + R + 0.4 + k * 0.8, (k - 1) * 0.4);
    ring.rotation.set(0.25 * (k - 1), 0.5 + k * 0.95, -0.6 + k * 0.5);
  }
  const blade = add(new THREE.ConeGeometry(1.5, 15, 3), mats.steel);
  blade.scale.set(1, 1, 0.22);
  blade.position.set(-2.4, 16, 0.6);
  blade.rotation.z = 0.42;
  const star = new THREE.OctahedronGeometry(0.75).scale(1, 1.7, 0.35);
  for (const [x, y, z] of [[3.6, 15.5, 0.5], [4.8, 13.2, -0.8], [-4.4, 9.4, 1.1], [0.4, 7.8, 3.2], [1.8, 12.4, 2.6]]) {
    add(star, mats.steel).position.set(x, y, z);
    add(new THREE.CylinderGeometry(0.08, 0.08, 1.6, 4).translate(0, -1.4, 0), mats.steel).position.set(x, y, z);
  }
  g.position.set(m(p[0]), 0, -m(p[1]));
  g.rotation.y = 0.5;
  g.traverse((o) => { if (o.isMesh) o.userData.zone = p.zone; });
  return g;
}

/** 游泳馆：沿长轴的筒拱顶，十三道弧形钢屋架露在外面；两端是半圆的玻璃山墙（照片里的拱形玻璃立面）。 */
function poolRoof(b, mats) {
  const q = obb(b.o), W = q.W * 1.02, L = q.L * 1.02, rise = Math.max(4, b.h * EX - POOL_WALL);
  const Rr = (W * W / 4 + rise * rise) / (2 * rise), half = Math.asin(W / 2 / Rr);
  const arc = (r) => { const v = []; for (let i = 0; i <= 40; i++) { const t = -half + (2 * half * i) / 40; v.push(new THREE.Vector2(r * Math.sin(t), r * Math.cos(t) - (Rr - rise))); } return v; };
  const sh = new THREE.Shape([new THREE.Vector2(-W / 2, 0), ...arc(Rr), new THREE.Vector2(W / 2, 0)]);
  const vault = new THREE.ExtrudeGeometry(sh, { depth: L, bevelEnabled: false, curveSegments: 1 });
  vault.translate(0, 0, -L / 2);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(vault, mats.vault));
  const ribShape = new THREE.Shape([...arc(Rr + 0.9), ...arc(Rr - 0.05).reverse()]);
  const rib = new THREE.ExtrudeGeometry(ribShape, { depth: 0.9, bevelEnabled: false, curveSegments: 1 });
  const ribs = [];
  for (let i = 0; i < 13; i++) { const r = rib.clone(); r.translate(0, 0, -L / 2 + ((L - 0.9) * i) / 12); ribs.push(r); }
  g.add(new THREE.Mesh(mergeGeometries(ribs), mats.fin));
  // 两端山墙：玻璃 + 竖梃 + 一道横档
  const gable = new THREE.ShapeGeometry(sh), bars = [];
  const yAt = (x) => Math.sqrt(Math.max(0, Rr * Rr - x * x)) - (Rr - rise);
  for (const s of [-1, 1]) {
    const z = s * (L / 2 + 0.12);
    const gl = new THREE.Mesh(gable, mats.poolGlass);
    gl.position.z = z;
    if (s < 0) gl.rotation.y = Math.PI;
    g.add(gl);
    for (let x = -W / 2 + 3.2; x < W / 2 - 1; x += 3.2) bars.push(beam(new THREE.Vector3(x, 0, z + s * 0.2), new THREE.Vector3(x, yAt(x), z + s * 0.2), 0.18));
    bars.push(beam(new THREE.Vector3(-W / 2 * 0.86, rise * 0.45, z + s * 0.2), new THREE.Vector3(W / 2 * 0.86, rise * 0.45, z + s * 0.2), 0.18));
  }
  g.add(new THREE.Mesh(mergeGeometries(bars), mats.fin));
  g.rotation.y = q.rotY;
  g.position.set(q.x, POOL_WALL, q.z);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.userData.zone = b.zone; } });
  return g;
}

let lampTex = null;
function poolTexture() {
  if (lampTex) return lampTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,214,160,1)');
  gr.addColorStop(0.35, 'rgba(255,190,130,0.45)');
  gr.addColorStop(1, 'rgba(255,170,110,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  lampTex = new THREE.CanvasTexture(c);
  lampTex.colorSpace = THREE.SRGBColorSpace;
  return lampTex;
}

/** 体育馆广场的铺装：12 米一格的深浅方块 + 3 米一道的石缝（贴图坐标就是地面米数）。 */
function pavingTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#C9C0B0' : '#D8D0C2'; g.fillRect(i * 128, j * 128, 128, 128); }
  g.strokeStyle = 'rgba(120,110,96,0.35)';
  g.lineWidth = 1.2;
  for (let k = 0; k <= 256; k += 32) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 256); g.moveTo(0, k); g.lineTo(256, k); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / 24, 1 / 24);
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

let pedTex = null, pedAO = null;
/** 地点楼底下那只纸台座的贴图：纸浆的细颗粒 + 一圈很淡的放射状不匀（中间略亮），别让它是一块死白。 */
function sharedPedTex() {
  if (pedTex) return pedTex;
  pedTex = pedestalTex();
  return pedTex;
}
/** 楼脚那圈柔和的接触影：中间深、往外淡，贴在地点楼的纸台座上。十六栋楼共用一张。 */
function sharedPedAO() {
  if (pedAO) return pedAO;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d'), gr = g.createRadialGradient(128, 128, 6, 128, 128, 126);
  gr.addColorStop(0, 'rgba(52,44,34,0.46)');
  gr.addColorStop(0.34, 'rgba(52,44,34,0.3)');
  gr.addColorStop(0.6, 'rgba(52,44,34,0.09)');
  gr.addColorStop(0.78, 'rgba(52,44,34,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  pedAO = new THREE.CanvasTexture(c);
  pedAO.colorSpace = THREE.SRGBColorSpace;
  return pedAO;
}
function pedestalTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d'), img = g.createImageData(256, 256), d = img.data;
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const i = (y * 256 + x) * 4, r = Math.hypot(x - 128, y - 128) / 181;
    const v = 236 + (((x * 7349 + y * 9151) % 97) / 97) * 12 - r * r * 22;      // 细颗粒 + 边缘略暗
    d[i] = d[i + 1] = d[i + 2] = Math.max(0, Math.min(255, v)); d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}
// 树冠：十月下旬的北京——大多还绿着（深浅三种），银杏开始泛黄
const CROWN = [['#4E7A42', 0.3], ['#5F8C48', 0.26], ['#3F6A3E', 0.2], ['#7E9A4A', 0.1], ['#C6A23C', 0.14]].map(([c, w]) => [new THREE.Color(c), w]);
function crownColor(i) {
  let r = ((i * 2654435761) >>> 0) / 4294967296;
  for (const [c, w] of CROWN) { if ((r -= w) < 0) return c; }
  return CROWN[0][0];
}

function buildCampus() {
  buildGroundDetail();
  const base = new THREE.Mesh(extrude(campus.campus, BASE_TOP), new THREE.MeshStandardMaterial({ color: DISC_PAL ? DISC_PAL.base : '#8C867B', roughness: DISC_PAL === DISCS.lacquer ? 0.32 : 0.9, metalness: DISC_PAL === DISCS.lacquer ? 0.2 : 0 }));   // 底板：灰板纸
  base.position.y = 0.4;
  base.castShadow = true;
  base.receiveShadow = true;
  scene.add(base);
  // 描金：校界与每个片区的地块边，一道 2.4 米宽的黄铜线（只有漆面那套有）
  if (DISC_PAL && DISC_PAL.line) {
    const loop = (r, w) => [w, ...r, r[0], r[1]];
    const lines = [ribbon(loop(campus.campus[0], 36), BASE_TOP + 0.5)];
    for (const z of campus.zones) for (const t of z.tiles) lines.push(ribbon(loop(t.r[0], 24), TILE_TOP + 0.1));
    const gilt = new THREE.Mesh(mergeGeometries(lines), new THREE.MeshStandardMaterial({ color: DISC_PAL.line, metalness: 0.75, roughness: 0.3, emissive: DISC_PAL.line, emissiveIntensity: 0.12 }));
    gilt.receiveShadow = true;
    scene.add(gilt);
  }

  const std = (o) => new THREE.MeshStandardMaterial(o);
  const glow = (mat, k) => { nightMats.push({ mat, k }); return mat; };
  // 地标的材质（体育馆与游泳馆在同一个区块，选别的区块时跟着压暗）
  const BRONZE = DISC_PAL === DISCS.lacquer;
  const lm = {
    // 漆面盘上是深青铜：全场只有它是硬反射的大空间，金属对奶白，两种声学性格（组长 2026-11-29）
    shell: std({ color: BRONZE ? '#8A6C4C' : '#C8CDD2', metalness: 0.88, roughness: BRONZE ? 0.34 : 0.28, side: THREE.DoubleSide }),
    roof: std({ color: BRONZE ? '#5A4A3B' : '#9AA2AA', metalness: 0.6, roughness: 0.5, side: THREE.DoubleSide }),
    soffit: std({ color: BRONZE ? '#463B31' : '#8E979F', metalness: 0.7, roughness: 0.4, side: THREE.DoubleSide }),
    fin: std({ color: BRONZE ? '#6E5842' : '#7D8790', metalness: 0.75, roughness: 0.35, side: THREE.DoubleSide }),
    glass: glow(std({ color: '#2F4A5E', metalness: 0.4, roughness: 0.12, emissive: '#FFD39A', emissiveIntensity: 0 }), 1.5),
    sky: glow(std({ color: '#B9D2DC', metalness: 0.55, roughness: 0.1, emissive: '#FFE2B8', emissiveIntensity: 0, side: THREE.DoubleSide }), 1.1),
    notch: glow(std({ color: '#1F2B3D', metalness: 0.5, roughness: 0.2, emissive: '#FFCB8A', emissiveIntensity: 0, side: THREE.DoubleSide }), 0.5),
    granite: std({ color: '#B9B1A4', roughness: 0.85, side: THREE.DoubleSide }),
    planter: std({ color: '#5E8A48', roughness: 1 }),
    flowers: std({ color: '#D9893A', roughness: 1 }),
    vault: std({ color: '#C9CED2', metalness: 0.45, roughness: 0.45 }),
    poolGlass: glow(std({ color: '#3D6A8E', metalness: 0.4, roughness: 0.1, emissive: '#CFE8FF', emissiveIntensity: 0, side: THREE.DoubleSide }), 1.2),
    plinth: std({ color: '#1C1F25', metalness: 0.3, roughness: 0.4 }),
    steel: std({ color: '#E1E4E6', metalness: 1, roughness: 0.16 }),
    paving: std({ map: pavingTexture(), roughness: 0.9 }),
  };
  const lmDim = new THREE.Color('#8B929B');
  const bikeMat = std({ color: '#FFFFFF', roughness: 0.6 });
  const benchMat = std({ color: '#8C6E52', roughness: 0.85 });
  const kitMat = std({ color: '#ECEDEA', roughness: 0.5, metalness: 0.2 });
  const parkDone = new Set();
  // 树冠：一颗球揉皱成几团（顶点按噪声推出去一点），顶亮底暗写进顶点色——远看是一团树的体积，不是一只绿球
  const crownGeo = (() => {
    const raw = new THREE.IcosahedronGeometry(1, 2);
    raw.deleteAttribute('normal'); raw.deleteAttribute('uv');          // 先合并顶点，法线才是光滑的（要的是软的一团，不是切面）
    const g = mergeVertices(raw);
    const p = g.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = Math.sin(x * 3.1 + y * 2.3) * Math.cos(z * 2.7 - y * 1.9) * 0.5 + Math.sin(x * 6.7 - z * 5.1) * 0.26;
      const k = 0.85 + 0.24 * n;
      p.setXYZ(i, x * k, y * k, z * k);
      const up = Math.min(1, Math.max(0, (y + 1) * 0.5));
      const s = 0.62 + 0.46 * Math.pow(up, 1.15) + 0.06 * n;         // 下沿略暗：冠底不接光，但不该黑成一块
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = Math.max(0.45, s);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  })();
  const trunkGeo = new THREE.CylinderGeometry(0.35, 0.45, 1, 6);
  trunkGeo.translate(0, 0.5, 0);
  const postGeo = new THREE.CylinderGeometry(0.22, 0.3, 7.5, 6);
  postGeo.translate(0, 3.75, 0);
  const headGeo = new THREE.SphereGeometry(0.85, 12, 8);
  const poolGeo = new THREE.PlaneGeometry(1, 1);
  poolGeo.rotateX(-Math.PI / 2);
  const lampHeadMat = glow(std({ color: '#E9ECEC', emissive: '#FFD9A8', emissiveIntensity: 0, roughness: 0.4 }), 5);
  const trunkMat = std({ color: DISC_PAL ? DISC_PAL.trunk : '#6E655C', roughness: 0.9 });
  const mtx = new THREE.Matrix4(), qt = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
  
  campus.zones.forEach((z, zi) => {
    const group = new THREE.Group();
    group.name = z.id;
    // 每种材质登记「平常 / 选中 / 被压暗」三档颜色，每帧往目标色上靠（见 frame）
    const tints = [];
    const mat = (color, o = {}, dim = '#6B727A', sel = null) => {
      const mt = std({ color, roughness: 1, ...o });
      tints.push({ mat: mt, on: new THREE.Color(color), dim: new THREE.Color(dim), sel: sel && new THREE.Color(sel) });
      return mt;
    };
    const tileMat = surfaceTex(mat(SCENERY['秋'].tile, { roughness: 0.95 }, '#5C636D', '#B9B6AC'), 1, 1 / 5.2, { amt: 0.46, rgh: 0.1, ao: 1, snow: 0.7 });
    const roadMat = surfaceTex(mat(SCENERY['秋'].road, { roughness: 0.95, ...(DISC_PAL ? DISC_PAL.road : {}) }, '#8A9199'), 0, 1 / 7, { amt: 0.36, rgh: 0.12, ao: 0.85, snow: 0.5 });
    const greenMat = surfaceTex(mat(SCENERY['秋'].green, {}, '#6C7775'), 2, 1 / 3.4, { amt: 0.6, rgh: 0.08, ao: 0.8, snow: 1 });
    seasonal.push({ tints, tileMat, roadMat, greenMat });
    const pitchMat = surfaceTex(mat(DISC_PAL ? DISC_PAL.pitch : '#5E9A5A', {}, '#5B6968'), 2, 1 / 3.4, { amt: 0.5, rgh: 0.08, stripe: 1, ao: 0.5 });
    const trackMat = surfaceTex(mat(DISC_PAL ? DISC_PAL.track : '#B85C45', {}, '#6B6466'), 0, 1 / 5, { amt: 0.28, rgh: 0.1, ao: 0.6 });
    seasonal.at(-1).pitchMat = pitchMat; seasonal.at(-1).trackMat = trackMat;
    const bldMat = mat('#FFFFFF', { roughness: 0.78, vertexColors: true }, '#A3A9B1');
    windowize(bldMat);
    const treeMat = snowCap(mat('#FFFFFF', { roughness: 0.88, vertexColors: true }, '#7F8890'));
    const edgeMat = new THREE.LineBasicMaterial({ color: COL.ink, transparent: true, opacity: 0.32 });
    const lineMat = new THREE.LineBasicMaterial({ color: COL.paper, transparent: true, opacity: 0.85 });
    seasonal.at(-1).lineMat = lineMat;   // 画线不受光：stage.js 每帧按天光压暗，免得夜里一圈白线亮着
    const poolMat = new THREE.MeshBasicMaterial({ map: poolTexture(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });

    // 地块：一块一个网格。r9 把几块并成一个几何体（mergeGeometries 默认丢掉材质分组），配上 [顶面, 切边] 两个材质之后
    // three.js 既不画它也不拾取它——地块一直是看不见的，看到的「地面」其实是底板（r10 查出来的，见回执）
    const sideMat = std({ color: DISC_PAL ? DISC_PAL.side : '#C9BEA9', roughness: 0.9 });   // 卡纸板的切边
    const tileList = z.tiles.map((t) => {
      const o = new THREE.Mesh(extrude(t.r, TILE_TOP - BASE_TOP), [tileMat, sideMat]);
      o.position.y = BASE_TOP;
      o.receiveShadow = true;
      o.userData.zone = z.id;
      o.userData.tile = true;   // 地块：它的父节点里，坐标就是校园坐标（米，z = -北）
      group.add(o);
      pickables.push(o);
      return o;
    });
    const tile = tileList[0];

    const ground = (list, y, mt) => { if (!list.length) return; const o = new THREE.Mesh(mergeGeometries(list.map((g) => flat(g, y))), mt); o.receiveShadow = true; group.add(o); };
    if (z.roads.length) {
      const rd = new THREE.Mesh(mergeGeometries(z.roads.map((r) => ribbon(r, TILE_TOP + 0.06))), roadMat);
      rd.receiveShadow = true;
      group.add(rd);
    }
    ground(z.green, TILE_TOP + 0.03, greenMat);
    ground(z.track.concat(z.course || []), TILE_TOP + 0.045, trackMat);   // course：TD 体锻打卡走廊，露天的橡胶地面
    ground(z.pitch, TILE_TOP + 0.05, pitchMat);
    ground(z.water, TILE_TOP + 0.05, waterize(mat(DISC_PAL ? DISC_PAL.water : '#44749A', { metalness: 0.3, roughness: 0.12 }, '#4E5966')));
    // 场地画线：跑道分道线、球场边线
    if (z.lines.length) {
      const seg = [];
      for (const ln of z.lines) for (let i = 1; i + 3 < ln.length; i += 2) seg.push(m(ln[i]), TILE_TOP + 0.12, -m(ln[i + 1]), m(ln[i + 2]), TILE_TOP + 0.12, -m(ln[i + 3]));
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
      group.add(new THREE.LineSegments(lg, lineMat));
    }

    // 楼：卡纸模型（cardBuilding）；体育馆整栋另做，游泳馆只做石材墙身、拱顶另做
    const bs = campus.buildings.filter((b) => b.z === zi);
    // 地点所在的那栋楼（hero）单独成网格：点进地点时它能被提起来。其余的楼并成一个网格
    // 楼群一起提（组员 12-02：新主楼是一个集群，点开只提了中间矮矮的会议中心）：bs 里每栋都归这个地点，并进同一个枢轴组（按 p.b 记）
    const heroOf = new Map(campus.places.filter((p) => p.z === z.id).flatMap((p) => (CLUSTER.has(p.id) ? p.bs : [p.b]).map((n) => [n, p])));
    const plain = bs.filter((b) => b.n !== '体育馆' && !heroOf.has(b.n));
    const parts = plain.map((b) => cardBuilding(b, zi));
    const bldGeo = parts.length ? mergeGeometries(parts.flat()) : new THREE.BufferGeometry();   // 新主楼那块：八栋都是地点楼，没有普通楼
    const bld = new THREE.Mesh(bldGeo, bldMat);
    bld.castShadow = true;
    bld.receiveShadow = true;
    bld.userData.zone = z.id;
    // 并成一个网格以后还要知道点到的是哪栋：按三角形区间记下每栋楼、它归哪个地点（地点数据里的 bs）。没归的楼点了只浮出名字
    const memberOf = new Map(campus.places.filter((p) => p.z === z.id).flatMap((p) => (p.bs || [p.b]).map((n) => [n, p.id])));
    let tri = 0;
    bld.userData.ranges = plain.map((b, i) => ({ end: (tri += parts[i].reduce((s, g) => s + (g.index ? g.index.count : g.attributes.position.count) / 3, 0)), n: b.n, place: memberOf.get(b.n) || null }));
    const bgroup = new THREE.Group();
    bgroup.position.y = TILE_TOP;
    bgroup.add(bld);
    pickables.push(bld);
    const heroMats = [];
    const heroMat = () => { const mt = std({ color: '#FFFFFF', roughness: 0.78, vertexColors: true }); windowize(mt, { detail: true }); heroMats.push(mt); return mt; };
    const heroMeshes = new Map();       // 楼名 → 这栋楼的全部部件（之后挪进它自己的枢轴组）
    for (const b of bs) {
      const p = heroOf.get(b.n);
      if (!p || b.n === '体育馆') continue;
      const hm = new THREE.Mesh(mergeGeometries(cardBuilding(b, zi, { detail: true })), heroMat());
      hm.castShadow = true; hm.receiveShadow = true;
      hm.userData.zone = z.id; hm.userData.place = p.id;
      bgroup.add(hm);
      pickables.push(hm);
      if (heroMeshes.has(p.b)) heroMeshes.get(p.b).push(hm); else heroMeshes.set(p.b, [hm]);
      if (b.n === '新主楼会议中心') {
        const st = new THREE.Mesh(mergeGeometries(grandStair(b)), heroMat());
        st.castShadow = true; st.receiveShadow = true;
        st.userData.zone = z.id; st.userData.place = p.id;
        bgroup.add(st); pickables.push(st);
        heroMeshes.get(p.b).push(st);
      }
    }
    const lmHere = [];
    for (const b of bs) if (b.n === '主楼') { const f = zhulouFront({ ...b, zone: z.id }, heroMat); bgroup.add(f); f.traverse((o) => { if (o.isMesh) { pickables.push(o); o.userData.place = heroOf.get('主楼')?.id; } }); heroMeshes.get('主楼')?.push(f); }
    for (const b of bs) if (STREET[b.n]) for (const f of streetFace(b, b.h * EX, '#' + paperOf(STREET[b.n].wall, b.n).getHexString())) { f.userData.zone = z.id; bgroup.add(f); const p = heroOf.get(b.n); if (p) { pickables.push(f); f.userData.place = p.id; heroMeshes.get(p.b)?.push(f); } }
    // 主楼屋顶那一排红字（照片：中青网 2022-10-17「一栋老主楼，一生北航情」）：立在东侧檐口上，朝学院路
    for (const b of bs) {
      if (b.n !== '主楼') continue;
      const xs = ringM(b.r[0]).map((p) => p[0]), ys = ringM(b.r[0]).map((p) => p[1]);
      const sign = plate('北京航空航天大学', 62, 7.5, { color: '#B8343C', flat: false, size: 0.9 });
      sign.rotation.y = Math.PI / 2;
      sign.position.set(Math.max(...xs) - 1.5, b.h * EX + 1.2 + 3.75, -(Math.min(...ys) + Math.max(...ys)) / 2);
      bgroup.add(sign);
      heroMeshes.get('主楼')?.push(sign);
    }
    // 园名：做模型的人插在草地上的小纸牌（绿园、晨读园、静园、唯实园）。只立在面积够大的园里，同名的立一块
    for (const pk of campus.parks || []) {
      if (pk.a < 2000 || parkDone.has(pk.n)) continue;
      const near = campus.zones.reduce((a, q) => (Math.hypot(q.c[0] - pk.x, q.c[1] - pk.y) < Math.hypot(a.c[0] - pk.x, a.c[1] - pk.y) ? q : a));
      if (near.id !== z.id) continue;
      parkDone.add(pk.n);
      const g = new THREE.Group();
      const card = plate(pk.n, 4.2 * pk.n.length + 2, 5.2, { bg: '#F4F1EA', color: '#3B4452', flat: false, size: 0.66 });
      card.position.y = 7.4;
      g.add(card);
      for (const dx of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.3, 5, 0.3), kitMat); leg.position.set(dx * (2.1 * pk.n.length - 0.6), 2.5, -0.05); g.add(leg); }
      g.position.set(m(pk.x), 0, -m(pk.y));
      g.rotation.y = 0.35;
      g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      bgroup.add(g);
    }
    for (const b of bs) {
      if (b.n === '体育馆') {
        const gm = gymModel({ ...b, zone: z.id }, lm);
        bgroup.add(gm.group);
        gm.group.traverse((o) => { if (o.isMesh) { pickables.push(o); o.userData.place = heroOf.get('体育馆')?.id; } });
        if (heroOf.has('体育馆')) heroMeshes.set('体育馆', [gm.group]);
        if (campus.gym.plaza) {
          const pz = new THREE.Mesh(flat(campus.gym.plaza, TILE_TOP + 0.08), lm.paving);
          pz.receiveShadow = true;
          group.add(pz);
        }
        if (campus.gym.sculpture) bgroup.add(sculpture(Object.assign([...campus.gym.sculpture], { zone: z.id }), lm));
        lmHere.push(...Object.values(lm));
      } else if (b.n === '游泳馆') {
        const roof = poolRoof({ ...b, zone: z.id }, lm);
        bgroup.add(roof);
        roof.traverse((o) => { if (o.isMesh) { pickables.push(o); o.userData.place = heroOf.get('游泳馆')?.id; } });
        heroMeshes.get('游泳馆')?.push(roof);
      }
    }
    for (const mt of new Set(lmHere)) tints.push({ mat: mt, on: mt.color.clone(), dim: mt.color.clone().lerp(lmDim, 0.7), sel: null });

    // 树：林地成片、草地疏植、路边成行（位置由 build-campus.py 确定性生成）
    const nT = z.trees.length / 3;
    const treeSeeds = [], treeMtx = [];
    if (nT) {
      const crowns = new THREE.InstancedMesh(crownGeo, treeMat, nT);
      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, nT);
      for (let i = 0; i < nT; i++) {
        const x = m(z.trees[i * 3]), y = -m(z.trees[i * 3 + 1]), r = m(z.trees[i * 3 + 2]);
        const th = 2.4 + r * 0.5;
        const seed = z.trees[i * 3] * 31 + z.trees[i * 3 + 1];
        const q1 = ((seed * 0.61803) % 1 + 1) % 1, q2 = ((seed * 0.41421) % 1 + 1) % 1;
        // 每棵树转个角度、胖瘦也差一点：同一颗冠球才不会站成一排复制品
        mtx.compose(ps.set(x, th + r * 1.05, y), qt.setFromAxisAngle(UPY, q1 * Math.PI * 2), sc.set(r * (0.9 + q2 * 0.2), r * 1.18, r * (0.9 + q1 * 0.2)));
        crowns.setMatrixAt(i, mtx);
        tint.copy(crownColor(seed)).multiplyScalar(0.9 + ((seed * 7919) % 97) / 97 * 0.2);
        crowns.setColorAt(i, tint);
        treeSeeds.push(seed);
        treeMtx.push(mtx.clone());
        mtx.compose(ps.set(x, 0, y), qt.identity(), sc.set(1, th + r * 0.4, 1));
        trunks.setMatrixAt(i, mtx);
      }
      crowns.castShadow = trunks.castShadow = true;
      crowns.receiveShadow = true;
      bgroup.add(trunks, crowns);
      forest.push({ crowns, trunks, seeds: treeSeeds, mtx: treeMtx, xz: Array.from({ length: nT }, (_, i) => [m(z.trees[i * 3]), -m(z.trees[i * 3 + 1])]) });
    }
    // 人的尺度：楼门口一排排共享单车（黄 / 蓝 / 绿三家）、园里的长椅、球场的球门和篮架。尺寸按真实放大 1.6 倍，拉近才看得清
    const nB = (z.bikes || []).length / 3;
    if (nB) {
      const bikes = new THREE.InstancedMesh(BIKE_GEO, bikeMat, nB);
      for (let i = 0; i < nB; i++) {
        const x = m(z.bikes[i * 3]), y = -m(z.bikes[i * 3 + 1]), a = z.bikes[i * 3 + 2] / 1000;
        mtx.compose(ps.set(x, 0, y), qt.setFromAxisAngle(UPY, a + Math.PI / 2), sc.set(1.6, 1.6, 1.6));
        bikes.setMatrixAt(i, mtx);
        bikes.setColorAt(i, BIKE_COL[(z.bikes[i * 3] * 7 + z.bikes[i * 3 + 1] * 13 >>> 0) % 7 < 3 ? 0 : (z.bikes[i * 3] + z.bikes[i * 3 + 1] >>> 0) % 2 ? 1 : 2]);
      }
      bgroup.add(bikes);                          // 不投影：拉近才看得清的东西，影子省掉一遍阴影贴图
    }
    const nC = (z.benches || []).length / 3;
    if (nC) {
      const benches = new THREE.InstancedMesh(BENCH_GEO, benchMat, nC);
      for (let i = 0; i < nC; i++) {
        mtx.compose(ps.set(m(z.benches[i * 3]), 0, -m(z.benches[i * 3 + 1])), qt.setFromAxisAngle(UPY, z.benches[i * 3 + 2] / 1000), sc.set(1.6, 1.6, 1.6));
        benches.setMatrixAt(i, mtx);
      }
      benches.castShadow = true;
      bgroup.add(benches);
    }
    const kit = [];
    (z.pitch || []).forEach((r, k) => {
      const sport = (z.pitchK || [])[k] || '';
      const q = obbOf(ringM(r[0])), c = Math.cos(q.ang), sn = Math.sin(q.ang);
      const at = (u, v) => [q.cx + u * c - v * sn, q.cy + u * sn + v * c];
      const put = (geo, u, v, rot) => { const [x, y] = at(u, v); const g = geo.clone(); g.rotateY(q.ang + rot); g.translate(x, TILE_TOP - TILE_TOP, -y); kit.push(g); };
      if (/soccer|futsal/.test(sport) && q.L > 20) { put(GOAL_GEO, q.L / 2 - 1.2, 0, 0); put(GOAL_GEO, -q.L / 2 + 1.2, 0, Math.PI); }
      else if (/basketball/.test(sport) && q.L > 14) { put(HOOP_GEO, q.L / 2 - 1.6, 0, 0); put(HOOP_GEO, -q.L / 2 + 1.6, 0, Math.PI); }
      else if (/tennis|volleyball|badminton/.test(sport)) { put(NET_GEO(q.W), 0, 0, 0); }
    });
    for (const r of z.course || []) {
      const q = obbOf(ringM(r[0])), c = Math.cos(q.ang), sn = Math.sin(q.ang), n = Math.max(1, Math.floor(q.L / 12));
      for (let k = 0; k < n; k++) {
        const u = -q.L / 2 + (k + 0.5) * (q.L / n), g = COURSE_GEO[k % COURSE_GEO.length].clone();
        g.rotateY(q.ang); g.translate(q.cx + u * c, 0, -(q.cy + u * sn)); kit.push(g);
      }
    }
    if (kit.length) { const o = new THREE.Mesh(mergeGeometries(kit), kitMat); o.castShadow = true; bgroup.add(o); }
    // 路灯：灯杆 + 灯头；入夜灯头发光、地上一圈暖色光斑
    const nL = z.lamps.length / 2;
    if (nL) {
      const posts = new THREE.InstancedMesh(postGeo, trunkMat, nL);
      const heads = new THREE.InstancedMesh(headGeo, lampHeadMat, nL);
      const spots = new THREE.InstancedMesh(poolGeo, poolMat, nL);
      for (let i = 0; i < nL; i++) {
        const x = m(z.lamps[i * 2]), y = -m(z.lamps[i * 2 + 1]);
        mtx.compose(ps.set(x, 0, y), qt.identity(), sc.set(1, 1, 1));
        posts.setMatrixAt(i, mtx);
        mtx.compose(ps.set(x, 8.0, y), qt.identity(), sc.set(1, 1, 1));
        heads.setMatrixAt(i, mtx);
        mtx.compose(ps.set(x, 0.2, y), qt.identity(), sc.set(26, 1, 26));
        spots.setMatrixAt(i, mtx);
      }
      spots.renderOrder = 1;
      bgroup.add(posts, heads, spots);
    }
    // hero：每栋地点楼挪进自己的枢轴组（枢轴在楼的中心），下面垫一只纸台座（平时藏着，提起来时出现）
    for (const [name, objs] of heroMeshes) {
      const p = heroOf.get(name);
      const box = new THREE.Box3();
      for (const o of objs) box.expandByObject(o);
      const ctr = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
      const pivot = new THREE.Group();
      pivot.position.set(ctr.x, 0, ctr.z);
      bgroup.add(pivot);
      for (const o of objs) { bgroup.remove(o); o.position.x -= ctr.x; o.position.z -= ctr.z; pivot.add(o); }
      // 台座（2026-11-26 改小改暗：原来一大块亮纸盘抢了楼的戏）：一张薄的灰卡纸托，比楼的外接圆大一圈，底下一道细的示波黄
      const R = Math.hypot(size.x, size.z) * 0.5 + 4;
      const pedestal = new THREE.Group();
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 2.4, 96), new THREE.MeshStandardMaterial({ color: '#C6C2B8', roughness: 0.95, map: sharedPedTex() }));
      ped.position.y = -1.25; ped.castShadow = false; ped.receiveShadow = true;
      const edge = new THREE.Mesh(new THREE.TorusGeometry(R, 0.16, 6, 128), new THREE.MeshBasicMaterial({ color: COL.scope, toneMapped: false }));
      edge.rotation.x = Math.PI / 2; edge.position.y = -2.4;
      // 楼脚那一圈柔和的落影：影子贴图（2048 铺满半座城）照不出这么近的一圈，补一张卡片
      const ao = new THREE.Mesh(new THREE.CircleGeometry(R * 0.97, 48), new THREE.MeshBasicMaterial({ map: sharedPedAO(), transparent: true, depthWrite: false }));
      ao.rotation.x = -Math.PI / 2; ao.position.y = -0.02;
      pedestal.add(ped, edge, ao);
      if (name === '运动场看台') pedestal.add(...standField(bs.find((b) => b.n === name), ctr, R, trackMat, pitchMat));
      pedestal.visible = false;
      pivot.add(pedestal);
      const mats = new Set();
      for (const o of objs) o.traverse((q) => { if (q.isMesh) (Array.isArray(q.material) ? q.material : [q.material]).forEach((mt) => mats.add(mt)); });
      pivot.traverse((q) => q.layers.enable(1));   // 第 1 层：选择性聚焦时单独再画一遍，不虚
      heroObj.set(p.id, { pivot, pedestal, zone: z.id, base: pivot.position.clone(), size, R, lift: 0, spin: 0, mats, h: size.y });
    }
    // 主楼：进楼的机位对准东面那座门廊，不是楼心（楼长 161 米，对准楼心时 25 米宽的门廊只剩一小块）
    for (const [pid, h] of heroObj) {
      if (h.zone !== z.id) continue;
      h.pivot.updateWorldMatrix(true, true);
      const box = new THREE.Box3();
      h.pivot.traverse((o) => { if (o.userData.part === 'portico' || o.userData.part === 'portico-pier') box.expandByObject(o); });
      if (box.isEmpty()) continue;
      const c = h.pivot.worldToLocal(box.getCenter(new THREE.Vector3()));   // expandByObject 给的是世界坐标，折回枢轴坐标
      h.focus = { dx: c.x + 2.2, dz: c.z + 1.2, y: 7.2, r: 26, polar: 1.40, az: Math.PI / 2 - 0.34 };
    }
    group.add(bgroup);

    scene.add(group);
    const c = { x: m(z.c[0]), y: m(z.c[1]) };
    zoneObj.set(z.id, { group, tile, tints, bldMat, edgeMat, poolMat, bgroup, lift: 0, c,
      tall: Math.max(...bs.map((b) => (b.n === '体育馆' ? b.h * EX + 6 : b.h * EX))),
      rise: reduced ? 1 : 0 });
  });
}
// —— 钉点：一根针上叠着这个地点的声片，一张声片一片小盘（最下面是最早的）；我的盘是示波黄 ——
const MAXD = 14, PIN_STEP = 2.2;
let landing = null;                    // { pid, t0 }：刚刻好的那张从上面落到针上
function buildPins() {
  const needleMat = new THREE.MeshStandardMaterial({ color: COL.ink, metalness: 0.6, roughness: 0.35 });
  const discGeo = new THREE.CylinderGeometry(6.5, 6.5, 1.4, 40);
  const needleGeo = new THREE.CylinderGeometry(0.6, 0.6, 1, 8);
  for (const p of campus.places) {
    const group = new THREE.Group();
    const top = p.h * EX + 26;
    group.position.set(m(p.x), TILE_TOP, -m(p.y));
    const needle = new THREE.Mesh(needleGeo, needleMat);
    needle.castShadow = true;
    needle.userData.place = p.id;
    group.add(needle);
    pickables.push(needle);
    const discs = [];
    for (let i = 0; i < MAXD; i++) {
      const d = new THREE.Mesh(discGeo, new THREE.MeshStandardMaterial({ color: COL.ink, metalness: 0.2, roughness: 0.45 }));
      d.castShadow = true;
      d.userData.place = p.id;
      group.add(d);
      discs.push(d);
      pickables.push(d);
    }
    const head = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 1.8, 24), new THREE.MeshStandardMaterial({ color: COL.paper, roughness: 0.4 }));
    head.userData.place = p.id;
    group.add(head);
    pickables.push(head);
    scene.add(group);
    pinObj.set(p.id, { group, needle, discs, head, top, zone: p.z, n: 0 });
  }
  // 正在放的地点：地面上一圈圈往外走的刻纹
  const rmat = new THREE.MeshBasicMaterial({ color: COL.scope, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  for (let i = 0; i < 4; i++) {
    const r = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 96), rmat.clone());
    r.rotation.x = -Math.PI / 2;
    r.visible = false;
    r.renderOrder = 2;
    r.layers.enable(1);
    scene.add(r);
    ripples.push(r);
  }
}
// —— 唱臂：右后方一根枢轴唱臂（直管 + 偏角唱头），针尖落在正在放的那一带上 ——
// 几何按真唱臂做：枢轴固定，唱臂是刚体，只绕枢轴转；在中间半径上让唱头与刻纹相切，换半径时解一次两圆相交求转角。
// 抬针 / 落针 = 绕枢轴的水平轴抬起几度（armLift 米 ≈ 针尖抬高）。
const ARM = { P: new THREE.Vector3(RP + 230, 0, -(RP * 0.62)), h: 64, head: 170, tube: 0, off: 0, L: 0, tipLocal: new THREE.Vector3(), r: (RIN + ROUT) / 2, psi: 0, pivot: null, yaw: null, pitch: null };
function armSolve(r) {
  // 针尖 T：|T| = r，|T − P| = L。取靠北（z 更小）的那个交点
  const P = ARM.P, d = Math.hypot(P.x, P.z), L = ARM.L;
  const a = (r * r - L * L + d * d) / (2 * d), h = Math.sqrt(Math.max(0, r * r - a * a));
  const ux = P.x / d, uz = P.z / d;
  const c1 = { x: ux * a - uz * h, z: uz * a + ux * h }, c2 = { x: ux * a + uz * h, z: uz * a - ux * h };
  return c1.z < c2.z ? c1 : c2;
}
function buildCarriage() {
  const chrome = new THREE.MeshPhysicalMaterial({ color: '#E6E9EC', metalness: 1, roughness: 0.12, anisotropy: 0.6, clearcoat: 0.4 });
  const satin = new THREE.MeshStandardMaterial({ color: '#B9BEC4', metalness: 1, roughness: 0.32 });
  const black = new THREE.MeshPhysicalMaterial({ color: '#0D0E11', metalness: 0.3, roughness: 0.38, clearcoat: 0.8, clearcoatRoughness: 0.2 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#1A1B1E', roughness: 0.9 });
  const scope = new THREE.MeshStandardMaterial({ color: COL.scope, emissive: COL.scope, emissiveIntensity: 0.25, roughness: 0.4 });
  const add = (parent, geo, mat, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o; };
  // 在中间半径上定唱臂的形：唱头沿刻纹切线，针尖朝外端
  const rm = ARM.r, P = ARM.P;
  const Tm = (() => { const ang = 0.05; return new THREE.Vector3(Math.sin(ang) * rm, 0, -Math.cos(ang) * rm); })();
  const tan = new THREE.Vector3(-Tm.z, 0, Tm.x).normalize();          // 切线（逆时针方向）
  if (tan.dot(P.clone().sub(Tm)) < 0) tan.negate();                  // 朝枢轴那一侧
  const Hm = Tm.clone().addScaledVector(tan, ARM.head);               // 唱头后端 = 臂管前端
  const yaw0 = Math.atan2(-(Hm.z - P.z), Hm.x - P.x);                 // 臂管方向（绕 y）
  ARM.tube = Math.hypot(Hm.x - P.x, Hm.z - P.z);
  // 枢轴局部坐标：臂管沿 +x；针尖在局部里的位置
  const toLocal = (v) => { const dx = v.x - P.x, dz = v.z - P.z, c = Math.cos(yaw0), s = Math.sin(yaw0); return new THREE.Vector3(dx * c - dz * s, 0, dx * s + dz * c); };
  ARM.tipLocal = toLocal(Tm);
  ARM.L = Math.hypot(ARM.tipLocal.x, ARM.tipLocal.z);
  const Hl = toLocal(Hm);

  // 底座：抛光圆台 + 黑色轴承座
  const base = new THREE.Group();
  base.position.set(P.x, PLINTH.top, P.z);
  scene.add(base);
  add(base, new THREE.CylinderGeometry(150, 158, 16, 96), satin, 0, 8);
  add(base, new THREE.CylinderGeometry(118, 118, 4, 96), chrome, 0, 18);
  add(base, new THREE.CylinderGeometry(52, 60, ARM.h - 26 - PLINTH.top, 64), black, 0, (ARM.h - 26 - PLINTH.top) / 2 + 18);
  // 搁臂架 + 升降杆
  // 搁臂架在盘外：唱臂往外摆 0.34 弧度，针尖出了盘沿（盘沿加宽成钟面以后，原来 +0.62 那一侧的架子落在盘沿上，摆过去针尖会扫到盘心）
  const restAng = yaw0 - 0.34, rest = new THREE.Vector3(Math.cos(restAng) * 330, 0, -Math.sin(restAng) * 330);
  add(base, new THREE.CylinderGeometry(9, 12, ARM.h - PLINTH.top + 6, 24), satin, rest.x, (ARM.h - PLINTH.top + 6) / 2, rest.z);
  add(base, new THREE.BoxGeometry(46, 8, 24), rubber, rest.x, ARM.h - PLINTH.top + 6, rest.z).rotation.y = restAng;
  const lever = add(base, new THREE.BoxGeometry(80, 6, 14), chrome, -70, 30, 120);
  lever.rotation.y = 0.4;
  add(base, new THREE.SphereGeometry(10, 16, 12), black, -104, 30, 134);

  // 唱臂：绕 y（ARM.yaw）转、绕局部 z（ARM.pitch）抬
  const yawG = new THREE.Group(), pitchG = new THREE.Group();
  yawG.position.set(P.x, ARM.h, P.z);
  yawG.rotation.y = yaw0;
  yawG.add(pitchG);
  scene.add(yawG);
  ARM.yaw = yawG; ARM.pitch = pitchG; ARM.yaw0 = yaw0; ARM.rest = restAng;
  // 万向环
  const gimbal = add(pitchG, new THREE.TorusGeometry(46, 7, 16, 64), chrome);
  gimbal.rotation.x = Math.PI / 2;
  add(pitchG, new THREE.CylinderGeometry(30, 30, 52, 48), black).rotation.z = Math.PI / 2;
  // 臂管：从枢轴往前，一路略降到唱头高度
  const headY = 30, tube = ARM.tube;
  const tubeGeo = new THREE.CylinderGeometry(11, 13, tube, 48, 1, false);
  tubeGeo.rotateZ(-Math.PI / 2);
  tubeGeo.translate(tube / 2, 0, 0);
  const tubeM = add(pitchG, tubeGeo, chrome);
  tubeM.rotation.z = -Math.atan2(ARM.h - headY - 40, tube);
  // 后端：短管 + 配重（滚花的两道环）
  const stub = new THREE.CylinderGeometry(10, 10, 210, 32);
  stub.rotateZ(Math.PI / 2);
  add(pitchG, stub, chrome, -105, 0, 0);
  add(pitchG, new THREE.CylinderGeometry(52, 52, 120, 64).rotateZ(Math.PI / 2), black, -190, 0, 0);
  for (const x of [-142, -238]) add(pitchG, new THREE.CylinderGeometry(54, 54, 8, 64).rotateZ(Math.PI / 2), chrome, x, 0, 0);
  // 唱头：一块黑壳，沿刻纹切线；前端是唱头盒（盒侧一道示波黄）与指钩
  const shellG = new THREE.Group();
  const endY = -(Math.tan(Math.atan2(ARM.h - headY - 40, tube)) * tube);
  shellG.position.set(Hl.x, endY, Hl.z);
  const tipL = ARM.tipLocal.clone();
  const dir = new THREE.Vector3(tipL.x - Hl.x, 0, tipL.z - Hl.z);
  shellG.rotation.y = Math.atan2(-dir.z, dir.x);
  pitchG.add(shellG);
  const hl = dir.length();
  add(shellG, new THREE.BoxGeometry(hl + 20, 7, 62), black, hl / 2, -4, 0);
  add(shellG, new THREE.CylinderGeometry(15, 15, 40, 32).rotateZ(Math.PI / 2), chrome, 0, 0, 0);
  const cart = add(shellG, new THREE.BoxGeometry(70, 34, 44), black, hl - 20, -25, 0);
  add(shellG, new THREE.BoxGeometry(70.5, 4, 44.5), scope, hl - 20, -20, 0);
  const finger = add(shellG, new THREE.CylinderGeometry(3.2, 3.2, 90, 12), chrome, hl + 30, 4, 34);
  finger.rotation.set(0, 0, Math.PI / 2 - 0.35);
  // 针杆与针尖：针尖正好在局部 tipLocal，高度从唱头盒底落到盘面
  const tipY = -ARM.h;                                  // 枢轴高 ARM.h，盘面 y = 0
  const cant = new THREE.CylinderGeometry(1.2, 2.2, 28, 10);
  const cantM = add(shellG, cant, satin, hl - 4, (-42 + (tipY - endY)) / 2 + 0, 0);
  cantM.scale.y = Math.max(0.2, (-42 - (tipY - endY)) / 28);
  needleTip = add(shellG, new THREE.ConeGeometry(3.4, 8, 16), new THREE.MeshStandardMaterial({ color: COL.lathe, roughness: 0.4 }), hl, tipY - endY + 4, 0);
  needleTip.rotation.x = Math.PI;
  arm = pitchG;
  carriage = yawG;
  // 针尖落在刻纹上的那一点：放的时候亮，跟着声音的响度
  contact = new THREE.Mesh(new THREE.CircleGeometry(7, 32),
    new THREE.MeshBasicMaterial({ color: COL.scope, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.6;
  contact.renderOrder = 3;
  scene.add(contact);
  armTo(ARM.r);
}
/** 把唱臂转到针尖落在半径 r 上；返回针尖的世界坐标与方位角 psi（从正北顺时针）。 */
function armTo(r) {
  ARM.r = r;
  const T = armSolve(r), P = ARM.P;
  const want = Math.atan2(-(T.z - P.z), T.x - P.x), have = Math.atan2(-ARM.tipLocal.z, ARM.tipLocal.x);
  ARM.yaw.rotation.y = want - have;
  ARM.psi = Math.atan2(T.x, -T.z);
  contact.position.x = T.x;
  contact.position.z = T.z;
  return T;
}

/** 搭起整台唱机。返回舞台要用的全部句柄。tier = 画质档（见 TIERS）。
 *  分几步搭，每步之间让出主线程（pause），屏风上的盘和按钮在搭的时候照常动。 */
export async function build(canvas, campusData, { tier: tn = 'mid', pause = async () => {} } = {}) {
  canvasEl = canvas;
  campus = campusData;
  tierNow = TIERS[tn] ? tn : 'mid';
  const t = TIERS[tierNow];
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(dprOf(t));
  renderer.shadowMap.enabled = true;
  renderer.clippingPlanes = [CLIP];
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  await pause();
  pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = studioEnv(pmrem);
  await pause();
  hemi = new THREE.HemisphereLight(0xf2f4f3, 0x24304a, 0.55);
  scene.add(hemi);
  sun = new THREE.DirectionalLight(0xfffcf4, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(t.shadow, t.shadow);
  Object.assign(sun.shadow.camera, { left: -1450, right: 1450, top: 1450, bottom: -1450, near: 100, far: 4200 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 1.2;
  scene.add(sun, sun.target);
  sun.layers.enable(1); hemi.layers.enable(1);   // 第 1 层（地点楼）也要被同一套光照着
  buildBackdrop();
  buildPlatter();
  await pause();
  buildCampus();
  loadCampusTex(import.meta.env.BASE_URL, renderer.capabilities.getMaxAnisotropy());   // 不等它：到了自动换上去
  await pause();
  // 露天展机、校门（模型文件很小，在屏风后面加载；加载失败就不摆，不影响别的）
  const inRing = (x, y, v) => { let c = false; for (let i = 0, j = v.length - 2; i < v.length; j = i, i += 2) { const xi = v[i] / 10, yi = v[i + 1] / 10, xj = v[j] / 10, yj = v[j + 1] / 10; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
  const zoneOf = (x, y) => { const z = campus.zones.find((q) => q.tiles.some((t) => inRing(x, y, t.r[0]))); return z ? { id: z.id, ...zoneObj.get(z.id) } : null; };
  // 展机的水泥坪上不该有树：把坪里的树藏起来（四季换冠色时也一直藏着）
  const clearTrees = (x, z, r) => { const zero = new THREE.Matrix4().makeScale(0, 0, 0); for (const f of forest) { let hit = false; f.xz.forEach(([tx, tz], i) => { if ((tx - x) ** 2 + (tz - z) ** 2 < r * r) { f.mtx[i] = zero; f.crowns.setMatrixAt(i, zero); f.trunks.setMatrixAt(i, zero); hit = true; } }); if (hit) { f.crowns.instanceMatrix.needsUpdate = true; f.trunks.instanceMatrix.needsUpdate = true; } } };
  await buildLandmarks({ base: import.meta.env.BASE_URL, zoneOf, plate, pickables, clearTrees, place: campus.places.find((p) => p.name === '航空航天博物馆')?.id }).catch(() => {});
  await pause();
  buildPins();
  buildCarriage();
  buildComposer(t);
  return {
    THREE, scene, camera, renderer, composer, renderPass, gtao, bloom, tiltH, tiltV, sun, hemi, pmrem, labelMat, labelTop, platterMat, grooveTex, waveTex, inscTex, inscCanvas,
    zoneObj, pinObj, heroObj, pickables, ripples, nightMats, forest, seasonal, snowU, U, rim, lip, dial, hand, lampPool, arm, contact, needleTip, ARM, STUDIO, PLINTH,
    armTo, setPlate, plateFade: (k) => { hourPlate.material.opacity = k; }, get hourPlate() { return hourPlate; }, studioEnv, paintBackdrop, paintSky, get powerLed() { return powerLed; }, get shadowDisc() { return shadowDisc; }, campus,
  };
}
