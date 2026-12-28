<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { Blocks, CircleAlert, ListTree, MessageSquare, Moon, RefreshCw, Settings2, Sun, Wifi, WifiOff, X } from 'lucide-vue-next';
import type { Chat, EnvironmentData, Model, Preferences, WorkerView } from '../shared/model.ts';
import { defaults } from '../shared/model.ts';
import { buildModel } from '../shared/correlate.ts';
import { date, description, interventionTabs } from './display.ts';
import type { InterventionTab } from './display.ts';
import { demo, fixtureSource, frame, request, unpack } from './transport.ts';
import type { Details, Snapshot } from './transport.ts';
import Dashboard from './Dashboard.vue';
import Execution from './Execution.vue';
import Communications from './Communications.vue';
import Inspector from './Inspector.vue';

type Selection = { type: 'intervention'; id: string; tab: InterventionTab } | { type: 'message' | 'worker'; environment: string; id: string };
const source = ref<EnvironmentData[]>([]), meta = ref<Snapshot>();
const model = computed(() => buildModel(source.value, meta.value?.preferences ?? defaults));
const environment = ref('all'), tab = ref<'tickets' | 'communications'>('tickets');
const ticketId = ref(''), execution = ref(''), selection = ref<Selection>();
const now = ref(Date.now());
const waiting = ref(Boolean(frame || demo)), notice = ref<string>(), extra = ref<WorkerView>();
const prefsDialog = ref<HTMLDialogElement>();
const coordinator = ref(defaults.coordinator), retentionDays = ref(defaults.retentionDays);
const clearArmed = ref(false);
const botSelection = ref(''), chats = ref<Chat[]>([]), botDetail = ref('');
const theme = ref(local('sf.theme') ?? 'system');
const visibleInterventionTabs = ref(readInterventionTabs());
const osTheme = matchMedia('(prefers-color-scheme: dark)');
const hostTheme = ref<string>();
let revision = -1;
let timeout: ReturnType<typeof setTimeout> | undefined;
let controller: AbortController | undefined;
let detailController: AbortController | undefined;
let tick: ReturnType<typeof setInterval> | undefined;

function local(key: string, value?: string) {
  try { if (value !== undefined) localStorage.setItem(key, value); return localStorage.getItem(key); } catch { return null; }
}
function readInterventionTabs() {
  try {
    const saved: unknown = JSON.parse(local('sf.reader-tabs') ?? 'null');
    const visible = interventionTabs.filter(item => Array.isArray(saved) && saved.includes(item));
    if (visible.length) return visible;
  } catch { /* Use the default if the stored selection cannot be read. */ }
  return interventionTabs.filter(item => item !== 'Workers');
}
function toggleInterventionTab(item: InterventionTab) {
  const current = visibleInterventionTabs.value;
  const visible = interventionTabs.filter(tab => tab === item ? !current.includes(tab) : current.includes(tab));
  if (!visible.length) return;
  visibleInterventionTabs.value = visible;
  local('sf.reader-tabs', JSON.stringify(visible));
}
function applyTheme() { document.documentElement.dataset.theme = theme.value === 'system' ? hostTheme.value ?? (osTheme.matches ? 'dark' : 'light') : theme.value; }
function toggleTheme() {
  theme.value = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  local('sf.theme', theme.value);
}
const subscription = frame?.on('theme', value => { hostTheme.value = value.colorScheme; applyTheme(); });
watch(theme, applyTheme);
const environments = computed(() => meta.value?.environments ?? []);
const selectedSources = computed(() => environments.value.filter(item => environment.value === 'all' || item.env.id === environment.value));
const lastSync = computed(() => Math.max(0, ...selectedSources.value.map(item => item.lastSync ?? 0)));
const stale = computed(() => selectedSources.value.filter(item => item.stale));
const issues = computed(() => [...new Set([...selectedSources.value.flatMap(item => item.issues),
  ...[meta.value?.storageIssue, meta.value?.discoveryIssue, notice.value].filter((s): s is string => !!s)])]);
const incomplete = computed(() => selectedSources.value.some(item => item.partial));
const tickets = computed(() => model.value.tickets.filter(item => environment.value === 'all' || item.environment.id === environment.value));
const ticket = computed(() => tickets.value.find(item => item.id === ticketId.value));
const interventions = computed(() => ticket.value?.executions.flatMap(item => item.interventions) ?? []);
const focused = computed(() => {
  const item = selection.value;
  return item?.type === 'intervention' ? interventions.value.find(i => i.id === item.id) : undefined;
});
const communication = computed(() => {
  const item = selection.value;
  return item?.type === 'message' ? model.value.communications.find(c => c.environment.id === item.environment && c.message.id === item.id) : undefined;
});
const selectedWorker = computed(() => {
  const item = selection.value;
  if (item?.type !== 'worker') return;
  const matches = [
    ...model.value.tickets.filter(t => t.environment.id === item.environment).flatMap(t => t.executions.flatMap(ex =>
      [...ex.workers, ...ex.interventions.flatMap(i => i.workers)])),
    ...model.value.workers.filter(w => w.environment.id === item.environment).map(w => w.worker),
  ];
  const candidate = matches.find(w => w.id === item.id);
  return extra.value?.id === item.id ? { ...candidate, ...extra.value } : candidate;
});
const directory = computed(() => source.value.filter(d => environment.value === 'all' || environment.value === d.env.id)
  .flatMap(d => d.bots.map(bot => ({ ...bot, environment: d.env, key: JSON.stringify([d.env.id, bot.id]) }))));

async function accept(value: Snapshot, signal?: AbortSignal) {
  if (value.revision !== revision) {
    const data = await unpack(value, signal);
    if (signal?.aborted) return;
    source.value = data;
    revision = value.revision;
  }
  meta.value = value;
  if (!value.environments.some(item => item.env.id === environment.value)) environment.value = 'all';
}
function nextPoll(delay = document.hidden ? 30_000 : 5000) {
  clearTimeout(timeout);
  if (frame) timeout = setTimeout(() => { void poll(false); }, delay);
}
async function poll(manual: boolean, initial = false) {
  if (!frame || controller) return;
  controller = new AbortController();
  const signal = controller.signal;
  waiting.value = true;
  try {
    if (initial) await accept(await request<Snapshot>('factory.initial', {}, signal), signal);
    await accept(await request<Snapshot>('factory.sync', { manual, environment: environment.value }, signal), signal);
    notice.value = undefined;
  } catch { if (!signal.aborted) notice.value = 'runtime_unavailable'; }
  finally {
    controller = undefined; waiting.value = false;
    if (!signal.aborted) nextPoll();
  }
}
function visibility() { if (!document.hidden) nextPoll(75); else nextPoll(); }
function openTicket(id: string, executionId?: string, intervention?: string) {
  if (!tickets.value.some(t => t.id === id)) return;
  tab.value = 'tickets'; ticketId.value = id; execution.value = executionId ?? '';
  selection.value = intervention ? { type: 'intervention', id: intervention, tab: 'Conversación' } : undefined;
  window.scrollTo(0, 0);
}
function switchTab(view: 'tickets' | 'communications') { tab.value = view; ticketId.value = ''; selection.value = undefined; }
function openWorker(env: string, id: string) {
  detailController?.abort();
  extra.value = undefined;
  selection.value = { type: 'worker', environment: env, id };
  if (!frame) return;
  detailController = new AbortController();
  const signal = detailController.signal;
  void request<Details>('factory.detail', { kind: 'worker', environment: env, id }, signal).then(details => {
    if (!signal.aborted && details.worker) extra.value = details.worker;
  }).catch(() => {});
}
function openPrefs() {
  coordinator.value = meta.value?.preferences.coordinator ?? defaults.coordinator;
  retentionDays.value = meta.value?.preferences.retentionDays ?? defaults.retentionDays;
  botSelection.value = ''; chats.value = []; botDetail.value = ''; clearArmed.value = false;
  prefsDialog.value?.showModal();
}
async function configure() {
  const prefs: Preferences = { coordinator: coordinator.value, retentionDays: retentionDays.value };
  if (demo && meta.value) meta.value = { ...meta.value, preferences: prefs };
  else {
    try {
      const result = await request<Snapshot | { error: string }>('factory.configure', prefs);
      if ('error' in result) { notice.value = result.error; return; }
      await accept(result);
    } catch { notice.value = 'cache_write'; return; }
  }
  prefsDialog.value?.close();
}
async function clear() {
  if (!clearArmed.value) { clearArmed.value = true; return; }
  try {
    const result = await request<Snapshot | { error: string }>('factory.clear');
    if ('error' in result) { notice.value = result.error; return; }
    await accept(result);
    selection.value = undefined; clearArmed.value = false;
  } catch { notice.value = 'cache_write'; }
}
async function inspectBot() {
  chats.value = []; botDetail.value = '';
  const bot = directory.value.find(b => b.key === botSelection.value);
  if (!frame || !bot) return;
  botDetail.value = 'Consultando sesiones…';
  try {
    const result = await request<Details>('factory.detail', { kind: 'chats', environment: bot.environment.id, id: bot.id });
    if (botSelection.value !== bot.key) return;
    chats.value = result.chats ?? [];
    botDetail.value = result.error ? description(result.error) : chats.value.length ? '' : 'Sin sesiones disponibles.';
  } catch { botDetail.value = description('runtime_unavailable'); }
}
watch(environment, () => { ticketId.value = ''; selection.value = undefined; if (frame) nextPoll(80); });
onMounted(async () => {
  applyTheme(); osTheme.addEventListener('change', applyTheme);
  document.addEventListener('visibilitychange', visibility);
  tick = setInterval(() => { now.value = Date.now(); }, 1000);
  if (frame) await poll(false, true);
  else if (fixtureSource) {
    const { demoData } = await fixtureSource();
    source.value = demoData();
    meta.value = { environments: source.value.map(({ env, lastSync, bots, messages }) =>
      ({ env, lastSync: lastSync ?? null, bots: bots.length, messages: messages.length, partial: false, issues: [], stale: false })),
      preferences: defaults, revision: 0, chunks: 0, discoveryIssue: null, storageIssue: null };
    waiting.value = false;
  }
});
onUnmounted(() => {
  clearTimeout(timeout); clearInterval(tick); controller?.abort(); detailController?.abort();
  subscription?.dispose(); osTheme.removeEventListener('change', applyTheme);
  document.removeEventListener('visibilitychange', visibility);
});
</script>
<template>
  <header class="topbar">
    <button class="brand" @click="switchTab('tickets')"><span class="brand-mark"><Blocks :size="19" /></span> Software Factory</button>
    <div class="top-actions">
      <span v-if="demo" class="demo-label">Datos de prueba</span>
      <button v-else class="icon-button" title="Actualizar" aria-label="Actualizar" :disabled="waiting || !frame" @click="poll(true)"><RefreshCw :size="16" /></button>
      <button class="icon-button" aria-label="Preferencias" :disabled="!meta" @click="openPrefs"><Settings2 :size="17" /></button>
      <button class="icon-button" aria-label="Cambiar tema" @click="toggleTheme"><component :is="theme === 'dark' ? Sun : Moon" :size="17" /></button>
    </div>
  </header>
  <div class="context-bar">
    <nav class="nav-tabs" aria-label="Vistas">
      <button :aria-current="tab === 'tickets' ? 'page' : undefined" @click="switchTab('tickets')"><ListTree :size="15" /> Tickets</button>
      <button :aria-current="tab === 'communications' ? 'page' : undefined" @click="switchTab('communications')"><MessageSquare :size="15" /> Comunicaciones</button>
    </nav>
    <div class="source-bar">
      <select v-model="environment" aria-label="Entorno"><option value="all">Todos los entornos</option><option v-for="item in environments" :key="item.env.id" :value="item.env.id">{{ item.env.name }}</option></select>
      <span v-if="stale.length" class="connection disconnected"><WifiOff :size="14" /> Caché · {{ stale.map(item => item.env.name).join(', ') }}</span>
      <span v-else-if="lastSync" class="connection"><Wifi :size="14" /> {{ date(lastSync) }}</span>
      <span v-else-if="waiting" class="muted">Conectando…</span>
    </div>
  </div>
  <main>
    <div v-if="!frame && !demo" class="connection-banner"><CircleAlert :size="18" /> Abrí el panel Software Factory dentro de Orca Desktop.</div>
    <div v-else-if="issues.length || incomplete" class="connection-banner" role="status">
      <CircleAlert :size="18" /><div><p v-for="issue in issues" :key="issue">{{ description(issue) }}</p><p v-if="incomplete">Historial parcial. Orca puede conservar mensajes fuera de la ventana observada.</p></div>
    </div>
    <Execution v-if="tab === 'tickets' && ticket" :ticket="ticket" :now="now" :visible-tabs="visibleInterventionTabs" v-model="execution"
      @back="ticketId = ''" @inspect="(i, tab) => selection = { type: 'intervention', id: i.id, tab }"
      @original="flow => flow.original && ticket && (selection = { type: 'message', id: flow.original.id, environment: ticket.environment.id })"
      @worker="w => ticket && openWorker(ticket.environment.id, w.id)" />
    <Dashboard v-else-if="tab === 'tickets'" :tickets="tickets" :now="now" :loading="waiting" @select="openTicket" />
    <Communications v-else :model="model as Model" :environment="environment" @workflow="openTicket"
      @inspect="m => selection = { type: 'message', id: m.message.id, environment: m.environment.id }" @worker="openWorker" />
  </main>
  <Inspector :visible="Boolean(focused || communication || selectedWorker)" :intervention="focused" :message="communication?.message"
    :worker="selectedWorker" :from="communication?.from" :to="communication?.to" :visible-tabs="visibleInterventionTabs"
    :desired="selection?.type === 'intervention' ? selection.tab : undefined" @close="selection = undefined"
    @toggle-tab="toggleInterventionTab"
    @worker="item => ticket && openWorker(ticket.environment.id, item.id)" />
  <dialog ref="prefsDialog" class="dialog" aria-labelledby="preferences-title">
    <div class="section-heading"><h2 id="preferences-title">Preferencias</h2><button class="icon-button" aria-label="Cerrar preferencias" @click="prefsDialog?.close()"><X :size="16" /></button></div>
    <form @submit.prevent="configure">
      <label for="coordinator">Nombre del Orchestrator</label><input id="coordinator" v-model="coordinator" required maxlength="80">
      <label for="retention">Días de retención local</label><input id="retention" v-model.number="retentionDays" type="number" min="1" max="365" required>
      <button class="button primary" type="submit">Guardar</button>
    </form>
    <details v-if="directory.length" class="unlinked"><summary>Bots descubiertos · {{ directory.length }}</summary>
      <select v-model="botSelection" aria-label="Bot registrado" @change="inspectBot"><option value="">Elegir bot</option>
        <option v-for="bot in directory" :key="bot.key" :value="bot.key">{{ bot.name }} · {{ bot.environment.name }}</option></select>
      <p v-if="botDetail" class="muted">{{ botDetail }}</p>
      <ul v-if="chats.length"><li v-for="chat in chats" :key="chat.id">{{ chat.title ?? chat.id }} · {{ date(chat.at) }}<template v-if="chat.closed"> · Cerrado</template></li></ul>
    </details>
    <div v-if="frame" class="clear-button">
      <p v-if="clearArmed" class="muted">Se borrará la copia local de Software Factory. Orca conserva los mensajes originales.</p>
      <button type="button" class="button" @click="clear">{{ clearArmed ? 'Confirmar borrado' : 'Borrar historial local' }}</button>
      <button v-if="clearArmed" type="button" class="button" @click="clearArmed = false">Cancelar</button>
    </div>
  </dialog>
</template>
