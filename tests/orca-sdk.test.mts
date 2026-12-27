import { assert, mockHost, mountWorker, test } from 'orca/testing';
import * as main from './worker.mjs';

test('Orca entrega cambios de sesión y admite el foco por identidad explícita', async () => {
  const host = mockHost({
    capabilities: ['agent:read', 'workspace:write', 'settings:own', 'secrets:own'],
    results: {
      'agents.list': { agents: [{ terminalId: 'term-one', title: 'Codex', agent: 'codex', state: 'working', sessionId: 'session-one', stateStartedAt: 10 }] },
      'terminal.focus': { focused: true },
    },
  });
  const worker = await mountWorker(main, { host, events: ['agent.status.changed'] });
  await worker.emit('agent.status.changed', {
    workspaceId: 'workspace-one', paneKey: 'pane-one', state: 'working', receivedAt: 11, sessionId: 'session-one',
  });
  assert.deepEqual(worker.posts, [{ event: 'factory.orca-status', payload: { sessionId: 'session-one' } }]);
  assert.deepEqual(await worker.request('factory.session', { workspaceId: 'workspace-one', sessionId: 'session-one' }),
    { state: 'working', canFocus: true });
  assert.deepEqual(await worker.request('factory.focus', { workspaceId: 'workspace-one', sessionId: 'session-one' }), { focused: true });
  assert.deepEqual(worker.refusals, []);
  await worker.deactivate();
});
