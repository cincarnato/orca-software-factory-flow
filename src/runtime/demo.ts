import { randomUUID } from 'node:crypto';
import { FactoryEvent } from '../shared/contracts.ts';
import type { Event, WorkflowDefinition } from '../shared/contracts.ts';
import type { Store } from './store.ts';

const samples: Record<string, [string, string, string]> = {
  analysis: ['READY', 'Criterios de aceptación definidos', '## Alcance\n\n- Usar «Clásica», «Botánica» y «Contemporánea» en el selector.\n- Renombrar el grupo de colores a «Paleta de invitación».\n- Conservar las claves de las invitaciones guardadas.'],
  architecture: ['COMPLETED', 'Separar etiquetas e identificadores', '## Decisión\n\nResolver etiquetas desde el catálogo i18n. Las claves persistidas permanecen estables.\n\n| Capa | Cambio |\n| --- | --- |\n| Catálogo | Etiquetas nuevas |\n| API | Compatible |'],
  development: ['COMPLETED', 'Catálogo de invitaciones actualizado', '## Cambios\n\nActualicé las etiquetas en español y sus equivalentes en inglés.\n\n```json\n{"classic":"Clásica","botanical":"Botánica","modern":"Contemporánea"}\n```'],
  design: ['COMPLETED', 'Selector validado en dos tamaños', 'Revisé el selector de invitaciones en 390 y 1440 px. Ajusté el ancho de las tarjetas para que la etiqueta «Contemporánea» se lea completa.'],
  review: ['APPROVED', 'Compatibilidad de datos revisada', 'Verifiqué el diff de traducciones y la reutilización de las claves existentes. El cambio queda aprobado.'],
  qa: ['PASSED', 'Pruebas de regresión satisfactorias', '| Escenario | Resultado |\n| --- | --- |\n| Invitación existente | Aprobado |\n| Selector móvil | Aprobado |\n| Cambio de idioma | Aprobado |'],
  documentation: ['COMPLETED', 'Manual de invitaciones actualizado', 'Agregué la nomenclatura del selector y una nota de compatibilidad en la guía de edición.'],
  deployment: ['COMPLETED', 'Entrega preparada en staging', 'Validé el build de staging y registré el procedimiento de reversión. El despliegue productivo queda sujeto al flujo habitual.'],
};
const examples = [
  ['1758', 'Renombrar diseños de invitación y paleta de colores', 'review-live'],
  ['1762', 'Validar plantillas de invitación existentes', 'success'],
  ['1765', 'Confirmar nomenclatura de eventos privados', 'wait'],
  ['1768', 'Ajustar catálogo de paletas por temporada', 'review'],
  ['1771', 'Corregir contraste en invitaciones móviles', 'qa'],
  ['1774', 'Revisar compatibilidad de etiquetas antiguas', 'exhausted'],
  ['1776', 'Actualizar el nombre de la paleta neutra', 'skip'],
  ['1780', 'Recuperar la vista de confirmación', 'failed'],
  ['1783', 'Revisar traducción del selector', 'blocked'],
  ['1786', 'Ajustar metadatos del catálogo', 'simultaneous'],
];

export function seedDemo(store: Store, workflow: WorkflowDefinition, now = Date.now()) {
  const advance: (() => void)[] = [];
  for (const [index, [ticketId, title, scenario]] of examples.entries()) {
    const run = randomUUID();
    let time = now - (index * 27 + 29) * 60_000;
    const emit = (event: Event['event'], payload: unknown, fields = {}) => {
      time += 27_000;
      store.append(FactoryEvent.parse({ schemaVersion: 1, eventId: randomUUID(), workflowRunId: run,
        projectId: 'demo', timestamp: new Date(Math.min(time, Date.now())).toISOString(), event, payload, ...fields }));
    };
    const requirement = `## #${ticketId} · ${title}\n\nConservar las invitaciones existentes y validar el selector desde un dispositivo móvil.`;
    emit('workflow.created', { workflowId: workflow.id, ticketId, title, project: 'Invitaciones',
      repository: 'studio/invitaciones', branch: `feature/${ticketId}-invitaciones`, requirement });
    emit('workflow.started', {});
    const counts = new Map<string, number>();
    const createAttempt = (stepId: string) => {
      const attempt = (counts.get(stepId) ?? 0) + 1;
      counts.set(stepId, attempt);
      const agentId = stepId === 'orchestrator' ? workflow.orchestrator.agent : workflow.steps.find(step => step.id === stepId)!.agent;
      return { stepId, agentId, attempt, attemptId: randomUUID() };
    };
    const lead = createAttempt('orchestrator');
    emit('agent.started', { input: requirement, orca: { provider: 'Codex', model: 'Modelo de demostración' } }, lead);
    const demoInput: Record<string, string> = {
      analysis: requirement, architecture: samples.analysis[2], development: samples.architecture[2],
      design: samples.development[2], review: samples.development[2], qa: samples.review[2],
      documentation: samples.qa[2], deployment: samples.documentation[2],
    };
    let development = '';
    const finish = (attempt: ReturnType<typeof createAttempt>, kind: 'agent.completed' | 'agent.rejected' | 'agent.failed' = 'agent.completed') => {
      const [result, summary, output] = samples[attempt.stepId];
      emit(kind, kind === 'agent.completed' ? { result, summary, output } :
        { result: kind === 'agent.rejected' ? 'REJECTED' : 'FAILED',
          summary: 'Se detectó una regresión durante la validación',
          output: '## Hallazgo\n\nEl selector muestra la clave interna si la traducción falta. Agregar fallback al idioma principal y validar una invitación guardada.' }, attempt);
    };
    const request = (stepId: string, question: string, attemptId?: string) => emit('human.required', {
      interactionId: randomUUID(), stepId, attemptId, question, context: requirement,
      reason: 'La decisión afecta a invitaciones publicadas.',
      options: ['Conservar el texto histórico', 'Aplicar etiquetas a todas las invitaciones'],
      recommendation: 'Conservar el texto histórico en invitaciones ya publicadas.',
    });
    let done = true;
    for (const step of workflow.steps) {
      if (step.id === 'architecture' && scenario === 'skip') {
        emit('agent.skipped', { reason: 'Ajuste de texto cubierto por el catálogo existente.' }, { stepId: step.id, agentId: step.agent });
        continue;
      }
      let attempt = createAttempt(step.id);
      if (step.id === 'development') development = attempt.attemptId;
      emit('agent.started', { input: demoInput[step.id], summary: `Revisando el contexto de ${step.name}` }, attempt);
      if (scenario === 'wait' && step.id === 'analysis') {
        emit('agent.completed', { result: 'NEEDS_CLARIFICATION', summary: 'Falta confirmar etiquetas de eventos privados',
          output: 'Solicité confirmación sobre las invitaciones ya publicadas.' }, attempt);
        request(step.id, '¿Qué etiqueta debemos mantener en las invitaciones privadas publicadas?', attempt.attemptId);
        done = false;
        break;
      }
      if ((scenario === 'simultaneous' && step.id === 'design') || (scenario === 'review-live' && step.id === 'review')) {
        emit('agent.progress', { activity: step.id === 'review' ?
          'Verificando traducciones y compatibilidad de claves.' : 'Verificando el selector y su contraste en modo oscuro.' }, attempt);
        const liveAttempt = attempt;
        advance.push(() => {
          time = Date.now();
          emit('agent.progress', { activity: 'Validación del último artefacto recibida.' }, liveAttempt);
        });
        done = false;
        break;
      }
      if (scenario === 'blocked' && step.id === 'development') {
        emit('agent.progress', { activity: 'Staging no responde a la comprobación de disponibilidad.', state: 'BLOCKED' }, attempt);
        done = false;
        break;
      }
      if (scenario === 'failed' && step.id === 'qa') {
        finish(attempt, 'agent.failed');
        emit('workflow.failed', { summary: 'La suite se interrumpió antes de validar el selector.' });
        done = false;
        break;
      }
      if ((step.id === 'review' && ['review', 'exhausted'].includes(scenario)) || (step.id === 'qa' && scenario === 'qa')) {
        for (let cycle = 0; cycle < (scenario === 'exhausted' ? 2 : 1); cycle++) {
          finish(attempt, 'agent.rejected');
          const fix = createAttempt('development');
          emit('agent.retrying', { requestedBy: step.id, previousAttemptId: development, rejectionAttemptId: attempt.attemptId,
            reason: 'El fallback de traducción debe preservar las claves antiguas.' }, fix);
          development = fix.attemptId;
          emit('agent.started', { input: 'Agregar fallback al idioma principal para invitaciones guardadas y volver a ejecutar la validación.' }, fix);
          finish(fix);
          attempt = createAttempt(step.id);
          emit('agent.started', { input: 'Reevaluar la corrección con una invitación publicada antes del cambio.' }, attempt);
        }
        if (scenario === 'exhausted') {
          finish(attempt, 'agent.rejected');
          request('orchestrator', 'Se alcanzó el límite de revisión. ¿Qué compatibilidad debe priorizarse?');
          done = false;
          break;
        }
      }
      finish(attempt);
    }
    if (done) {
      const summary = 'Selector publicado en staging. Las traducciones y los datos persistidos pasaron las pruebas de regresión.';
      emit('agent.completed', { summary, output: summary }, lead);
      emit('workflow.completed', { summary, output: `## Entrega\n\n${summary}` });
    }
  }
  return () => advance.forEach(update => update());
}
