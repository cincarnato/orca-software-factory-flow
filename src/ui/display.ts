import { Ban, Circle, CircleAlert, CircleCheck, Clock3, LoaderCircle, Radio, SkipForward, XCircle } from 'lucide-vue-next';
import type { Confidence, Status } from '../shared/model.ts';

export const labels: Record<Status, string> = {
  pending: 'Pendiente', delegated: 'Delegado', running: 'En ejecución', waiting: 'Esperando respuesta',
  human: 'Intervención humana', blocked: 'Bloqueado', corrections: 'Requiere correcciones',
  completed: 'Completado', approved: 'Aprobado', error: 'Error', cancelled: 'Cancelado', skipped: 'Omitido', unknown: 'Desconocido',
};
export const icons = {
  pending: Circle, delegated: Radio, running: LoaderCircle, waiting: Clock3, human: Clock3,
  blocked: CircleAlert, corrections: CircleAlert, completed: CircleCheck, approved: CircleCheck,
  error: XCircle, cancelled: Ban, skipped: SkipForward, unknown: Circle,
};
export const confidenceLabel: Record<Confidence, string> = {
  confirmed: 'Confirmada', inferred: 'Inferida', ambiguous: 'Ambigua', unassociated: 'Sin asociar',
};
export const interventionTabs = ['Entrada', 'Salida', 'Conversación', 'Workers', 'Metadatos'] as const;
export type InterventionTab = typeof interventionTabs[number];

const dateTime = new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
export const date = (value?: number | null) => value ? dateTime.format(value) : 'No disponible';
export function duration(start?: number, end?: number) {
  if (start === undefined || end === undefined || end < start) return '—';
  const seconds = Math.floor((end - start) / 1000);
  return seconds < 60 ? `${seconds} s` : seconds < 3600 ? `${Math.floor(seconds / 60)} min` :
    `${Math.floor(seconds / 3600)} h ${Math.floor(seconds % 3600 / 60)} min`;
}
export const excerpt = (text: string | undefined, max = 140) => text && text.length > max ? text.slice(0, max) + '…' : text;
export function description(code: string) {
  if (code === 'cli_missing') return 'La CLI de Orca no está disponible.';
  if (code === 'cli_incompatible') return 'Esta versión de la CLI no ofrece el formato requerido.';
  if (code === 'invalid_json') return 'Orca devolvió una respuesta que no se pudo interpretar.';
  if (code === 'buffer_limit') return 'La ventana de consulta superó el tamaño admitido. Consultá el historial observado.';
  if (code === 'timeout') return 'La consulta a Orca agotó el tiempo de espera.';
  if (/permission|denied|unauthorized/.test(code)) return 'Permisos insuficientes para consultar este entorno.';
  if (code === 'cache_write' || code === 'cache_invalid') return 'El almacenamiento del plugin no se pudo recuperar o actualizar.';
  if (code === 'cache_quota') return 'El historial persistido quedó limitado por el espacio de Orca.';
  if (code === 'agent_status_unavailable') return 'El estado en vivo de los agentes no está disponible.';
  if (code === 'source_unavailable') return 'Este dato no está disponible en la fuente vinculada.';
  if (code === 'environment_missing' || /runtime|offline|connect|unreachable|transport/.test(code)) return 'El entorno de Orca no está disponible.';
  return 'Orca no respondió a una de las consultas de seguimiento.';
}
