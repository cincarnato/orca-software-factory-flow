import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { once } from 'node:events';
import { test } from 'node:test';
import { createServer } from '../src/runtime/server.ts';
import { Store } from '../src/runtime/store.ts';
import activate from '../src/plugin/worker.ts';
import { attempt, create, definitions, event, forRun } from './fixtures.ts';

const exec = promisify(execFile);
const read = 'synthetic-reader-example-0000';
const write = 'synthetic-writer-example-0000';
const otherRead = 'synthetic-reader-other-0000';
const otherWrite = 'synthetic-writer-other-0000';
const auth = (token: string) => ({ authorization: `Bearer ${token}` });

test('REST, autorización por proyecto, artefactos, perfil Git y recuperación tras reiniciar', async () => {
  const root = await mkdtemp(join(tmpdir(), 'factory-storage-'));
  const path = join(root, 'events.sqlite');
  const worktree = join(root, 'branches', 'ticket-1758');
  const docs = join(worktree, 'docs', 'tickets');
  const profiles = join(root, 'profiles');
  await mkdir(docs, { recursive: true });
  await mkdir(join(profiles, 'agents-sf'), { recursive: true });
  await writeFile(join(profiles, 'agents-sf', 'sf-functional-analyst.md'), '## Objetivo\nVerificar catálogo');
  await exec('git', ['init', '-q', profiles]);
  await exec('git', ['-C', profiles, 'add', '.']);
  await exec('git', ['-C', profiles, '-c', 'user.name=Factory test', '-c', 'user.email=test@example.test', 'commit', '-qm', 'Profile']);
  const revision = (await exec('git', ['-C', profiles, 'rev-parse', 'HEAD'])).stdout.trim();
  await writeFile(join(docs, '1758-etiquetas.md'), '# Trazabilidad');
  await writeFile(join(worktree, '.env'), 'SECRET=do-not-read');
  await symlink('/etc/hosts', join(docs, 'escape.md'));
  const projects = { example: { root, readToken: read, writeToken: write }, other: { root, readToken: otherRead, writeToken: otherWrite } };
  const init = () => createServer({ store: new Store(path, definitions()), projects, profilesRoot: profiles }).app;
  let app = init();
  try {
    const created = create({ worktree: 'branches/ticket-1758' });
    const base = `/api/runs/${created.workflowRunId}`;
    const push = (payload: unknown, token = write) => app.inject({ method: 'POST', url: '/api/events', headers: auth(token), payload: payload as object });
    const get = (url: string, token = read) => app.inject({ url, headers: auth(token) });
    assert.equal((await push(created, read)).statusCode, 401);
    assert.equal((await push(created, otherWrite)).statusCode, 401);
    assert.equal((await push(created)).statusCode, 201);
    assert.equal((await push(created)).json().duplicate, true);
    assert.equal((await get(base, otherRead)).statusCode, 404);
    const fields = { ...forRun(created), ...attempt('analysis') };
    const start = event('agent.started', { input: `contexto Bearer ${write}`, profile: { revision, skills: ['traceability'] },
      files: ['.env', 'docs/tickets/escape.md'] }, 2, fields);
    const end = event('agent.completed', { result: 'READY', output: '## Plan' }, 3, fields);
    assert.equal((await push(end)).statusCode, 201);
    assert.equal((await push(start)).statusCode, 201);
    assert.equal((await get(`${base}/files`)).json().content, '# Trazabilidad');
    assert.equal((await get(`${base}/files?path=.env`)).statusCode, 404);
    assert.equal((await get(`${base}/files?path=docs/tickets/escape.md`)).statusCode, 404);
    const profile = (await get(`${base}/profiles/analysis?attempt=${fields.attemptId}`)).json();
    assert.equal(profile.revision, revision);
    assert.equal(profile.pinned, true);
    assert.match(profile.content, /Verificar catálogo/);
    await app.close();
    app = init();
    const list = (await get('/api/runs')).json();
    assert.equal(list.total, 1);
    assert.equal(list.runs[0].completed, 1);
    const detail = (await get(`${base}/attempts/${fields.attemptId}`)).json();
    assert.equal(detail.state, 'COMPLETED');
    assert.match(detail.input, /REDACTADO/);
    assert.doesNotMatch(detail.input, new RegExp(write));
    assert.equal(detail.output, '## Plan');
  } finally {
    await app.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('SSE despierta por proyecto y se recupera con el cursor previo', async () => {
  const projects = { example: { readToken: read, writeToken: write, root: tmpdir() } };
  const { app } = createServer({ store: new Store(':memory:', definitions()), projects });
  const url = await app.listen({ port: 0, host: '127.0.0.1' });
  try {
    const cursor = (await (await fetch(`${url}/api/runs`, { headers: auth(read) })).json()).cursor;
    const stream = await fetch(`${url}/api/stream?since=${encodeURIComponent(cursor)}`, { headers: auth(read) });
    assert.match(stream.headers.get('content-type') ?? '', /text\/event-stream/);
    const posted = await app.inject({ method: 'POST', url: '/api/events', headers: auth(write), payload: create() });
    assert.equal(posted.statusCode, 201);
    const text = await stream.text();
    assert.match(text, /event: revision/);
    assert.doesNotMatch(text, new RegExp(cursor));
    const reconnected = await fetch(`${url}/api/stream?since=${encodeURIComponent(cursor)}`, { headers: auth(read) });
    assert.match(await reconnected.text(), /revision/);
  } finally { await app.close(); }
});

test('el worker transmite lectura autenticada y enfoca la sesión exacta usando el contrato de Orca', async () => {
  const { app } = createServer({ store: new Store(':memory:', definitions()), projects: {
    example: { readToken: read, writeToken: write, root: tmpdir() },
  } });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const server = app.server.address();
  assert.ok(server && typeof server !== 'string');
  const calls: string[] = [];
  const handlers = new Map<string, (value: unknown, context: { signal: AbortSignal }) => unknown>();
  activate({
    host: { has: () => true, async call(method, args) {
      calls.push(method);
      if (method === 'settings.get') return { settings: { port: server.port } };
      if (method === 'secrets.get') return { value: read };
      if (method === 'agents.list') return { agents: [{ sessionId: 'mapped-session', terminalId: 'terminal-one', state: 'working' }] };
      if (method === 'terminal.focus') return { focused: 'terminalId' in args && args.terminalId === 'terminal-one' };
      return {};
    } },
    panels: { handle(name, callback) { handlers.set(name, callback); }, post() {} },
    events: { on() {} },
  });
  const request = (name: string, value: unknown) => handlers.get(name)!(value, { signal: AbortSignal.timeout(2000) });
  try {
    const reply = await request('factory.query', '/api/runs') as { status: number };
    assert.equal(reply.status, 200);
    await assert.rejects(async () => request('factory.query', '/api/events'));
    assert.deepEqual(await request('factory.focus', { workspaceId: 'workspace', sessionId: 'absent' }), { focused: false });
    assert.deepEqual(await request('factory.focus', { workspaceId: 'workspace', sessionId: 'mapped-session' }), { focused: true });
    assert.equal(calls.filter(method => method === 'terminal.focus').length, 1);
  } finally { await app.close(); }
});

test('CLI encola eventos cuando no hay runtime y los reenvía con sus IDs originales', async () => {
  const root = await mkdtemp(join(tmpdir(), 'factory-spool-'));
  const { app } = createServer({ store: new Store(':memory:', definitions()), projects: {
    example: { root, readToken: read, writeToken: write },
  } });
  const cli = resolve('src/cli.ts');
  const { createServer: tcp } = await import('node:net');
  const reserve = tcp();
  reserve.listen(0, '127.0.0.1');
  await once(reserve, 'listening');
  const server = reserve.address();
  assert.ok(server && typeof server !== 'string');
  await new Promise<void>((done, fail) => reserve.close(error => error ? fail(error) : done()));
  const env = { ...process.env, SF_PROJECT: 'example', SF_EVENTS_PORT: String(server.port), SF_SPOOL: root, SF_WRITE_TOKEN: write };
  try {
    const queued = await exec(process.execPath, [cli, 'workflow', 'create', '--ticket', '1758', '--title', 'CLI',
      '--repo', 'tickets', '--branch', 'feature/1758'], { env });
    assert.equal(JSON.parse(queued.stdout).pending, 1);
    await app.listen({ host: '127.0.0.1', port: server.port });
    const result = await exec(process.execPath, [cli, 'flush'], { env });
    assert.equal(JSON.parse(result.stdout).pending, 0);
    const runs = (await app.inject({ url: '/api/runs', headers: auth(read) })).json().runs;
    assert.equal(runs[0].id, JSON.parse(queued.stdout).runId);
  } finally {
    await app.close();
    await rm(root, { recursive: true, force: true });
  }
});
