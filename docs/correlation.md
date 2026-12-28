# Correlación y estado

## Identidades

Cada registro se conserva dentro de su entorno. Para deduplicar mensajes se usa el ID emitido por Orca y para workers el Dispatch ID. Un terminal puede reaparecer en más de un dispatch. El registro combina las identidades de bots, agentes y chats con `botRequest.from` y los handles de entrada y salida.

## Tickets y ejecuciones

La detección de tickets usa identificadores explícitos, asuntos y referencias Redmine al comienzo del mensaje. Un enlace a Redmine complementa el número cuando coincide. El grupo conserva el entorno y la evidencia de proyecto u origen disponible. Cuando faltan, el Run delimita la evidencia. Varios Runs pueden contribuir al mismo ticket si comparten una identidad verificable de proyecto u origen. Un Run con referencias a tickets distintos conserva esos límites. Las tareas libres se apoyan en el objetivo del Run o en un encargo observable al Orchestrator. Cuando se detectan varios encargos libres compatibles, las comunicaciones sin una referencia concreta quedan sin asociar.

## Intervenciones

1. Una asignación observable del coordinador abre una intervención.
2. Una devolución se vincula primero por referencia de respuesta, thread, dispatch o combinación de tarea y Run.
3. Una devolución con el mismo extremo de sesión puede vincularse por contexto y orden si hay un solo candidato pendiente. Esa asociación queda marcada como inferida.
4. Si varios encargos son compatibles, se conservan como candidatos ambiguos. Una devolución sin entrada queda visible como resultado histórico.
5. Los workers se vinculan por dispatch, tarea o ámbito de coordinación cuando existe evidencia. Los cues de rol o el terminal compartido aportan evidencia solo junto con una ventana temporal compatible y un candidato único. Los workers restantes se muestran como actividad sin asociar.

La vista conserva los mensajes originales. Entradas y salidas se muestran enteras cuando Orca las proporciona. Una intervención pendiente muestra salida pendiente. Una devolución histórica sin encargo recuperado muestra la ausencia de entrada. El resultado técnico de un worker sigue separado del resultado que expresa el especialista.

El caso #1778 incluye un despliegue exitoso observado. El cierre del ticket requiere evidencia propia del coordinador. El tablero conserva el último resultado aun cuando el cierre sea desconocido.
