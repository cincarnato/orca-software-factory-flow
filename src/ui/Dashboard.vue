<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ArrowUpRight, ArrowRight, Activity, Search, GitBranch, CircleCheck, CircleAlert, Clock3, Layers, XCircle } from 'lucide-vue-next';
import type { Ticket } from '../shared/model.ts';
import { states } from '../shared/model.ts';
import { date, duration, labels } from './display.ts';
import { external } from './transport.ts';
import StatusBadge from './StatusBadge.vue';

const props = defineProps<{ tickets: Ticket[]; now: number; loading: boolean }>();
const emit = defineEmits<{ select: [id: string] }>();
const search = ref(''), status = ref(''), project = ref(''), agent = ref(''), fromDate = ref(''), toDate = ref('');
const page = ref(1);
const pageSize = 24;
const projects = computed(() => [...new Set(props.tickets.flatMap(t => t.project ? [t.project] : []))].sort());
const agents = computed(() => [...new Set(props.tickets.flatMap(t => t.agents))].sort());
const filtered = computed(() => props.tickets.filter(t =>
  (!search.value || [t.title, t.number, t.project, ...t.agents].join(' ').toLowerCase().includes(search.value.trim().replace(/^#/, '').toLowerCase())) &&
  (!status.value || status.value === t.state) && (!project.value || project.value === t.project) &&
  (!agent.value || t.agents.includes(agent.value)) &&
  (!fromDate.value || (t.updated ?? 0) >= new Date(fromDate.value + 'T00:00:00').getTime()) &&
  (!toDate.value || (t.updated ?? Infinity) < new Date(toDate.value + 'T00:00:00').getTime() + 86_400_000)));
const counts = computed(() => [
  { label: 'Visibles', count: filtered.value.length, icon: Layers, state: 'unknown' },
  { label: 'En ejecución', count: filtered.value.filter(t => t.state === 'running').length, icon: Activity, state: 'running' },
  { label: 'Bloqueadas', count: filtered.value.filter(t => t.state === 'blocked' || t.state === 'corrections').length, icon: CircleAlert, state: 'blocked' },
  { label: 'Intervención humana', count: filtered.value.filter(t => t.state === 'human').length, icon: Clock3, state: 'human' },
  { label: 'Completadas', count: filtered.value.filter(t => t.state === 'completed').length, icon: CircleCheck, state: 'completed' },
  { label: 'Con errores', count: filtered.value.filter(t => t.state === 'error').length, icon: XCircle, state: 'error' },
]);
watch([search, status, project, agent, fromDate, toDate], () => { page.value = 1; });
watch(() => filtered.value.length, count => { page.value = Math.min(page.value, Math.max(1, Math.ceil(count / pageSize))); });
</script>
<template>
  <section aria-labelledby="tickets-title">
    <div class="page-heading"><div><h1 id="tickets-title">Tickets y tareas</h1><p>Seguimiento de las intervenciones observadas en Orca.</p></div></div>
    <div class="metrics metric-grid">
      <div v-for="metric in counts" :key="metric.label" class="metric"><div class="metric-icon" :data-status="metric.state"><component :is="metric.icon" :size="16" /></div><strong>{{ metric.count }}</strong><span>{{ metric.label }}</span></div>
    </div>
    <div class="filter-bar">
      <label class="search"><Search :size="16" /><input v-model="search" type="search" placeholder="Buscar ticket o texto" aria-label="Buscar ticket o texto"></label>
      <select v-model="project" aria-label="Proyecto"><option value="">Proyectos</option><option v-for="item in projects" :key="item" :value="item">{{ item }}</option></select>
      <select v-model="status" aria-label="Estado"><option value="">Estados</option><option v-for="item in states" :key="item" :value="item">{{ labels[item] }}</option></select>
      <select v-model="agent" aria-label="Agente"><option value="">Agentes</option><option v-for="item in agents" :key="item">{{ item }}</option></select>
      <label class="date-filter">Desde<input v-model="fromDate" type="date"></label><label class="date-filter">Hasta<input v-model="toDate" type="date"></label>
    </div>
    <p v-if="!filtered.length" class="empty-list">{{ loading ? 'Consultando Orca…' : tickets.length ? 'No hay tickets para estos filtros.' : 'Todavía no hay tickets o tareas asociados al Orchestrator. Consultá Comunicaciones para ver la actividad detectada.' }}</p>
    <div v-else class="ticket-grid">
      <article v-for="ticket in filtered.slice((page - 1) * pageSize, page * pageSize)" :key="ticket.id" class="ticket-card">
        <div class="card-top"><span class="code-label">{{ ticket.number ? '#' + ticket.number : 'Tarea libre' }}</span><StatusBadge :status="ticket.state" /></div>
        <h2><button class="text-button ticket-open" @click="emit('select', ticket.id)">{{ ticket.title }} <ArrowRight :size="15" /></button></h2>
        <div class="ticket-context"><GitBranch :size="14" /> {{ ticket.project ?? 'Proyecto sin identificar' }} · {{ ticket.environment.name }}</div>
        <p v-if="ticket.active.length" class="active-label">Activo · {{ ticket.active.join(', ') }}</p>
        <p v-else-if="ticket.latest" class="muted">Último resultado · {{ labels[ticket.latest] }}</p>
        <p v-if="ticket.stale" class="muted">Datos en caché</p>
        <ol v-if="ticket.agents.length" class="participants" aria-label="Agentes participantes"><li v-for="name in ticket.agents" :key="name">{{ name.replace(/^sf-/, '') }}</li></ol>
        <div class="card-foot"><span>{{ ticket.interventions }} {{ ticket.interventions === 1 ? 'intervención' : 'intervenciones' }} · {{ ticket.agents.length }} {{ ticket.agents.length === 1 ? 'agente' : 'agentes' }}</span><span>{{ duration(ticket.started, ticket.state === 'running' ? now : ticket.updated) }}</span></div>
        <div class="card-foot"><time>Actividad · {{ date(ticket.updated) }}</time><button v-if="ticket.url" class="text-button accent" @click="external(ticket.url)">Redmine <ArrowUpRight :size="13" /></button></div>
      </article>
    </div>
    <div v-if="filtered.length > pageSize" class="pagination"><button class="button" :disabled="page === 1" @click="page--">Anterior</button><span>Página {{ page }}</span><button class="button" :disabled="page * pageSize >= filtered.length" @click="page++">Siguiente</button></div>
  </section>
</template>
