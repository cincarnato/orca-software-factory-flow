import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import { FactoryEvent, Workflow } from '../shared/contracts.ts';
import type { Created, Event, WorkflowDefinition } from '../shared/contracts.ts';
import { projectRun, summarize } from '../shared/projection.ts';
import type { Run, RunSummary } from '../shared/projection.ts';

export class Conflict extends Error {}
type RecordRow = { event: string };
type RunRow = { created: string; definition: string; summary: string };

export class Store {
  private db: DatabaseSync;

  private definitions: Map<string, WorkflowDefinition>;

  constructor(path: string, definitions: Map<string, WorkflowDefinition>) {
    this.definitions = definitions;
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      PRAGMA busy_timeout = 5000;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY, project TEXT NOT NULL, created TEXT NOT NULL,
        definition TEXT NOT NULL, summary TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS runs_project ON runs(project);
      CREATE TABLE IF NOT EXISTS events (
        seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL,
        project TEXT NOT NULL, run TEXT NOT NULL REFERENCES runs(id), event TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS events_run ON events(run, seq);
      CREATE INDEX IF NOT EXISTS events_project ON events(project, seq);
    `);
  }

  close() { this.db.close(); }

  private row(id: string): RunRow | undefined {
    return this.db.prepare('SELECT created, definition, summary FROM runs WHERE id = ?').get(id) as RunRow | undefined;
  }

  private readEvents(id: string): Event[] {
    const rows = this.db.prepare('SELECT event FROM events WHERE run = ? ORDER BY seq').all(id) as RecordRow[];
    return rows.map(row => JSON.parse(row.event) as Event);
  }

  run(id: string): Run | undefined {
    const row = this.row(id);
    if (!row) return undefined;
    return projectRun(JSON.parse(row.created), JSON.parse(row.definition), this.readEvents(id));
  }

  list(projects: string[]) {
    const rows = this.db.prepare('SELECT summary FROM runs WHERE project IN (SELECT value FROM json_each(?))')
      .all(JSON.stringify(projects)) as { summary: string }[];
    return rows.map(row => JSON.parse(row.summary) as RunSummary);
  }

  cursor(projects: string[]) {
    const row = this.db.prepare('SELECT COALESCE(MAX(seq), 0) AS seq FROM events WHERE project IN (SELECT value FROM json_each(?))')
      .get(JSON.stringify(projects)) as { seq: number };
    return row.seq;
  }

  append(input: Event) {
    const event = FactoryEvent.parse(input);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const stored = this.db.prepare('SELECT event FROM events WHERE id = ?').get(event.eventId) as RecordRow | undefined;
      if (stored) {
        const previous = JSON.parse(stored.event) as Event;
        if (!isDeepStrictEqual(previous, event)) throw new Conflict('ID de evento en uso');
        this.db.exec('COMMIT');
        return { duplicate: true };
      }
      const row = this.row(event.workflowRunId);
      let created: Created;
      let definition: WorkflowDefinition;
      let events: Event[];
      if (event.event === 'workflow.created') {
        if (row) throw new Conflict('La ejecución ya existe');
        const candidate = this.definitions.get(event.payload.workflowId);
        if (!candidate) throw new Conflict('Workflow desconocido');
        definition = Workflow.parse(candidate);
        created = event;
        events = [];
        this.db.prepare('INSERT INTO runs VALUES (?, ?, ?, ?, ?)').run(event.workflowRunId,
          event.projectId, JSON.stringify(created), JSON.stringify(definition), '{}');
      } else {
        if (!row) throw new Conflict('Falta workflow.created');
        created = JSON.parse(row.created) as Created;
        if (created.projectId !== event.projectId) throw new Conflict('La ejecución no pertenece al proyecto');
        definition = JSON.parse(row.definition) as WorkflowDefinition;
        events = this.readEvents(event.workflowRunId);
        this.validateContext(event, definition, events);
      }
      this.db.prepare('INSERT INTO events(id,project,run,event) VALUES (?,?,?,?)')
        .run(event.eventId, event.projectId, event.workflowRunId, JSON.stringify(event));
      const view = summarize(projectRun(created, definition, [...events, event]));
      this.db.prepare('UPDATE runs SET summary = ? WHERE id = ?').run(JSON.stringify(view), event.workflowRunId);
      this.db.exec('COMMIT');
      return { duplicate: false };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  private validateContext(event: Event, workflow: WorkflowDefinition, previous: Event[]) {
    const agentFor = (stepId: string) => stepId === 'orchestrator'
      ? workflow.orchestrator : workflow.steps.find(step => step.id === stepId);
    if ('stepId' in event) {
      const agent = agentFor(event.stepId);
      if (!agent || agent.agent !== event.agentId) throw new Conflict('Etapa o agente ajeno al workflow');
      if ('result' in event.payload && event.payload.result && agent.results && !agent.results.includes(event.payload.result)) {
        throw new Conflict('Resultado fuera del perfil');
      }
      if ('attemptId' in event && previous.some(old => 'attemptId' in old &&
        ((old.attemptId === event.attemptId && (old.stepId !== event.stepId || old.attempt !== event.attempt)) ||
        (old.stepId === event.stepId && old.attempt === event.attempt && old.attemptId !== event.attemptId)))) {
        throw new Conflict('Identidad de intento en conflicto');
      }
    }
    if (event.event === 'agent.retrying') {
      const requester = workflow.steps.find(step => step.id === event.payload.requestedBy);
      if (requester?.onRejected?.target !== event.stepId) throw new Conflict('Retorno ausente de la definición');
      const earlier = previous.find(old => 'attemptId' in old && old.attemptId === event.payload.previousAttemptId);
      const rejected = previous.find(old => 'attemptId' in old && old.attemptId === event.payload.rejectionAttemptId);
      if (event.attempt === 1 || event.payload.previousAttemptId === event.attemptId ||
        (earlier && 'attempt' in earlier && (earlier.stepId !== event.stepId || earlier.attempt >= event.attempt)) ||
        (rejected && 'stepId' in rejected && rejected.stepId !== requester.id)) {
        throw new Conflict('Referencias de corrección en conflicto');
      }
    }
    if (event.event === 'human.required' && !agentFor(event.payload.stepId)) throw new Conflict('Etapa desconocida');
    if ((event.event === 'human.required' || event.event === 'human.responded') && previous.some(old =>
      (old.event === 'human.required' || old.event === 'human.responded') &&
      old.event === event.event && old.payload.interactionId === event.payload.interactionId)) {
      throw new Conflict('La intervención humana ya registró este hecho');
    }
  }
}
