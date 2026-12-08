<script setup>
// 顶栏右上的章：没盖时是一个虚线小印位「盖章」，盖了是朱文「北航」小印和打了码的学号。点它都去「我的 · 刻声卡」（seal.js 的 ask），没盖就把盖章处打开。
// 登记没开（线上没配寄信）时不出现：没什么可盖的，卡照样能用。
import { onMounted } from 'vue';
import SealMark from './SealMark.vue';
import { S, WHY, probe, ask } from '../lib/seal.js';
onMounted(probe);
</script>

<template>
  <button v-if="S.account || S.open" type="button" class="seal-chip" :class="{ on: !!S.account }" :title="S.account ? `已用学号 ${S.account.sid} 盖章` : WHY" :aria-label="S.account ? `已用学号 ${S.account.sid} 盖章，去刻声卡` : `用学号给刻声卡盖章。${WHY}`" @click="ask()">
    <SealMark v-if="S.account" :size="24" />
    <i v-else class="slotlet" aria-hidden="true"></i>
    <span>{{ S.account ? S.account.sid : '学号盖章' }}</span>
  </button>
</template>
