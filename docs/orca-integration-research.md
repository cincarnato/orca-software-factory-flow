# Fuentes nativas y validación

Se revisó Orca 1.4.316 en Linux, el código upstream `fbd80b49718b80333f5321f7550cd45fb27d9a77` y Regia 0.9.7 `76679f5655ea3f0432d8b30f3a7e3178c24e9c04`. Se ejecutaron exclusivamente consultas. La evidencia se registró como conteos y formas de respuesta.

| Fuente | Evidencia experimental en Linux | Uso |
| --- | --- | --- |
| `orchestration inbox --help` | `--full`, `--limit`, `--run` y `--terminal`; sin cursor público | Lectura de comunicaciones, incluido el cuerpo y payload. |
| `orchestration inbox --full --json` y `--limit 500` | 20 y 93 filas. Cuerpo mayor observado de 3851 caracteres. Base `result.messages` con `from_handle`, `to_handle`, tiempos, secuencia, estado de lectura y payload objeto o string | Ventana reciente, recuperación ampliada y consultas por Run. |
| `orchestration worker-list --full --json` | 38 filas, `result.workers` y `page.nextCursor`. Proyección, `dispatchId`, `taskId` y `runId` | Identidad y estados técnicos. |
| `orchestration worker-show --dispatch ID --full --json` | Devuelve `dispatch`, `worker`, `projection` y `observation`. Ejemplos de tiempos, opciones y parent en la proyección | Detalle de worker bajo demanda. |
| `orchestration run-list --full --json` / `run-show --id ID --full --json` | 14 Runs. Objetivo, coordinador, generación y timestamps | Evidencia de actividad, objetivo y pertenencia a un Run. |
| `orchestration task-list --run ID --full --json` | Consulta sin Run devuelve `run_required`. En el Run del caso real se devolvieron dos tareas con título, spec, resultado, estado y tiempos | Contexto de tareas y workers. |
| `bot list --json` | 11 bots, 9 con roles de la Factory. El ID de la fila y el nombre del bot pueden diferir | Registro y descubrimiento de roles. |
| `bot chats --bot sf-orchestrator --json` | 7 chats. `--all` con el ID registrado devuelve chats cerrados también. Título y previews `lastAsked` / `lastSaid` | Identificación de sesiones bajo demanda, previews señalizadas. |
| `agent list --json` y `worktree ps --json` | 34 agentes y 42 worktrees en la prueba. IDs de sesión, estado, repo y workspace cuando están disponibles | Presencia y ámbito del trabajo. |
| `host list --json` | Un host local en este perfil Linux | Descubrimiento de servidores emparejados desde el perfil Desktop en que se instala. |

La implementación de `inbox` usa una consulta de lectura separada de `check`. En el caso #1778 los envíos y devoluciones comparten `handoff`, `thread_id: null` y `botRequest.for`. El sentido se deduce de los extremos y de la identidad del bot. Las sesiones se reutilizan. Los workers se identifican por dispatch. [Implementación de inbox](https://github.com/stablyai/orca/blob/fbd80b49718b80333f5321f7550cd45fb27d9a77/src/main/runtime/rpc/methods/orchestration/messaging/message-methods.ts) · [CLI](https://orca.dev/docs/cli/reference) · [Orquestación](https://orca.dev/docs/cli/orchestration)

Regia ejecuta una lista fija de comandos con `execFile`, usa `--environment` para los servidores ya vinculados, combina errores parciales con el último resultado válido y guarda preferencias con `storage:own`. Se tomaron esos patrones. La normalización, correlación y vista de Software Factory son propias. [Regia 0.9.7](https://github.com/cryptosecco/orca-regia-plugin/tree/v0.9.7) · [Autoría de plugins](https://orca.dev/docs/plugins/publish)

El SDK suministra el worker, el bridge del panel, el tema y el almacenamiento propio. Los límites de storage verificados en el código de Orca son 256 KiB por valor, 5 MiB totales y 1024 claves. El bridge limita las respuestas a 1 MiB. [Límites de almacenamiento](https://github.com/stablyai/orca/blob/fbd80b49718b80333f5321f7550cd45fb27d9a77/src/shared/plugins/workers/plugin-host-api-storage-schemas.ts) · [Bridge del SDK](https://github.com/stablyai/orca/blob/fbd80b49718b80333f5321f7550cd45fb27d9a77/docs/reference/plugin-authoring.md#panels-workers-and-data)
