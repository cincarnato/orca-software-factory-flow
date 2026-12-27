import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { FactoryEvent, Workflow } from '../src/shared/contracts.ts';
import type { Created, Event } from '../src/shared/contracts.ts';

export const workflow = Workflow.parse(JSON.parse(readFileSync(new URL('../workflows/software-factory.json', import.meta.url), 'utf8')));
export const definitions = () => new Map([[workflow.id, structuredClone(workflow)]]);
export const tick = (seconds: number) => new Date(Date.UTC(2026, 0, 1) + seconds * 1000).toISOString();
export function event(kind: Event['event'], payload: unknown, second = 0, fields: object = {}): Event {
  return FactoryEvent.parse({ schemaVersion: 1, eventId: randomUUID(), workflowRunId: randomUUID(),
    projectId: 'example', timestamp: tick(second), event: kind, payload, ...fields });
}
export function create(extra: object = {}): Created {
  return event('workflow.created', {
    workflowId: workflow.id, ticketId: '1758', title: 'Cambiar etiquetas', repository: 'team/tickets',
    branch: 'feature/1758', tracePath: 'docs/tickets/1758-etiquetas.md', ...extra,
  }) as Created;
}
export const attempt = (stepId: string, attempt = 1, attemptId = randomUUID()) =>
  ({ stepId, agentId: workflow.steps.find(step => step.id === stepId)?.agent, attemptId, attempt });
export const forRun = (run: Created) => ({ workflowRunId: run.workflowRunId, projectId: run.projectId });
