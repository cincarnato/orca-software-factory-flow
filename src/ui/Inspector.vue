<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { ChevronDown, Clipboard, Expand, Minimize, Search, SlidersHorizontal, X } from 'lucide-vue-next';
import type { Intervention, Message, WorkerView } from '../shared/model.ts';
import { technicalState } from '../shared/correlate.ts';
import { confidenceLabel, date, duration, interventionTabs, labels } from './display.ts';
import type { InterventionTab } from './display.ts';
import StatusBadge from './StatusBadge.vue';
import Markdown from './Markdown.vue';

const props = defineProps<{
  intervention?: Intervention; message?: Message; worker?: WorkerView; desired?: InterventionTab;
  from?: string; to?: string; visible: boolean; visibleTabs: InterventionTab[];
}>();
const emit = defineEmits<{ close: []; worker: [WorkerView]; toggleTab: [InterventionTab] }>();
const dialog = ref<HTMLDialogElement>();
const tabsButton = ref<HTMLButtonElement>();
const showTabOptions = ref(false);
const tab = ref('Entrada'), raw = ref(false), expanded = ref(false), query = ref(''), match = ref(0), feedback = ref('');
const current = computed(() => props.message ?? (tab.value === 'Salida' ? props.intervention?.output : props.intervention?.input));
const text = computed(() => props.worker ? tab.value === 'Entrada' ? props.worker.input : props.worker.output : current.value?.body);
const assigned = computed(() => props.intervention?.messages ?? []);
const selected = ref<string>();
const conversationMessage = computed(() => assigned.value.find(m => m.id === selected.value));
const reading = computed(() => tab.value === 'Conversación' ? conversationMessage.value?.body : text.value);
const related = computed(() => props.intervention?.workers ?? []);
const tabs = computed<string[]>(() => props.worker ? ['Entrada', 'Salida', 'Metadatos'] : props.message ? ['Mensaje', 'Metadatos'] : props.visibleTabs);
const title = computed(() => props.worker?.title || props.intervention?.agent || props.message?.subject || 'Detalle');
const matches = computed(() => {
  const value = reading.value ?? '';
  if (!query.value.trim()) return [{ text: value, index: -1 }];
  const pattern = new RegExp(query.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu');
  const parts: { text: string; index: number }[] = [];
  let start = 0, index = 0;
  for (const item of value.matchAll(pattern)) {
    parts.push({ text: value.slice(start, item.index), index: -1 }, { text: item[0], index: index++ });
    start = item.index + item[0].length;
  }
  parts.push({ text: value.slice(start), index: -1 });
  return parts;
});
const count = computed(() => matches.value.filter(p => p.index >= 0).length);
const metadata = computed(() => {
  const m = props.message ?? props.intervention?.output ?? props.intervention?.input;
  const i = props.intervention, w = props.worker;
  return [
    ['Message ID', m?.id ?? w?.message], ['Run ID', m?.run ?? w?.run], ['Task ID', m?.task ?? w?.task],
    ['Dispatch ID', m?.dispatch ?? w?.id], ['Sesión', i?.session ?? w?.terminal], ['Emisor', m?.from], ['Destinatario', m?.to],
    ['Tipo', m?.type], ['Secuencia', m?.sequence], ['Creado', m?.at ? date(m.at) : undefined],
    ['Entregado', m?.delivered ? date(m.delivered) : undefined], ['Modelo', w?.model ?? i?.model ?? m?.model],
    ['Esfuerzo', w?.effort ?? i?.effort ?? m?.effort], ['Resultado', w?.outcome ?? (i?.functional ? labels[i.functional] : undefined)],
    ['Estado técnico', w?.state ?? (i?.technical ? labels[i.technical] : undefined)],
    ['Inicio del worker', w?.started ? date(w.started) : undefined], ['Fin del worker', w?.ended ? date(w.ended) : undefined],
    ['Duración del worker', w?.started && w.ended ? duration(w.started, w.ended) : undefined],
    ['Dispatch anterior', w?.retry], ['Dispatch padre', w?.parent],
    ['Correlación', i?.confidence ? confidenceLabel[i.confidence] : w?.confidence ? confidenceLabel[w.confidence] : undefined],
    ['Referencia de respuesta', m?.request ?? m?.thread],
  ];
});
watch([
  () => props.visible,
  () => props.intervention?.id,
  () => props.worker?.id,
  () => props.message?.id,
  () => props.desired,
], async () => {
  tab.value = props.desired && tabs.value.includes(props.desired) ? props.desired : tabs.value[0];
  selected.value = assigned.value[0]?.id;
  showTabOptions.value = false;
  raw.value = false; query.value = ''; feedback.value = '';
  await nextTick();
  if (props.visible && !dialog.value?.open) dialog.value?.showModal();
  if (!props.visible && dialog.value?.open) dialog.value.close();
}, { immediate: true });
watch(tabs, available => { if (!available.includes(tab.value)) tab.value = available[0]; });
watch(query, () => { match.value = 0; });
watch(tab, () => { query.value = ''; feedback.value = ''; });
function cancel() {
  if (showTabOptions.value) {
    showTabOptions.value = false;
    tabsButton.value?.focus();
  } else emit('close');
}
async function nextMatch() {
  if (!count.value) return;
  match.value = (match.value + 1) % count.value;
  await nextTick();
  dialog.value?.querySelector('mark.is-current')?.scrollIntoView({ block: 'center' });
}
async function copy() {
  if (reading.value === undefined) return;
  try { await navigator.clipboard.writeText(reading.value); feedback.value = 'Contenido copiado'; }
  catch { feedback.value = 'Portapapeles no disponible en este cliente'; }
}
</script>
<template>
  <dialog ref="dialog" class="reader" :class="{ 'reader-expanded': expanded }" aria-labelledby="reader-title"
    @cancel.prevent="cancel" @click="showTabOptions = false">
    <div class="reader-head">
      <div><h2 id="reader-title">{{ title }}</h2><p v-if="from || to">{{ from }} → {{ to }}</p><p v-if="intervention">Intervención {{ intervention.number }} · {{ confidenceLabel[intervention.confidence] }}</p></div>
      <div class="drawer-actions">
        <button v-if="intervention" ref="tabsButton" class="icon-button" aria-label="Configurar pestañas"
          aria-controls="reader-tab-options" :aria-expanded="showTabOptions" title="Configurar pestañas" @click.stop="showTabOptions = !showTabOptions">
          <SlidersHorizontal :size="16" />
        </button>
        <div v-show="showTabOptions" id="reader-tab-options" class="reader-tab-options" role="group" aria-label="Pestañas visibles" @click.stop>
          <label v-for="item in interventionTabs" :key="item">
            <input type="checkbox" :checked="visibleTabs.includes(item)" :disabled="visibleTabs.length === 1 && visibleTabs[0] === item"
              @change="emit('toggleTab', item)">
            {{ item }}
          </label>
        </div>
        <button class="icon-button" :aria-label="expanded ? 'Restaurar panel' : 'Expandir panel'" @click="expanded = !expanded"><component :is="expanded ? Minimize : Expand" :size="16" /></button>
        <button class="icon-button" aria-label="Cerrar detalle" @click="emit('close')"><X :size="18" /></button>
      </div>
    </div>
    <nav class="drawer-tabs" aria-label="Detalle">
      <button v-for="item in tabs" :key="item" :aria-pressed="item === tab" @click="tab = item">{{ item }}</button>
    </nav>
    <div class="reader-body">
      <template v-if="tab === 'Metadatos'">
        <dl class="execution-data"><div v-for="[key, value] in metadata" :key="key"><dt>{{ key }}</dt><dd>{{ value ?? 'No disponible' }}</dd></div></dl>
        <section v-if="worker?.files?.length || worker?.report"><h3>Artefactos informados</h3><ul><li v-for="file in worker.files" :key="file"><code>{{ file }}</code></li><li v-if="worker.report"><code>{{ worker.report }}</code></li></ul></section>
        <p v-if="message?.invalidPayload" class="notice">El payload no pudo interpretarse como JSON.</p>
        <details v-if="message?.payload"><summary>Payload original</summary><pre class="raw-message">{{ message.payload }}</pre></details>
      </template>
      <template v-else-if="tab === 'Workers'">
        <p v-if="!related.length" class="muted">No se encontraron tareas delegadas de Orca vinculadas a esta intervención.</p>
        <button v-for="item in related" :key="item.id" class="worker-row" @click="emit('worker', item)"><span><strong>{{ item.title ?? item.id }}</strong><small>{{ item.model ?? item.provider ?? 'Modelo no disponible' }} · {{ item.confidence ? confidenceLabel[item.confidence] : 'Sin asociación' }}</small></span><StatusBadge :status="technicalState(item.state) ?? 'unknown'" /></button>
      </template>
      <template v-else>
        <label v-if="tab === 'Conversación' && assigned.length" class="conversation-picker">Mensaje original <select v-model="selected">
          <option v-for="item in assigned" :key="item.id" :value="item.id">{{ item.sequence ?? '—' }} · {{ item.subject || item.type }}</option>
        </select></label>
        <div v-if="reading !== undefined" class="reader-toolbar">
          <label class="search"><Search :size="14" /><input v-model="query" type="search" maxlength="250" aria-label="Buscar dentro del mensaje" placeholder="Buscar en el mensaje"></label>
          <button v-if="query" class="button" :disabled="!count" @click="nextMatch" aria-label="Siguiente coincidencia">{{ count ? match + 1 : 0 }}/{{ count }} <ChevronDown :size="14" /></button>
          <button class="button" @click="raw = !raw">{{ raw ? 'Markdown' : 'Texto original' }}</button>
          <button class="icon-button" aria-label="Copiar contenido" @click="copy"><Clipboard :size="15" /></button>
        </div>
        <p v-if="feedback" class="notice" role="status">{{ feedback }}</p>
        <pre v-if="reading !== undefined && (query || raw)" class="raw-message"><template v-for="(part, index) in matches" :key="index"><mark v-if="part.index >= 0" :class="{ 'is-current': part.index === match }">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></pre>
        <Markdown v-else-if="reading !== undefined" :source="reading" />
        <p v-else class="empty-list">{{ tab === 'Salida' && ['running', 'delegated', 'waiting', 'human'].includes(intervention?.state ?? '') ? 'Salida pendiente.' : 'Contenido no recuperado de Orca.' }}</p>
      </template>
    </div>
  </dialog>
</template>
