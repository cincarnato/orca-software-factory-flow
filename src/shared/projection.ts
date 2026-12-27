import type { Created, Event, Retry, Session, Status, WorkflowDefinition } from './contracts.ts';

export type Activity = { at: string; text: string; event: Event['event'] };
type Start = Extract<Event, { event: 'agent.started' }>;
type End = Extract<Event, { event: 'agent.completed' | 'agent.rejected' | 'agent.failed' | 'agent.cancelled' }>;
type HumanRequest = Extract<Event, { event: 'human.required' }>;
type HumanResponse = Extract<Event, { event: 'human.responded' }>;
export type Attempt = {
  id: string;
  number: number;
  state: Status;
  startedAt?: string;
  endedAt?: string;
  lastAt: string;
  result?: string;
  summary?: string;
  input?: string;
  output?: string;
  orca?: Session;
  retry?: Retry;
  profile?: Start['payload']['profile'];
  metrics?: End['payload']['metrics'];
  inputFiles?: string[];
  outputFiles?: string[];
  activity: Activity[];
};
export type Stage = {
  id: string;
  state: Status;
  attempts: Attempt[];
  skipped?: string;
  cycles: number;
  maxCycles?: number;
};
export type Human = HumanRequest['payload'] & {
  requestedAt: string;
  response?: HumanResponse['payload'] & { respondedAt: string };
};
export type Run = Omit<Created['payload'], 'workflowId'> & {
  id: string;
  projectId: string;
  workflow: WorkflowDefinition;
  state: Status;
  startedAt?: string;
  endedAt?: string;
  updatedAt: string;
  createdAt: string;
  stages: Stage[];
  humans: Human[];
  activeStep?: string;
  completed: number;
  total: number;
  summary?: string;
  finalOutput?: string;
};
export type RunSummary = Pick<Run, 'id' | 'projectId' | 'ticketId' | 'title' | 'project' | 'repository' | 'branch' |
  'state' | 'createdAt' | 'startedAt' | 'endedAt' | 'updatedAt' | 'activeStep' | 'completed' | 'total'> & {
    workflow: string;
    activeAgent?: string;
    pendingHuman: number;
  };
export type AttemptSummary = Omit<Attempt, 'input' | 'output' | 'activity' | 'inputFiles' | 'outputFiles'>;
export type RunDetail = Omit<Run, 'stages'> & { stages: (Omit<Stage, 'attempts'> & { attempts: AttemptSummary[] })[] };

const stageClosed: Status[] = ['COMPLETED', 'REJECTED', 'FAILED', 'CANCELLED', 'SKIPPED'];
const lifecycle: Partial<Record<Event['event'], Status>> = {
  'workflow.started': 'RUNNING', 'workflow.resumed': 'RUNNING', 'workflow.paused': 'BLOCKED',
  'workflow.completed': 'COMPLETED', 'workflow.failed': 'FAILED', 'workflow.cancelled': 'CANCELLED',
};
const endStates: Partial<Record<Event['event'], Status>> = {
  'agent.completed': 'COMPLETED', 'agent.rejected': 'REJECTED', 'agent.failed': 'FAILED', 'agent.cancelled': 'CANCELLED',
};

export function projectRun(created: Created, workflow: WorkflowDefinition, events: Event[]): Run {
  const stages: Stage[] = [{ id: 'orchestrator', state: 'PENDING', attempts: [], cycles: 0 },
    ...workflow.steps.map(step => ({
      id: step.id, state: 'PENDING' as const, attempts: [], cycles: 0,
      maxCycles: step.onRejected ? step.onRejected.maxCorrectionCycles ?? workflow.defaults.maxCorrectionCycles : undefined,
    }))];
  const stageById = new Map(stages.map(stage => [stage.id, stage]));
  const attemptById = new Map<string, Attempt>();
  const humanById = new Map<string, Human>();
  const responses = new Map<string, HumanResponse>();
  const correctionRequests = new Map<string, Set<string>>();
  const { workflowId, ...metadata } = created.payload;
  const run: Run = {
    ...metadata, id: created.workflowRunId, projectId: created.projectId, workflow,
    state: 'PENDING', createdAt: created.timestamp, updatedAt: created.timestamp, stages,
    humans: [], completed: 0, total: workflow.steps.length,
  };
  const sorted = events.slice().sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
  for (const event of sorted) {
    if (Date.parse(event.timestamp) > Date.parse(run.updatedAt)) run.updatedAt = event.timestamp;
    const runState = lifecycle[event.event];
    if (runState && !run.endedAt) {
      run.state = runState;
      if (event.event === 'workflow.started' || event.event === 'workflow.resumed') run.startedAt ??= event.timestamp;
      if (event.event === 'workflow.completed' || event.event === 'workflow.failed' || event.event === 'workflow.cancelled') {
        run.endedAt = event.timestamp;
        run.summary = event.payload.summary;
        run.finalOutput = event.payload.output;
      }
    }
    if (event.event === 'human.required') {
      humanById.set(event.payload.interactionId, { ...event.payload, requestedAt: event.timestamp });
    }
    if (event.event === 'human.responded') responses.set(event.payload.interactionId, event);
    if (!('stepId' in event)) continue;
    const stage = stageById.get(event.stepId);
    if (!stage) continue;
    if (event.event === 'agent.skipped') {
      stage.skipped = event.payload.reason;
      continue;
    }
    let attempt = attemptById.get(event.attemptId);
    if (!attempt) {
      attempt = { id: event.attemptId, number: event.attempt, state: 'UNKNOWN', lastAt: event.timestamp, activity: [] };
      attemptById.set(attempt.id, attempt);
      stage.attempts.push(attempt);
    }
    attempt.lastAt = event.timestamp;
    let activity: string | undefined;
    switch (event.event) {
      case 'agent.retrying': {
        attempt.retry = event.payload;
        if (!attempt.startedAt && !attempt.endedAt) attempt.state = 'RETRYING';
        const cycles = correctionRequests.get(event.payload.requestedBy) ?? new Set<string>();
        cycles.add(event.payload.rejectionAttemptId);
        correctionRequests.set(event.payload.requestedBy, cycles);
        activity = event.payload.reason;
        break;
      }
      case 'agent.started':
        attempt.startedAt ??= event.timestamp;
        attempt.input ??= event.payload.input;
        attempt.inputFiles ??= event.payload.files;
        attempt.profile ??= event.payload.profile;
        attempt.orca = { ...event.payload.orca, ...attempt.orca };
        if (event.stepId === 'orchestrator') run.orca = { ...run.orca, ...attempt.orca };
        if (!attempt.endedAt && attempt.state !== 'BLOCKED') {
          attempt.state = 'RUNNING';
          attempt.summary ??= event.payload.summary;
        }
        activity = 'Intervención iniciada';
        break;
      case 'agent.progress':
        if (!attempt.endedAt) {
          attempt.summary = event.payload.activity;
          attempt.state = event.payload.state ?? 'RUNNING';
        }
        attempt.orca = { ...attempt.orca, ...event.payload.orca };
        activity = event.payload.activity;
        break;
      default:
        if (!attempt.endedAt) {
          attempt.endedAt = event.timestamp;
          attempt.state = endStates[event.event] ?? 'UNKNOWN';
          attempt.result = event.payload.result;
          attempt.summary = event.payload.summary ?? attempt.summary;
          attempt.output = event.payload.output;
          attempt.outputFiles = event.payload.files;
          attempt.metrics = event.payload.metrics;
        }
        activity = event.payload.summary ? event.payload.summary.slice(0, 500) : 'Intervención finalizada';
    }
    if (activity) attempt.activity.push({ at: event.timestamp, text: activity.slice(0, 500), event: event.event });
  }

  run.humans = [...humanById.values()].map(human => {
    const response = responses.get(human.interactionId);
    return response ? { ...human, response: { ...response.payload, respondedAt: response.timestamp } } : human;
  });
  const pending = run.humans.filter(human => !human.response);
  for (const stage of stages) {
    stage.attempts.sort((a, b) => a.number - b.number);
    const latest = stage.attempts.at(-1);
    stage.cycles = correctionRequests.get(stage.id)?.size ?? 0;
    stage.state = latest?.state ?? (stage.skipped ? 'SKIPPED' : 'PENDING');
    if (pending.some(human => human.stepId === stage.id)) stage.state = 'WAITING_HUMAN';
    if (run.endedAt && !stageClosed.includes(stage.state) && stage.state !== 'PENDING') {
      stage.state = run.state === 'CANCELLED' ? 'CANCELLED' : 'UNKNOWN';
    }
  }
  const supervisor = stages[0];
  supervisor.state = pending.some(human => human.stepId === 'orchestrator') && !run.endedAt ? 'WAITING_HUMAN' : run.state;
  const specialists = stages.slice(1);
  run.completed = specialists.filter(stage => {
    const step = workflow.steps.find(item => item.id === stage.id);
    const functional = stage.attempts.at(-1)?.result;
    return stage.state === 'SKIPPED' || (stage.state === 'COMPLETED' &&
      (step?.continueOn?.length ? Boolean(functional && step.continueOn.includes(functional)) :
        !['REJECTED', 'FAILED', 'BLOCKED', 'NEEDS_CLARIFICATION'].includes(functional ?? '')));
  }).length;
  if (!run.endedAt) {
    const active = specialists.filter(stage => ['RUNNING', 'RETRYING', 'BLOCKED', 'WAITING_HUMAN'].includes(stage.state))
      .sort((a, b) => Date.parse(b.attempts.at(-1)?.lastAt ?? created.timestamp) - Date.parse(a.attempts.at(-1)?.lastAt ?? created.timestamp));
    run.activeStep = pending.at(-1)?.stepId ?? active[0]?.id;
    if (pending.length) run.state = 'WAITING_HUMAN';
    else if (active[0]?.state === 'BLOCKED') run.state = 'BLOCKED';
    supervisor.state = run.state;
  }
  return run;
}

export function summarize(run: Run): RunSummary {
  const { id, projectId, ticketId, title, project, repository, branch, state, createdAt, startedAt,
    endedAt, updatedAt, activeStep, completed, total } = run;
  return { id, projectId, ticketId, title, project, repository, branch, state, createdAt, startedAt, endedAt, updatedAt,
    activeStep, completed, total, workflow: run.workflow.name,
    activeAgent: activeStep === 'orchestrator' ? run.workflow.orchestrator.name :
      run.workflow.steps.find(step => step.id === activeStep)?.name,
    pendingHuman: run.endedAt ? 0 : run.humans.filter(human => !human.response).length };
}

export function detail(run: Run): RunDetail {
  return { ...run, humans: run.humans.map(human => ({ ...human, context: human.context?.slice(0, 1800), question: human.question.slice(0, 1200) })),
    stages: run.stages.map(stage => ({ ...stage, attempts: stage.attempts.map(({ input, output, activity, inputFiles, outputFiles, ...attempt }) => ({
      ...attempt, summary: attempt.summary?.slice(0, 240), retry: attempt.retry ? { ...attempt.retry, reason: attempt.retry.reason.slice(0, 240) } : undefined,
    })) })) };
}

export function elapsed(start?: string, end?: string, now = Date.now()): number | undefined {
  return start ? Math.max(0, (end ? Date.parse(end) : now) - Date.parse(start)) : undefined;
}

export function matchLive(session: Session | undefined, agents: { sessionId?: string | null; terminalId: string | null; state: string }[]) {
  if (!session?.workspaceId || !session.sessionId) return undefined;
  const matches = agents.filter(agent => agent.sessionId === session.sessionId);
  return matches.length === 1 ? matches[0] : undefined;
}
