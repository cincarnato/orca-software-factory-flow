<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { ArrowUpRight, Clipboard, Download, Expand, GripVertical, X } from 'lucide-vue-next';
import type { Attempt, Human, RunDetail } from '../shared/projection.ts';
import { elapsed } from '../shared/projection.ts';
import { api, frame, getLive, saveAs } from './transport.ts';
import { agentIcon, date, duration, unavailable } from './display.ts';
import Markdown from './Markdown.vue';
import StatusBadge from './StatusBadge.vue';

type Profile = { path: string; revision: string; pinned: boolean; skills?: string[]; content: string };
const props = defineProps<{ run: RunDetail; stageId: string; now: number; tabRequest?: string; attemptRequest?: string }>();
const emit = defineEmits<{ close: []; expand: [title: string, text: string]; file: [path: string] }>();
const tabs = ['Entrada', 'Salida', 'Perfil', 'Actividad', 'Ejecución'];
const tab = ref(props.tabRequest ?? 'Ejecución');
const selected = ref(props.attemptRequest ?? '');
const stage = computed(() => props.run.stages.find(stage => stage.id === props.stageId));
const definition = computed(() => props.stageId === 'orchestrator' ? props.run.workflow.orchestrator :
  props.run.workflow.steps.find(step => step.id === props.stageId) ?? props.run.workflow.orchestrator);
const attemptId = computed(() => selected.value || stage.value?.attempts.at(-1)?.id);
const attempt = ref<Attempt>();
const profile = ref<Profile>();
const live = ref<{ state?: string; canFocus: boolean }>();
const status = ref('');
const loading = ref(false);
const width = ref(440);
const text = computed(() => tab.value === 'Entrada' ? attempt.value?.input : attempt.value?.output);
const files = computed(() => tab.value === 'Entrada' ? attempt.value?.inputFiles : attempt.value?.outputFiles);
const orca = computed(() => attempt.value?.orca ?? (props.stageId === 'orchestrator' ? props.run.orca : undefined));
const humanDetails = ref<Record<string, Human>>({});
const preview = computed(() => props.run.humans.filter(item => item.stepId === props.stageId &&
  (!item.attemptId || item.attemptId === attemptId.value)));
const interactions = computed(() => preview.value.map(item => humanDetails.value[item.interactionId] ?? item));
const pendingHuman = computed(() => interactions.value.find(item => !item.response));
const visibleSession = computed(() => tab.value === 'Actividad' && pendingHuman.value?.orca?.sessionId ?
  pendingHuman.value.orca : orca.value);
watch([tab, preview], async ([active, items], _, cleanup) => {
  if (active !== 'Actividad' || !items.length) return;
  const controller = new AbortController();
  cleanup(() => controller.abort());
  const details = await Promise.allSettled(items.map(item => api<Human>(
    `/api/runs/${props.run.id}/humans/${item.interactionId}`, controller.signal)));
  if (!controller.signal.aborted) {
    humanDetails.value = Object.fromEntries(details.flatMap(item =>
      item.status === 'fulfilled' ? [[item.value.interactionId, item.value]] : []));
  }
}, { immediate: true });
const liveStates: Record<string, string> = { working: 'Trabajando', waiting: 'En espera', blocked: 'Bloqueado', done: 'Finalizado' };
const record = computed(() => [
  ['Agente', definition.value.agent], ['Workflow', props.run.workflow.id], ['Ejecución', props.run.id],
  ['Intento', attempt.value?.id], ['Sesión Orca', orca.value?.sessionId], ['Sesión padre', orca.value?.parentSessionId],
  ['Workspace', orca.value?.workspaceId], ['Proveedor', orca.value?.provider], ['Modelo', orca.value?.model],
  ['Nivel de razonamiento', orca.value?.reasoningLevel], ['Inicio', date(attempt.value?.startedAt)],
  ['Fin', date(attempt.value?.endedAt)], ['Duración', attempt.value?.startedAt ?
    duration(elapsed(attempt.value.startedAt, attempt.value.endedAt ?? props.run.endedAt, props.now)) : undefined],
  ['Tokens de entrada', attempt.value?.metrics?.inputTokens], ['Tokens de salida', attempt.value?.metrics?.outputTokens],
  ['Tokens leídos de caché', attempt.value?.metrics?.cacheReadTokens], ['Tokens escritos en caché', attempt.value?.metrics?.cacheWriteTokens],
  ['Costo informado', attempt.value?.metrics?.cost ? `${attempt.value.metrics.cost.amount} ${attempt.value.metrics.cost.currency}` : undefined],
  ['Intervenciones de la etapa', stage.value?.attempts.length],
]);

watch(() => [props.stageId, props.tabRequest, props.attemptRequest], () => {
  tab.value = props.tabRequest ?? 'Ejecución';
  selected.value = props.attemptRequest ?? '';
});
watch([attemptId, () => props.run.updatedAt], async ([id], _, cleanup) => {
  const controller = new AbortController();
  cleanup(() => controller.abort());
  if (!id) { attempt.value = undefined; loading.value = false; return; }
  loading.value = true;
  if (attempt.value?.id !== id) attempt.value = undefined;
  try { attempt.value = await api<Attempt>(`/api/runs/${props.run.id}/attempts/${id}`, controller.signal); }
  catch { if (!controller.signal.aborted) status.value = 'No se pudo cargar el intento'; }
  finally { if (!controller.signal.aborted) loading.value = false; }
}, { immediate: true });
watch([tab, attemptId, () => props.stageId], async ([active, id], _, cleanup) => {
  profile.value = undefined;
  if (active !== 'Perfil') return;
  const controller = new AbortController();
  cleanup(() => controller.abort());
  try {
    profile.value = await api<Profile>(`/api/runs/${props.run.id}/profiles/${props.stageId}${id ? `?attempt=${id}` : ''}`, controller.signal);
  } catch { if (!controller.signal.aborted) status.value = 'Perfil no disponible'; }
}, { immediate: true });

async function refreshLive() {
  const target = visibleSession.value;
  if (!target) { live.value = undefined; return; }
  try {
    const update = await getLive(target);
    if (visibleSession.value?.sessionId === target.sessionId) live.value = update;
  } catch { live.value = undefined; }
}
watch(visibleSession, refreshLive, { immediate: true });
const subscription = frame?.plugin.on('factory.orca-status', event => {
  if (event.sessionId === visibleSession.value?.sessionId) void refreshLive();
});
onUnmounted(() => subscription?.dispose());

async function openSession(target = visibleSession.value) {
  if (!frame || !target) return;
  try {
    const response = await frame.plugin.request<{ focused: boolean }>('factory.focus', target);
    if (!response.focused) status.value = 'No se pudo enfocar la sesión en Orca';
  } catch { status.value = 'La sesión no está disponible en este cliente'; }
}
async function copy() {
  if (!text.value) return;
  try { await navigator.clipboard.writeText(text.value); status.value = 'Contenido copiado'; }
  catch { status.value = 'El portapapeles no está disponible en este panel'; }
}
async function download() {
  if (!text.value) return;
  try { await saveAs(text.value, `${props.stageId}-${attempt.value?.number ?? 1}-${tab.value.toLowerCase()}.md`); }
  catch { status.value = 'No se pudo descargar el contenido'; }
}
function resize(delta: number) { width.value = Math.max(325, Math.min(720, width.value + delta)); }
function drag(event: PointerEvent) {
  const grip = event.currentTarget as HTMLElement;
  grip.setPointerCapture(event.pointerId);
  const start = event.clientX;
  const initial = width.value;
  grip.onpointermove = next => { width.value = Math.max(325, Math.min(720, initial + start - next.clientX)); };
  grip.onlostpointercapture = () => { grip.onpointermove = null; };
}
</script>
<template>
  <aside class="inspector" aria-label="Detalle del agente" :style="{ '--drawer-width': width + 'px' }" @keydown.esc="emit('close')">
    <button class="drawer-resize" aria-label="Redimensionar detalle" title="Redimensionar detalle" @pointerdown="drag" @keydown.left.prevent="resize(24)" @keydown.right.prevent="resize(-24)"><GripVertical :size="14" /></button>
    <div class="drawer-heading"><div class="stage-icon"><component :is="agentIcon(definition.icon)" :size="20" /></div><div><h2>{{ definition.name }}</h2><StatusBadge v-if="stage" :status="stage.state" /></div><button class="icon-button" aria-label="Cerrar detalle" @click="emit('close')"><X :size="19" /></button></div>
    <label v-if="stage?.attempts.length" class="attempt-picker">Intervención
      <select :value="attemptId" aria-label="Intervención" @change="selected = ($event.target as HTMLSelectElement).value">
        <option v-for="item in stage.attempts.slice().reverse()" :key="item.id" :value="item.id">Intento {{ item.number }}{{ item.result ? ' · ' + item.result : '' }}</option>
      </select>
    </label>
    <nav class="drawer-tabs" aria-label="Información del agente">
      <button v-for="item in tabs" :key="item" :aria-pressed="item === tab" @click="tab = item; status = ''">{{ item }}</button>
    </nav>
    <div class="drawer-body">
      <p v-if="status" class="notice" role="status">{{ status }}</p>
      <section v-if="tab === 'Entrada' || tab === 'Salida'">
        <div class="section-heading"><h3>{{ tab === 'Entrada' ? 'Entrada recibida' : 'Salida producida' }}</h3>
          <div v-if="text" class="drawer-actions">
            <button class="icon-button" title="Copiar contenido" aria-label="Copiar contenido" @click="copy"><Clipboard :size="15" /></button>
            <button class="icon-button" title="Descargar contenido" aria-label="Descargar contenido" @click="download"><Download :size="16" /></button>
            <button class="icon-button" title="Expandir contenido" aria-label="Expandir contenido" @click="emit('expand', tab, text)"><Expand :size="15" /></button>
          </div>
        </div>
        <div v-if="tab === 'Salida' && attempt?.result" class="stage-result" :data-result="attempt.result">{{ attempt.result }}</div>
        <p v-if="tab === 'Salida' && attempt?.summary" class="output-summary">{{ attempt.summary }}</p>
        <Markdown v-if="text" :source="text" /><p v-else class="muted">{{ loading ? 'Cargando…' : 'Contenido no disponible para esta intervención.' }}</p>
        <ul v-if="files?.length" class="files"><li v-for="path in files" :key="path"><button class="text-button accent" @click="emit('file', path)">{{ path }} <ArrowUpRight :size="14" /></button></li></ul>
      </section>
      <section v-else-if="tab === 'Perfil'">
        <h3>Instrucciones del agente</h3>
        <template v-if="profile">
          <p class="muted">{{ profile.pinned ? 'Revisión registrada' : 'Perfil actual' }} · <code>{{ profile.revision }}</code></p>
          <p><code>{{ profile.path }}</code></p>
          <p v-if="profile.skills?.length">{{ profile.skills.join(', ') }}</p>
          <Markdown :source="profile.content" />
        </template>
        <p v-else-if="!status" class="muted">Buscando el perfil…</p>
      </section>
      <section v-else-if="tab === 'Actividad'">
        <div v-for="human in interactions" :key="human.interactionId" class="request-card">
          <h3>{{ human.response ? 'Respuesta confirmada' : 'Solicitud de intervención' }}</h3>
          <p><strong>{{ human.question }}</strong></p>
          <Markdown v-if="human.context" :source="human.context" />
          <p v-if="human.reason">{{ human.reason }}</p>
          <ul v-if="human.options?.length"><li v-for="option in human.options" :key="option">{{ option }}</li></ul>
          <p v-if="human.recommendation"><strong>Recomendación. </strong>{{ human.recommendation }}</p>
          <template v-if="human.response"><p>{{ human.response.answer }}</p><small>{{ human.response.actor }} · {{ date(human.response.respondedAt) }}</small></template>
          <button v-else-if="live?.canFocus && human.interactionId === pendingHuman?.interactionId" class="button" @click="openSession()">Responder en Orca <ArrowUpRight :size="15" /></button>
          <p v-else class="muted">Respondé en la sesión original.<template v-if="human.orca?.sessionId"> <code>{{ human.orca.sessionId }}</code></template></p>
        </div>
        <div v-if="attempt?.retry" class="request-card correction"><h3>Corrección desde {{ run.workflow.steps.find(step => step.id === attempt?.retry?.requestedBy)?.name }}</h3>
          <p>{{ attempt.retry.reason }}</p>
          <button class="text-button accent" @click="selected = attempt.retry.previousAttemptId">Ver intento anterior</button>
        </div>
        <h3>Cronología</h3>
        <ol v-if="attempt?.activity.length" class="activity-list"><li v-for="(activity, index) in attempt.activity" :key="index"><time>{{ date(activity.at) }}</time><span>{{ activity.text }}</span></li></ol>
        <p v-else class="muted">Sin actividad reportada.</p>
      </section>
      <section v-else>
        <div class="section-heading"><h3>Datos de ejecución</h3><button v-if="live?.canFocus" class="button" @click="openSession()">Abrir sesión <ArrowUpRight :size="14" /></button></div>
        <p v-if="live?.state" class="notice">Estado actual en Orca · {{ liveStates[live.state] ?? live.state }}</p>
        <p v-else-if="orca?.sessionId && frame" class="muted">La sesión no está visible como terminal en este cliente.</p>
        <dl class="execution-data"><div v-for="[name, value] in record" :key="name"><dt>{{ name }}</dt><dd>{{ value ?? unavailable }}</dd></div></dl>
      </section>
    </div>
  </aside>
</template>
