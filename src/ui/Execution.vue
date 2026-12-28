<script setup lang="ts">
import { computed } from 'vue';
import { ArrowLeft, ArrowUpRight, FileText, GitBranch, Layers, Waypoints } from 'lucide-vue-next';
import type { Execution, Intervention, Ticket, WorkerView } from '../shared/model.ts';
import { confidenceLabel, date, duration, excerpt, labels } from './display.ts';
import type { InterventionTab } from './display.ts';
import { external } from './transport.ts';
import StatusBadge from './StatusBadge.vue';

const props = defineProps<{ ticket: Ticket; now: number; visibleTabs: InterventionTab[] }>();
const active = defineModel<string>({ required: true });
const emit = defineEmits<{ back: []; inspect: [Intervention, InterventionTab]; original: [Execution]; worker: [WorkerView] }>();
const flow = computed(() => props.ticket.executions.find(ex => ex.id === active.value) ?? props.ticket.executions[0]);
</script>
<template>
  <section v-if="flow" aria-labelledby="ticket-title">
    <div class="breadcrumbs"><button class="text-button" @click="emit('back')"><ArrowLeft :size="15" /> Tickets y tareas</button><span>/</span><span>{{ ticket.number ? '#' + ticket.number : 'Tarea libre' }}</span></div>
    <div class="ticket-header"><div class="ticket-heading">
      <div class="ticket-id"><StatusBadge :status="ticket.state" /><span v-if="ticket.latest">Último resultado · {{ labels[ticket.latest] }}</span></div>
      <h1 id="ticket-title">{{ ticket.title }}</h1>
      <div class="ticket-meta"><span><GitBranch :size="15" /> {{ ticket.project ?? 'Proyecto sin identificar' }} · {{ ticket.environment.name }}</span></div>
    </div><div class="ticket-actions">
      <button v-if="ticket.url" class="button" @click="external(ticket.url)">Redmine <ArrowUpRight :size="14" /></button>
      <button v-if="flow.original" class="button" @click="emit('original', flow)"><FileText :size="14" /> Requerimiento original</button>
    </div></div>
    <div class="execution-summary">
      <div><span>Inicio</span><strong>{{ date(flow.at) }}</strong></div><div><span>Última actividad</span><strong>{{ date(flow.updated) }}</strong></div>
      <div><span>Duración observada</span><strong>{{ duration(flow.at, ticket.state === 'running' ? now : flow.updated) }}</strong></div>
      <div><span>Intervenciones</span><strong>{{ flow.interventions.length }} · {{ new Set(flow.interventions.map(item => item.agent)).size }} agentes</strong></div>
    </div>
    <label v-if="ticket.executions.length > 1" class="execution-picker">Ejecución<select v-model="active" aria-label="Ejecución">
      <option v-for="(execution, index) in ticket.executions" :key="execution.id" :value="execution.id">{{ ticket.executions.length - index }} · {{ date(execution.at) }}</option>
    </select></label>
    <div class="supervisor">
      <div class="supervisor-icon"><Waypoints :size="22" /></div><div class="supervisor-main"><h2>{{ flow.coordinator }}</h2><p>Coordinador</p>
      <small>{{ flow.original ? 'Requerimiento original disponible' : 'Requerimiento original no recuperado' }}</small></div>
    </div>
    <div class="section-heading"><h2>Flujo observado</h2></div>
    <p v-if="!flow.interventions.length" class="empty-list">Sin intervenciones identificables para esta ejecución.</p>
    <ol v-else class="timeline">
      <li v-for="i in flow.interventions" :key="i.id" :data-relation="i.predecessor ? i.confidence : 'unassociated'" class="timeline-row">
        <article class="stage-card" :class="{ 'stage-active': i.state === 'running' }" :aria-label="'Intervención ' + i.number + ' · ' + i.agent">
          <div class="card-top"><div class="stage-top-label"><span class="stage-icon"><Layers :size="17" /></span><div><span class="stage-number">Intervención {{ i.number }}</span><h3>{{ i.agent }}</h3></div></div><StatusBadge :status="i.state" /></div>
          <span v-if="i.role" class="muted stage-role" :title="i.role">{{ excerpt(i.role, 75) }}</span>
          <strong class="intervention-title">{{ i.title }}</strong>
          <p>{{ excerpt(i.input?.body || i.output?.body) || 'Contenido histórico no recuperado.' }}</p>
          <div class="stage-data"><span>Inicio {{ date(i.started) }}</span><span>Fin {{ date(i.ended) }}</span><span>{{ duration(i.started, i.ended ?? (i.state === 'running' ? now : undefined)) }}</span></div>
          <div class="stage-tags"><span v-if="i.retry">Reintento</span><span v-if="i.parallel">En paralelo</span><span v-if="i.confidence !== 'confirmed'">{{ confidenceLabel[i.confidence] }}</span><span v-if="i.model">{{ i.model }}</span><span v-if="i.effort">{{ i.effort }}</span></div>
          <div class="stage-actions">
            <button v-for="item in visibleTabs" :key="item" @click="emit('inspect', i, item)">
              {{ item === 'Conversación' ? 'Mensajes' : item === 'Metadatos' ? 'Detalles' : item }}
              <template v-if="item === 'Workers'"> · {{ i.workers.length }}</template>
            </button>
          </div>
        </article>
      </li>
    </ol>
    <section v-if="flow.workers.length" class="unlinked"><h2>Workers sin intervención confirmada</h2>
      <button v-for="worker in flow.workers" :key="worker.id" class="button" @click="emit('worker', worker)">{{ worker.title ?? worker.id }}</button></section>
  </section>
</template>
