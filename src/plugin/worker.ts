import { makeReader } from './cli.ts';
import { Archive } from './history.ts';
import { Synchronizer } from './sync.ts';
import { object, str } from '../shared/normalize.ts';

type Context = { signal: AbortSignal };
interface Worker {
  host: { call(method: string, input: object): Promise<unknown> };
  panels: { handle(name: string, handler: (value: unknown, context: Context) => unknown): void };
}

let active: Synchronizer | undefined;
export default function activate(orca: Worker) {
  const archive = new Archive({
    get: async key => object(await orca.host.call('storage.get', { key })).value,
    set: (key, value) => orca.host.call('storage.set', { key, value }),
    delete: key => orca.host.call('storage.delete', { key }),
    keys: async () => {
      const result = object(await orca.host.call('storage.keys', {})).keys;
      return Array.isArray(result) ? result.filter((v): v is string => typeof v === 'string') : [];
    },
  });
  const sync = new Synchronizer(makeReader(), archive);
  active = sync;
  const size = 96_000;
  const snapshots = new Map<number, string>();
  let revision = 0;
  function snapshot() {
    const json = JSON.stringify(sync.history.environments.map(({ lastSync: _last, issues: _issues, ...data }) => data));
    if (snapshots.get(revision) !== json) {
      snapshots.set(++revision, json);
      if (snapshots.size > 3) snapshots.delete(revision - 3);
    }
    return { ...sync.view(), revision, chunks: Math.ceil(json.length / size) };
  }

  orca.panels.handle('factory.initial', async () => {
    await sync.load();
    return snapshot();
  });
  orca.panels.handle('factory.sync', async (value, { signal }) => {
    const args = object(value);
    await sync.sync(str(args.environment) ?? 'all', args.manual === true, signal);
    return snapshot();
  });
  orca.panels.handle('factory.chunk', value => {
    const args = object(value);
    const current = typeof args.revision === 'number' && snapshots.get(args.revision);
    const index = args.index;
    if (!current || typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index * size >= current.length) return null;
    return current.slice(index * size, (index + 1) * size);
  });
  orca.panels.handle('factory.configure', async value => {
    try { await sync.configure(value); return snapshot(); }
    catch { return { error: 'cache_write' }; }
  });
  orca.panels.handle('factory.clear', async () => {
    try { await sync.clear(); return snapshot(); }
    catch { return { error: 'cache_write' }; }
  });
  orca.panels.handle('factory.detail', async (value, { signal }) => {
    const args = object(value);
    if (args.kind !== 'worker' && args.kind !== 'chats') return { error: 'invalid_argument' };
    return JSON.parse(JSON.stringify(await sync.details(args.kind, str(args.environment) ?? '', str(args.id) ?? '', signal)));
  });
}
export function deactivate() { active?.stop(); }
