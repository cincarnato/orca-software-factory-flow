import { randomUUID, timingSafeEqual } from 'node:crypto';
import { EventEmitter } from 'node:events';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { z } from 'zod';
import { FactoryEvent, projectSettings, uuid } from '../shared/contracts.ts';
import type { Event } from '../shared/contracts.ts';
import { detail } from '../shared/projection.ts';
import { redact } from '../shared/redaction.ts';
import { Conflict, Store } from './store.ts';
import { profile, revision, workspaceFile } from './files.ts';

export type Project = z.infer<typeof projectSettings>;
type Options = { store: Store; projects: Record<string, Project>; profilesRoot?: string; webRoot?: string; demo?: boolean };
const contentKeys = new Set(['title', 'summary', 'input', 'output', 'requirement', 'question', 'context', 'reason',
  'answer', 'recommendation', 'activity', 'options']);

function clean(value: unknown, secrets: string[], content = false): unknown {
  if (typeof value === 'string') {
    const cleared = secrets.reduce((text, secret) => text.replaceAll(secret, '[REDACTADO]'), value);
    return content ? redact(cleared) : cleared;
  }
  if (Array.isArray(value)) return value.map(item => clean(item, secrets, content));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value)
    .map(([key, item]) => [key, clean(item, secrets, contentKeys.has(key))]));
  return value;
}

function authorized(actual: string, expected: string) {
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createServer({ store, projects, profilesRoot, webRoot, demo = false }: Options) {
  const app = Fastify({ logger: false, bodyLimit: 256 * 1024 });
  const changed = new EventEmitter();
  changed.setMaxListeners(0);
  const epoch = randomUUID();
  const allSecrets = [...new Set(Object.values(projects).flatMap(project => [project.readToken, project.writeToken]))];
  const cursorFor = (visible: string[]) => `${epoch}:${store.cursor(visible)}`;
  const visibleFor = (authorization?: string) => demo ? ['demo'] : Object.entries(projects)
    .filter(([, project]) => authorized(authorization ?? '', `Bearer ${project.readToken}`)).map(([key]) => key);
  const query = z.object({
    search: z.string().max(200).default(''), project: z.string().max(80).default(''),
    status: z.string().max(40).default(''), sort: z.enum(['activity', 'start']).default('activity'),
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  });

  app.addHook('onSend', async (_req, reply) => {
    reply.header('x-content-type-options', 'nosniff').header('referrer-policy', 'no-referrer');
    if (_req.url === '/' || _req.url === '/index.html') {
      reply.header('content-security-policy', "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:");
    }
  });
  app.setErrorHandler((error, _req, reply) => {
    if (error instanceof Conflict) return reply.code(409).send({ message: error.message });
    if (error instanceof z.ZodError) return reply.code(400).send({ message: 'Datos inválidos', fields: error.issues.map(issue => issue.path.join('.')) });
    if (error instanceof Error) {
      const { code, statusCode } = error as Error & { code?: string; statusCode?: number };
      if (statusCode && statusCode < 500) return reply.code(statusCode).send({ message: 'Solicitud inválida' });
      console.error('[factory]', code ?? error.name);
    }
    return reply.code(500).send({ message: 'Error interno' });
  });
  app.get('/health', async () => ({ mode: demo ? 'demo' : 'live' }));
  app.post('/api/events', async (req, reply) => {
    const key = (req.body as { projectId?: unknown } | null)?.projectId;
    const project = typeof key === 'string' && Object.hasOwn(projects, key) ? projects[key] : undefined;
    if (demo || !project || !authorized(req.headers.authorization ?? '', `Bearer ${project.writeToken}`)) {
      return reply.code(401).send({ message: 'Token de escritura inválido para el proyecto' });
    }
    const original = FactoryEvent.parse(req.body);
    const event = FactoryEvent.parse(clean(original, allSecrets)) as Event;
    const result = store.append(event);
    if (!result.duplicate) changed.emit(event.projectId);
    return reply.code(result.duplicate ? 200 : 201).send(result);
  });

  app.register(async api => {
    api.addHook('preHandler', async (req, reply) => {
      reply.header('cache-control', 'no-store');
      if (!visibleFor(req.headers.authorization).length) return reply.code(401).send({ message: 'Ingresá un token de lectura válido' });
    });
    api.get('/runs', async req => {
      const projects = visibleFor(req.headers.authorization);
      const filters = query.parse(req.query);
      const runs = store.list(projects);
      const term = filters.search.toLocaleLowerCase();
      const relevant = runs.filter(run => (!filters.project || run.projectId === filters.project) &&
        (!term || `#${run.ticketId} ${run.title}`.toLocaleLowerCase().includes(term)));
      const results = relevant.filter(run => !filters.status || run.state === filters.status).sort((a, b) =>
        filters.sort === 'start' ? Date.parse(b.startedAt ?? b.createdAt) - Date.parse(a.startedAt ?? a.createdAt) :
          Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
      const pageSize = 30;
      return {
        runs: results.slice((filters.page - 1) * pageSize, filters.page * pageSize), total: results.length, pageSize,
        projects: projects.map(id => ({ id, name: runs.find(run => run.projectId === id)?.project ?? id })),
        stats: [
          relevant.filter(run => ['PENDING', 'RUNNING', 'RETRYING'].includes(run.state)).length,
          relevant.filter(run => run.state === 'COMPLETED').length,
          relevant.filter(run => run.state === 'BLOCKED').length,
          relevant.reduce((total, run) => total + run.pendingHuman, 0),
          relevant.filter(run => run.state === 'FAILED').length,
        ],
        cursor: cursorFor(projects),
      };
    });
    api.get<{ Params: { run: string } }>('/runs/:run', async (req, reply) => {
      const run = store.run(uuid.parse(req.params.run));
      if (!run || !visibleFor(req.headers.authorization).includes(run.projectId)) return reply.code(404).send({ message: 'Ejecución no disponible' });
      return detail(run);
    });
    api.get<{ Params: { run: string; attempt: string } }>('/runs/:run/attempts/:attempt', async (req, reply) => {
      const run = store.run(uuid.parse(req.params.run));
      const attemptId = uuid.parse(req.params.attempt);
      if (!run || !visibleFor(req.headers.authorization).includes(run.projectId)) return reply.code(404).send({ message: 'Ejecución no disponible' });
      const attempt = run.stages.flatMap(stage => stage.attempts).find(item => item.id === attemptId);
      if (!attempt) return reply.code(404).send({ message: 'Intervención no disponible' });
      return { ...attempt, activity: attempt.activity.slice(-150) };
    });
    api.get<{ Params: { run: string; interaction: string } }>('/runs/:run/humans/:interaction', async (req, reply) => {
      const run = store.run(uuid.parse(req.params.run));
      if (!run || !visibleFor(req.headers.authorization).includes(run.projectId)) return reply.code(404).send({ message: 'Ejecución no disponible' });
      const human = run.humans.find(item => item.interactionId === uuid.parse(req.params.interaction));
      return human ?? reply.code(404).send({ message: 'Solicitud no disponible' });
    });
    api.get<{ Params: { run: string; step: string }; Querystring: { attempt?: string } }>('/runs/:run/profiles/:step', async (req, reply) => {
      const run = store.run(uuid.parse(req.params.run));
      if (!run || !visibleFor(req.headers.authorization).includes(run.projectId)) return reply.code(404).send({ message: 'Ejecución no disponible' });
      const definition = req.params.step === 'orchestrator' ? run.workflow.orchestrator :
        run.workflow.steps.find(step => step.id === req.params.step);
      if (!definition || !profilesRoot) return reply.code(404).send({ message: 'Repositorio de perfiles no disponible' });
      const id = req.query.attempt;
      const trace = run.stages.find(step => step.id === req.params.step)?.attempts.find(item => item.id === id)?.profile;
      const commit = trace?.revision ?? await revision(profilesRoot);
      if (!commit) return reply.code(404).send({ message: 'Revisión no disponible' });
      const path = definition.profile ?? `agents-sf/${definition.agent}.md`;
      try {
        return clean({ path, revision: commit, pinned: Boolean(trace), skills: trace?.skills,
          content: await profile(profilesRoot, path, commit) }, allSecrets);
      } catch { return reply.code(404).send({ message: 'Perfil ausente en la revisión' }); }
    });
    api.get<{ Params: { run: string }; Querystring: { path?: string } }>('/runs/:run/files', async (req, reply) => {
      const run = store.run(uuid.parse(req.params.run));
      if (!run || !visibleFor(req.headers.authorization).includes(run.projectId) || demo) {
        return reply.code(404).send({ message: 'Archivo no disponible' });
      }
      const path = req.query.path ?? run.tracePath;
      const allowed = path && (path === run.tracePath || run.stages.some(stage => stage.attempts.some(attempt =>
        attempt.inputFiles?.includes(path) || attempt.outputFiles?.includes(path))));
      if (!allowed || !path) return reply.code(404).send({ message: 'Archivo no registrado' });
      try {
        const localPath = run.worktree ? `${run.worktree}/${path}` : path;
        return clean({ path, content: await workspaceFile(projects[run.projectId].root, localPath) }, allSecrets);
      } catch { return reply.code(404).send({ message: 'Archivo no disponible en el workspace autorizado' }); }
    });
    api.get<{ Querystring: { since?: string } }>('/stream', (req, reply) => {
      const projects = visibleFor(req.headers.authorization);
      reply.hijack();
      const res = reply.raw;
      res.writeHead(200, {
        'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no',
      });
      const publish = () => res.end(`event: revision\ndata: ${cursorFor(projects)}\n\n`);
      const timeout = setTimeout(publish, 20_000);
      res.on('close', () => {
        clearTimeout(timeout);
        for (const project of projects) changed.off(project, publish);
      });
      if (req.query.since !== cursorFor(projects)) publish();
      else {
        res.write(': ready\n\n');
        for (const project of projects) changed.once(project, publish);
      }
    });
  }, { prefix: '/api' });

  if (webRoot) app.register(fastifyStatic, { root: webRoot, index: ['index.html'] });
  app.addHook('onClose', async () => { store.close(); });
  return { app, notify: (project: string) => changed.emit(project) };
}
