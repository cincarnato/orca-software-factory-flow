import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { access } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import type { Environment } from '../shared/model.ts';
import { identity, object } from '../shared/normalize.ts';
import type { Row } from '../shared/normalize.ts';

export const commands = {
  hosts: ['host', 'list'], bots: ['bot', 'list'], chats: ['bot', 'chats', '--all'],
  agents: ['agent', 'list'], runs: ['orchestration', 'run-list', '--full'], run: ['orchestration', 'run-show', '--full'],
  messages: ['orchestration', 'inbox', '--full'],
  workers: ['orchestration', 'worker-list', '--full'], worker: ['orchestration', 'worker-show', '--full'],
  tasks: ['orchestration', 'task-list', '--full'],
} as const;
export type Command = keyof typeof commands;
type Options = { env?: Environment; id?: string; run?: string; limit?: number; cursor?: string };
export type Read = (op: Command, options?: Options, signal?: AbortSignal) => Promise<Row>;

export function argsFor(command: Command, options: Options = {}): string[] {
  if (!Object.hasOwn(commands, command)) throw new Error('unsupported');
  const args: string[] = [...commands[command]];
  function add(flag: string, value: string) {
    if (!identity(value)) throw new Error('invalid_argument');
    args.push(flag, value);
  }
  if (command === 'chats') add('--bot', options.id ?? '');
  if (command === 'worker') add('--dispatch', options.id ?? '');
  if (command === 'run') add('--id', options.id ?? '');
  if (command === 'tasks' || (command === 'messages' && options.run)) add('--run', options.run ?? '');
  if (['workers', 'runs', 'messages'].includes(command) && options.limit !== undefined) {
    if (!Number.isInteger(options.limit) || options.limit < 1 || options.limit > (command === 'messages' ? 500 : 100)) {
      throw new Error('invalid_argument');
    }
    args.push('--limit', String(options.limit));
  }
  if ((command === 'workers' || command === 'runs') && options.cursor) {
    if (!/^[\w.:+/=|-]{1,512}$/.test(options.cursor) || options.cursor.startsWith('-')) throw new Error('invalid_cursor');
    args.push('--cursor', options.cursor);
  }
  if (command !== 'hosts') add('--environment', options.env?.selector ?? 'local');
  return [...args, '--json'];
}

async function executable(): Promise<string> {
  const home = homedir();
  const system = process.platform;
  const binary = system === 'win32' ? 'orca.exe' : system === 'linux' ? 'orca-ide' : 'orca';
  const resources = (process as { resourcesPath?: string }).resourcesPath;
  const fromScript = process.argv[1]?.split(/[/\\]app\.asar\.unpacked[/\\]/)[0];
  const roots = [resources, fromScript !== process.argv[1] ? fromScript : undefined,
    system === 'darwin' ? join(dirname(process.execPath), '..', 'Resources') : join(dirname(process.execPath), 'resources')];
  const preferred = process.env.ORCA_CLI_COMMAND;
  const profile = process.env.ORCA_USER_DATA_PATH;
  const candidates = [
    ...(preferred && isAbsolute(preferred) && !(system === 'linux' && preferred === '/usr/bin/orca') ? [preferred] : []),
    ...roots.flatMap(root => root && isAbsolute(root) ? [join(root, 'bin', binary)] : []),
    ...(system === 'darwin' ? ['/Applications/Orca.app/Contents/Resources/bin/orca',
      join(home, 'Applications', 'Orca.app', 'Contents', 'Resources', 'bin', 'orca')] : []),
    ...(system === 'linux' ? [profile && join(profile, 'linux-orca-cli-shim', 'orca'),
      '/opt/Orca/resources/bin/orca-ide', '/opt/orca-server/bin/orca-ide',
      join(home, '.config', 'orca', 'cli', 'bin', 'orca-ide')] : []),
    join(home, '.local', 'bin', binary),
  ];
  for (const path of candidates) {
    if (path && await access(path, constants.X_OK).then(() => true, () => false)) return path;
  }
  return binary;
}

export function makeReader(select = executable): Read {
  let path: Promise<string> | undefined;
  return async (command, options, signal) => {
    const args = argsFor(command, options);
    const binary = await (path ??= select());
    const env = { ...process.env };
    delete env.ORCA_ENVIRONMENT;
    delete env.ORCA_PAIRING_CODE;
    delete env.ORCA_REMOTE_PAIRING;
    delete env.ORCA_TERMINAL_HANDLE;
    delete env.ORCA_AGENT_SESSION_ID;
    if (process.platform === 'win32') {
      env.APPDATA ??= join(homedir(), 'AppData', 'Roaming');
      env.LOCALAPPDATA ??= join(homedir(), 'AppData', 'Local');
    }
    return new Promise((resolve, reject) => {
      execFile(binary, args, { env, signal, timeout: 12_000, maxBuffer: 32 * 1024 * 1024, windowsHide: true },
        (error, stdout) => {
          if (error?.code === 'ENOENT') { reject(new Error('cli_missing')); return; }
          if (error?.killed || error?.code === 'ABORT_ERR') { reject(new Error(signal?.aborted ? 'cancelled' : 'timeout')); return; }
          try {
            const value = object(JSON.parse(stdout));
            if (value.ok === true) { resolve(object(value.result)); return; }
            const code = object(value.error).code;
            reject(new Error(typeof code === 'string' && /^[a-z0-9_]{1,64}$/.test(code) ? code : 'cli_incompatible'));
          } catch { reject(new Error(error?.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? 'buffer_limit' : 'invalid_json')); }
        });
    });
  };
}
