<script setup>
// 拍立得的相纸：快门按下就从画面上方退出来（snap.js）。显影时相纸上是正在叠的那张；叠好了下面写上这一刻，可以存下来或收起
import { ref, watch, onMounted, onBeforeUnmount } from 'vue';
import { SNAP, save, close } from '../lib/snap.js';
import { ui } from '../lib/ui.js';

const film = ref(null);
watch(() => [SNAP.preview, film.value], () => { if (film.value && SNAP.preview && SNAP.preview.parentNode !== film.value) film.value.prepend(SNAP.preview); }, { flush: 'post' });
const esc = (e) => { if (e.key === 'Escape') close(); };
onMounted(() => window.addEventListener('keydown', esc));
onBeforeUnmount(() => window.removeEventListener('keydown', esc));
</script>

<template>
  <Transition name="eject">
    <figure v-if="SNAP.phase !== 'idle'" class="polaroid" :class="[SNAP.phase, { narrow: ui.narrow }]" role="dialog" aria-label="照片" :aria-busy="SNAP.phase === 'develop'">
      <div ref="film" class="film"><div class="chem" aria-hidden="true"></div></div>
      <figcaption>
        <p class="line">{{ SNAP.line }}</p>
        <p class="sub">{{ SNAP.sub }}</p>
        <div v-if="SNAP.phase === 'done'" class="row">
          <button type="button" class="btn small" @click="save">存下来</button>
          <button type="button" class="btn small ghost" @click="close">收起</button>
          <span v-if="SNAP.meta" class="fine meta">{{ SNAP.meta.n }} 帧叠成 · {{ (SNAP.meta.ms / 1000).toFixed(1) }} 秒</span>
        </div>
      </figcaption>
    </figure>
  </Transition>
</template>

<style scoped>
.polaroid {
  position: fixed; z-index: 40; top: 50%; left: calc(50% - 186px); width: min(340px, 72vw); margin: 0;
  padding: 16px 16px 14px; background: #F3F0E8; color: #262B35;
  box-shadow: 0 18px 40px rgba(0, 0, 0, 0.32), 0 2px 6px rgba(0, 0, 0, 0.18);
  transform: translate(-50%, -50%) rotate(-1.6deg);
}
.polaroid.narrow { top: 26%; left: 50%; width: min(300px, 76vw); }
.film { position: relative; aspect-ratio: 1; background: #1B1E24; overflow: hidden; }
.film :deep(canvas) { display: block; width: 100%; height: 100%; }
/* 相纸的药膜：刚退出来是一层灰绿，慢慢褪掉（装饰；画面变清楚是 photo.js 真的在叠） */
.chem { position: absolute; inset: 0; background: #8E9488; mix-blend-mode: screen; opacity: 0; pointer-events: none; }
.develop .chem { animation: chem 3.6s ease-in forwards; }
@keyframes chem { from { opacity: 0.92; } to { opacity: 0; } }
figcaption { padding: 12px 2px 0; min-height: 64px; }
.line { margin: 0; font: 400 16px/1.5 var(--f-show); }
.sub { margin: 2px 0 0; font-size: 12px; line-height: 1.5; color: rgba(38, 43, 53, 0.62); }
.row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-top: 10px; }
.meta { color: rgba(38, 43, 53, 0.5); }
.eject-enter-active { transition: transform 0.7s cubic-bezier(0.2, 0.9, 0.25, 1), opacity 0.25s; }
.eject-leave-active { transition: transform 0.35s ease-in, opacity 0.35s; }
.eject-enter-from { opacity: 0; transform: translate(-50%, -120%) rotate(-1.6deg); }
.eject-leave-to { opacity: 0; transform: translate(-50%, -40%) rotate(2deg) scale(0.96); }
@media (prefers-reduced-motion: reduce) { .eject-enter-active, .eject-leave-active { transition: opacity 0.2s; } .develop .chem { animation-duration: 0.01s; } }
</style>
