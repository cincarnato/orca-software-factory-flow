#!/usr/bin/env node
import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, readdir, rename, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { FactoryEvent } from './shared/contracts.ts';
import type { Event } from './shared/contracts.ts';
import { redact } from './shared/redaction.ts';

const commands: Record<string, Event['event']> = {
  'workflow create': 'workflow.created', 'workflow begin': 'workflow.started',
  'workflow resume': 'workflow.resumed', 'workflow pause': 'workflow.paused',
  'workflow complete': 'workflow.completed', 'workflow fail': 'workflow.failed',
  'workflow cancel': 'workflow.cancelled',
  'agent start': 'agent.started', 'agent progress': 'agent.progress', 'agent complete': 'agent.completed',
  'agent reject': 'agent.rejected', 'agent fail': 'agent.failed', 'agent skip': 'agent.skipped',
  'agent retry': 'agent.retrying', 'agent cancel': 'agent.cancelled',
  'human request': 'human.required', 'human respond': 'human.responded',
};

function commonSettings() {
  if (process.env.SF_EVENTS_ENV) process.loadEnvFile(process.env.SF_EVENTS_ENV);
  const root = resolve(process.env.SF_SPOOL ?? resolve(homedir(), '.local/state/software-factory-events'));
  const port = z.coerce.number().int().min(1).max(65535).parse(process.env.SF_EVENTS_PORT ?? 4319);
  return { project: process.env.SF_PROJECT, root, port, token: process.env.SF_WRITE_TOKEN };
}

const mode = 0o600;
async function enqueue(root: string, event: Event) {
  await mkdir(root, { recursive: true, mode: 0o700 });
  const name = `${Date.now()}-${event.eventId}.json`;
  const temporary = resolve(root, `.${name}.${randomUUID()}.tmp`);
  const file = await open(temporary, 'wx', mode);
  try {
    await file.writeFile(JSON.stringify(event));
    await file.sync();
  } finally { await file.close(); }
  await rename(temporary, resolve(root, name));
  const directory = await open(root, 'r');
  try { await directory.sync(); }
  finally { await directory.close(); }
}

async function flush(settings: ReturnType<typeof commonSettings>) {
  const { root, port, token, project } = settings;
  const files = await readdir(root).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const queued = files.filter(name => /^\d+-[\da-f-]{36}\.json$/i.test(name)).sort();
  let pending = 0;
  let offline = !token;
  for (const name of queued) {
    const path = resolve(root, name);
    const raw = await readFile(path, 'utf8').catch(() => undefined);
    if (!raw) continue;
    const data = FactoryEvent.safeParse(JSON.parse(raw));
    if (!data.success || data.data.projectId !== project) continue;
    const result = !offline ? await fetch(`http://127.0.0.1:${port}/api/events`, {
      method: 'POST', body: raw, redirect: 'error', signal: AbortSignal.timeout(1300),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    }).catch(() => undefined) : undefined;
    if (!result || result.status === 401 || result.status === 503) offline = true;
    if (result?.ok) {
      await unlink(path).catch(error => { if (error.code !== 'ENOENT') throw error; });
    } else {
      pending++;
      if (result && ![409, 429, 503].includes(result.status)) {
        console.error(`sf-events: ${data.data.eventId} pendiente (HTTP ${result.status})`);
      }
    }
  }
  return pending;
}

async function textFrom(path: string) {
  if (path !== '-') {
    const file = await open(path, 'r');
    try {
      if (!(await file.stat()).isFile() || (await file.stat()).size > 49_152) throw new Error('El contenido debe ser un archivo de hasta 48 KiB');
      const buffer = Buffer.alloc(49_153);
      const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
      if (bytesRead > 49_152) throw new Error('El contenido supera 48 KiB');
      return buffer.toString('utf8', 0, bytesRead);
    } finally { await file.close(); }
  }
  let text = '';
  for await (const chunk of process.stdin.setEncoding('utf8')) {
    text += chunk;
    if (Buffer.byteLength(text) > 49_152) throw new Error('El contenido supera 48 KiB');
  }
  return text;
}

async function main() {
  const [group, action, ...args] = process.argv.slice(2);
  if (!group || group === '--help' || action === '--help') {
    console.log('sf-events <' + Object.keys(commands).join(' | ') + ' | flush>');
    console.log('Ver docs/events.md para opciones, ejemplos y configuración.');
    return;
  }
  const settings = commonSettings();
  if (group === 'flush') {
    const pending = await flush(settings);
    console.log(JSON.stringify({ pending }));
    if (pending) process.exitCode = 2;
    return;
  }
  const event = commands[`${group} ${action}`];
  if (!event) throw new Error('Comando desconocido');
  const { values: flags } = parseArgs({ args, strict: true, options: {
    run: { type: 'string' }, project: { type: 'string' }, workflow: { type: 'string' }, ticket: { type: 'string' },
    title: { type: 'string' }, repo: { type: 'string' }, branch: { type: 'string' },
    trace: { type: 'string' }, 'worktree-path': { type: 'string' }, redmine: { type: 'string' }, step: { type: 'string' }, agent: { type: 'string' },
    attempt: { type: 'string' }, 'attempt-id': { type: 'string' }, result: { type: 'string' },
    'event-id': { type: 'string' }, at: { type: 'string' }, 'interaction-id': { type: 'string' },
    'requested-by': { type: 'string' }, previous: { type: 'string' }, rejection: { type: 'string' },
    workspace: { type: 'string' }, session: { type: 'string' }, parent: { type: 'string' },
    status: { type: 'string' }, actor: { type: 'string' }, confirmed: { type: 'boolean' },
    content: { type: 'string' }, note: { type: 'string' }, meta: { type: 'string' },
  } });
  const projectId = flags.project ?? settings.project;
  const run = flags.run ?? process.env.SF_RUN_ID ?? (event === 'workflow.created' ? randomUUID() : undefined);
  const payload: Record<string, unknown> = flags.meta ? z.record(z.string(), z.unknown()).parse(JSON.parse(await textFrom(flags.meta))) : {};
  if (flags.session || flags.workspace || flags.parent) {
    payload.orca = { ...payload.orca as object | undefined, workspaceId: flags.workspace,
      sessionId: flags.session, parentSessionId: flags.parent };
  }
  const body = flags.content ? await textFrom(flags.content) : undefined;
  const note = flags.note ? await textFrom(flags.note) : undefined;
  const data: Record<string, unknown> = { schemaVersion: 1, eventId: flags['event-id'] ?? randomUUID(),
    workflowRunId: run, projectId, event, timestamp: flags.at ?? new Date().toISOString(), payload };
  if (group === 'agent') {
    data.stepId = flags.step;
    data.agentId = flags.agent;
    if (event !== 'agent.skipped') {
      data.attemptId = flags['attempt-id'] ?? (event === 'agent.started' || event === 'agent.retrying' ? randomUUID() : undefined);
      data.attempt = Number(flags.attempt ?? 1);
    }
  }
  const put = (fields: Record<string, unknown>) => Object.assign(payload, Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined)));
  switch (event) {
    case 'workflow.created':
      put({ workflowId: flags.workflow ?? 'software-factory', ticketId: flags.ticket, title: flags.title,
        repository: flags.repo, branch: flags.branch, tracePath: flags.trace, worktree: flags['worktree-path'], redmineUrl: flags.redmine, requirement: body });
      break;
    case 'agent.started': put({ input: body, summary: note }); break;
    case 'agent.progress': put({ activity: note ?? body, state: flags.status }); break;
    case 'agent.skipped': put({ reason: note ?? body }); break;
    case 'agent.retrying': put({ requestedBy: flags['requested-by'], previousAttemptId: flags.previous,
      rejectionAttemptId: flags.rejection, reason: note ?? body }); break;
    case 'human.required': put({ interactionId: flags['interaction-id'] ?? randomUUID(), stepId: flags.step,
      attemptId: flags['attempt-id'], question: note, context: body }); break;
    case 'human.responded': put({ interactionId: flags['interaction-id'], actor: flags.actor,
      answer: body ?? note, delivery: flags.confirmed ? 'confirmed' : undefined }); break;
    default: put({ result: flags.result, output: body, summary: note });
  }
  const redacted = (value: unknown): unknown => {
    if (typeof value === 'string') {
      const cleared = settings.token ? value.replaceAll(settings.token, '[REDACTADO]') : value;
      return redact(cleared);
    }
    if (Array.isArray(value)) return value.map(redacted);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, redacted(item)]));
    return value;
  };
  const eventData = FactoryEvent.parse({ ...data, payload: redacted(payload) });
  await enqueue(settings.root, eventData);
  const pending = await flush({ ...settings, project: eventData.projectId });
  console.log(JSON.stringify({ runId: eventData.workflowRunId, eventId: eventData.eventId,
    attemptId: 'attemptId' in eventData ? eventData.attemptId : undefined,
    interactionId: event === 'human.required' ? payload.interactionId : undefined, pending }));
}

main().catch(error => {
  console.error(error instanceof z.ZodError ? error.issues.map(issue => issue.path.join('.')).join(', ') :
    (error instanceof SyntaxError ? 'JSON inválido' : error.code ?? redact(error.message)));
  process.exitCode = 1;
});
