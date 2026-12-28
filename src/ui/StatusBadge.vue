<script setup lang="ts">
import { icons, labels } from './display.ts';
import type { Status } from '../shared/model.ts';
defineProps<{ status: Status }>();
</script>
<template>
  <span class="status-badge" :data-status="status"><component :is="icons[status]" :size="13" aria-hidden="true" />{{ labels[status] }}</span>
</template>
