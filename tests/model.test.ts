import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildModel, functionalResult, reference } from '../src/shared/correlate.ts';
import { defaults } from '../src/shared/model.ts';
import type { Message } from '../src/shared/model.ts';
import { environments, message, normalized } from '../src/shared/normalize.ts';
import { demoData, fixture, longBody, rawMessages } from './fixtures/orca.ts';

test('normaliza inbox completo, payload como string u objeto y formas incompletas', () => {
  const input = rawMessages.find(m => m.sequence === 119)!;
  const output = message(input)!;
  assert.equal(output.body, longBody);
  assert.equal(output.sender, 'sf-qa-engineer');
  assert.equal(output.read, true);
  assert.equal(message({ ...input, payload: { botRequest: { from: 'sf-devops' } } })?.sender, 'sf-devops');
  for (const payload of [null, undefined, '', '{}']) assert.equal(message({ ...input, payload })?.invalidPayload, undefined);
  assert.equal(message({ ...input, payload: 'bad' })?.invalidPayload, true);
  assert.equal(message({ subject: 'missing id' }), undefined);
  assert.equal(message({ ...input, body: undefined })?.body, undefined);
  assert.equal(message({ ...input, body: '' })?.body, '');
});

test('reconoce Redmine, separa referencias múltiples y omite credenciales en URLs', () => {
  assert.equal(reference('Redmine 1778')?.number, '1778');
  assert.equal(reference('Redmine #1778')?.number, '1778');
  assert.equal(reference('Ticket #1778')?.number, '1778');
  assert.equal(reference('https://issues.example.test/issues/1778')?.url, 'https://issues.example.test/issues/1778');
  assert.equal(reference('https://user:pass@issues.example.test/issues/1778'), undefined);
  assert.equal(reference('Redmine 1778 y Redmine 1781'), undefined);
});

test('reproduce el caso 1778 con intentos sucesivos, entrada perdida, workers y actualizaciones independientes', () => {
  const data = fixture();
  data.messages = [...data.messages.reverse(), ...data.messages.slice(0, 6)];
  const model = buildModel([data], defaults);
  assert.equal(model.tickets.length, 1);
  const ticket = model.tickets[0], ex = ticket.executions[0];
  assert.equal(ticket.number, '1778');
  assert.equal(ticket.state, 'unknown');
  assert.equal(ticket.latest, 'completed');
  assert.equal(ex.interventions.length, 7);
  assert.equal(ex.interventions[0].input, undefined);
  assert.equal(ex.interventions[0].output?.sequence, 113);
  const devops = ex.interventions.filter(i => i.agent === 'sf-devops');
  assert.deepEqual(devops.map(i => [i.input?.sequence, i.output?.sequence, i.state]),
    [[123, 124, 'blocked'], [126, 127, 'blocked'], [129, 130, 'completed']]);
  assert.ok(devops[1].retry && devops[2].retry);
  const workers = ex.interventions.find(i => i.agent === 'sf-qa-engineer')!.workers;
  assert.equal(new Set(workers.map(w => w.terminal)).size, 1);
  assert.deepEqual(workers.map(w => w.id), ['ctx_qa_one', 'ctx_qa_two']);
  assert.equal(model.communications.length, 18);
  assert.ok(model.communications.filter(c => [125, 128].includes(c.message.sequence ?? -1)).every(c => !c.intervention));
});

test('prioriza referencias explícitas, conserva preguntas y evita resolver una doble asignación ambigua', () => {
  const data = fixture();
  const base = data.messages.find(m => m.sequence === 114)!;
  const other: Message = { ...base, id: 'duplicate-intake', sequence: 114.5 };
  const reply = data.messages.find(m => m.sequence === 115)!;
  const question: Message = { ...reply, id: 'intermediate', type: 'question', sequence: 114.7, request: base.id };
  data.messages = [base, other, question, reply];
  let model = buildModel([data], defaults);
  assert.equal(model.tickets[0].executions[0].interventions.filter(i => i.confidence === 'ambiguous').length, 3);
  data.messages = [base, other, question, { ...reply, request: base.id }];
  model = buildModel([data], defaults);
  const i = model.tickets[0].executions[0].interventions.find(i => i.id === base.id)!;
  assert.equal(i.confidence, 'confirmed');
  assert.equal(i.output?.id, reply.id);
  assert.deepEqual(i.messages.map(m => m.id), [base.id, question.id, reply.id]);
  assert.equal(model.tickets[0].executions[0].interventions.find(i => i.id === other.id)!.state, 'delegated');
});

test('protege los ámbitos, las tareas libres y las tarjetas con múltiples ejecuciones', () => {
  const data = fixture();
  const original = data.messages.find(m => m.sequence === 130)!;
  const runId = 'run_next_execution';
  data.runs.push({ id: runId, coordinator: 'orca_session_id:fixture-orchestrator', title: 'Redmine 1778 · Recordar la revisión' });
  data.messages.push({ ...original, id: 'new-execution', run: runId, to: 'run:' + runId });
  const cross = { ...data, env: { id: 'elsewhere', selector: 'elsewhere', name: 'Otro servidor' } };
  data.runs.push({ id: 'run_free', coordinator: 'orca_session_id:fixture-orchestrator', title: 'Actualizar estilos' });
  data.messages.push({ ...original, id: 'free-owner', subject: 'Actualizar estilos', body: 'Requerimiento original',
    from: 'owner:fixture', to: 'orca_session_id:fixture-orchestrator', run: 'run_free', sender: undefined });
  data.messages.push({ ...original, id: 'different-ticket', subject: 'Redmine 1785 · Estado de prueba', body: 'Otro ticket.' });
  const model = buildModel([data, cross], defaults);
  assert.equal(model.tickets.filter(t => t.number === '1778').length, 2);
  assert.ok(model.tickets.filter(t => t.number === '1778').every(t => t.executions.length === 2));
  assert.equal(model.tickets.filter(t => t.number === '1785').length, 2);
  assert.ok(model.tickets.some(t => t.executions[0].original?.id === 'free-owner'));
});

test('no infiere ejecución activa desde el encargo ni resultado desde citas y negaciones', () => {
  const data = fixture();
  data.messages = normalized([rawMessages[1]], message);
  assert.equal(buildModel([data], defaults).tickets[0].state, 'delegated');
  assert.equal(functionalResult({ subject: 'Revisar cambios', body: '> SUCCESS la semana pasada\nSe está verificando.' }), undefined);
  assert.equal(functionalResult({ subject: 'No aprobado', body: 'En proceso. Antes hubo un ERROR.' }), undefined);
  assert.equal(functionalResult({ subject: 'QA', body: '**Resultado:** REQUIERE CORRECCIONES' }), 'corrections');
  const model = buildModel(demoData(), defaults);
  assert.equal(model.tickets.find(t => t.number === '1781')?.active.length, 2);
  assert.equal(model.tickets.find(t => t.number === '1783')?.state, 'blocked');
});

test('descubre únicamente servidor local y Orca emparejado mediante IDs del inventario', () => {
  assert.deepEqual(environments([
    { kind: 'local', selector: '--host local', name: 'this machine' },
    { kind: 'environment', id: 'real-id', name: 'Mi servidor', selector: '--environment Mi servidor' },
    { kind: 'ssh', id: 'ignored' }, { kind: 'environment', id: '--help' },
  ]), [{ id: 'local', selector: 'local', name: 'Local' }, { id: 'real-id', selector: 'real-id', name: 'Mi servidor' }]);
});

test('los encargos libres explícitos comparten Run sin fusionar trabajos distintos', () => {
  const data = fixture();
  const session = data.sessions.find(s => s.id.endsWith('orchestrator'))!;
  const run = 'run_free_shared';
  data.runs.push({ id: run, coordinator: session.id, title: 'Coordinación de equipo' });
  data.messages = [
    { id: 'first', run, from: 'owner:fixture', to: session.id, type: 'handoff',
      subject: 'Actualizar el formato de moneda', body: 'Primera solicitud', sequence: 200 },
    { id: 'second', run, from: 'owner:fixture', to: session.id, type: 'handoff',
      subject: 'Resolver el caché del buscador', body: 'Segunda solicitud', sequence: 201 },
    { id: 'unknown', run, from: session.id, to: 'owner:fixture', type: 'status',
      subject: 'Actualización sin referencia', sender: 'sf-orchestrator', sequence: 202 },
  ];
  const view = buildModel([data], defaults);
  assert.deepEqual(view.tickets.map(t => t.title).sort(), ['Actualizar el formato de moneda', 'Resolver el caché del buscador']);
  assert.equal(view.communications.find(m => m.message.id === 'unknown')?.ticket, undefined);
});
