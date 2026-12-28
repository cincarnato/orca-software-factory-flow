<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ArrowRight, MessageSquare, Search } from 'lucide-vue-next';
import type { Communication, Model } from '../shared/model.ts';
import { date, excerpt } from './display.ts';
const props = defineProps<{ model: Model; environment: string }>();
const emit = defineEmits<{ inspect: [Communication]; workflow: [ticket: string, execution?: string, intervention?: string]; worker: [environment: string, id: string] }>();
const search = ref(''), agent = ref(''), from = ref(''), to = ref(''), ticket = ref(''), run = ref(''), type = ref(''), scope = ref('');
const showTechnical = ref(false), page = ref(1);
const available = computed(() => props.model.communications.filter(m => props.environment === 'all' || props.environment === m.environment.id));
const names = (field: 'from' | 'to') => computed(() => [...new Set(available.value.map(m => m[field]))].sort());
const senders = names('from'), recipients = names('to');
const types = computed(() => [...new Set(available.value.map(m => m.message.type))].sort());
const agents = computed(() => [...new Set(props.model.tickets.flatMap(t => [t.executions[0]?.coordinator, ...t.agents]).filter(Boolean))].sort());
const tickets = computed(() => new Map(props.model.tickets.map(t => [t.id, t])));
const filtered = computed(() => {
  const match = search.value.trim().toLowerCase(), ticketQuery = ticket.value.trim().replace(/^#/, '');
  return available.value.filter(m => {
    const original = m.message;
    return (showTechnical.value || type.value || !['heartbeat', 'worker_done', 'tool', 'internal'].includes(original.type)) &&
      (!type.value || type.value === original.type) && (!scope.value || (scope.value === 'linked') === !!m.ticket) &&
      (!from.value || from.value === m.from) && (!to.value || to.value === m.to) && (!agent.value || [m.from, m.to].includes(agent.value)) &&
      (!ticketQuery || (m.ticket && tickets.value.get(m.ticket)?.number?.includes(ticketQuery))) &&
      (!run.value || original.run?.includes(run.value.trim())) &&
      (!match || [m.from, m.to, original.subject, original.body].join(' ').toLowerCase().includes(match));
  });
});
watch([search, agent, from, to, ticket, run, type, scope, showTechnical, () => props.environment], () => { page.value = 1; });
watch(() => filtered.value.length, n => { page.value = Math.min(page.value, Math.max(1, Math.ceil(n / 30))); });
const workers = computed(() => props.model.workers.filter(w => props.environment === 'all' || props.environment === w.environment.id));
</script>
<template>
  <section aria-labelledby="comms-title">
    <div class="page-heading"><div><h1 id="comms-title">Comunicaciones</h1><p>Mensajes de orquestación del entorno seleccionado.</p></div><span class="count-tag">{{ filtered.length }} mensajes</span></div>
    <div class="filter-bar">
      <label class="search"><Search :size="16" /><input v-model="search" type="search" placeholder="Buscar en mensajes" aria-label="Buscar en mensajes"></label>
      <select v-model="agent" aria-label="Agente"><option value="">Agentes</option><option v-for="item in agents" :key="item">{{ item }}</option></select>
      <select v-model="from" aria-label="Emisor"><option value="">Emisores</option><option v-for="item in senders" :key="item">{{ item }}</option></select>
      <select v-model="to" aria-label="Destinatario"><option value="">Destinatarios</option><option v-for="item in recipients" :key="item">{{ item }}</option></select>
      <select v-model="type" aria-label="Tipo de mensaje"><option value="">Tipos</option><option v-for="item in types" :key="item">{{ item }}</option></select>
      <select v-model="scope" aria-label="Asociación"><option value="">Asociación</option><option value="linked">Asociados</option><option value="unlinked">Actividad sin asociar</option></select>
      <input v-model="ticket" aria-label="Número de ticket" placeholder="Número de ticket">
      <input v-model="run" aria-label="Run" placeholder="ID de Run">
      <label class="checkbox-filter"><input v-model="showTechnical" type="checkbox"> Mostrar mensajes técnicos</label>
    </div>
    <p v-if="!filtered.length" class="empty-list">No hay mensajes para estos filtros.</p>
    <ol v-else class="message-list">
      <li v-for="row in filtered.slice((page - 1) * 30, page * 30)" :key="row.environment.id + row.message.id">
        <button class="message-open" @click="emit('inspect', row)">
          <MessageSquare :size="16" /><span><strong>{{ row.message.subject || 'Mensaje sin asunto' }}</strong><small>{{ row.from }} → {{ row.to }}</small>
            <span class="message-preview">{{ excerpt(row.message.body) || 'Cuerpo no disponible' }}</span></span><span class="message-time"><time>{{ date(row.message.at) }}</time><small>{{ row.message.type }} · {{ row.environment.name }}</small>
            <small v-if="row.message.read !== undefined">{{ row.message.read ? 'Leído' : 'Sin leer' }}</small></span>
        </button>
        <button v-if="row.ticket" class="text-button accent message-link" @click="emit('workflow', row.ticket, row.execution, row.intervention)">{{ tickets.get(row.ticket)?.number ? '#' + tickets.get(row.ticket)?.number : 'Ver tarea' }} <ArrowRight :size="13" /></button>
      </li>
    </ol>
    <div v-if="filtered.length > 30" class="pagination"><button class="button" :disabled="page < 2" @click="page--">Anterior</button><span>Página {{ page }}</span><button class="button" :disabled="page * 30 >= filtered.length" @click="page++">Siguiente</button></div>
    <details v-if="workers.length" class="unlinked">
      <summary>Workers sin asociar · {{ workers.length }}</summary>
      <button v-for="item in workers" :key="item.environment.id + item.worker.id" class="button" @click="emit('worker', item.environment.id, item.worker.id)">{{ item.worker.title || item.worker.id }}</button>
    </details>
  </section>
</template>
