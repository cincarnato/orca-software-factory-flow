import type { Session } from '../shared/contracts.ts';

interface OrcaFrame {
  on(name: string, callback: (event: { colorScheme?: string }) => void): { dispose(): void };
  plugin: {
    request<T>(method: string, value: unknown, options?: { timeoutMs: number; signal?: AbortSignal }): Promise<T>;
    on(name: string, callback: (value: { sessionId: string }) => void): { dispose(): void };
  };
  shell?: { openExternal(url: string): Promise<{ opened: boolean }> };
  files?: { saveAs(request: { suggestedName: string; mimeType: string; data: ArrayBuffer }): Promise<{ status: string }> };
}
declare global { interface Window { orca?: OrcaFrame } }

export const frame = window.orca;
const tokenKey = 'software-factory-reader';

export class RequestError extends Error {
  status: number;
  constructor(status: number) {
    super(status === 401 ? 'Ingresá un token de lectura válido' : 'Recurso no disponible');
    this.status = status;
  }
}

export async function connect(token: string) {
  if (frame) return frame.plugin.request<{ saved: boolean }>('factory.connect', token);
  sessionStorage.setItem(tokenKey, token);
  return { saved: true };
}

export async function api<T>(path: string, signal?: AbortSignal): Promise<T> {
  if (frame) {
    const result = await frame.plugin.request<{ status: number; data: T }>('factory.query', path, { timeoutMs: 25_000, signal });
    if (result.status !== 200) throw new RequestError(result.status);
    return result.data;
  }
  const token = sessionStorage.getItem(tokenKey);
  const response = await fetch(path, { signal, headers: token ? { authorization: `Bearer ${token}` } : {} });
  if (!response.ok) throw new RequestError(response.status);
  return path.startsWith('/api/stream?') ? await response.text() as T : await response.json();
}

export async function revision(since: string, signal: AbortSignal) {
  const stream = await api<string>(`/api/stream?since=${encodeURIComponent(since)}`, signal);
  const cursor = /^data: (.+)$/m.exec(stream)?.[1];
  if (!cursor) throw new Error('Conexión interrumpida');
  return cursor;
}

export async function saveAs(content: string, name: string) {
  if (frame?.files) {
    const data = new TextEncoder().encode(content).buffer;
    await frame.files.saveAs({ suggestedName: name, mimeType: 'text/markdown', data });
    return;
  }
  const url = URL.createObjectURL(new Blob([content], { type: 'text/markdown' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function getLive(session: Session) {
  return frame?.plugin.request<{ state?: string; canFocus: boolean }>('factory.session', session);
}
