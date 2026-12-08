// 听有没有人在说话（人声保护，见 voiceguard.js）：Silero VAD v6，onnxruntime-web 的 wasm 版在这台设备上跑，声音不出设备。
// 按下刻钮、传一段时才载入（运行库压缩后约 2.9 MB，模型 1.2 MB；之后浏览器缓存）。
let ready = null;
const at = (p) => new URL(p, document.baseURI).href;
function load() {
  if (!ready) ready = (async () => {
    const ort = await import(/* @vite-ignore */ at('vendor/ort/ort.wasm.min.js'));
    ort.env.wasm.numThreads = 1;                    // 没开跨源隔离，不用多线程
    ort.env.wasm.wasmPaths = { mjs: at('vendor/ort/ort-wasm-simd-threaded.js'), wasm: at('vendor/ort/ort-wasm-simd-threaded.wasm') };
    // 静态托管不压缩：先取 gzip 过的那份（2.9 MB，原样 11 MB），在浏览器里解开；解不了再让 ort 自己取原样那份
    // 托管要是自己加了 Content-Encoding，浏览器已经解开了：按文件头认，1F 8B 是 gzip，00 61 73 6D 是 wasm
    if (typeof DecompressionStream !== 'undefined') {
      try {
        const r = await fetch(at('vendor/ort/ort-wasm-simd-threaded.wasm.gz'));
        const b = r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
        if (b && b[0] === 0x1f && b[1] === 0x8b) ort.env.wasm.wasmBinary = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
        else if (b && b[0] === 0 && b[1] === 0x61 && b[2] === 0x73 && b[3] === 0x6d) ort.env.wasm.wasmBinary = b.buffer;
      } catch { /* 用原样那份 */ }
    }
    const s = await ort.InferenceSession.create(at('models/silero_vad_v6.onnx'), { executionProviders: ['wasm'] });
    return { ort, s };
  })().catch((e) => { ready = null; throw e; });
  return ready;
}
export const warm = () => load().then(() => true, () => false);
export const FRAME_SEC = 512 / 16000;

function to16k(pcm, fs) {
  if (fs === 16000) return pcm;
  const k = fs / 16000, n = Math.floor(pcm.length / k), y = new Float32Array(n), r = Math.max(0, Math.floor(k / 2));
  for (let i = 0; i < n; i++) {
    const c = Math.round(i * k);
    let s = 0, m = 0;
    for (let j = Math.max(0, c - r); j <= Math.min(pcm.length - 1, c + r); j++) { s += pcm[j]; m++; }
    y[i] = s / (m || 1);
  }
  return y;
}

/** 每 32 毫秒一个「有人在说话」的概率。和 faster-whisper 的用法一样：每帧 512 个样本，前面接上一帧末尾 64 个。 */
export async function speechProbs(pcm, fs) {
  const { ort, s } = await load();
  const x = to16k(pcm, fs), F = Math.ceil(x.length / 512);
  if (!F) return [];
  const xp = new Float32Array(F * 512); xp.set(x);
  const inp = new Float32Array(F * 576);
  for (let f = 0; f < F; f++) {
    if (f > 0) inp.set(xp.subarray(f * 512 - 64, f * 512), f * 576);
    inp.set(xp.subarray(f * 512, f * 512 + 512), f * 576 + 64);
  }
  const z = () => new ort.Tensor('float32', new Float32Array(128), [1, 1, 128]);
  const out = await s.run({ input: new ort.Tensor('float32', inp, [F, 576]), h: z(), c: z() });
  return Array.from(out.speech_probs.data);
}
