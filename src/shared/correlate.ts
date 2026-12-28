import type { Communication, EnvironmentData, Execution, Intervention, Message, Model, Preferences, Status, Ticket, WorkerView } from './model.ts';

type Reference = { number: string; url?: string };
const ticketNumber = /\b(?:redmine(?:\s+ticket)?\s*#?\s*|ticket\s*#\s*)(\d{1,12})\b/gi;
const ticketUrl = /https?:\/\/[^\s<>"')\]]+?\/issues\/(\d{1,12})(?:\b|\/)/gi;
const unique = <T>(items: T[]) => [...new Set(items)];
const min = (values: (number | undefined)[]) => values.reduce<number | undefined>((a, b) => b === undefined ? a : Math.min(a ?? b, b), undefined);
const max = (values: (number | undefined)[]) => values.reduce<number | undefined>((a, b) => b === undefined ? a : Math.max(a ?? b, b), undefined);
const address = (id?: string) => id?.replace(/^orca_session_id:/, '');
const useful = (text: string) => text.replace(/^[>#*\s]+|[*\s]+$/g, '');

export function reference(text: string, explicit?: string): Reference | undefined {
  const urls = [...text.matchAll(ticketUrl)].flatMap(m => {
    try {
      const url = new URL(m[0]);
      return url.username || url.password ? [] : [{ number: m[1], url: url.href }];
    } catch { return []; }
  });
  const numbers = unique([...urls.map(x => x.number), ...[...text.matchAll(ticketNumber)].map(x => x[1])]);
  const number = explicit?.match(/^\d{1,12}$/)?.[0] ?? (numbers.length === 1 ? numbers[0] : undefined);
  if (number) return { number, url: urls.find(x => x.number === number)?.url };
}
function messageReference(m: Message) {
  const prefix = m.body?.split('\n', 5).join('\n') ?? '';
  const primary = reference(m.subject, m.ticket);
  const secondary = reference(prefix);
  if (primary) return { ...primary, url: primary.url ?? (secondary?.number === primary.number ? secondary.url : undefined) };
  if ([...m.subject.matchAll(ticketNumber)].length || [...m.subject.matchAll(ticketUrl)].length) return undefined;
  return secondary;
}

export function functionalResult(m: Pick<Message, 'subject' | 'body' | 'outcome'>): Status | undefined {
  const labels: [RegExp, Status][] = [
    [/^(?:BLOCKED|BLOQUEAD[OA]|ACTIVACI[ÓO]N BLOQUEADA)\b/i, 'blocked'],
    [/^(?:RECHAZAD[OA]|REJECTED|(?:REQUIERE|REQUIEREN) CORRECCIONES|CHANGES REQUIRED)\b/i, 'corrections'],
    [/^(?:FAILED|ERROR|FALLID[OA])\b/i, 'error'],
    [/^(?:APPROVED|APROBAD[OA]|PASSED)\b/i, 'approved'],
    [/^(?:SUCCESS|COMPLETED|COMPLETAD[OA]|SUCCEEDED|EXITOS[OA])\b/i, 'completed'],
    [/^(?:CANCEL(?:L)?ED|CANCELAD[OA])\b/i, 'cancelled'],
    [/^(?:SKIPPED|OMITID[OA])\b/i, 'skipped'],
    [/^(?:WAITING FOR (?:HUMAN|APPROVAL)|ESPERANDO (?:AL USUARIO|APROBACI[ÓO]N)|INTERVENCI[ÓO]N HUMANA)\b/i, 'human'],
    [/^(?:WAITING FOR REPLY|ESPERANDO RESPUESTA)\b/i, 'waiting'],
  ];
  const subject = useful(m.subject.replace(/^\s*(?:Redmine\s*#?\s*\d+|Ticket\s*#\s*\d+)\s*[·:–—-]?\s*/i, ''));
  const blockedRelease = /\b(?:activaci[óo]n|despliegue|publicaci[óo]n|release)\s*[:·—-]?\s*(?:bloquead[oa]|blocked)\b/i;
  if (blockedRelease.test(subject) && !/\b(?:sin|no|not)\b/i.test(subject)) return 'blocked';
  const approvedStage = /\b(?:QA|revisi[óo]n(?: de c[óo]digo)?|code review)\s*[:·—-]?\s*(?:aprobado|aprobada|approved|passed)\b/i;
  const approvalClause = /[·:|—]\s*(?:APPROVED|APROBAD[OA]|PASSED)\s*(?:[·:|—]|$)/i;
  const reviewAssertion = /\b(?:qa|review|revisi[óo]n)\b/i.test(subject) && /\b(?:aprobado|aprobada|approved|passed)\b/i.test(subject) &&
    !/[«»"“”]|\b(?:anterior|previo|hist[óo]rico|ejemplo|cita|pendiente|requiere|debe|deber[áa]|si|if|would)\b/i.test(subject);
  if ((approvedStage.test(subject) || approvalClause.test(subject) || reviewAssertion) &&
    !/\b(?:sin|no|not)\b/i.test(subject)) return 'approved';
  const first = (m.body ?? '').split('\n', 10).find(line => line.trim() && !/^\s*>/.test(line));
  const candidate = first ? useful(first).replace(/^(?:estado|resultado|veredicto|outcome|result|status)\s*[:·-]\s*/i, '').replace(/^[*\s]+/, '') : '';
  for (const line of [subject, candidate, m.outcome ?? '']) {
    if (!line || /\b(?:not|no está|no fue|no es|pendiente de)\b/i.test(line)) continue;
    const tagged = line.replace(/^(?:QA|REVIEW|DEVOPS|DOCUMENTACI[ÓO]N)\s*[·:–—-]?\s+/i, '');
    const found = labels.find(([pattern]) => pattern.test(tagged));
    if (found) return found[1];
  }
}
export function technicalState(state?: string): Status | undefined {
  switch (state?.toLowerCase().replaceAll('-', '_')) {
    case 'working': case 'running': case 'active': return 'running';
    case 'pending': case 'queued': case 'ready': return 'pending';
    case 'dispatched': case 'starting': return 'delegated';
    case 'waiting': case 'waiting_for_reply': return 'waiting';
    case 'waiting_human': case 'approval_required': case 'needs_permission': return 'human';
    case 'blocked': return 'blocked';
    case 'done': case 'completed': case 'succeeded': case 'success': return 'completed';
    case 'failed': case 'error': case 'lost': return 'error';
    case 'cancelled': case 'canceled': case 'terminated': return 'cancelled';
    case 'skipped': return 'skipped';
  }
}
const order = (a: Message, b: Message) => (a.sequence !== undefined && b.sequence !== undefined &&
  a.run === b.run ? a.sequence - b.sequence : (a.at ?? 0) - (b.at ?? 0)) || a.id.localeCompare(b.id);
const workType = (m: Message) => ['handoff', 'dispatch', 'assignment', 'task'].includes(m.type);
const related = (m: Message, other: Message) => [m.request, m.thread].includes(other.id) ||
  Boolean(m.thread && m.thread === other.thread) || Boolean(m.dispatch && m.dispatch === other.dispatch);
const terminalOutcomes: Status[] = ['completed', 'approved', 'cancelled', 'skipped', 'error', 'blocked', 'corrections'];
const attention: Status[] = ['error', 'human', 'blocked', 'corrections'];
const latestState = (i: Intervention, live?: string): Status => {
  if (i.output) return i.functional ?? 'completed';
  if (live === 'working') return 'running';
  if (live === 'waiting' || live === 'blocked') return 'human';
  if (i.messages.at(-1)?.type === 'question') return 'waiting';
  return i.input ? 'delegated' : 'unknown';
};

export function buildModel(history: EnvironmentData[], preferences: Preferences): Model {
  const result: Model = { tickets: [], communications: [], workers: [] };
  for (const data of history) {
    const { env } = data;
    const all = [...new Map(data.messages.map(m => [m.id, m])).values()].sort(order);
    const runs = new Map(data.runs.map(r => [r.id, r]));
    const tasks = new Map(data.tasks.map(t => [t.id, t]));
    const sessions = new Map(data.sessions.map(s => [address(s.id), s]));
    const botNames = new Set(data.bots.map(b => b.name.toLowerCase()));
    const aliases = new Map<string, string>();
    const name = (input?: string) => {
      const s = address(input);
      return s && !s.startsWith('run:') ? aliases.get(s) ?? sessions.get(s)?.bot : undefined;
    };
    const setAlias = (key: string | undefined, value: string) => {
      const id = address(key);
      if (id && !id.startsWith('run:') && !aliases.has(id)) aliases.set(id, value);
    };
    for (const b of data.bots) for (const a of [...b.aliases, b.home]) setAlias(a, b.name);
    for (const s of data.sessions) if (s.bot) setAlias(s.id, s.bot);
    for (const m of all) if (m.sender && (botNames.has(m.sender.toLowerCase()) || /^sf-[\w-]{1,80}$/i.test(m.sender))) {
      setAlias(m.from, m.sender);
    }
    const isCoordinator = (n?: string) => n?.toLowerCase() === preferences.coordinator.toLowerCase();
    const liveBySession = new Map(all.filter(m => isCoordinator(name(m.from)) && workType(m) && m.to &&
      !m.to.startsWith('run:')).map(m => [address(m.to), m.id]));
    const participatingRuns = new Set(all.filter(m => isCoordinator(name(m.from))).map(m => m.run).filter(Boolean));
    const runIsFactory = (id?: string) => isCoordinator(name(runs.get(id ?? '')?.coordinator));
    const explicit = new Map(all.flatMap(m => { const ref = messageReference(m); return ref ? [[m.id, ref] as const] : []; }));
    const refsByRun = new Map<string, Reference[]>();
    const projectsByRun = new Map<string, string[]>();
    const projectOf = (m: Message) => m.project ?? sessions.get(address(m.to))?.project ?? sessions.get(address(m.from))?.project;
    for (const m of all) if (m.run) {
      const ref = explicit.get(m.id);
      if (ref) refsByRun.set(m.run, [...refsByRun.get(m.run) ?? [], ref]);
      const project = projectOf(m);
      if (project) projectsByRun.set(m.run, unique([...projectsByRun.get(m.run) ?? [], project]));
    }
    const references = new Map(explicit);
    for (const m of all) {
      if (references.has(m.id)) continue;
      const parent = references.get(m.request ?? '') ?? references.get(m.thread ?? '');
      const candidates = refsByRun.get(m.run ?? '') ?? [];
      if (parent) references.set(m.id, parent);
      else if ((runIsFactory(m.run) || name(m.from) || name(m.to)) && unique(candidates.map(x => x.number)).length === 1 &&
        ![...m.subject.matchAll(ticketNumber)].length && ![...m.subject.matchAll(ticketUrl)].length) references.set(m.id, candidates[0]);
    }
    const origins = new Map<string, Set<string>>();
    const projectsForTicket = new Map<string, Set<string>>();
    const projectFor = (m: Message) => projectOf(m) ?? ((projectsByRun.get(m.run ?? '')?.length === 1) ? projectsByRun.get(m.run ?? '')?.[0] : undefined);
    for (const m of all) {
      const ref = references.get(m.id);
      if (!ref) continue;
      if (ref.url) (origins.get(ref.number) ?? origins.set(ref.number, new Set()).get(ref.number)!).add(new URL(ref.url).origin);
      const project = projectFor(m);
      if (project) (projectsForTicket.get(ref.number) ?? projectsForTicket.set(ref.number, new Set()).get(ref.number)!).add(project);
    }
    type Group = { ticket: Ticket; byRun: Map<string, Execution> };
    const groups = new Map<string, Group>();
    const byMessage = new Map<string, { ticket: Ticket; execution: Execution }>();
    const freeAnchors = new Map<string, string[]>();
    for (const m of all) {
      const sender = name(m.from);
      const recipient = name(m.to);
      const factory = runIsFactory(m.run) || isCoordinator(sender) || isCoordinator(recipient) ||
        participatingRuns.has(m.run);
      if (!factory) continue;
      const ref = references.get(m.id);
      const run = m.run ? runs.get(m.run) : undefined;
      const freeInput = !ref && !sender && isCoordinator(recipient) && workType(m);
      const anchors = m.run ? freeAnchors.get(m.run) ?? [] : [];
      if (freeInput && m.run) freeAnchors.set(m.run, [...anchors, m.id]);
      let scope = m.run;
      if (!ref && (m.request || m.thread)) scope = byMessage.get(m.request ?? m.thread ?? '')?.execution.id.split('|').at(-1) ?? scope;
      else if (freeInput) scope = m.id;
      else if (!ref && anchors.length === 1) scope = anchors[0];
      else if (!ref && anchors.length > 1) continue;
      if (!ref && !freeInput && (!scope || (!run?.title && !groups.has(JSON.stringify([env.id, scope, scope]))) ||
        (refsByRun.get(m.run ?? scope)?.length ?? 0) > 0)) continue;
      const knownProjects = ref ? [...projectsForTicket.get(ref.number) ?? []] : [];
      const project = projectFor(m) ?? (knownProjects.length === 1 ? knownProjects[0] : undefined);
      const knownOrigins = ref ? [...origins.get(ref.number) ?? []] : [];
      const origin = ref?.url ? new URL(ref.url).origin : knownOrigins.length === 1 ? knownOrigins[0] : undefined;
      const namespace = (project || origin) ? [origin ?? '', project ?? ''].join('|') : (scope ?? m.id);
      const key = JSON.stringify([env.id, ref?.number ?? scope ?? m.id, namespace]);
      let group = groups.get(key);
      if (!group) {
        const objective = run?.title;
        const title = freeInput ? m.subject || 'Tarea libre' : objective && (!ref || reference(objective)?.number === ref.number) ? objective :
          ref ? `Redmine #${ref.number}` : m.subject || 'Tarea libre';
        group = { ticket: { id: key, environment: env, number: ref?.number, url: ref?.url, title, project,
          state: 'unknown', active: [], agents: [], executions: [], interventions: 0, stale: data.stale }, byRun: new Map() };
        groups.set(key, group);
      }
      const ticket = group.ticket;
      ticket.url ??= ref?.url;
      const parent = byMessage.get(m.request ?? m.thread ?? '');
      const parentScope = parent?.ticket.id === ticket.id ? parent.execution.id.split('|').at(-1) : undefined;
      const runKey = parentScope ?? scope ?? m.id;
      let execution = group.byRun.get(runKey);
      if (!execution) {
        execution = { id: `${key}|${runKey}`, runs: m.run ? [m.run] : [], coordinator: preferences.coordinator,
          title: run?.title ?? ticket.title, interventions: [], messages: [], workers: [] };
        group.byRun.set(runKey, execution);
        ticket.executions.push(execution);
      }
      if (m.run && !execution.runs.includes(m.run)) execution.runs.push(m.run);
      execution.messages.push(m);
      if (!execution.original && !sender && isCoordinator(recipient) && workType(m)) execution.original = m;
      byMessage.set(m.id, { ticket, execution });
    }

    const mappedIntervention = new Map<string, string>();
    for (const { ticket } of groups.values()) {
      for (const ex of ticket.executions) {
        const open: Intervention[] = [];
        const runId = ex.runs[0];
        const coordinatorHandle = runs.get(runId)?.coordinator;
        for (const m of ex.messages) {
          const from = name(m.from), to = name(m.to);
          const senderIsLead = isCoordinator(from) || Boolean(coordinatorHandle && address(m.from) === address(coordinatorHandle));
          const toLead = isCoordinator(to) || Boolean(coordinatorHandle && address(m.to) === address(coordinatorHandle)) ||
            ex.runs.some(id => m.to === 'run:' + id);
          const specialist = from && !isCoordinator(from) ? from : undefined;
          const assignment = senderIsLead && workType(m) && m.to && !toLead && !m.to.startsWith('run:') &&
            Boolean(to || m.to.startsWith('orca_session_id:') || m.to.startsWith('bot:'));
          if (assignment) {
            const previous = ex.interventions.at(-1);
            const parallel = open.some(i => !i.output && !!i.session && address(i.session) !== address(m.to));
            const i: Intervention = { id: m.id, agent: to ?? 'Agente sin identificar', session: m.to, requester: ex.coordinator,
              input: m, title: m.subject || 'Encargo', number: 0, state: 'delegated', confidence: 'unassociated',
              messages: [m], workers: [], started: m.delivered ?? m.at, parallel, predecessor: parallel ? undefined : previous?.id,
              retry: ex.interventions.some(i => address(i.session) === address(m.to) && ['blocked', 'corrections', 'error'].includes(i.functional ?? '')) };
            ex.interventions.push(i); open.push(i); mappedIntervention.set(m.id, i.id);
            continue;
          }
          const explicitLinks = open.filter(i => !i.output && i.input && (related(m, i.input) ||
            Boolean(m.task && m.task === i.input.task && m.run && m.run === i.input.run)));
          const sameSession = open.filter(i => !i.output && i.session && address(m.from) === address(i.session) &&
            (!m.at || !i.started || m.at >= i.started - 30_000 && m.at - i.started <= 7 * 86400_000));
          const candidates = explicitLinks.length ? explicitLinks : sameSession;
          const roleOutput = Boolean((specialist || sameSession.length) && toLead && (workType(m) || m.type === 'reply' ||
            (m.type === 'status' && Boolean(functionalResult(m)))));
          const dispatchOutput = workType(m) && explicitLinks.length > 0 && !senderIsLead;
          if (roleOutput || dispatchOutput) {
            if (candidates.length === 1) {
              const i = candidates[0];
              i.output = m; i.messages.push(m); i.ended = m.at; i.agent = specialist ?? i.agent;
              i.confidence = explicitLinks.length === 1 ? 'confirmed' : 'inferred';
              i.functional = functionalResult(m); mappedIntervention.set(m.id, i.id);
            } else {
              if (candidates.length > 1) for (const i of candidates) i.confidence = 'ambiguous';
              const recovered: Intervention = { id: m.id, agent: specialist ?? 'Agente sin identificar', session: m.from,
                output: m, title: m.subject || 'Resultado observado', number: 0, state: 'completed',
                confidence: candidates.length ? 'ambiguous' : 'unassociated', messages: [m], workers: [],
                ended: m.at, functional: functionalResult(m), parallel: false, retry: false };
              ex.interventions.push(recovered); mappedIntervention.set(m.id, recovered.id);
            }
            continue;
          }
          if (m.type === 'worker_done' || m.dispatch) continue;
          const conversation = explicitLinks.length ? explicitLinks : open.filter(i => !i.output &&
            i.session && (address(i.session) === address(m.from) || address(i.session) === address(m.to)));
          if (conversation.length === 1) {
            conversation[0].messages.push(m); mappedIntervention.set(m.id, conversation[0].id);
          }
        }
        for (const [index, i] of ex.interventions.entries()) {
          i.number = index + 1;
          const role = data.bots.find(b => b.name === i.agent);
          i.role = role?.role;
          const live = data.stale || !i.input || liveBySession.get(address(i.session)) !== i.input.id ? undefined : sessions.get(address(i.session))?.state;
          i.technical = technicalState(live);
          i.state = latestState(i, live);
        }
        ex.at = min(ex.messages.map(m => m.at));
        ex.updated = max(ex.messages.map(m => m.at));
      }
      ticket.executions.sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0));
      const interventions = ticket.executions.flatMap(e => e.interventions);
      const latest = ticket.executions[0]?.interventions ?? [];
      const pending = latest.filter(i => !i.output);
      ticket.active = unique(pending.filter(i => i.state === 'running').map(i => i.agent));
      ticket.agents = unique(interventions.map(i => i.agent));
      ticket.interventions = interventions.length;
      ticket.started = min(ticket.executions.map(e => e.at));
      ticket.updated = max(ticket.executions.map(e => e.updated));
      ticket.latest = latest.findLast(i => i.output)?.state;
      const closure = ticket.executions[0]?.messages.findLast(m => isCoordinator(name(m.from)) &&
        /^(?:Redmine\s*#?\s*\d+\s*[·:–—-]?\s*)?(?:ticket cerrad[oa]|closed ticket)\b/i.test(useful(m.subject)));
      ticket.state = pending.find(i => i.state === 'human')?.state ?? (ticket.active.length ? 'running' :
        ticket.latest && attention.includes(ticket.latest) && (!pending.length || pending.every(i => i.state !== 'delegated'))
          ? ticket.latest : pending[0]?.state ?? (closure ? 'completed' : 'unknown'));
      result.tickets.push(ticket);
    }

    const assignedWorkers = new Map<string, Intervention>();
    const knownWorkers = new Map(data.workers.map(w => [w.id, w]));
    for (const m of all.filter(m => m.dispatch && m.type === 'worker_done')) if (!knownWorkers.has(m.dispatch!)) {
      knownWorkers.set(m.dispatch!, { id: m.dispatch!, run: m.run, task: m.task, terminal: m.from, outcome: m.outcome });
    }
    const workerMessages = new Map<string, Message>();
    for (const m of all) if (m.dispatch && m.type === 'worker_done') workerMessages.set(m.dispatch, m);
    const workerOrder = [...knownWorkers.values()].sort((a, b) =>
      (workerMessages.get(a.id)?.at ?? a.ended ?? 0) - (workerMessages.get(b.id)?.at ?? b.ended ?? 0));
    for (const w of workerOrder) {
      const m = workerMessages.get(w.id);
      const t = w.task ? tasks.get(w.task) : undefined;
      const end = w.ended ?? m?.at ?? t?.ended;
      const start = w.started ?? t?.created;
      const view: WorkerView = { ...w, input: t?.input, output: m?.body ?? t?.output, message: m?.id,
        title: t?.title ?? m?.subject, files: m?.files ?? w.files, report: m?.report ?? w.report,
        ended: end, started: end !== undefined && start !== undefined && start > end ? undefined : start, model: w.model ?? m?.model, effort: w.effort ?? m?.effort };
      const candidates = result.tickets.filter(ticket => ticket.environment.id === env.id).flatMap(ticket =>
        ticket.executions.flatMap(ex => ex.interventions.filter(i => {
          if (i.input?.dispatch === w.id || i.output?.dispatch === w.id ||
            (w.task && i.input?.task === w.task && w.run === i.input.run)) return true;
          const workerLead = address(w.coordinator ?? t?.creator ?? runs.get(w.run ?? '')?.coordinator);
          const at = view.started ?? view.ended;
          return Boolean(workerLead && i.session && workerLead === address(i.session) && at && i.started &&
            at >= i.started && (!i.ended || at <= i.ended));
        })));
      if (!candidates.length && view.ended !== undefined) {
        const at = view.ended;
        const title = [m?.subject, view.title, runs.get(w.run ?? '')?.title].filter(Boolean).join(' ');
        const signals = [
          [/\b(?:QA|tests?|regresi[óo]n)\b/i, /qa-engineer/i],
          [/\b(?:doc(?:s|umentaci[óo]n|umentation)?|manual|runbook)\b/i, /technical-writer/i],
          [/\b(?:review|revisi[óo]n)\b/i, /code-reviewer/i],
        ];
        const role = signals.find(([pattern]) => pattern.test(title))?.[1];
        const temporal = result.tickets.filter(ticket => ticket.environment.id === env.id).flatMap(ticket =>
          ticket.executions.flatMap(ex => ex.interventions.filter(i => i.started !== undefined && i.ended !== undefined &&
            at >= i.started && at <= i.ended)));
        const relatedWorker = [...assignedWorkers.entries()].find(([id, intervention]) => w.terminal &&
          (knownWorkers.get(id)?.terminal === w.terminal || (m?.from && workerMessages.get(id)?.from === m.from)) && temporal.includes(intervention))?.[1];
        const inferred = role ? temporal.filter(i => role.test(i.agent)) : relatedWorker ? [relatedWorker] : [];
        if (inferred.length === 1) candidates.push(inferred[0]);
      }
      if (candidates.length === 1) { view.confidence = candidates[0].input?.dispatch === w.id || candidates[0].output?.dispatch === w.id ? 'confirmed' : 'inferred';
        candidates[0].workers.push(view); assignedWorkers.set(w.id, candidates[0]); }
      else if (w.parent && assignedWorkers.has(w.parent)) { view.confidence = 'inferred'; assignedWorkers.get(w.parent)!.workers.push(view); }
      else {
        const associated = m && byMessage.get(m.id);
        if (associated) associated.execution.workers.push({ ...view, confidence: candidates.length ? 'ambiguous' : 'unassociated' });
        result.workers.push({ environment: env, worker: view });
      }
    }
    for (const { ticket } of groups.values()) for (const ex of ticket.executions) for (const i of ex.interventions) {
      const models = unique(i.workers.flatMap(w => w.model ? [w.model] : []));
      const efforts = unique(i.workers.flatMap(w => w.effort ? [w.effort] : []));
      i.model = models.length === 1 ? models[0] : undefined;
      i.effort = efforts.length === 1 ? efforts[0] : undefined;
    }
    for (const m of all) {
      const scope = byMessage.get(m.id);
      result.communications.push({ environment: env, message: m, from: name(m.from) ?? m.from ?? 'Origen desconocido',
        to: name(m.to) ?? m.to ?? 'Destino desconocido', ticket: scope?.ticket.id, execution: scope?.execution.id,
        intervention: mappedIntervention.get(m.id) ?? (m.dispatch ? assignedWorkers.get(m.dispatch)?.id : undefined) });
    }
  }
  result.tickets.sort((a, b) => Number(attention.includes(b.state)) - Number(attention.includes(a.state)) ||
    (b.updated ?? 0) - (a.updated ?? 0) || a.id.localeCompare(b.id));
  result.communications.sort((a, b) => (b.message.at ?? 0) - (a.message.at ?? 0) || order(b.message, a.message));
  return result;
}
