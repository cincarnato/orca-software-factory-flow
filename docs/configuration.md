# Configuración

| Opción | Valor de ejemplo | Uso |
| --- | --- | --- |
| `SF_PORT` | `4319` | Puerto HTTP de loopback en Linux. |
| `SF_DATABASE` | `.factory/events.sqlite` | Journal SQLite persistente. Usá un disco local. |
| `SF_PROJECTS_FILE` | `.factory/projects.json` | Mapa por proyecto con `root`, `readToken` y `writeToken`. |
| `SF_WORKFLOWS` | `workflows` | Directorio con una definición YAML o JSON por workflow. |
| `SF_PROFILES_ROOT` | `/home/orca/projects/ai/ai-skills` | Checkout Git de perfiles. |
| `SF_EVENTS_ENV` | `~/software-factory/.factory/emitter.env` expandido a ruta absoluta | Archivo privado del emisor. |
| `SF_PROJECT` | `invitaciones` | Proyecto emisor para envíos y reenvíos. |
| `SF_WRITE_TOKEN` | Token privado | Credencial de ingesta, cargada por el emisor. |
| `SF_EVENTS_PORT` | `4319` | Puerto local desde el que el emisor alcanza al runtime. |
| `SF_SPOOL` | `~/.local/state/software-factory-events` | Cola local. Usá un directorio por identidad de emisor y proyecto. |
| `SF_RUN_ID` | UUID de ejecución | Valor predeterminado para comandos de un mismo ticket. |

La raíz de cada proyecto debe contener únicamente los workspaces que sus lectores pueden ver. Para varios worktrees debajo de esa raíz, registrá el subdirectorio con `--worktree-path` por ejecución. El viewer abre artefactos de texto declarados en el evento y la trazabilidad del ticket. Resuelve la ruta real, rechaza escapes o nombres reservados y limita el archivo a 128 kB. La tokenización separa escritura de lectura. Se puede compartir un token de lectura deliberadamente entre varios proyectos para un tablero de supervisión común.

El runtime usa los enlaces HTTP(S) de Redmine informados en `workflow.created`. La actualización de Redmine sigue en el Orchestrator. Su archivo de integración, por ejemplo `/home/orca/.config/ai-integrations/redmine.env`, queda en la configuración del Orchestrator.

En el plugin, los settings de Orca guardan el puerto. El token vive en el almacén protegido de Orca o temporalmente en memoria si el llavero no está disponible. En el navegador independiente, el token vive en `sessionStorage`.

El redactor cubre tokens del runtime, claves privadas y formatos frecuentes de credenciales. Prepará archivos de entrada y salida que puedan leer las personas con el token del proyecto. El API escucha exclusivamente en loopback. El túnel SSH proporciona la conectividad privada.
