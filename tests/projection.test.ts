import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { Workflow, FactoryEvent } from '../src/shared/contracts.ts';
import { elapsed, matchLive, projectRun } from '../src/shared/projection.ts';
import { redact } from '../src/shared/redaction.ts';
import { Store, Conflict } from '../src/runtime/store.ts';
import { attempt, create, definitions, event, forRun, workflow } from './fixtures.ts';

test('workflow valida IDs, orden de referencias y resultados configurables', () => {
  const edited = structuredClone(workflow);
  edited.steps[1].id = edited.steps[0].id;
  assert.equal(Workflow.safeParse(edited).success, false);
  const wrong = structuredClone(workflow);
  wrong.steps[4].onRejected!.target = 'unknown';
  assert.equal(Workflow.safeParse(wrong).success, false);
  const wrongResult = structuredClone(workflow);
  wrongResult.steps[0].results = ['COMPLETED'];
  assert.equal(Workflow.safeParse(wrongResult).success, false);
  const extended = structuredClone(workflow);
  extended.steps.push({ id: 'audit', agent: 'custom-agent', name: 'Audit', icon: 'clipboard-list', results: ['AUDITED'] });
  assert.equal(Workflow.parse(extended).steps.length, 9);
});

test('separa resultado funcional, estado técnico, pausa y progreso después de un omitido', () => {
  const created = create();
  const stage = attempt('analysis');
  const events = [event('workflow.started', {}, 1), event('agent.started', { input: 'Entrada real' }, 2, stage),
    event('agent.completed', { result: 'NEEDS_CLARIFICATION', output: 'Salida real' }, 4, stage),
    event('agent.skipped', { reason: 'Tarea trivial' }, 5, { stepId: 'architecture', agentId: 'sf-software-architect' }),
    event('workflow.paused', {}, 6)];
  const paused = projectRun(created, workflow, events);
  assert.equal(paused.state, 'BLOCKED');
  assert.equal(paused.stages[1].state, 'COMPLETED');
  assert.equal(paused.stages[1].attempts[0].result, 'NEEDS_CLARIFICATION');
  assert.equal(paused.stages[2].state, 'SKIPPED');
  assert.equal(paused.completed, 1);
  assert.equal(elapsed(paused.stages[1].attempts[0].startedAt, paused.stages[1].attempts[0].endedAt), 2000);
  assert.equal(elapsed(undefined), undefined);
  const resumed = projectRun(created, workflow, [...events, event('workflow.resumed', {}, 7)]);
  assert.equal(resumed.state, 'RUNNING');
  assert.equal(resumed.stages[0].state, 'RUNNING');
});

test('conserva correcciones por solicitante, mantiene los intentos y confirma la respuesta humana', () => {
  const created = create();
  const initial = attempt('development');
  const repair = attempt('development', 2);
  const secondRepair = attempt('development', 3);
  const review = attempt('review');
  const qa = attempt('qa');
  const interactionId = randomUUID();
  const changes = [
    event('workflow.started', {}, 1), event('agent.started', { input: 'Primero' }, 2, initial),
    event('agent.completed', { output: 'Primera salida' }, 3, initial), event('agent.rejected', {}, 4, review),
    event('agent.retrying', { previousAttemptId: initial.attemptId, rejectionAttemptId: review.attemptId, requestedBy: 'review', reason: 'Revisión' }, 5, repair),
    event('agent.started', { input: 'Segundo' }, 6, repair), event('agent.completed', {}, 7, repair),
    event('agent.rejected', {}, 8, qa), event('agent.retrying', {
      previousAttemptId: repair.attemptId, rejectionAttemptId: qa.attemptId, requestedBy: 'qa', reason: 'QA',
    }, 9, secondRepair),
    event('human.required', { interactionId, stepId: 'qa', question: '¿Se confirma?' }, 10),
  ];
  const waiting = projectRun(created, workflow, changes.slice().reverse());
  assert.equal(waiting.state, 'WAITING_HUMAN');
  assert.equal(waiting.activeStep, 'qa');
  assert.equal(waiting.stages.find(step => step.id === 'qa')?.cycles, 1);
  assert.equal(waiting.stages.find(step => step.id === 'review')?.cycles, 1);
  assert.equal(waiting.stages.find(step => step.id === 'review')?.maxCycles, 2);
  assert.deepEqual(waiting.stages.find(step => step.id === 'development')?.attempts.map(item => item.input), ['Primero', 'Segundo', undefined]);
  assert.equal(waiting.stages.find(step => step.id === 'development')?.attempts[0].output, 'Primera salida');
  assert.equal(FactoryEvent.safeParse({ ...changes.at(-1), event: 'human.responded',
    payload: { interactionId, actor: 'QA', answer: 'Sí', delivery: 'assumed' } }).success, false);
  changes.unshift(event('human.responded', { interactionId, actor: 'QA', answer: 'Sí', delivery: 'confirmed' }, 11));
  const resumed = projectRun(created, workflow, changes);
  assert.equal(resumed.humans[0].response?.actor, 'QA');
  assert.equal(resumed.state, 'RUNNING');
});

test('correlaciona únicamente una identidad exacta de Orca', () => {
  const relation = { workspaceId: 'worktree', sessionId: 'session-one' };
  const found = { terminalId: 'term-1', sessionId: 'session-one', state: 'working' };
  assert.deepEqual(matchLive(relation, [found]), found);
  assert.equal(matchLive({ sessionId: 'session-one' }, [found]), undefined);
  assert.equal(matchLive(relation, [found, found]), undefined);
  assert.equal(matchLive({ ...relation, sessionId: 'session-two' }, [found]), undefined);
});

test('idempotencia, colisiones y snapshot de definición al actualizar', () => {
  const versions = definitions();
  const store = new Store(':memory:', versions);
  try {
    const source = create();
    assert.deepEqual(store.append(source), { duplicate: false });
    assert.deepEqual(store.append(source), { duplicate: true });
    assert.throws(() => store.append({ ...source, payload: { ...source.payload, title: 'Colisión' } }), Conflict);
    const context = forRun(source);
    store.append(event('agent.completed', { result: 'READY' }, 5, { ...context, ...attempt('analysis') }));
    assert.throws(() => store.append(event('agent.started', {}, 2, { ...context, ...attempt('analysis') })), Conflict);
    const current = versions.get(workflow.id)!;
    current.version = 2;
    current.steps.pop();
    const second = create();
    store.append(second);
    assert.equal(store.run(source.workflowRunId)?.workflow.version, 1);
    assert.equal(store.run(source.workflowRunId)?.total, 8);
    assert.equal(store.run(second.workflowRunId)?.workflow.version, 2);
    assert.equal(store.run(second.workflowRunId)?.total, 7);
  } finally { store.close(); }
});

test('redacta credenciales frecuentes', () => {
  const text = redact('Authorization: Bearer SecretToken111; TOKEN=ABCXYZ\nhttps://bob:secret@example.com\n-----BEGIN PRIVATE KEY-----\ndata\n-----END PRIVATE KEY-----');
  assert.doesNotMatch(text, /SecretToken111|ABCXYZ|bob:secret|PRIVATE KEY/);
  assert.match(text, /REDACTADO/);
});
