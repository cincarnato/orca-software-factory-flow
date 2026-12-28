<script setup lang="ts">
import { computed } from 'vue';
import MarkdownIt from 'markdown-it';
import hljs from 'highlight.js/lib/common';
import { external } from './transport.ts';
const props = defineProps<{ source: string }>();
const md = new MarkdownIt({ html: false, linkify: false, highlight(code, language) {
  return language && hljs.getLanguage(language) ? hljs.highlight(code, { language, ignoreIllegals: true }).value : '';
} });
md.disable(['image']);
md.validateLink = input => {
  try { const url = new URL(input); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password; }
  catch { return false; }
};
const html = computed(() => md.render(props.source));
function open(event: MouseEvent) {
  const anchor = (event.target as HTMLElement).closest('a');
  if (anchor) { event.preventDefault(); void external(anchor.href); }
}
</script>
<template><div class="markdown" v-html="html" @click="open"></div></template>
