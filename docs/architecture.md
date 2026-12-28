# Arquitectura

Orca Desktop carga el panel Vue empaquetado e inicia su worker. El worker invoca comandos de lectura de la CLI que acompaña a Orca. Para servidores emparejados pasa el selector de entorno devuelto por Orca. El almacenamiento del SDK conserva la copia observada en la instalación del cliente.

```mermaid
flowchart LR
    Panel["Panel nativo de Orca"] <-->|Bridge del SDK| Worker["Worker del plugin"]
    Worker -->|CLI de solo lectura| Local["Orca local"]
    Worker -->|CLI · entorno emparejado| Remote["Orca Server"]
    Worker -->|storage:own| Cache["Historial local del plugin"]
```

| Capa | Responsabilidad |
| --- | --- |
| `src/plugin/cli.ts` | Resuelve la CLI incluida en Orca, fija las operaciones permitidas y aplica timeouts y cancelación con argumentos separados. |
| `src/plugin/sync.ts` | Descubre entornos, realiza las consultas incrementales y conserva el último resultado de cada entorno ante un fallo. |
| `src/plugin/history.ts` | Versiona el esquema, comprime y guarda el historial y las preferencias. Confirma la generación nueva antes de descartar la anterior. |
| `src/shared/` | Normaliza los registros y reconstruye el modelo de tickets, ejecuciones, intervenciones y comunicaciones. |
| `src/ui/` | Tablero, flujo cronológico, lector de Markdown y comunicaciones. Reutiliza Vue, Lucide y los componentes visuales de la versión previa. |

El panel visible pide actualizaciones con una cadencia de cinco segundos. El worker mantiene las consultas de actividad y workers a 10 segundos, Runs a 15, tareas a 30 y registro de bots a 60. Los detalles de workers y chats se leen bajo demanda. Las rondas solapadas se comparten, el ritmo disminuye ante errores y el worker cancela subprocesos al desactivarse. El historial se consulta primero desde la caché. Las respuestas grandes se parten en fragmentos que el panel vuelve a unir, manteniendo el contenido de cada mensaje.

El SDK concede `storage:own` para la caché y las preferencias. El perfil `trusted-worker` permite ejecutar la CLI de Orca con la cuenta del usuario. El plugin solicita operaciones de lectura y mantiene las preferencias en su propio almacén. La instalación Desktop usa sus emparejamientos existentes.
