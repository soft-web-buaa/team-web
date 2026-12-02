<script setup>
// 首页以外的快门（12-02 组长：点进楼细看、别的页也能随时拍）：和唱机上那颗一样不写字，缎面铝 + 示波黄点。
// 桌面挂在纸的左上角外沿，手机站在播放条上面靠右。悬停浮出取景框；点了走同一个拍立得（snap.js）。
// 首页不挂（唱机上有那颗），唱片架、样张不挂（整页盖住舞台）；年轮的星空铺满左边、抽屉全开、没有三维时也藏起来（样式末尾）
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import * as stage from '../stage/stage.js';
import { SNAP, shoot } from '../lib/snap.js';
import { ui } from '../lib/ui.js';

const route = useRoute();
const on = computed(() => !ui.screen && route.name && !['home', 'shelf', 'lab'].includes(route.name));
const finder = (v) => stage.showFinder(v);
</script>

<template>
  <button v-if="on" type="button" class="shutter-chip" aria-label="拍一张" :disabled="SNAP.phase === 'develop'"
    @mouseenter="finder(true)" @mouseleave="finder(false)" @focus="finder(true)" @blur="finder(false)" @click="shoot()"><i></i></button>
</template>

<style>
.shutter-chip {
  position: fixed; z-index: 12; top: calc(var(--top) + 8px); right: calc(16px + var(--paper-w) + 14px);
  width: 44px; height: 44px; padding: 0; border: 0; border-radius: 50%; cursor: pointer; overflow: hidden;
  background:
    radial-gradient(circle, var(--scope) 0 4.5px, var(--scope-ink) 5px 5.6px, transparent 6.2px),
    repeating-radial-gradient(circle, transparent 0 1.2px, rgb(0 0 0 / .045) 1.2px 2.2px),
    conic-gradient(from 210deg, #C3C9D1, #F3F5F7, #B4BBC4, #E8EBEE, #C3C9D1);
  box-shadow: 0 0 0 3px #1B1E24, 0 0 0 4px rgb(255 255 255 / .16), 0 8px 20px -8px rgb(0 0 0 / .55);
  transition: transform .16s var(--ease), opacity .2s;
}
.shutter-chip:hover { transform: scale(1.06); }
.shutter-chip:active { transform: scale(.93); }
.shutter-chip:disabled { opacity: .55; cursor: default; transform: none; }
/* 挂上来那一下扫一道光，和唱机上那颗的扫光一个意思 */
.shutter-chip i { position: absolute; inset: 0; background: linear-gradient(115deg, transparent 35%, rgb(255 255 255 / .75) 50%, transparent 65%); transform: translateX(-120%); animation: chip-glint 1.1s .7s var(--ease) both; pointer-events: none; }
@keyframes chip-glint { to { transform: translateX(120%); } }
@media (prefers-reduced-motion: reduce) { .shutter-chip i { animation: none; } }
@media (max-width: 760px) {
  .shutter-chip { top: calc(var(--top) + 10px); right: 14px; }
  body.m2 .shutter-chip { top: auto; bottom: calc(var(--sheet-h) + 78px); transition: bottom .32s var(--ease), transform .16s var(--ease), opacity .2s; }
  body.m2.sheet-full .shutter-chip { display: none; }
}
body:has(.gx.fixed) .shutter-chip, body:has(.nogl) .shutter-chip { display: none; }
</style>
