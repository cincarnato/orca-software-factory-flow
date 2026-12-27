<script setup lang="ts">
import { statusIcon, statusName } from './display.ts';
import type { Status } from '../shared/contracts.ts';
defineProps<{ status: Status }>();
</script>
<template>
  <span class="status-badge" :data-status="status"><component :is="statusIcon[status]" :size="13" aria-hidden="true" />{{ statusName[status] }}</span>
</template>
