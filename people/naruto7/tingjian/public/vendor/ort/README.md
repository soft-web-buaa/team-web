onnxruntime-web 1.22.0（MIT，Microsoft）的 wasm 版，只给人声检测（src/lib/vad.js）用。
从 jsdelivr 的 npm 包 dist/ 原样拷来；两个 .mjs 改名成 .js（静态托管不一定给 .mjs 发 JavaScript 类型），路径在 vad.js 里用 wasmPaths 指定。
../../models/silero_vad_v6.onnx：Silero VAD v6（MIT），取自 faster-whisper 1.2.1 自带的那份。
