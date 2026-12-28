import type { EnvironmentData, Message, Worker } from '../../src/shared/model.ts';
import { bot, message, normalized, run, session, worker } from '../../src/shared/normalize.ts';

// Structural fixture based on the reported sequence 113–130. Identifiers and message bodies are synthetic.
const stamp = (sequence: number) => new Date(Date.UTC(2026, 11, 27, 10, sequence - 110)).toISOString();
const orcaSession = (id: string) => 'orca_session_id:fixture-' + id;
const baseRun = 'run_fixture_1778';
const bots = [
  ['orchestrator', 'Coordinación de entrega'], ['software-developer', 'Implementación de cambios'],
  ['code-reviewer', 'Revisión de código'], ['qa-engineer', 'Validación funcional'],
  ['technical-writer', 'Documentación técnica'], ['devops', 'Entrega a entornos'],
];
function handoff(sequence: number, name: string, direction: 'send' | 'return', subject: string, body: string) {
  const from = direction === 'send' ? 'orchestrator' : name;
  return {
    id: `msg_fixture_${sequence}`, run_id: baseRun, delivery_contract: 'current_delivery',
    from_handle: orcaSession(from), to_handle: direction === 'send' ? orcaSession(name) : 'run:' + baseRun,
    subject: 'Redmine 1778 · ' + subject, body, type: 'handoff', priority: 'normal',
    thread_id: null, read: 1, sequence, created_at: stamp(sequence), delivered_at: stamp(sequence),
    payload: JSON.stringify({ botRequest: { from: 'sf-' + from, for: 'your owner', kind: 'handoff: the job is yours now' } }),
  };
}
function report(sequence: number, id: string, runId: string, subject: string) {
  return { id: 'msg_fixture_' + sequence, run_id: runId, from_handle: 'structworker_fixture_reused',
    to_handle: 'run:' + runId, subject, body: 'Verificación de aceptación realizada dentro del workspace.', type: 'worker_done',
    sequence, created_at: stamp(sequence), thread_id: null, read: 1,
    payload: { taskId: 'task_' + id, dispatchId: id, outcome: 'succeeded', filesModified: ['docs/validation.md'],
      reportPath: 'docs/validation.md', workerSettings: { model: 'codex', effort: 'medium' } } };
}
function owner(sequence: number) {
  return { id: 'msg_fixture_' + sequence, run_id: baseRun, from_handle: orcaSession('orchestrator'), to_handle: 'owner:fixture',
    subject: 'Redmine 1778 · Avance para el propietario', body: 'Informaré cuando el entorno esté validado.', type: 'status',
    sequence, created_at: stamp(sequence), thread_id: null, payload: null };
}
export const longBody = '# Informe de validación\n\n| Prueba | Resultado |\n|---|---|\n| Integración | Correcta |\n\n```ts\nconst outcome = true;\n```\n\n' +
  Array.from({ length: 86 }, (_, i) => `- Caso ${i + 1}: se comparó la salida con la configuración esperada.\n`).join('') +
  '\nRESULTADO AL FINAL DEL MENSAJE\n\n<script>window.__injected = true</script>\n\n[Enlace externo](https://example.test/reference)';
export const rawMessages = [
  handoff(113, 'software-developer', 'return', 'COMPLETED · Corrección verificada', 'Se verificó la corrección antes de solicitar revisión.'),
  handoff(114, 'code-reviewer', 'send', 'Revisar la corrección', 'Revisá el cambio y contrastá el comportamiento con el requerimiento.'),
  handoff(115, 'code-reviewer', 'return', 'Cambio verificado aprobado para QA', 'La revisión está aprobada.'),
  handoff(116, 'qa-engineer', 'send', 'Validar el comportamiento en QA', 'Probá la integración y documentá los escenarios revisados.'),
  report(117, 'ctx_qa_one', 'run_fixture_qa', 'Validaciones de aceptación'),
  report(118, 'ctx_qa_two', 'run_fixture_qa', 'Verificación de regresión'),
  handoff(119, 'qa-engineer', 'return', 'QA funcional APROBADO', longBody),
  handoff(120, 'technical-writer', 'send', 'Verificar documentación de entrega', 'Revisá el procedimiento para la activación.'),
  report(121, 'ctx_docs', 'run_fixture_docs', 'Revisión documental'),
  handoff(122, 'technical-writer', 'return', 'COMPLETED · Documentación verificada', 'Se verificó el procedimiento de activación.'),
  handoff(123, 'devops', 'send', 'Validar entrega en Develop', 'Verificá si se puede activar la release del entorno.'),
  handoff(124, 'devops', 'return', 'BLOQUEADO · Activación pendiente', 'La publicación está bloqueada por una validación del entorno.'),
  owner(125),
  handoff(126, 'devops', 'send', 'Integrar cambios y verificar activación', 'Integrá los cambios y revisá el estado de la publicación.'),
  handoff(127, 'devops', 'return', 'Integración realizada, activación bloqueada', 'Resultado: BLOQUEADO por una validación del entorno.'),
  owner(128),
  handoff(129, 'devops', 'send', 'Activar la release', 'Validá la última comprobación y activá la release.'),
  handoff(130, 'devops', 'return', 'SUCCESS en Develop', 'La activación terminó correctamente.'),
];

export function fixture(now = Date.parse('2026-12-27T10:30:00Z')): EnvironmentData {
  const workers: Worker[] = normalized([
    { dispatchId: 'ctx_qa_one', taskId: 'task_ctx_qa_one', runId: 'run_fixture_qa', workerState: 'succeeded', agentTerminalHandle: 'structworker_fixture_reused' },
    { dispatchId: 'ctx_qa_two', taskId: 'task_ctx_qa_two', runId: 'run_fixture_qa', workerState: 'succeeded', agentTerminalHandle: 'structworker_fixture_reused' },
    { dispatchId: 'ctx_docs', taskId: 'task_ctx_docs', runId: 'run_fixture_docs', workerState: 'succeeded', agentTerminalHandle: 'structworker_fixture_reused' },
  ], worker);
  return {
    env: { id: 'fixture-linux', name: 'Servidor de prueba', selector: 'fixture-linux' },
    bots: normalized(bots.map(([name, specialty]) => ({ id: 'bot-fixture-' + name, name: 'sf-' + name, specialty })), bot),
    sessions: normalized(bots.map(([name]) => ({ orcaSessionId: orcaSession(name), state: 'done', repo: 'studio/software-factory' })), session),
    runs: normalized([
      { id: baseRun, objective: 'Redmine 1778 · Validar integración y despliegue', coordinator_handle: orcaSession('orchestrator') },
      { id: 'run_fixture_qa', coordinator_handle: orcaSession('qa-engineer') },
      { id: 'run_fixture_docs', coordinator_handle: orcaSession('technical-writer') },
    ], run),
    tasks: [], workers, messages: normalized(rawMessages, message), lastSync: now, stale: false, issues: [], partial: false,
  };
}

export function demoData(): EnvironmentData[] {
  const now = Date.now();
  const data = fixture(now);
  const activeRun = 'run_fixture_1781';
  const active = (agent: string, seq: number, delta: number): Message => message({
    ...handoff(seq, agent, 'send', 'Verificar la actualización de interfaz', 'Compará el cambio con el alcance de la tarea y reportá el resultado.'),
    subject: 'Redmine 1781 · Verificar la actualización de interfaz', run_id: activeRun,
    to_handle: orcaSession(agent + '-active'), created_at: new Date(now - delta).toISOString(), delivered_at: new Date(now - delta).toISOString(),
  })!;
  data.runs.push({ id: activeRun, title: 'Redmine 1781 · Verificar la actualización de interfaz', coordinator: orcaSession('orchestrator') });
  for (const agent of ['software-developer', 'qa-engineer']) {
    data.sessions.push({ id: orcaSession(agent + '-active'), bot: 'sf-' + agent, state: 'working', project: 'studio/software-factory' });
  }
  data.messages.push(active('software-developer', 131, 124_000), active('qa-engineer', 132, 87_000));
  data.runs.push({ id: 'run_fixture_blocked', title: 'Redmine 1783 · Publicación de cambios en staging', coordinator: orcaSession('orchestrator') });
  data.messages.push(...normalized([{
    ...handoff(133, 'devops', 'send', 'Preparar publicación', 'Comprobá el estado del entorno de staging.'),
    run_id: 'run_fixture_blocked', subject: 'Redmine 1783 · Preparar publicación',
  }, {
    ...handoff(134, 'devops', 'return', 'BLOQUEADO', 'Resultado: BLOQUEADO hasta que staging vuelva a responder.'),
    run_id: 'run_fixture_blocked', to_handle: 'run:run_fixture_blocked', subject: 'Redmine 1783 · BLOQUEADO en staging',
  }], message));
  return [data];
}
