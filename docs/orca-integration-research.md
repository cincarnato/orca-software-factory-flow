# Investigación de integración con Orca

Se examinó Orca upstream en `fbd80b49718b80333f5321f7550cd45fb27d9a77` (2026-12-26) y la instalación Linux 1.4.316, con orcad `0.1.0+caaf032e34b7` y Node 24.22.3. La sesión activa corre en un host sin ventana de escritorio disponible. No se inspeccionaron pares ni credenciales.

| Capacidad | Disponibilidad y mecanismo | Evidencia | Límite y alternativa |
| --- | --- | --- | --- |
| SDK, manifiesto, bus y ciclo de vida | Público. Manifiesto v2, `pluginApi: 1`, `orca plugin types`, `activate`, requests, eventos, recarga | [Autoría][authoring], [manifiesto][manifest] | El panel vive en un frame aislado sin red. El worker aprobado puede usar Node. Persistir en el runtime auxiliar. |
| Vistas, comandos, sidebar, tabs | Público. Panel derecho HTML/Components, comandos de paleta y editores personalizados | [Manifiesto][manifest] | Los tabs de editor abren archivos. Para visualizar el workflow se usa el panel y la vista web. Sidebar cards, task sources y skills declarativas están reservadas. |
| Temas y permisos | Público. Variables CSS y evento `theme`. Aprobación por plugin, capabilities por método, secretos propios | [Autoría][authoring], [Host API][host] | No se interceptan prompts ni herramientas. Solo lectura y foco de un terminal existente. |
| Instalación, catálogos, actualizaciones, desarrollo | Público. CLI create/inspect/validate/check/install/dev watch; catálogos Git v2 fijados al commit | [Publicación][publish], [CLI][cli] | El directorio se resuelve en el host de instalación. Se empaqueta para instalar localmente en el cliente Mac. |
| Proyectos y workspaces locales/remotos | Público. `project.list`, `workspace.list`, `workspace.readContext` con identidad de host | [Host API][host] | La aplicación usa identificadores explícitos emitidos por el Orchestrator. No atribuye sesiones por coincidencia de nombres. |
| Agentes, sesiones de terminal y liveness | Público. `agents.list`, `agent.status.changed`, `agent.listSessions` | [Host API][host], [implementación][hostsources] | Focus, estado operativo y metadatos limitados. El historial indexado excluye transcripts de subagentes. No se usa como fuente del estado funcional. |
| Bots, subagentes y parentesco | Parcial. Orca tiene CLI de orquestación y bots, sin un método público equivalente en el SDK para enumerar su genealogía y atribuir intentos | [CLI][cli], [Host API][host] | El Orchestrator suministra session, parent session y etapa cuando dispone de ellos. |
| Prompts, salidas, intervenciones, herramientas | Parcial. Hooks antes de prompt y alrededor de herramientas, lectura limitada de terminal | [Hooks][host], [autoría][authoring] | No hay stream universal de entradas exactas y resultados estructurados por intervención. Los eventos estructurados registran los artefactos entregados y recibidos. |
| Duración, proveedor, modelo, razonamiento, tokens/costo | Parcial. Tiempos de estado y totales limitados en history | [Host API][host] | Por intento se muestran los valores reportados; se omite la inferencia a partir de estadísticas agregadas. |
| Abrir sesión existente | Público para terminales. `terminal.focus` tras cotejar `agents.list` y session ID | [Host API][host] | Si el host conectado no ofrece foco o la sesión no tiene terminal, se ofrece el identificador para buscarla. `agent.resume` puede iniciar actividad y queda fuera del acceso de lectura. |
| Enviar respuestas/aprobaciones, pausa y cancelación | Parcial. `terminal.sendText` escribe al terminal; `terminal.close` detiene su proceso. No hay acuse tipado de aprobaciones de workflow | [Host API][host] | La persona responde en la sesión. Se cierra la solicitud solo al recibir `human.responded` confirmado por el productor. |
| CLI remota, RPC y WebSockets | CLI público con servidor emparejado. RPC interno sobre transporte local y WebSocket remoto | [Servidores remotos][remote], [RPC][rpc], [transportes][transport] | El protocolo interno y sus credenciales no son dependencias de la solución. Los hooks remotos se ejecutan en el servidor que procesa la operación. |
| SSE y autenticación de Factory | Servicio propio con SSE autenticado, REST y tokens separados por proyecto y rol | [Eventos](events.md) | Orca no documenta un SSE público de workflow. El tunelado SSH privado usa la conexión Tailscale existente. |

## ai-skills

El checkout local examinado era `a511290690dcaeb8b28648ec743aab3b6d38f135`. Los perfiles están en `agents-sf/<agentId>.md`; las skills en `skills/<name>/SKILL.md`. Las instrucciones, guías de entrega y estándares están en `AGENTS.md`, `workflows/` y los recursos de las skills. La guía `skills/traceability/SKILL.md` usa `docs/tickets/{id}-{slug}.md`, mientras que el perfil del Orchestrator menciona `docs/tickets/{id}.md`. La integración acepta ambas variantes mediante la ruta explícita y conserva el archivo en Git. [Repositorio ai-skills][skills]

[authoring]: https://github.com/stablyai/orca/blob/fbd80b49718b80333f5321f7550cd45fb27d9a77/docs/reference/plugin-authoring.md
[manifest]: https://github.com/stablyai/orca/blob/fbd80b49718b80333f5321f7550cd45fb27d9a77/docs/reference/plugin-manifest.md
[host]: https://github.com/stablyai/orca/blob/fbd80b49718b80333f5321f7550cd45fb27d9a77/docs/reference/plugin-host-api.md
[hostsources]: https://github.com/stablyai/orca/tree/fbd80b49718b80333f5321f7550cd45fb27d9a77/src/shared/plugins/workers
[cli]: https://orca.dev/docs/cli-reference
[publish]: https://orca.dev/docs/plugins/publish
[remote]: https://orca.dev/docs/remote-servers
[rpc]: https://github.com/stablyai/orca/tree/fbd80b49718b80333f5321f7550cd45fb27d9a77/src/main/runtime/rpc/methods
[transport]: https://github.com/stablyai/orca/tree/fbd80b49718b80333f5321f7550cd45fb27d9a77/src/main/runtime/rpc/transports/websocket
[skills]: https://github.com/draxjs/ai-skills/tree/a511290690dcaeb8b28648ec743aab3b6d38f135
