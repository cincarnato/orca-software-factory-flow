import type { Environment, EnvironmentData, History, Message, Preferences } from '../shared/model.ts';
import { defaults } from '../shared/model.ts';
import { bot, chat, environments, list, message, normalized, object, run, session, str, task, worker } from '../shared/normalize.ts';
import type { Row } from '../shared/normalize.ts';
import type { Command, Read } from './cli.ts';
import { Archive, retained } from './history.ts';

const recent = 80;
const wide = 500;
const local: Environment = { id: 'local', name: 'Local', selector: 'local' };
const empty = (env: Environment): EnvironmentData => ({
  env, bots: [], sessions: [], runs: [], tasks: [], workers: [], messages: [], partial: false, issues: [], stale: false,
});
type Lane = 'messages' | 'registries' | 'activity' | 'runs' | 'tasks';
type Schedule = { due: number; errors: number; issue?: string };

function merge<T extends { id: string }>(previous: T[], next: T[]) {
  return [...new Map([...previous, ...next].map(row => [row.id, row])).values()];
}
const problem = (error: unknown) => error instanceof Error && /^[a-z0-9_]{1,64}$/.test(error.message)
  ? error.message : 'unknown_error';

export class Synchronizer {
  history: History = { version: 1, environments: [] };
  prefs: Preferences = defaults;
  storageIssue?: string;
  private read: Read;
  private archive: Archive;
  private now: () => number;
  private schedule = new Map<string, Schedule>();
  private known = new Map<string, Environment>([[local.id, local]]);
  private discovery = 0;
  private discoveryIssue?: string;
  private ready?: Promise<void>;
  private current?: Promise<void>;
  private previousFingerprint = '';
  private cacheWritten = 0;
  private closing = new AbortController();
  private taskOffsets = new Map<string, number>();

  constructor(read: Read, archive: Archive, now = Date.now) { this.read = read; this.archive = archive; this.now = now; }

  load(): Promise<void> {
    return this.ready ??= (async () => {
      const [data, prefs] = await Promise.allSettled([this.archive.load(), this.archive.preferences()]);
      if (data.status === 'fulfilled') this.history = data.value;
      else this.storageIssue = 'cache_invalid';
      if (prefs.status === 'fulfilled') this.prefs = prefs.value;
      else this.storageIssue ??= 'cache_invalid';
      for (const d of this.history.environments) { d.stale = true; d.issues = []; }
    })();
  }

  async sync(selection: string, manual: boolean, external?: AbortSignal) {
    await this.load();
    if (this.current) return this.current;
    const signal = AbortSignal.any([this.closing.signal, ...(external ? [external] : [])]);
    this.current = this.tick(selection, manual, signal).finally(() => { this.current = undefined; });
    return this.current;
  }

  private async tick(selection: string, manual: boolean, signal: AbortSignal) {
    const now = this.now();
    if (manual || !this.discovery || now >= this.discovery) {
      try {
        const reply = await this.read('hosts', {}, signal);
        if (!Array.isArray(reply.hosts)) throw new Error('cli_incompatible');
        this.known = new Map(environments(list(reply.hosts)).map(env => [env.id, env]));
        this.discoveryIssue = undefined;
        this.discovery = now + 60_000;
      } catch (error) {
        if (signal.aborted) return;
        this.discoveryIssue = problem(error);
        this.discovery = now + 15_000;
      }
    }
    if (signal.aborted) return;
    const targets = [...this.known.values()].filter(env => selection === 'all' || env.id === selection);
    const byId = new Map(this.history.environments.map(d => [d.env.id, d]));
    for (const d of byId.values()) if (!this.known.has(d.env.id)) {
      byId.set(d.env.id, { ...d, stale: true, issues: ['environment_missing'] });
    }
    for (let offset = 0; offset < targets.length; offset += 2) {
      const batch = targets.slice(offset, offset + 2);
      await Promise.all(batch.map(async env => {
        const value = await this.refresh(byId.get(env.id) ?? empty(env), env, manual, signal);
        if (!signal.aborted) byId.set(env.id, value);
      }));
      if (signal.aborted) return;
    }
    for (const env of this.known.values()) if (!byId.has(env.id)) byId.set(env.id, empty(env));
    this.history = retained({ version: 1, environments: [...byId.values()] }, this.prefs.retentionDays, now);
    const fingerprint = JSON.stringify(this.history.environments.map(({ lastSync: _lastSync, ...d }) => d));
    if (fingerprint !== this.previousFingerprint || this.storageIssue === 'cache_write' || now - this.cacheWritten >= 60_000) {
      try {
        const bounded = await this.archive.save(this.history);
        this.storageIssue = bounded ? 'cache_quota' : undefined;
        this.previousFingerprint = fingerprint;
        this.cacheWritten = now;
      } catch { this.storageIssue = 'cache_write'; }
    }
  }

  private async refresh(previous: EnvironmentData, env: Environment, manual: boolean, signal: AbortSignal) {
    let result = { ...previous, env };
    const started = this.now();
    const lane = async (kind: Lane, interval: number, read: () => Promise<Partial<EnvironmentData>>) => {
      if (signal.aborted) return;
      const key = env.id + ':' + kind;
      const state = this.schedule.get(key) ?? { due: 0, errors: 0 };
      if (!manual && state.due > started) return;
      try {
        const update = await read();
        if (signal.aborted) return;
        result = { ...result, ...update, partial: result.partial || update.partial === true };
        this.schedule.set(key, { errors: 0, due: started + interval });
      } catch (error) {
        if (signal.aborted) return;
        this.schedule.set(key, { errors: state.errors + 1, due: started + Math.min(60_000, interval * 2 ** Math.min(5, state.errors + 1)),
          issue: problem(error) });
        if (kind === 'messages') result.stale = true;
      }
    };
    const read = (op: Command, props = {}) => this.read(op, { env, ...props }, signal);
    const rows = (value: Row, key: string) => {
      if (!Array.isArray(value[key])) throw new Error('cli_incompatible');
      return list(value[key]);
    };
    const page = async (op: 'runs' | 'workers') => {
      const output: Row[] = [];
      const seen = new Set<string>();
      let cursor: string | undefined;
      for (let i = 0; i < 5; i++) {
        const response = await read(op, { limit: 100, cursor });
        output.push(...rows(response, op));
        const next = object(response.page).nextCursor ?? response.nextCursor;
        cursor = typeof next === 'number' ? String(next) : str(next);
        if (!cursor || seen.has(cursor) || signal.aborted) return { output, partial: Boolean(cursor) };
        seen.add(cursor);
      }
      return { output, partial: true };
    };
    await Promise.all([
      lane('messages', 5_000, async () => {
        const hasHistory = previous.messages.length > 0;
        let incoming = normalized(rows(await read('messages', { limit: hasHistory && !manual ? recent : wide }), 'messages'), message);
        let partial = previous.partial;
        const lastIds = new Set(previous.messages.map(m => m.id));
        if (incoming.length >= recent && hasHistory && !manual && !incoming.some(m => lastIds.has(m.id))) {
          incoming = normalized(rows(await read('messages', { limit: wide }), 'messages'), message);
        }
        if (incoming.length >= wide) {
          partial = true;
          const activeRuns = [...new Set(incoming.flatMap(m => m.run ? [m.run] : []))];
          const offset = Math.floor(started / 5_000) % Math.max(1, activeRuns.length);
          for (const id of [...activeRuns.slice(offset), ...activeRuns.slice(0, offset)].slice(0, 2)) {
            if (signal.aborted) break;
            const extra = await read('messages', { run: id, limit: wide }).catch(() => ({} as Row));
            if (Array.isArray(extra.messages)) {
              incoming = merge(incoming, normalized(list(extra.messages), message));
            }
          }
        }
        return { messages: merge(previous.messages, incoming), partial: partial || result.partial, lastSync: this.now(), stale: false };
      }),
      lane('activity', 10_000, async () => {
        const workers = await page('workers');
        const workerRows = normalized(workers.output, worker);
        const resultAgents = await read('agents').catch(() => undefined);
        if (!resultAgents) this.schedule.set(env.id + ':agents', { errors: 1, due: 0, issue: 'agent_status_unavailable' });
        else this.schedule.delete(env.id + ':agents');
        return { workers: merge(previous.workers, workerRows),
          sessions: resultAgents ? normalized(rows(resultAgents, 'agents'), session) : [],
          partial: result.partial || workers.partial || resultAgents?.truncated === true };
      }),
    ]);
    await Promise.all([
      lane('registries', 60_000, async () => {
        const response = await read('bots');
        return { bots: normalized(rows(response, 'bots'), bot) };
      }),
      lane('runs', 15_000, async () => {
        const runs = await page('runs');
        const listed = merge(previous.runs, normalized(runs.output, run));
        const known = new Set(listed.map(item => item.id));
        const ordered = result.messages.slice().sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
        const found = [...new Set(ordered.flatMap(item => item.run && !known.has(item.run) ? [item.run] : []))];
        const details = [];
        for (const id of found.slice(0, 4)) {
          if (signal.aborted) break;
          const reply = await read('run', { id }).catch(() => ({} as Row));
          const resolved = run(object(reply.run));
          if (resolved) details.push(resolved);
        }
        return { runs: merge(listed, details), partial: result.partial || runs.partial };
      }),
    ]);
    await lane('tasks', 30_000, async () => {
      const ids = [...new Set([...result.workers.flatMap(w => w.run ? [w.run] : []),
        ...result.messages.slice().sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).flatMap(m => m.run ? [m.run] : [])])];
      if (!ids.length) return {};
      const offset = (this.taskOffsets.get(env.id) ?? 0) % ids.length;
      this.taskOffsets.set(env.id, offset + 3);
      const replies = await Promise.allSettled([...ids.slice(offset), ...ids.slice(0, offset)].slice(0, 3).map(id => read('tasks', { run: id })));
      const available = replies.flatMap(r => r.status === 'fulfilled' ? normalized(list(r.value.tasks), task) : []);
      if (replies.every(r => r.status === 'rejected')) {
        const first = replies[0];
        if (first.status === 'rejected') throw first.reason;
      }
      return { tasks: merge(previous.tasks, available) };
    });
    return { ...result, issues: [...new Set([...this.schedule.entries()]
      .filter(([key, value]) => key.startsWith(env.id + ':') && value.issue)
      .map(([, value]) => value.issue!))] };
  }

  view() {
    return { environments: this.history.environments.map(({ env, lastSync, partial, stale, issues, bots, messages }) =>
      ({ env, lastSync: lastSync ?? null, partial, stale, issues, bots: bots.length, messages: messages.length })),
      preferences: this.prefs, storageIssue: this.storageIssue ?? null, discoveryIssue: this.discoveryIssue ?? null };
  }

  async configure(value: unknown) {
    await this.load();
    await this.current;
    this.prefs = await this.archive.configure(value);
    this.history = retained(this.history, this.prefs.retentionDays, this.now());
    this.storageIssue = await this.archive.save(this.history) ? 'cache_quota' : undefined;
    return this.prefs;
  }

  async clear() {
    await this.load();
    await this.current;
    await this.archive.clear();
    this.history = { version: 1, environments: [...this.known.values()].map(empty) };
    this.schedule.clear();
    this.previousFingerprint = '';
    this.storageIssue = undefined;
  }

  async details(kind: 'worker' | 'chats', envId: string, id: string, external?: AbortSignal) {
    await this.load();
    const env = this.known.get(envId);
    const data = this.history.environments.find(d => d.env.id === envId);
    const registered = kind === 'worker' ? data?.workers.some(w => w.id === id) : data?.bots.some(b => b.id === id);
    if (!env || !registered) return { error: 'source_unavailable' };
    const signal = AbortSignal.any([this.closing.signal, ...(external ? [external] : [])]);
    try {
      const raw = await this.read(kind, { env, id }, signal);
      if (kind === 'chats') {
        const chats = normalized(list(raw.chats), chat);
        const bot = data?.bots.find(b => b.id === id);
        if (bot) bot.aliases = [...new Set([...bot.aliases, ...chats.map(c => c.id)])];
        return { chats };
      }
      const details = worker(raw);
      if (details && data) {
        data.workers = data.workers.map(w => w.id === details.id ? { ...w, ...Object.fromEntries(
          Object.entries(details).filter(([, value]) => value !== undefined)) } : w);
      }
      return { worker: details ?? null };
    } catch (error) { return { error: problem(error) }; }
  }

  stop() { this.closing.abort(); }
}
