import type { Chat, Environment, EnvironmentData, Preferences, Worker } from '../shared/model.ts';

interface Frame {
  on(name: string, callback: (event: { colorScheme?: string }) => void): { dispose(): void };
  plugin: { request<T>(method: string, value: unknown, options?: { timeoutMs: number; signal?: AbortSignal }): Promise<T> };
  shell?: { openExternal(url: string): Promise<{ opened: boolean }> };
}
declare global { interface Window { orca?: Frame } }
export const frame = window.orca;
export const demo = import.meta.env.MODE === 'demo';
export const fixtureSource = import.meta.env.MODE === 'demo' ? () => import('../../tests/fixtures/orca.ts') : undefined;
export type EnvironmentView = { env: Environment; lastSync: number | null; partial: boolean; stale: boolean; issues: string[]; bots: number; messages: number };
export type Snapshot = { environments: EnvironmentView[]; preferences: Preferences; revision: number; chunks: number;
  discoveryIssue: string | null; storageIssue: string | null };
export type Details = { error?: string; worker?: Worker | null; chats?: Chat[] };

export function request<T>(method: string, value?: unknown, signal?: AbortSignal) {
  if (!frame) return Promise.reject(new Error('frame_unavailable'));
  return frame.plugin.request<T>(method, value ?? null, { timeoutMs: 90_000, signal });
}

export async function unpack(snapshot: Snapshot, signal?: AbortSignal) {
  const chunks: string[] = [];
  for (let start = 0; start < snapshot.chunks; start += 3) {
    const pages = await Promise.all(Array.from({ length: Math.min(3, snapshot.chunks - start) }, (_, offset) =>
      request<string | null>('factory.chunk', { revision: snapshot.revision, index: start + offset }, signal)));
    if (pages.some(page => page === null)) throw new Error('snapshot_changed');
    chunks.push(...pages as string[]);
  }
  return JSON.parse(chunks.join('')) as EnvironmentData[];
}

export async function external(url: string) {
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return;
    if (frame?.shell) await frame.shell.openExternal(parsed.href);
    else if (!frame) window.open(parsed.href, '_blank', 'noopener,noreferrer');
  } catch { /* Ignore invalid links or a cancelled host prompt. */ }
}
