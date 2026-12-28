# Informe ejecutivo · Software Factory 0.2.0

El panel de Orca reproduce flujos a partir de sus comunicaciones nativas. El worker usa la CLI integrada y la caché de Orca. Para distribuirlo, se empaqueta la carpeta nativa del plugin.

| Cambio | Resultado |
| --- | --- |
| Reutilizado | Manifest base, bridge de panel, Vue, tarjetas, temas, Lucide, Markdown y empaquetado nativo. |
| Refactorizado | Descubrimiento de bots y entornos, normalización de comunicaciones, agrupación por ticket y ejecución, correlación de entradas con devoluciones y workers, tablero, lector y polling del SDK. |
| Retirado | Servidor HTTP, SQLite, SSE, emisor de eventos, tokens por proyecto y configuración de despliegue. |
| Fuentes de Orca | `host list`, `bot list`, `bot chats --all`, `agent list`, `orchestration inbox --full`, `run-list`, `run-show`, `task-list`, `worker-list` y `worker-show`. Las consultas remotas usan el selector emparejado. |
| Persistencia | Historial por entorno, deduplicación por ID, reconstrucción determinística al cargar, `storage:own`, retención configurable y borrado explícito de la copia local. |

**Verificado en Linux.** La CLI real suministró la actividad del caso #1778. El panel empaquetado 0.2.0 se instaló y abrió en un perfil aislado de Orca Desktop 1.4.316. Pasaron 13 pruebas de modelo y sincronización, 5 de navegador y 1 con el SDK oficial. Se verificaron el build, el manifiesto y TypeScript.

**Pendiente en macOS.** Validar que el perfil del usuario descubre y consulta su servidor Linux ya emparejado y que las operaciones permitidas en ese entorno exponen los datos esperados. El código y las pruebas con fixtures cubren selección de entorno, reconexión y caché. [Evidencia](testing.md) · [Límites](limitations.md)

El artefacto `dist/software-factory-orca.tar.gz` se genera con `npm run package` y se instala desde la carpeta descomprimida. [Instalación](installation.md) · [Captura del panel nativo](screenshots/orca-native.png)
