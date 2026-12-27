import { z } from 'zod';

export const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/);
export const uuid = z.uuid();
export const at = z.iso.datetime({ offset: true });
const label = z.string().trim().min(1).max(240);
const note = z.string().min(1).max(6000);
const content = z.string().max(49_152);
export const relative = z.string().min(1).max(500).refine(path =>
  !/[:\\\x00-\x1f\x7f]/.test(path) && path.split('/').every(part => part && part !== '..' && part !== '.'));
export const tracePath = relative.refine(path => /^docs\/tickets\/[^/]+\.md$/i.test(path));
const webUrl = z.url({ protocol: /^https?$/ }).max(1000).refine(value => {
  const url = new URL(value);
  return !url.username && !url.password;
});
const sessionKey = z.string().min(1).max(300).regex(/^[\w.:/@+-]+$/);
export const session = z.object({
  workspaceId: sessionKey.optional(),
  sessionId: sessionKey.optional(),
  parentSessionId: sessionKey.optional(),
  provider: label.optional(),
  model: label.optional(),
  reasoningLevel: label.optional(),
}).strict();
const result = z.string().regex(/^[A-Z][A-Z0-9_]{0,63}$/);
const agent = z.object({ agent: id, name: label, icon: id, profile: relative.optional(), results: z.array(result).max(30).optional() });
const maxCycles = z.number().int().min(0).max(20);
const step = agent.extend({
  id, optional: z.boolean().optional(), continueOn: z.array(result).max(30).optional(),
  waitHumanOn: z.array(result).max(30).optional(),
  onRejected: z.object({ target: id, resumeAt: id, maxCorrectionCycles: maxCycles.optional() }).strict().optional(),
}).strict();
export const Workflow = z.object({
  id, name: label, version: z.number().int().positive(), orchestrator: agent.strict(),
  defaults: z.object({ maxCorrectionCycles: maxCycles }).strict(),
  steps: z.array(step).min(1).max(40),
}).strict().superRefine((definition, ctx) => {
  const ids = definition.steps.map(stage => stage.id);
  for (const [index, stage] of definition.steps.entries()) {
    const invalid = ids.indexOf(stage.id) !== index || stage.id === 'orchestrator';
    if (invalid) ctx.addIssue({ code: 'custom', path: ['steps', index, 'id'], message: 'ID de etapa duplicado o reservado' });
    const correction = stage.onRejected;
    if (correction && (ids.indexOf(correction.target) < 0 || ids.indexOf(correction.target) >= index ||
      ids.indexOf(correction.resumeAt) < 0 || ids.indexOf(correction.resumeAt) <= ids.indexOf(correction.target))) {
      ctx.addIssue({ code: 'custom', path: ['steps', index, 'onRejected'], message: 'El retorno debe apuntar a una etapa anterior y la reanudación debe ser posterior al retorno' });
    }
    if (stage.results && [...stage.continueOn ?? [], ...stage.waitHumanOn ?? []].some(value => !stage.results?.includes(value))) {
      ctx.addIssue({ code: 'custom', path: ['steps', index, 'results'], message: 'Los resultados declarados deben incluir las condiciones de la etapa' });
    }
  }
});
export type WorkflowDefinition = z.infer<typeof Workflow>;
export const statuses = ['PENDING', 'RUNNING', 'COMPLETED', 'WAITING_HUMAN', 'BLOCKED', 'REJECTED', 'FAILED', 'SKIPPED', 'RETRYING', 'CANCELLED', 'UNKNOWN'] as const;
export type Status = typeof statuses[number];

const base = z.object({ schemaVersion: z.literal(1), eventId: uuid, workflowRunId: uuid, timestamp: at, projectId: id });
const create = z.object({
  workflowId: id, ticketId: id, title: label, project: label.optional(), repository: label, branch: label,
  redmineUrl: webUrl.optional(), requirement: content.optional(), tracePath: tracePath.optional(), worktree: relative.optional(),
  orca: session.optional(),
}).strict();
const lifecycle = z.object({ summary: note.optional(), output: content.optional() }).strict();
const attempt = base.extend({ stepId: id, agentId: id, attemptId: uuid, attempt: z.number().int().min(1).max(1000) });
const profileRef = z.object({ revision: z.string().regex(/^[a-f0-9]{40}$/i), skills: z.array(id).max(30).optional() }).strict();
const files = z.array(relative).max(20).optional();
const metrics = z.object({
  inputTokens: z.number().int().nonnegative().optional(), outputTokens: z.number().int().nonnegative().optional(),
  cacheReadTokens: z.number().int().nonnegative().optional(), cacheWriteTokens: z.number().int().nonnegative().optional(),
  cost: z.object({ amount: z.number().nonnegative(), currency: z.string().regex(/^[A-Z]{3}$/) }).strict().optional(),
}).strict();
const terminalAttempt = z.object({
  result: result.optional(), summary: note.optional(), output: content.optional(), metrics: metrics.optional(), files,
}).strict();
const retry = z.object({ requestedBy: id, previousAttemptId: uuid, rejectionAttemptId: uuid, reason: note }).strict();
const request = z.object({
  interactionId: uuid, stepId: id, attemptId: uuid.optional(), question: note, context: content.optional(),
  reason: note.optional(), options: z.array(label).max(15).optional(), recommendation: note.optional(), orca: session.optional(),
}).strict();
const response = z.object({ interactionId: uuid, actor: label, answer: note, delivery: z.literal('confirmed') }).strict();

export const FactoryEvent = z.discriminatedUnion('event', [
  base.extend({ event: z.literal('workflow.created'), payload: create }).strict(),
  base.extend({ event: z.enum(['workflow.started', 'workflow.paused', 'workflow.resumed', 'workflow.completed', 'workflow.failed', 'workflow.cancelled']), payload: lifecycle }).strict(),
  attempt.extend({ event: z.literal('agent.started'), payload: z.object({ input: content.optional(), summary: note.optional(), orca: session.optional(), profile: profileRef.optional(), files }).strict() }).strict(),
  attempt.extend({ event: z.literal('agent.progress'), payload: z.object({ activity: note, state: z.enum(['BLOCKED', 'RUNNING', 'UNKNOWN']).optional(), orca: session.optional() }).strict() }).strict(),
  attempt.extend({ event: z.enum(['agent.completed', 'agent.rejected', 'agent.failed', 'agent.cancelled']), payload: terminalAttempt }).strict(),
  base.extend({ event: z.literal('agent.skipped'), stepId: id, agentId: id, payload: z.object({ reason: note }).strict() }).strict(),
  attempt.extend({ event: z.literal('agent.retrying'), payload: retry }).strict(),
  base.extend({ event: z.literal('human.required'), payload: request }).strict(),
  base.extend({ event: z.literal('human.responded'), payload: response }).strict(),
]);
export type Event = z.infer<typeof FactoryEvent>;
export type Session = z.infer<typeof session>;
export type Created = Extract<Event, { event: 'workflow.created' }>;
export type Retry = z.infer<typeof retry>;

export const projectSettings = z.object({
  readToken: z.string().min(24).max(256).regex(/^[\w.-]+$/),
  writeToken: z.string().min(24).max(256).regex(/^[\w.-]+$/),
  root: z.string().min(1),
}).strict();
