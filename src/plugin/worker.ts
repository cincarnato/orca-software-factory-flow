import { z } from 'zod';
import { session } from '../shared/contracts.ts';
import { matchLive } from '../shared/projection.ts';

type AgentRow = { sessionId?: string | null; terminalId: string | null; state: string };
type HostValue = { agents?: AgentRow[]; focused?: boolean; value?: string | null; settings?: Record<string, unknown>; status?: string };
interface Worker {
  host: { has(method: string): boolean; call(method: string, input: object): Promise<HostValue> };
  panels: { handle(name: string, handler: (value: unknown, context: { signal: AbortSignal }) => unknown): void; post(name: string, value: object): void };
  events: { on(name: string, handler: (event: { sessionId?: string }) => void): void };
}

const apiPath = z.string().max(1500).regex(/^\/(?:health|api\/(?:runs(?:\/[a-f0-9-]+(?:\/(?:(?:attempts|humans)\/[a-f0-9-]+|profiles\/[a-zA-Z0-9_-]+|files))?)?|stream))(?:\?[^\r\n#]*)?$/);
const tokenSchema = z.string().min(24).max(256).regex(/^[\w.-]+$/);

export default function activate(orca: Worker) {
  let sessionToken: string | undefined;
  orca.panels.handle('factory.connect', async value => {
    const token = tokenSchema.parse(value);
    const { status } = await orca.host.call('secrets.protection', {});
    if (status === 'os-keyring') await orca.host.call('secrets.set', { key: 'reader', value: token });
    sessionToken = token;
    return { saved: status === 'os-keyring' };
  });
  orca.panels.handle('factory.query', async (value, { signal }) => {
    const path = apiPath.parse(value);
    try {
      const port = z.number().int().min(1).max(65535).parse((await orca.host.call('settings.get', {})).settings?.port ?? 4319);
      const token = sessionToken ?? (await orca.host.call('secrets.get', { key: 'reader' })).value;
      const response = await fetch(`http://127.0.0.1:${port}${path}`, {
        headers: typeof token === 'string' ? { authorization: `Bearer ${token}` } : {},
        signal: AbortSignal.any([signal, AbortSignal.timeout(24_000)]), redirect: 'error',
      });
      if (!response.ok) return { status: response.status };
      if (path.startsWith('/api/stream?')) return { status: 200, data: await response.text() };
      return { status: 200, data: await response.json() };
    } catch { return { status: 503 }; }
  });

  async function live(value: unknown) {
    const relation = session.parse(value);
    if (!relation.workspaceId || !relation.sessionId || !orca.host.has('agents.list')) return undefined;
    const result = await orca.host.call('agents.list', { workspaceId: relation.workspaceId });
    const agents = result && typeof result === 'object' ? result.agents : undefined;
    return matchLive(relation, agents ?? []);
  }

  orca.panels.handle('factory.session', async value => {
    try {
      const agent = await live(value);
      return { ...(agent ? { state: agent.state } : {}), canFocus: Boolean(agent?.terminalId && orca.host.has('terminal.focus')) };
    } catch { return { canFocus: false }; }
  });
  orca.panels.handle('factory.focus', async value => {
    try {
      const agent = await live(value);
      if (!agent?.terminalId || !orca.host.has('terminal.focus')) return { focused: false };
      return await orca.host.call('terminal.focus', { terminalId: agent.terminalId });
    } catch { return { focused: false }; }
  });
  orca.events.on('agent.status.changed', event => {
    if (event.sessionId) orca.panels.post('factory.orca-status', { sessionId: event.sessionId });
  });
}
