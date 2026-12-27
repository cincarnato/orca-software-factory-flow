<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { CornerDownLeft, ArrowLeft, ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, CircleDot, Crosshair, Expand, FileText, GitBranch, GitPullRequest, LayoutList, Maximize, Minus, Plus, TextAlignStart, Waypoints } from 'lucide-vue-next';
import type { RunDetail } from '../shared/projection.ts';
import { elapsed } from '../shared/projection.ts';
import { agentIcon, date, duration } from './display.ts';
import StatusBadge from './StatusBadge.vue';

const props = defineProps<{ run: RunDetail; now: number; selected?: string; supervisorLive?: boolean; native: boolean }>();
const emit = defineEmits<{ back: []; select: [step: string, tab?: string, attempt?: string]; content: [title: string, text?: string]; trace: []; focus: []; external: [url: string] }>();
const layout = ref<'auto' | 'vertical' | 'horizontal'>('auto');
const zoom = ref(100);
const follow = ref(false);
const expanded = ref(false);
const canvas = ref<HTMLElement>();
const actual = computed(() => props.run.activeStep && props.run.workflow.steps.find(step => step.id === props.run.activeStep));
const returns = computed(() => props.run.stages.flatMap(stage => stage.attempts.flatMap(attempt => attempt.retry ? [{
  id: attempt.id, target: props.run.workflow.steps.find(step => step.id === stage.id)?.name ?? stage.id,
  from: props.run.workflow.steps.find(step => step.id === attempt.retry?.requestedBy)?.name ?? attempt.retry.requestedBy,
  stepId: stage.id, reason: attempt.retry.reason, number: attempt.number,
}] : [])));
const pending = computed(() => props.run.endedAt ? [] : props.run.humans.filter(human => !human.response));
function center() {
  const active = canvas.value?.querySelector<HTMLElement>('[data-active="true"]');
  if (active && canvas.value) {
    const box = canvas.value.getBoundingClientRect();
    const card = active.getBoundingClientRect();
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    const horizontal = canvas.value.scrollWidth > canvas.value.clientWidth;
    if (horizontal) canvas.value.scrollBy({ left: card.left - box.left - (box.width - card.width) / 2, behavior });
    else active.scrollIntoView({ block: 'nearest', behavior });
  }
}
function pan(direction: number) {
  if (!canvas.value) return;
  canvas.value.scrollBy({ left: direction * canvas.value.clientWidth * .7,
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}
function fit() {
  const columns = Math.max(1, props.run.workflow.steps.length);
  const width = canvas.value?.clientWidth ?? 1000;
  const scale = Math.min(100, Math.floor(width / (columns * 223 + 40) * 100));
  if (scale < 65) { layout.value = 'vertical'; zoom.value = 100; }
  else { layout.value = 'horizontal'; zoom.value = scale; }
}
watch(() => props.run.activeStep, async () => {
  if (follow.value && !props.selected) { await nextTick(); center(); }
});
</script>
<template>
  <section class="execution" aria-labelledby="ticket-title">
    <div class="breadcrumbs"><button class="text-button" @click="emit('back')"><ArrowLeft :size="15" /> Ejecuciones</button><span>/</span><span>#{{ run.ticketId }}</span></div>
    <div class="ticket-header">
      <div class="ticket-heading">
        <div class="ticket-id">
          <button v-if="run.redmineUrl" class="text-button accent" @click="emit('external', run.redmineUrl)"><span>#{{ run.ticketId }}</span><ArrowUpRight :size="13" /></button>
          <span v-else class="accent">#{{ run.ticketId }}</span><StatusBadge :status="run.state" />
        </div>
        <h1 id="ticket-title">{{ run.title }}</h1>
        <div class="ticket-meta"><span><GitPullRequest :size="15" />{{ run.project || run.projectId }} / {{ run.repository }}</span><span><GitBranch :size="15" />{{ run.branch }}</span></div>
      </div>
      <div class="ticket-actions">
        <button v-if="run.tracePath" class="button" @click="emit('trace')"><FileText :size="16" /> Trazabilidad</button>
        <button v-if="supervisorLive" class="button" @click="emit('focus')"><ArrowUpRight :size="16" /> Sesión de Orca</button>
      </div>
    </div>
    <div class="execution-summary">
      <div><span>Workflow</span><strong>{{ run.workflow.name }} <small>v{{ run.workflow.version }}</small></strong></div>
      <div><span>Progreso</span><strong>{{ run.completed }} de {{ run.total }} etapas</strong><progress :max="run.total" :value="run.completed" aria-label="Progreso de la ejecución"></progress></div>
      <div><span>Tiempo total</span><strong>{{ duration(elapsed(run.startedAt, run.endedAt, now)) }}</strong></div>
      <div><span>Inicio</span><strong>{{ date(run.startedAt) }}</strong></div>
    </div>

    <div v-for="human in pending" :key="human.interactionId" class="human-banner">
      <CircleDot :size="21" />
      <div><h2>Intervención humana · {{ human.stepId === 'orchestrator' ? run.workflow.orchestrator.name : run.workflow.steps.find(step => step.id === human.stepId)?.name }}</h2>
        <p>{{ human.question }}</p><small v-if="human.reason">{{ human.reason }}</small>
      </div>
      <button class="button" @click="emit('select', human.stepId, 'Actividad', human.attemptId)">Ver solicitud <ChevronDown :size="15" /></button>
    </div>

    <section class="supervisor" aria-label="Orchestrator">
      <div class="supervisor-icon"><component :is="agentIcon(run.workflow.orchestrator.icon)" :size="23" /></div>
      <div class="supervisor-main">
        <div><h2>{{ run.workflow.orchestrator.name }}</h2><StatusBadge :status="run.stages[0].state" /></div>
        <p>{{ actual ? `Supervisando ${actual.name}` : run.summary || 'Supervisión del workflow' }}</p>
        <small>{{ run.orca?.model ? run.orca.model + ' · ' : '' }}{{ duration(elapsed(run.startedAt, run.endedAt, now)) }} · Última actividad {{ date(run.stages[0].attempts.at(-1)?.lastAt ?? run.updatedAt) }}</small>
      </div>
      <div class="supervisor-actions">
        <button v-if="run.requirement" class="button" @click="emit('content', 'Requerimiento original', run.requirement)">Requerimiento</button>
        <button v-if="run.finalOutput || run.summary" class="button" @click="emit('content', 'Resumen final', run.finalOutput || run.summary)">Resumen final</button>
        <button class="button" @click="emit('select', 'orchestrator')">Detalles <ArrowUpRight :size="14" /></button>
      </div>
    </section>

    <section class="flow-section" :class="{ 'flow-full': expanded }" aria-label="Flujo de agentes" @keydown.esc="expanded = false">
      <div class="flow-heading">
        <div><h2><Waypoints :size="20" /> Flujo de agentes</h2><p>{{ run.workflow.steps.length }} etapas · {{ returns.length }} correcciones registradas</p></div>
        <div class="flow-tools" aria-label="Controles del flujo">
          <button class="icon-button" :aria-pressed="layout === 'vertical'" title="Alternar orientación" aria-label="Alternar orientación" @click="layout = layout === 'vertical' ? 'horizontal' : 'vertical'"><LayoutList :size="16" /></button>
          <button class="icon-button optional-tool" title="Desplazar a la izquierda" aria-label="Desplazar a la izquierda" :disabled="layout === 'vertical'" @click="pan(-1)"><ChevronLeft :size="16" /></button>
          <button class="icon-button optional-tool" title="Desplazar a la derecha" aria-label="Desplazar a la derecha" :disabled="layout === 'vertical'" @click="pan(1)"><ChevronRight :size="16" /></button>
          <button class="icon-button optional-tool" title="Alejar" aria-label="Alejar" :disabled="zoom <= 65" @click="zoom = Math.max(65, zoom - 10)"><Minus :size="15" /></button>
          <button class="icon-button optional-tool" title="Acercar" aria-label="Acercar" :disabled="zoom >= 140" @click="zoom = Math.min(140, zoom + 10)"><Plus :size="15" /></button>
          <button class="icon-button" title="Ajustar a pantalla" aria-label="Ajustar a pantalla" @click="fit"><Maximize :size="15" /></button>
          <button class="icon-button" title="Centrar agente activo" aria-label="Centrar agente activo" :disabled="!run.activeStep" @click="center"><Crosshair :size="17" /></button>
          <button class="icon-button optional-tool" title="Seguir al agente activo" aria-label="Seguir al agente activo" :aria-pressed="follow" @click="follow = !follow; if (follow && !selected) center()"><TextAlignStart :size="16" /></button>
          <button class="icon-button" :aria-label="expanded ? 'Cerrar pantalla completa' : 'Pantalla completa'" :title="expanded ? 'Cerrar pantalla completa' : 'Pantalla completa'" :aria-pressed="expanded" @click="expanded = !expanded"><Expand :size="16" /></button>
        </div>
      </div>
      <div ref="canvas" class="canvas" :data-layout="layout" tabindex="0" aria-label="Secuencia desplazable de agentes">
        <ol class="stages" :style="{ zoom: zoom / 100, '--stage-count': run.workflow.steps.length }">
          <li v-for="(step, index) in run.workflow.steps" :key="step.id" :data-step="step.id" :data-stage="run.stages[index + 1].state" :data-active="run.activeStep === step.id">
            <article class="stage-card" :class="{ 'stage-selected': selected === step.id }" :aria-label="step.name">
              <div class="stage-top">
                <div class="stage-icon"><component :is="agentIcon(step.icon)" :size="18" /></div>
                <span class="stage-number">{{ String(index + 1).padStart(2, '0') }}</span>
              </div>
              <button class="stage-title" @click="emit('select', step.id)">{{ step.name }}</button>
              <StatusBadge :status="run.stages[index + 1].state" />
              <p>{{ run.stages[index + 1].attempts.at(-1)?.summary || run.stages[index + 1].skipped || '—' }}</p>
              <div class="stage-data"><span>{{ duration(elapsed(run.stages[index + 1].attempts.at(-1)?.startedAt, run.stages[index + 1].attempts.at(-1)?.endedAt ?? run.endedAt, now)) }}</span><span>{{ run.stages[index + 1].attempts.length }} int.<template v-if="run.stages[index + 1].cycles"> · {{ run.stages[index + 1].cycles }}/{{ run.stages[index + 1].maxCycles }} corr.</template></span></div>
              <small v-if="run.stages[index + 1].maxCycles !== undefined && run.stages[index + 1].cycles > 0 && run.stages[index + 1].cycles >= (run.stages[index + 1].maxCycles ?? 0) && run.stages[index + 1].state !== 'COMPLETED'" class="limit-note">Límite de correcciones alcanzado</small>
              <div v-if="run.stages[index + 1].attempts.at(-1)?.result" class="stage-result" :data-result="run.stages[index + 1].attempts.at(-1)?.result">{{ run.stages[index + 1].attempts.at(-1)?.result }}</div>
              <div class="stage-actions">
                <button @click="emit('select', step.id, 'Entrada')">Entrada</button>
                <button @click="emit('select', step.id, 'Salida')">Salida</button>
                <button v-if="native && run.stages[index + 1].attempts.at(-1)?.orca?.sessionId" aria-label="Consultar sesión en Orca" title="Consultar sesión en Orca" @click="emit('select', step.id, 'Ejecución')"><ArrowUpRight :size="15" /></button>
              </div>
            </article>
          </li>
        </ol>
      </div>
      <div v-if="returns.length" class="returns" aria-label="Retornos por corrección">
        <button v-for="item in returns" :key="item.id" class="return" :title="item.reason" @click="emit('select', item.stepId, 'Actividad', item.id)"><CornerDownLeft :size="14" /><span>{{ item.from }} → {{ item.target }} · intento {{ item.number }}</span></button>
      </div>
    </section>
    <details v-if="run.humans.some(human => human.response)" class="response-history">
      <summary>Respuestas confirmadas</summary>
      <div v-for="human in run.humans.filter(item => item.response)" :key="human.interactionId"><strong>{{ human.question }}</strong><p>{{ human.response?.answer }}</p><small>{{ human.response?.actor }} · {{ date(human.response?.respondedAt) }}</small></div>
    </details>
  </section>
</template>
