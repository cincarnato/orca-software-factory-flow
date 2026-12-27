import { chmod, mkdir, readFile, readdir } from 'node:fs/promises';
import { dirname, extname, resolve } from 'node:path';
import { parse as yaml } from 'yaml';
import { z } from 'zod';
import { id, projectSettings, Workflow } from '../shared/contracts.ts';
import type { WorkflowDefinition } from '../shared/contracts.ts';
import { Store } from './store.ts';
import { createServer } from './server.ts';
import { seedDemo } from './demo.ts';

async function start() {
  const demo = process.argv.includes('--demo');
  const port = z.coerce.number().int().min(1).max(65535).parse(process.env.SF_PORT ?? (demo ? 4173 : 4319));
  const workflowDir = resolve(process.env.SF_WORKFLOWS ?? 'workflows');
  const definitions = new Map<string, WorkflowDefinition>();
  for (const filename of (await readdir(workflowDir)).sort()) {
    const ext = extname(filename);
    if (!['.json', '.yaml', '.yml'].includes(ext)) continue;
    const raw = await readFile(resolve(workflowDir, filename), 'utf8');
    const definition = Workflow.parse(ext === '.json' ? JSON.parse(raw) : yaml(raw));
    if (definitions.has(definition.id)) throw new Error(`Workflow duplicado en ${filename}`);
    definitions.set(definition.id, definition);
  }
  const mode = demo ? 'demo' : 'live';
  const path = demo ? ':memory:' : resolve(process.env.SF_DATABASE ?? '.factory/events.sqlite');
  const projects = demo ? {} : z.record(id, projectSettings).parse(
    JSON.parse(await readFile(resolve(process.env.SF_PROJECTS_FILE ?? '.factory/projects.json'), 'utf8')));
  const reads = new Set(Object.values(projects).map(project => project.readToken));
  const writes = Object.values(projects).map(project => project.writeToken);
  if (!demo && (!Object.keys(projects).length || writes.some(token => reads.has(token)) || new Set(writes).size !== writes.length)) {
    throw new Error('Configurá proyectos con tokens de escritura exclusivos, separados de los de lectura');
  }
  process.umask(0o077);
  if (!demo) await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const store = new Store(path, definitions);
  if (!demo) await chmod(path, 0o600);
  const { app, notify } = createServer({ store, projects, demo, profilesRoot: process.env.SF_PROFILES_ROOT,
    webRoot: resolve('dist/web') });
  if (demo) {
    const workflow = definitions.get('software-factory');
    if (!workflow) throw new Error('Falta el workflow de demostración');
    const advance = seedDemo(store, workflow);
    const updates = setInterval(() => {
      advance();
      notify('demo');
    }, 60_000);
    updates.unref();
    app.addHook('onClose', async () => { clearInterval(updates); });
  }
  await app.listen({ port, host: '127.0.0.1' });
  console.log(`Software Factory (${mode}) · http://127.0.0.1:${port}`);
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => { void app.close(); });
}

start().catch(error => {
  console.error('No se pudo iniciar Software Factory:', error instanceof z.ZodError ?
    error.issues.map(issue => issue.path.join('.')).join(', ') : error.code ?? error.message);
  process.exitCode = 1;
});
