import { execFile } from 'node:child_process';
import { open, realpath } from 'node:fs/promises';
import { constants } from 'node:fs';
import { isAbsolute, relative as difference, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { relative } from '../shared/contracts.ts';
import { redact } from '../shared/redaction.ts';

const git = promisify(execFile);
const maxBytes = 128_000;
const gitOptions = { maxBuffer: maxBytes, timeout: 2500 } as const;

export async function revision(root?: string) {
  if (!root) return undefined;
  try {
    const value = (await git('git', ['rev-parse', 'HEAD'], { ...gitOptions, cwd: root })).stdout.trim();
    return /^[a-f0-9]{40}$/.test(value) ? value : undefined;
  } catch { return undefined; }
}

export async function profile(root: string, path: string, commit: string) {
  relative.parse(path);
  if (!/^[a-f0-9]{40}$/i.test(commit)) throw new Error('Revisión inválida');
  const result = await git('git', ['show', `${commit}:${path}`], { ...gitOptions, cwd: root });
  return redact(result.stdout);
}

export async function workspaceFile(root: string, path: string) {
  relative.parse(path);
  const deny = (value: string) => value.split(sep).some(segment =>
    segment.startsWith('.') || /^(?:id_(?:rsa|ed25519|ecdsa)(?:\..*)?|.*(?:credentials|secrets|token|password|passwd).*|.*\.(?:key|pem|env|p12|pfx|sqlite|db))$/i.test(segment));
  if (deny(path)) throw new Error('Ruta de archivo reservada');
  const base = await realpath(root);
  const target = await realpath(resolve(base, path));
  const local = difference(base, target);
  const permitted = (value: string) => value && value !== '..' && !value.startsWith(`..${sep}`) && !isAbsolute(value) && !deny(value);
  if (!permitted(local)) throw new Error('Archivo fuera del workspace');
  const file = await open(target, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    if (process.platform === 'linux' && !permitted(difference(base, await realpath(`/proc/self/fd/${file.fd}`)))) {
      throw new Error('Archivo fuera del workspace');
    }
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > maxBytes) throw new Error('Archivo fuera del límite de visualización');
    const bytes = Buffer.alloc(maxBytes + 1);
    const { bytesRead } = await file.read(bytes, 0, bytes.length, 0);
    if (bytesRead > maxBytes || bytes.subarray(0, bytesRead).includes(0)) throw new Error('Se requiere un archivo de texto');
    return redact(bytes.toString('utf8', 0, bytesRead));
  } finally {
    await file.close();
  }
}
