<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { Blocks, CircleAlert, Moon, Radio, RefreshCw, Settings2, Sun, WifiOff, X } from 'lucide-vue-next';
import type { RunDetail, RunSummary } from '../shared/projection.ts';
import { api, connect, frame, getLive, RequestError, revision } from './transport.ts';
import Dashboard from './Dashboard.vue';
import Execution from './Execution.vue';
import Inspector from './Inspector.vue';
import Markdown from './Markdown.vue';

type Snapshot = { runs: RunSummary[]; stats: number[]; projects: { id: string; name: string }[];
  total: number; pageSize: number; cursor: string };
const empty: Snapshot = { runs: [], stats: [], projects: [], total: 0, pageSize: 30, cursor: '' };
const state = ref<Snapshot>(empty);
const mode = ref<'demo' | 'live'>();
const status = ref<'connecting' | 'connected' | 'offline' | 'auth'>('connecting');
const now = ref(Date.now());
const run = ref<RunDetail>();
const route = ref(parseRoute());
const inspector = ref<{ id: string; tab?: string; attempt?: string }>();
const supervisorLive = ref(false);
const notice = ref('');
const filters = reactive({ search: '', project: '', status: '', sort: 'activity', page: 1 });
const token = ref('');
const tokenDialog = ref<HTMLDialogElement>();
const contentDialog = ref<HTMLDialogElement>();
const shownContent = ref<{ title: string; text: string }>();
const interval = setInterval(() => { now.value = Date.now(); }, 1000);
const theme = ref(readTheme());
let controller: AbortController | undefined;
let filterTimer: ReturnType<typeof setTimeout> | undefined;
const hostTheme = ref<'light' | 'dark'>();

function parseRoute() { return /^#run\/([a-f\d-]{36})$/i.exec(location.hash)?.[1]; }
function navigate(id?: string) { location.hash = id ? `run/${id}` : ''; }
function hashChanged() { route.value = parseRoute(); }
function readTheme() {
  try { return localStorage.getItem('factory-theme') ?? 'system'; } catch { return 'system'; }
}
const color = computed(() => theme.value === 'light' ? 'light' : theme.value === 'dark' ? 'dark' : hostTheme.value ??
  (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'));
function setTheme() {
  theme.value = color.value === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('factory-theme', theme.value); } catch { /* Sandbox storage may be unavailable. */ }
}
function systemTheme() {
  if (theme.value === 'system') document.documentElement.dataset.theme = hostTheme.value ??
    (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
}
const themeSubscription = frame?.on('theme', ({ colorScheme }) => {
  if (colorScheme === 'dark' || colorScheme === 'light') hostTheme.value = colorScheme;
  systemTheme();
});
watch(color, value => { document.documentElement.dataset.theme = value; }, { immediate: true });

const query = () => new URLSearchParams({ ...filters, page: String(filters.page) });
function reconnect() {
  controller?.abort();
  controller = new AbortController();
  void watchConnection(controller.signal);
}
async function loadRun(id: string, signal?: AbortSignal) {
  const result = await api<RunDetail>(`/api/runs/${id}`, signal);
  if (route.value === id) run.value = result;
}
async function snapshot(signal: AbortSignal) {
  const result = await api<Snapshot>(`/api/runs?${query()}`, signal);
  if (signal.aborted) return result.cursor;
  state.value = result;
  const id = route.value;
  if (id) {
    try { await loadRun(id, signal); }
    catch (error) {
      if (!(error instanceof RequestError) || error.status !== 404) throw error;
      if (route.value === id) { run.value = undefined; notice.value = 'Ejecución no disponible'; }
    }
  }
  return result.cursor;
}
async function watchConnection(signal: AbortSignal) {
  let cursor: string | undefined;
  let delay = 500;
  while (!signal.aborted) {
    try {
      if (mode.value === undefined) mode.value = (await api<{ mode: 'demo' | 'live' }>('/health', signal)).mode;
      cursor ??= await snapshot(signal);
      if (signal.aborted) return;
      status.value = 'connected';
      const next = await revision(cursor, signal);
      if (next !== cursor) cursor = await snapshot(signal);
      delay = 500;
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof RequestError && error.status === 401) {
        state.value = empty;
        run.value = undefined;
        status.value = 'auth';
        return;
      }
      status.value = 'offline';
      cursor = undefined;
      await new Promise(resolve => setTimeout(resolve, delay));
      delay = Math.min(delay * 2, 5000);
    }
  }
}
watch(route, id => {
  inspector.value = undefined;
  notice.value = '';
  if (run.value?.id !== id) run.value = undefined;
  if (id && status.value === 'connected') {
    status.value = 'connecting';
    reconnect();
  }
});
watch(() => [filters.search, filters.project, filters.status, filters.sort], () => { filters.page = 1; });
watch(filters, () => {
  clearTimeout(filterTimer);
  filterTimer = setTimeout(reconnect, 160);
});
async function checkSupervisor() {
  const relation = run.value?.orca;
  supervisorLive.value = false;
  if (!relation) return;
  try { supervisorLive.value = Boolean((await getLive(relation))?.canFocus); } catch { /* Explicitly unavailable. */ }
}
watch(() => [run.value?.orca?.sessionId, run.value?.orca?.workspaceId], checkSupervisor);
const liveSubscription = frame?.plugin.on('factory.orca-status', event => {
  if (event.sessionId === run.value?.orca?.sessionId) void checkSupervisor();
});
async function focusSupervisor() {
  if (!run.value?.orca || !frame) return;
  try {
    const result = await frame.plugin.request<{ focused: boolean }>('factory.focus', run.value.orca);
    if (!result.focused) notice.value = 'La sesión ya no está visible en Orca';
  } catch { notice.value = 'No se pudo abrir la sesión'; }
}
async function openExternal(url: string) {
  if (!/^https?:\/\//i.test(url)) return;
  try {
    if (frame?.shell) await frame.shell.openExternal(url);
    else if (!frame) window.open(url, '_blank', 'noopener,noreferrer');
    else notice.value = 'La apertura de enlaces externos requiere la aplicación de escritorio.';
  } catch { notice.value = 'No se pudo abrir el enlace externo'; }
}
async function showContent(title: string, text?: string) {
  shownContent.value = { title, text: text ?? 'Contenido no disponible.' };
  await nextTick();
  if (!contentDialog.value?.open) contentDialog.value?.showModal();
}
async function openFile(path?: string) {
  if (!run.value) return;
  try {
    const result = await api<{ path: string; content: string }>(`/api/runs/${run.value.id}/files${path ? `?path=${encodeURIComponent(path)}` : ''}`);
    await showContent(result.path, result.content);
  } catch { notice.value = 'El archivo no está disponible en el workspace autorizado.'; }
}
async function submitToken() {
  try {
    const result = await connect(token.value);
    token.value = '';
    state.value = empty;
    run.value = undefined;
    notice.value = result.saved ? '' : 'El token se guardó para esta sesión. El almacén de Orca requiere un llavero del sistema.';
    tokenDialog.value?.close();
    reconnect();
  } catch { notice.value = 'No se pudo guardar el token de lectura'; }
}
function select(step: string, tab?: string, attempt?: string) {
  inspector.value = { id: step, tab, attempt };
  void nextTick(() => document.querySelector<HTMLElement>('.inspector button[aria-label="Cerrar detalle"]')?.focus());
}
function closeInspector() {
  const id = inspector.value?.id;
  inspector.value = undefined;
  if (id) void nextTick(() => document.querySelector<HTMLElement>(`[data-step="${id}"] .stage-title`)?.focus());
}
function offline() { controller?.abort(); status.value = 'offline'; }
onMounted(() => {
  addEventListener('offline', offline);
  addEventListener('online', reconnect);
  addEventListener('hashchange', hashChanged);
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', systemTheme);
  reconnect();
});
onUnmounted(() => {
  removeEventListener('offline', offline);
  removeEventListener('online', reconnect);
  removeEventListener('hashchange', hashChanged);
  matchMedia('(prefers-color-scheme: light)').removeEventListener('change', systemTheme);
  controller?.abort();
  clearTimeout(filterTimer);
  clearInterval(interval);
  themeSubscription?.dispose();
  liveSubscription?.dispose();
});
</script>
<template>
  <header class="topbar">
    <button class="brand" type="button" @click="navigate()"><span class="brand-mark"><Blocks :size="20" :stroke-width="1.9" /></span><span>Software Factory</span></button>
    <div class="top-actions">
      <span v-if="mode === 'demo'" class="demo-label">Modo demo</span>
      <span v-if="status === 'connected'" class="connection" role="status" aria-label="Conectado"><Radio :size="14" /> <span>Conectado</span></span>
      <span v-else class="connection disconnected" role="status" :aria-label="status === 'auth' ? 'Requiere acceso' : status === 'offline' ? 'Sin conexión' : 'Conectando'"><WifiOff :size="14" /><span>{{ status === 'auth' ? 'Requiere acceso' : status === 'offline' ? 'Sin conexión' : 'Conectando' }}</span></span>
      <button v-if="mode !== 'demo'" class="icon-button" aria-label="Configurar conexión" title="Configurar conexión" @click="tokenDialog?.showModal()"><Settings2 :size="17" /></button>
      <button class="icon-button" :aria-label="color === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'" title="Cambiar tema" @click="setTheme"><component :is="color === 'dark' ? Sun : Moon" :size="18" /></button>
    </div>
  </header>
  <main :class="{ 'with-inspector': inspector }">
    <div v-if="status === 'offline' || status === 'auth' || notice" class="connection-banner" role="status">
      <CircleAlert :size="18" />
      <span>{{ notice || (status === 'auth' ? 'Ingresá el token de lectura del proyecto para ver sus ejecuciones.' : 'Conexión interrumpida. Se conserva el último estado recibido.') }}</span>
      <button v-if="status === 'auth'" class="button" @click="tokenDialog?.showModal()">Ingresar token</button>
      <button v-else-if="status === 'offline'" class="button" @click="reconnect"><RefreshCw :size="14" /> Reconectar</button>
      <button v-if="notice" class="icon-button" aria-label="Cerrar aviso" @click="notice = ''"><X :size="16" /></button>
    </div>

    <Execution v-if="route && run" :run="run" :now="now" :selected="inspector?.id" :supervisor-live="supervisorLive" :native="Boolean(frame)"
      @back="navigate()" @select="select" @content="showContent" @trace="openFile()" @focus="focusSupervisor" @external="openExternal" />
    <div v-else-if="route && status === 'connecting'" class="empty-list">Cargando ejecución…</div>
    <Dashboard v-else :runs="state.runs" :stats="state.stats" :projects="state.projects" :now="now" :total="state.total" :page-size="state.pageSize"
      :loading="status === 'connecting'" v-model:search="filters.search" v-model:project="filters.project" v-model:status="filters.status"
      v-model:sort="filters.sort" v-model:page="filters.page" @select="navigate" />
  </main>
  <Inspector v-if="inspector && run" :run="run" :stage-id="inspector.id" :tab-request="inspector.tab" :attempt-request="inspector.attempt" :now="now" @close="closeInspector" @expand="showContent" @file="openFile" />

  <dialog ref="tokenDialog" class="dialog" aria-labelledby="connection-title">
    <div class="section-heading"><h2 id="connection-title">Conexión con Software Factory</h2><button class="icon-button" aria-label="Cerrar conexión" @click="tokenDialog?.close()"><X :size="18" /></button></div>
    <form @submit.prevent="submitToken">
      <label for="token">Token de lectura</label><input id="token" v-model="token" type="password" required minlength="24" maxlength="256" autocomplete="off">
      <p v-if="frame" class="muted">El puerto de loopback se configura en los ajustes del plugin.</p>
      <button type="submit" class="button primary">Conectar</button>
    </form>
  </dialog>
  <dialog ref="contentDialog" class="dialog content-dialog" aria-labelledby="content-title">
    <div class="section-heading"><h2 id="content-title">{{ shownContent?.title }}</h2><button class="icon-button" aria-label="Cerrar contenido" @click="contentDialog?.close()"><X :size="18" /></button></div>
    <Markdown v-if="shownContent" :source="shownContent.text" />
  </dialog>
</template>
