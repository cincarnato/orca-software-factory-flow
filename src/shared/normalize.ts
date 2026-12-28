import type { Bot, Chat, Environment, Message, Run, Session, Task, Worker } from './model.ts';

export type Row = Record<string, unknown>;
export const object = (value: unknown): Row => value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {};
export const list = (value: unknown): Row[] => Array.isArray(value) ? value.map(object) : [];
export const str = (...values: unknown[]) => values.find((v): v is string => typeof v === 'string' && v.trim().length > 0);
const full = (v: unknown) => typeof v === 'string' ? v : undefined;
const strings = (value: unknown) => Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : undefined;
const numeric = (x: unknown) => typeof x === 'number' && Number.isFinite(x) ? x : undefined;
export function time(...values: unknown[]): number | undefined {
  for (const value of values) {
    const n = typeof value === 'string' ? Date.parse(value) : numeric(value);
    if (n !== undefined && Number.isFinite(n) && n > 0) return n;
  }
}
const render = (x: unknown): string | undefined => x === null || x === undefined ? undefined : typeof x === 'string' ? x : JSON.stringify(x);
export const identity = (s: string) => /^(?:[\p{L}\p{N}][\p{L}\p{N}_.:@/-]{0,199})$/u.test(s);

export function environments(rows: Row[]): Environment[] {
  const remote = rows.flatMap(x => x.kind === 'environment' && typeof x.id === 'string' && identity(x.id)
    ? [{ id: x.id, selector: x.id, name: str(x.name) ?? 'Servidor Orca' }] : []);
  const local = rows.find(x => x.kind === 'local');
  return [{ id: 'local', selector: 'local', name: str(local?.name)?.replace(/^this machine$/i, 'Local') ?? 'Local' }, ...remote];
}
export function bot(x: Row): Bot | undefined {
  const id = str(x.id);
  const name = str(x.name);
  if (id && name) return { id, name, provider: str(x.agent), role: str(x.specialty),
    home: str(object(x.chats).home), aliases: [id, 'bot:' + id, name, 'bot:' + name] };
}
export function chat(x: Row): Chat | undefined {
  const id = str(x.id);
  if (id) return { id, title: str(x.title), at: time(x.lastActivityAt), home: x.home === true, closed: x.closed === true };
}
export function session(x: Row): Session | undefined {
  const id = str(x.orcaSessionId, x.sessionId);
  if (id) return { id, terminal: str(x.terminalHandle, x.terminalId), bot: str(object(x.bot).name, x.botName),
    name: str(x.title), state: str(x.state), project: str(x.repo, object(x.repo).name), workspace: str(x.worktreeId) };
}
export function run(x: Row): Run | undefined {
  const id = str(x.id);
  if (id) return { id, title: str(x.objective), coordinator: str(x.coordinator_handle), created: time(x.created_at),
    updated: time(x.updated_at), generation: numeric(x.consumer_generation) };
}
export function task(x: Row): Task | undefined {
  const id = str(x.id), runId = str(x.run_id);
  if (id && runId) return { id, run: runId, title: str(x.display_name, x.task_title), input: render(x.spec),
    output: render(x.result), state: str(x.status), created: time(x.created_at), ended: time(x.completed_at),
    creator: str(x.created_by_terminal_handle) };
}

function payloadOf(value: unknown) {
  try {
    const parsed: unknown = typeof value === 'string' && value.trim() ? JSON.parse(value) : value;
    return { data: object(parsed), invalid: false };
  } catch { return { data: {}, invalid: true }; }
}
export function message(x: Row): Message | undefined {
  const id = str(x.id);
  if (!id) return;
  const { data: p, invalid } = payloadOf(x.payload);
  const req = object(p.botRequest), answer = object(p.botAnswer), settings = object(p.workerSettings);
  const read = x.read === true || x.read === 1 ? true : x.read === false || x.read === 0 ? false : undefined;
  return {
    id, run: str(x.run_id, x.runId), from: str(x.from_handle, x.from), to: str(x.to_handle, x.to),
    subject: full(x.subject) ?? '', body: full(x.body), type: str(x.type) ?? 'unknown',
    thread: str(x.thread_id, x.threadId), request: str(p.requestId, answer.requestId, x.reply_to_message_id),
    dispatch: str(p.dispatchId, x.dispatch_id), task: str(p.taskId, x.task_id),
    sender: str(req.from, answer.from), recipient: str(req.to, req.for),
    outcome: str(p.outcome, answer.outcome), project: str(p.repository, p.project, req.repository),
    ticket: str(p.ticketId, req.ticketId) ?? (Number.isSafeInteger(p.ticketId) ? String(p.ticketId) : undefined),
    sequence: numeric(x.sequence), at: time(x.created_at, x.createdAt), delivered: time(x.delivered_at, x.deliveredAt), read,
    payload: render(x.payload), invalidPayload: invalid || undefined, files: strings(p.filesModified), report: str(p.reportPath),
    model: str(settings.model, settings.effectiveModel), effort: str(settings.effort, settings.reasoningEffort),
  };
}
export function worker(x: Row): Worker | undefined {
  const projection = object(x.projection), d = object(x.dispatch), w = object(x.worker), observation = object(x.observation);
  const parent = object(projection.parent), provider = object(projection.provider), launch = object(w.startOptions);
  const id = str(x.dispatchId, d.id, projection.dispatchId);
  if (!id) return;
  return { id, run: str(x.runId, d.runId, projection.runId), task: str(x.taskId, d.taskId, d.task_id, projection.taskId),
    terminal: str(x.agentTerminalHandle, w.agentTerminalHandle, d.assigneeHandle), workspace: str(w.worktreeId, object(projection.workspace).id),
    coordinator: str(x.coordinatedFrom, object(x.coordinatedFrom).handle, object(x.coordinatedFrom).sessionId),
    parent: str(parent.dispatchId, d.creatorDispatchId), state: str(x.workerState, w.state, object(projection.stage).worker, x.dispatchStatus, d.status),
    outcome: str(projection.outcome), live: str(object(projection.evidence).liveStatus), waiting: observation.agentWait ? true : undefined,
    model: str(provider.model, launch.model), provider: str(provider.agent, launch.agent, projection.provider),
    effort: str(provider.effort, launch.effort), started: time(d.dispatchedAt, w.createdAt),
    ended: time(d.completedAt), retry: str(d.retryOfDispatchId, d.followUpOf) };
}

export function normalized<T>(rows: Row[], parse: (row: Row) => T | undefined): T[] {
  return rows.flatMap(row => { const value = parse(row); return value === undefined ? [] : [value]; });
}
