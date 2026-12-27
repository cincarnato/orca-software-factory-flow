# Arquitectura

Un panel HTML nativo y su worker aprobado muestran ejecuciones registradas por un servicio auxiliar en Linux. El panel y la demo web comparten Vue 3, CSS y contratos TypeScript. La CLI de eventos acompaña al Orchestrator existente. El archivo Markdown sigue siendo el registro ejecutivo versionado del ticket.

## Dónde corre cada parte

| Componente | Ubicación | Función |
| --- | --- | --- |
| Panel y worker de Software Factory | Orca Desktop en la Mac | Orca carga la interfaz desde el plugin instalado. El worker consulta el historial e integra el acceso a las sesiones identificadas por Orca. |
| Orchestrator, agentes y `sf-events` | Servidor Linux | Ejecutan el trabajo y emiten los eventos del ticket. Traceability conserva su registro Markdown en Git. |
| Servicio de eventos | Servidor Linux | Recibe y guarda los eventos aunque Orca Desktop esté cerrado. El panel lee el historial y recibe avisos de cambios. |
| Túnel SSH sobre Tailscale | Entre la Mac y Linux | Lleva las consultas del worker al puerto local del servicio en Linux. El emparejamiento de Orca se usa para las sesiones. |

```mermaid
flowchart LR
    subgraph Linux["Servidor Linux"]
        Agents["Orchestrator y agentes"]
        API["Servicio de eventos"]
        DB[("SQLite")]
        Agents -->|sf-events| API
        API --> DB
    end
    subgraph Mac["Mac · Orca Desktop"]
        Panel["Panel Software Factory"]
        Worker["Worker del plugin"]
        Panel <-->|API del plugin| Worker
    end
    Worker <-->|Túnel SSH por Tailscale| API
```

Si un agente termina el intento 2 del ticket #1758, el emisor registra el resultado con el ID de la ejecución y del intento. El servicio lo asocia al ticket, lo guarda y avisa al panel. Si abrís Orca horas más tarde, podés consultar ambos intentos desde la misma tarjeta. El paquete y el catálogo contienen la interfaz y el worker. Los eventos y el historial se guardan en Linux.

## Decisión de integración

| Alternativa | Decisión |
| --- | --- |
| Solo SDK nativo | Los estados de Orca carecen de la semántica del ticket, las entradas y salidas por intento y su persistencia transversal a clientes. |
| Panel nativo y auxiliar | Elegida. Aprovecha el tema, panel y foco de Orca; el auxiliar aporta observabilidad explícita y persistencia. |
| Web integrada | Útil para inspección amplia y como respaldo. El navegador de Orca puede abrir la vista web por el túnel. |
| Web conectada directamente a Orca Server | El RPC interno no aporta el contrato funcional requerido. La vista web usa el mismo servicio de eventos. |

El runtime usa Fastify y SQLite de Node 24. Una instancia por archivo basta para un solo servidor. SQLite conserva el journal y un índice materializado de ejecuciones en una transacción. SSE despierta al cliente con la revisión visible de su proyecto. El cliente recupera una proyección actual, también al reconectar. I/O se consulta por intento para respetar los límites de transferencia del panel.

El worker usa HTTP de loopback autenticado, incluso en macOS, donde OpenSSH lo transporta a Linux. Une los datos de Orca solo por el ID explícito de sesión y workspace. Los datos reportados conservan procedencia independiente. Cada proyecto tiene raíces y tokens propios. El servicio no consume las credenciales de Orca ni de Redmine.

El servicio observa el workflow. El Orchestrator sigue tomando todas las decisiones de delegación, corrección y aprobación.
