<script setup lang="ts">
import { computed } from 'vue';
import MarkdownIt from 'markdown-it';
const props = defineProps<{ source: string }>();
const md = new MarkdownIt({ html: false, linkify: false });
md.disable(['image', 'link', 'autolink']);
const html = computed(() => md.render(props.source));
</script>
<template><div class="markdown" v-html="html"></div></template>
