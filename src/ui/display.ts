import { Activity, Ban, Blocks, Circle, CircleAlert, CircleCheck, ClipboardList, Clock3,
  CodeXml, FileText, FlaskConical, GitBranch, LoaderCircle, Network, Palette, RotateCcw, Server,
  ShieldCheck, SkipForward, Waypoints, XCircle } from 'lucide-vue-next';
import type { Status } from '../shared/contracts.ts';

export const statusName: Record<Status, string> = {
  PENDING: 'Pendiente', RUNNING: 'En ejecución', COMPLETED: 'Completado', WAITING_HUMAN: 'Intervención humana',
  BLOCKED: 'Bloqueado', REJECTED: 'Rechazado', FAILED: 'Fallido', SKIPPED: 'Omitido', RETRYING: 'Reintento',
  CANCELLED: 'Cancelado', UNKNOWN: 'Desconocido',
};
export const statusIcon = {
  PENDING: Circle, RUNNING: LoaderCircle, COMPLETED: CircleCheck, WAITING_HUMAN: Clock3, BLOCKED: CircleAlert,
  REJECTED: XCircle, FAILED: XCircle, SKIPPED: SkipForward, RETRYING: RotateCcw, CANCELLED: Ban, UNKNOWN: CircleAlert,
};
const icons = { 'clipboard-list': ClipboardList, network: Network, 'code-2': CodeXml, palette: Palette,
  'shield-check': ShieldCheck, 'flask-conical': FlaskConical, 'file-text': FileText, server: Server,
  waypoints: Waypoints, activity: Activity, branch: GitBranch };
export const agentIcon = (icon: string) => icons[icon as keyof typeof icons] ?? Blocks;
export const unavailable = 'No disponible';

export function duration(ms?: number) {
  if (ms === undefined) return '—';
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ${seconds % 60} s`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} h ${minutes % 60} min` : `${Math.floor(hours / 24)} d ${hours % 24} h`;
}

const shortDate = new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
export const date = (time?: string) => time ? shortDate.format(new Date(time)) : unavailable;
