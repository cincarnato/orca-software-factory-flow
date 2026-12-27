# Contrato de eventos

La fuente del contrato v1 es [contracts.ts](../src/shared/contracts.ts). Cada evento incluye `schemaVersion: 1`, `eventId` UUID, `workflowRunId` UUID, `projectId`, `event`, `timestamp` ISO-8601 con zona y `payload`. Un intento agrega `stepId`, `agentId`, `attemptId` UUID y `attempt` entero positivo. Conservá estas cuatro claves durante la intervención.

| Evento | Datos |
| --- | --- |
| `workflow.created` | ID de workflow, ticket, título, repo, rama. Proyecto legible, requerimiento, enlace Redmine, ruta Markdown, worktree relativo y sesión Orca opcionales. |
| `workflow.started`, `workflow.paused`, `workflow.resumed` | Transición reportada por el Orchestrator. |
| `workflow.completed`, `workflow.failed`, `workflow.cancelled` | Estado global, resumen y salida final cuando existan. |
| `agent.started` | Entrada real, archivos, resumen, relación Orca y revisión del perfil. |
| `agent.progress` | Actividad observable, estado `RUNNING`, `BLOCKED` o `UNKNOWN`, y correlación Orca cuando esté disponible. |
| `agent.completed`, `agent.rejected`, `agent.failed`, `agent.cancelled` | Salida real, resumen, resultado funcional, archivos y métricas reportadas. |
| `agent.skipped` | Etapa, agente y motivo explícito. |
| `agent.retrying` | Nuevo intento, etapa solicitante, intento de rechazo, intento anterior de la etapa corregida y motivo. |
| `human.required` | ID de interacción, etapa, intento opcional, pregunta, contexto, motivo, opciones, recomendación y sesión de destino. |
| `human.responded` | Mismo ID de interacción, actor, texto y `delivery: "confirmed"`. |

## Ejecutar la CLI

```bash
export SF_EVENTS_ENV="$HOME/software-factory/.factory/emitter.env"
sf_events() { node "$HOME/software-factory/src/cli.ts" "$@"; }

sf_events workflow create --ticket 1758 --title 'Renombrar diseños de invitación y paleta de colores' \
  --repo studio/invitaciones --branch feature/1758 --trace docs/tickets/1758-invitaciones.md --content requisito.md
# Copiá el runId devuelto.
export SF_RUN_ID=UUID-DE-EJECUCION
sf_events workflow begin
sf_events agent start --step analysis --agent sf-functional-analyst --content entrada-analisis.md --meta perfil.json
# Copiá el attemptId devuelto.
sf_events agent complete --step analysis --agent sf-functional-analyst --attempt-id UUID-DE-INTENTO \
  --result READY --content salida-analisis.md
sf_events workflow complete --content resumen-final.md
sf_events flush
```

`--content -` lee stdin. `--note archivo` proporciona resumen, motivo, pregunta o actividad según el comando. Los campos avanzados se cargan con `--meta archivo.json`. Para un perfil, el archivo puede contener `{"profile":{"revision":"SHA-completo-de-40-hex","skills":["traceability"]}}`, usando el SHA real. `--workspace`, `--session` y `--parent` aceptan IDs explícitos; conservá el tipo de ID que usa `agents.list`. El emisor puede proveer `--run`, `--event-id`, `--attempt-id`, `--interaction-id` y `--at` para correlación determinista. Para ciclos posteriores indicá `--attempt 2`, etc., en todos los comandos de ese intento.

Si el proyecto agrupa varios worktrees bajo una misma raíz, pasá `--worktree-path` con el subdirectorio relativo y conservá `--trace` relativo a ese worktree. Los archivos pueden contener Markdown, código o JSON como texto. `agent retry` recibe `--requested-by`, `--previous`, `--rejection` y `--note`. `human request` acepta `--step`, `--note pregunta.md` y `--content contexto.md`. `human respond` acepta `--interaction-id`, `--actor`, `--content respuesta.md` y `--confirmed`, luego de verificar la entrega real.

## Persistencia y reconexión

`POST /api/events` requiere el Bearer de escritura del proyecto indicado. Responde 201 al incorporar un evento y 200 a un reenvío idéntico. Un UUID asociado a otro contenido genera 409. La CLI persiste primero el evento en su spool privado y reintenta con el mismo UUID. Un nuevo comando drena la cola, y `flush` puede ejecutarse manualmente o desde un temporizador local. El resultado JSON indica `pending`. Una entrada inválida o un 409 persistente requiere revisar el evento de la cola.

La creación se envía primero. El runtime conserva mensajes de intentos que llegan en otro orden y proyecta según sus marcas de tiempo. Las mismas marcas se ordenan por orden de registro. Si falta un evento completo, el cliente mantiene el último estado confirmado hasta que llegue el reporte.

Las lecturas requieren Bearer de lectura. `GET /api/runs` devuelve listados y un cursor opaco. `GET /api/stream?since=<cursor>` abre un SSE y devuelve una revisión al cambiar, reiniciar o vencer el heartbeat de 20 segundos. El cliente solicita el snapshot actual cuando cambia el cursor. Los endpoints por ejecución ofrecen detalle, intentos, solicitudes humanas, perfiles y archivos registrados.
