import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { argsFor } from '../src/plugin/cli.ts';
import type { Command, Read } from '../src/plugin/cli.ts';
import { Archive, budget, retained } from '../src/plugin/history.ts';
import type { Storage } from '../src/plugin/history.ts';
import { Synchronizer } from '../src/plugin/sync.ts';
import { fixture, rawMessages, longBody } from './fixtures/orca.ts';

class Memory implements Storage {
  data = new Map<string, unknown>();
  fail = false;
  async get(key: string) { return this.data.get(key); }
  async set(key: string, value: unknown) { if (this.fail) throw new Error('unavailable'); this.data.set(key, structuredClone(value)); }
  async delete(key: string) { this.data.delete(key); }
  async keys() { return [...this.data.keys()]; }
}

test('CLI de solo lectura con argumentos separados y validación de IDs', () => {
  assert.deepEqual(argsFor('messages', { env: { id: 'id-123', name: 'Host con espacios', selector: 'id-123' }, run: 'run_test', limit: 500 }),
    ['orchestration', 'inbox', '--full', '--run', 'run_test', '--limit', '500', '--environment', 'id-123', '--json']);
  assert.throws(() => argsFor('tasks', { run: '--help' }));
  assert.throws(() => argsFor('worker', { id: '$(cat ~/.credentials)' }));
  assert.throws(() => argsFor('messages', { limit: 501 }));
  assert.throws(() => argsFor('check' as Command));
  assert.throws(() => argsFor('workers', { cursor: '--include-remote' }));
});

test('persiste, recupera al reiniciar y limpia el historial local', async () => {
  const storage = new Memory(), archive = new Archive(storage);
  const data = fixture();
  assert.equal(await archive.save({ version: 1, environments: [data] }), false);
  const next = new Archive(storage);
  assert.equal((await next.load()).environments[0].messages.find(m => m.sequence === 119)?.body, longBody);
  await next.configure({ coordinator: 'sf-team-lead', retentionDays: 14 });
  await next.clear();
  assert.equal((await archive.load()).environments.length, 0);
  assert.equal((await archive.preferences()).coordinator, 'sf-team-lead');
});

test('una escritura fallida conserva el último archivo confirmado y respeta la cuota con mensajes enteros', async () => {
  const storage = new Memory(), archive = new Archive(storage);
  const data = fixture();
  await archive.save({ version: 1, environments: [data] });
  storage.fail = true;
  await assert.rejects(archive.save({ version: 1, environments: [{ ...data, messages: [] }] }));
  assert.equal((await new Archive(storage).load()).environments[0].messages.length, 18);
  const big = [...Array(12)].map((_, i) => ({ ...data.messages[0], id: 'large-' + i,
    body: randomBytes(270_000).toString('base64'), at: i }));
  const outcome = budget({ version: 1, environments: [{ ...data, messages: big }] });
  assert.equal(outcome.bounded, true);
  const saved = JSON.parse(gunzipSync(Buffer.from(outcome.value, 'base64')).toString()).environments[0];
  assert.equal(saved.partial, true);
  assert.ok(saved.messages.length < big.length && saved.messages.length > 0);
  for (const message of saved.messages) assert.equal(message.body, big.find(m => m.id === message.id)?.body);
  assert.equal(retained({ version: 1, environments: [data] }, 1, Date.UTC(2027, 0, 10)).environments[0].messages.length, 0);
});

test('descubre entornos, deduplica, evita solapes, conserva caché y recupera conexión', async () => {
  const storage = new Memory();
  let now = Date.UTC(2026, 11, 27, 12);
  let disconnected = false;
  const calls: { op: Command; id?: string; limit?: number; cursor?: string }[] = [];
  const reader: Read = async (op, options) => {
    calls.push({ op, id: options?.env?.id, limit: options?.limit, cursor: options?.cursor });
    if (op === 'hosts') return { hosts: [{ kind: 'local' }, { kind: 'environment', id: 'paired-linux', name: 'Linux' }] };
    if (options?.env?.id === 'paired-linux' && disconnected) throw new Error('runtime_unavailable');
    switch (op) {
      case 'messages': return { messages: [...rawMessages, rawMessages[1]] };
      case 'bots': return { bots: [{ id: 'bot-fixture', name: 'sf-orchestrator' }] };
      case 'agents': return { agents: [] };
      case 'runs': return { runs: [{ id: 'run_fixture_1778' }] };
      case 'workers': return options?.cursor ? { workers: [], page: { nextCursor: null } } : { workers: [], page: { nextCursor: 'cursor-test' } };
      case 'tasks': return { tasks: [] };
      case 'chats': return { chats: [{ id: 'chat-id', title: 'Sesión' }] };
      default: return {};
    }
  };
  const sync = new Synchronizer(reader, new Archive(storage), () => now);
  await Promise.all([sync.sync('all', false), sync.sync('all', false)]);
  assert.equal(calls.filter(c => c.op === 'messages').length, 2);
  assert.equal(calls.filter(c => c.op === 'workers' && c.cursor).length, 2);
  assert.equal(sync.history.environments.length, 2);
  assert.ok(sync.history.environments.every(e => e.messages.length === 18));
  assert.deepEqual(await sync.details('chats', 'paired-linux', 'invalid'), { error: 'source_unavailable' });
  assert.equal((await sync.details('chats', 'paired-linux', 'bot-fixture')).chats?.[0].id, 'chat-id');

  disconnected = true;
  now += 6000;
  await sync.sync('all', false);
  const remote = () => sync.history.environments.find(e => e.env.id === 'paired-linux')!;
  assert.equal(remote().stale, true);
  assert.equal(remote().messages.length, 18);
  assert.equal(calls.filter(c => c.op === 'bots').length, 2);
  now += 5000;
  await sync.sync('all', false);
  assert.equal(calls.filter(c => c.op === 'messages' && c.id === 'paired-linux').length, 2);
  disconnected = false;
  now += 6000;
  await sync.sync('all', false);
  assert.equal(remote().stale, false);
  assert.equal(remote().messages.length, 18);
  assert.ok(calls.some(c => c.limit === 500) && calls.some(c => c.limit === 80));
  const reloaded = new Synchronizer(reader, new Archive(storage), () => now);
  await reloaded.load();
  assert.equal(reloaded.history.environments.find(d => d.env.id === 'paired-linux')?.messages.length, 18);
});

test('amplía la ventana y prueba inbox por Run al perder solapamiento', async () => {
  const storage = new Memory();
  let now = Date.UTC(2026, 11, 27, 12), replaced = false;
  const expansions: string[] = [];
  const reader: Read = async (op, query) => {
    if (op === 'hosts') return { hosts: [] };
    if (op !== 'messages') return { [op]: [] };
    if (!replaced) return { messages: rawMessages };
    if (query?.run) { expansions.push(query.run); return { messages: [] }; }
    const limit = query?.limit ?? 80;
    return { messages: Array.from({ length: limit }, (_, i) => ({ ...rawMessages[0], id: 'new-' + i })) };
  };
  const service = new Synchronizer(reader, new Archive(storage), () => now);
  await service.sync('all', false);
  now += 6000; replaced = true;
  await service.sync('all', false);
  assert.equal(service.history.environments[0].messages.length, 518);
  assert.equal(service.history.environments[0].partial, true);
  assert.ok(expansions.length);
});
