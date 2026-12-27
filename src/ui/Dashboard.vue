<script setup lang="ts">
import { Activity, ArrowDownNarrowWide, ArrowRight, CircleAlert, CircleCheck, Clock3, GitBranch, Search, SlidersHorizontal, XCircle } from 'lucide-vue-next';
import { statuses } from '../shared/contracts.ts';
import { elapsed } from '../shared/projection.ts';
import type { RunSummary } from '../shared/projection.ts';
import { date, duration, statusName } from './display.ts';
import StatusBadge from './StatusBadge.vue';

defineProps<{ runs: RunSummary[]; stats: number[]; projects: { id: string; name: string }[];
  now: number; total: number; pageSize: number; loading: boolean }>();
const search = defineModel<string>('search', { required: true });
const project = defineModel<string>('project', { required: true });
const status = defineModel<string>('status', { required: true });
const sort = defineModel<string>('sort', { required: true });
const page = defineModel<number>('page', { required: true });
defineEmits<{ select: [id: string] }>();
const metrics = [
  { label: 'Activos', icon: Activity, tone: 'RUNNING' }, { label: 'Completados', icon: CircleCheck, tone: 'COMPLETED' },
  { label: 'Bloqueados', icon: CircleAlert, tone: 'BLOCKED' }, { label: 'Aprobaciones', icon: Clock3, tone: 'WAITING_HUMAN' },
  { label: 'Fallidos', icon: XCircle, tone: 'FAILED' },
];
</script>
<template>
  <section class="dashboard" aria-labelledby="dashboard-title">
    <div class="page-heading">
      <div><h1 id="dashboard-title">Ejecuciones</h1><p>Estado de los workflows de desarrollo por ticket.</p></div>
      <span class="count-tag">{{ total }} {{ total === 1 ? 'ejecución' : 'ejecuciones' }}</span>
    </div>
    <div class="metrics">
      <div v-for="(metric, index) in metrics" :key="metric.label" class="metric">
        <div class="metric-icon" :data-status="metric.tone"><component :is="metric.icon" :size="16" /></div>
        <strong>{{ stats[index] ?? '—' }}</strong><span>{{ metric.label }}</span>
      </div>
    </div>
    <div class="run-list">
      <div class="filters">
        <label class="search"><Search :size="17" /><input v-model="search" type="search" maxlength="200" placeholder="Buscar por ticket o título" aria-label="Buscar por ticket o título"></label>
        <label class="select-wrap"><SlidersHorizontal :size="15" /><select v-model="project" aria-label="Proyecto"><option value="">Proyectos</option><option v-for="item in projects" :key="item.id" :value="item.id">{{ item.name }}</option></select></label>
        <label class="select-wrap"><select v-model="status" aria-label="Estado"><option value="">Estados</option><option v-for="item in statuses" :key="item" :value="item">{{ statusName[item] }}</option></select></label>
        <label class="select-wrap sort"><ArrowDownNarrowWide :size="15" /><select v-model="sort" aria-label="Orden"><option value="activity">Actividad</option><option value="start">Fecha de inicio</option></select></label>
      </div>
      <div class="list-heading"><span>Ticket y repositorio</span><span>Estado</span><span>Progreso</span><span>Actividad</span><span></span></div>
      <p v-if="!runs.length" class="empty-list">{{ loading ? 'Cargando ejecuciones…' : 'No hay ejecuciones para estos filtros.' }}</p>
      <ul v-else>
        <li v-for="run in runs" :key="run.id">
          <button class="run-row" type="button" @click="$emit('select', run.id)">
            <span class="run-title">
              <span class="code-label">#{{ run.ticketId }} <span class="separator">/</span> {{ run.project || run.projectId }}</span>
              <strong>{{ run.title }}</strong>
              <span class="run-meta"><GitBranch :size="13" />{{ run.repository }} <span class="separator">/</span> {{ run.branch }}</span>
            </span>
            <span class="run-status"><StatusBadge :status="run.state" /><small v-if="run.activeAgent">{{ run.activeAgent }}<template v-if="run.pendingHuman"> · {{ run.pendingHuman }} pendiente{{ run.pendingHuman === 1 ? '' : 's' }}</template></small><small>{{ run.workflow }}</small></span>
            <span class="run-progress"><span>{{ run.completed }}/{{ run.total }} <small>etapas</small></span><progress :max="run.total" :value="run.completed" :aria-label="`Etapas completadas de #${run.ticketId}`"></progress></span>
            <span class="run-time"><span>{{ duration(elapsed(run.startedAt, run.endedAt, now)) }}</span><small>{{ date(run.updatedAt) }}</small><small v-if="run.startedAt">Inicio · {{ date(run.startedAt) }}</small></span>
            <ArrowRight class="row-arrow" :size="17" aria-hidden="true" />
          </button>
        </li>
      </ul>
      <div v-if="total > pageSize" class="pagination">
        <button class="button" :disabled="page <= 1" @click="page--">Anterior</button>
        <span>Página {{ page }} de {{ Math.ceil(total / pageSize) }}</span>
        <button class="button" :disabled="page * pageSize >= total" @click="page++">Siguiente</button>
      </div>
    </div>
  </section>
</template>
