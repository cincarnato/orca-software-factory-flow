export type Environment = { id: string; name: string; selector: string };
export type Bot = { id: string; name: string; provider?: string; role?: string; home?: string; aliases: string[] };
export type Session = { id: string; terminal?: string; bot?: string; name?: string; state?: string; project?: string; workspace?: string };
export type Run = { id: string; title?: string; coordinator?: string; created?: number; updated?: number; generation?: number };
export type Task = { id: string; run: string; title?: string; input?: string; output?: string; state?: string; created?: number; ended?: number; creator?: string };
export type Message = {
  id: string; run?: string; from?: string; to?: string; subject: string; body?: string; type: string;
  thread?: string; request?: string; dispatch?: string; task?: string; sender?: string; recipient?: string;
  outcome?: string; project?: string; ticket?: string; sequence?: number; at?: number; delivered?: number;
  read?: boolean; payload?: string; invalidPayload?: boolean; files?: string[]; report?: string; model?: string; effort?: string;
};
export type Worker = {
  id: string; run?: string; task?: string; terminal?: string; workspace?: string; coordinator?: string; parent?: string;
  state?: string; outcome?: string; live?: string; waiting?: boolean; model?: string; provider?: string;
  effort?: string; started?: number; ended?: number; retry?: string; files?: string[]; report?: string;
};
export type Chat = { id: string; title?: string; at?: number; home: boolean; closed: boolean };
export type EnvironmentData = {
  env: Environment; bots: Bot[]; sessions: Session[]; runs: Run[]; tasks: Task[]; workers: Worker[];
  messages: Message[]; lastSync?: number; partial: boolean; issues: string[]; stale: boolean;
};
export type History = { version: 1; environments: EnvironmentData[] };
export type Preferences = { coordinator: string; retentionDays: number };
export const defaults: Preferences = { coordinator: 'sf-orchestrator', retentionDays: 30 };

export const states = ['pending', 'delegated', 'running', 'waiting', 'human', 'blocked', 'corrections', 'completed', 'approved', 'error', 'cancelled', 'skipped', 'unknown'] as const;
export type Status = typeof states[number];
export type Confidence = 'confirmed' | 'inferred' | 'ambiguous' | 'unassociated';
export type WorkerView = Worker & { input?: string; output?: string; message?: string; title?: string; confidence?: Confidence };
export type Intervention = {
  id: string; agent: string; role?: string; session?: string; requester?: string; title: string; number: number;
  input?: Message; output?: Message; messages: Message[]; workers: WorkerView[]; confidence: Confidence;
  state: Status; functional?: Status; technical?: Status; started?: number; ended?: number;
  model?: string; effort?: string; predecessor?: string; parallel: boolean; retry: boolean;
};
export type Execution = {
  id: string; runs: string[]; title: string; coordinator: string; at?: number; updated?: number;
  interventions: Intervention[]; messages: Message[]; workers: WorkerView[]; original?: Message;
};
export type Ticket = {
  id: string; environment: Environment; number?: string; url?: string; title: string; project?: string;
  started?: number; updated?: number; state: Status; latest?: Status; active: string[]; executions: Execution[];
  agents: string[]; interventions: number; stale: boolean;
};
export type Communication = { environment: Environment; message: Message; from: string; to: string; ticket?: string; execution?: string; intervention?: string };
export type Model = { tickets: Ticket[]; communications: Communication[]; workers: { environment: Environment; worker: WorkerView }[] };
