import { gzipSync, gunzipSync } from 'node:zlib';
import type { History, Preferences } from '../shared/model.ts';
import { defaults } from '../shared/model.ts';
import { object } from '../shared/normalize.ts';

export interface Storage {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<unknown>;
  delete(key: string): Promise<unknown>;
  keys(): Promise<string[]>;
}
const index = 'sf.history.v1';
const prefsKey = 'sf.preferences.v1';
const prefix = 'sf.archive.';
const chunkSize = 120_000;
const maxEncoded = 2_080_000;
const empty = (): History => ({ version: 1, environments: [] });

export function validatePreferences(input: unknown): Preferences {
  const p = object(input);
  return { coordinator: typeof p.coordinator === 'string' && /^[\p{L}\p{N}_. -]{1,80}$/u.test(p.coordinator)
    ? p.coordinator : defaults.coordinator,
    retentionDays: typeof p.retentionDays === 'number' && Number.isInteger(p.retentionDays) &&
      p.retentionDays >= 1 && p.retentionDays <= 365 ? p.retentionDays : defaults.retentionDays };
}

export function retained(history: History, days: number, now: number): History {
  const cutoff = now - days * 86400_000;
  const fresh = (at?: number) => at === undefined || at >= cutoff;
  return { version: 1, environments: history.environments.map(d => {
    const messages = d.messages.filter(m => fresh(m.at));
    const workers = d.workers.filter(w => !w.ended || fresh(w.ended));
    const referenced = new Set([...messages.map(m => m.run), ...workers.map(w => w.run)]);
    return { ...d, messages, workers,
      runs: d.runs.filter(r => referenced.has(r.id) || fresh(r.updated ?? r.created)),
      tasks: d.tasks.filter(t => referenced.has(t.run) || fresh(t.ended ?? t.created)),
      partial: d.partial || messages.length < d.messages.length };
  }) };
}
function encode(data: History) {
  const json = JSON.stringify(data);
  return Buffer.byteLength(json) > 80 * 1024 * 1024 ? undefined : gzipSync(json).toString('base64');
}

export function budget(history: History): { value: string; bounded: boolean } {
  let value = encode(history);
  if (value !== undefined && value.length <= maxEncoded) return { value, bounded: false };
  const copy: History = structuredClone(history);
  for (const d of copy.environments) d.partial = true;
  for (const d of copy.environments) {
    d.tasks = d.tasks.map(({ input: _input, output: _output, ...task }) => task);
  }
  while ((value = encode(copy)) === undefined || value.length > maxEncoded) {
    const candidates = copy.environments.filter(d => d.messages.length).sort((a, b) => b.messages.length - a.messages.length);
    if (!candidates.length) {
      if (copy.environments.length === 0) break;
      copy.environments.shift();
    } else {
      const data = candidates[0];
      data.messages.sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
      data.messages = data.messages.slice(0, Math.floor(data.messages.length * .8));
    }
  }
  return { value: value ?? encode(empty())!, bounded: true };
}

export class Archive {
  private storage: Storage;
  private last?: string;
  private saving: Promise<unknown> = Promise.resolve();
  constructor(storage: Storage) { this.storage = storage; }

  async load(): Promise<History> {
    const info = object(await this.storage.get(index));
    if (info.slot !== 'a' && info.slot !== 'b') return empty();
    if (typeof info.count !== 'number' || !Number.isInteger(info.count) || info.count < 1 || info.count > 20) {
      throw new Error('cache_invalid');
    }
    const chunks = await Promise.all(Array.from({ length: info.count }, (_, i) =>
      this.storage.get(prefix + info.slot + '.' + i)));
    if (chunks.some(part => typeof part !== 'string')) throw new Error('cache_invalid');
    const encoded = chunks.join('');
    const state = JSON.parse(gunzipSync(Buffer.from(encoded, 'base64'), { maxOutputLength: 96 * 1024 * 1024 }).toString()) as History;
    if (state.version !== 1 || !Array.isArray(state.environments)) throw new Error('cache_invalid');
    this.last = encoded;
    return state;
  }

  save(history: History): Promise<boolean> {
    const work = this.saving.catch(() => {}).then(() => this.write(history));
    this.saving = work;
    return work;
  }

  private async write(history: History): Promise<boolean> {
    const { value, bounded } = budget(history);
    if (value === this.last) return bounded;
    const previous = object(await this.storage.get(index)).slot;
    const slot = previous === 'a' ? 'b' : 'a';
    const keys = await this.storage.keys();
    for (const key of keys.filter(k => k.startsWith(prefix + slot + '.'))) await this.storage.delete(key);
    const count = Math.ceil(value.length / chunkSize);
    for (let i = 0; i < count; i++) await this.storage.set(prefix + slot + '.' + i, value.slice(i * chunkSize, (i + 1) * chunkSize));
    await this.storage.set(index, { slot, count });
    this.last = value;
    if (previous === 'a' || previous === 'b') {
      for (const key of keys.filter(k => k.startsWith(prefix + previous + '.'))) await this.storage.delete(key);
    }
    return bounded;
  }

  clear() {
    const work = this.saving.catch(() => {}).then(async () => {
      await this.storage.delete(index);
      for (const key of (await this.storage.keys()).filter(k => k.startsWith(prefix))) await this.storage.delete(key);
      this.last = undefined;
    });
    this.saving = work;
    return work;
  }

  async preferences() { return validatePreferences(await this.storage.get(prefsKey)); }
  async configure(input: unknown) {
    const preferences = validatePreferences(input);
    await this.storage.set(prefsKey, preferences);
    return preferences;
  }
}
