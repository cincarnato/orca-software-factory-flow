import { assert, mockHost, mountWorker, test } from 'orca/testing';
import * as workerModule from './bundle/worker.mjs';

test('el SDK recupera la vista inicial y persiste preferencias en storage:own', async () => {
  const host = mockHost({ capabilities: ['storage:own'] });
  const worker = await mountWorker(workerModule, { host });
  const initial = await worker.request('factory.initial');
  assert.equal(initial.preferences.coordinator, 'sf-orchestrator');
  const chunk = await worker.request('factory.chunk', { revision: initial.revision, index: 0 });
  assert.deepEqual(JSON.parse(chunk), []);
  await worker.request('factory.configure', { coordinator: 'otro-bot', retentionDays: 15 });
  const settings = (await worker.request('factory.initial')).preferences;
  assert.deepEqual(settings, { coordinator: 'otro-bot', retentionDays: 15 });
  assert.deepEqual(worker.refusals, []);
  await worker.deactivate();
});
