# Integración con traceability

La bitácora ejecutiva conserva su ubicación en `docs/tickets/{id}-{slug}.md` o `docs/tickets/{id}.md` según la convención del proyecto. Pasá la ruta real en `workflow create --trace`. El runtime lee el archivo desde la raíz autorizada y el plugin lo muestra como Markdown sanitizado.

## Bloque propuesto para la skill existente

> Continuá registrando cada intervención en el Markdown compartido. Si está configurado `SF_EVENTS_ENV`, aplicá la skill `software-factory-events` al iniciar y finalizar una intervención. El Orchestrator genera el identificador de ejecución y asigna etapa, número e ID de intento. Propagá esos datos a cada especialista. Adjuntá solo la entrada realmente entregada y la salida producida. Si la escritura remota falla, conservá el trabajo y seguí el workflow. La CLI deja el evento en su cola privada para reenvío.

El Orchestrator puede emitir en nombre del especialista si ese agente carece de acceso al emisor. Definí un único productor para cada hecho. Registrá los IDs de sesiones que Orca expone en `agents.list`, cuando sea posible. El ID de la propia sesión de un CLI y el identificador de envíos de orquestación pueden usar otro formato. Si no se dispone de correspondencia, dejá el dato ausente.

Para fijar un perfil, guardá en el metadato de `agent start` el commit de `ai-skills` que se usó y las skills observadas. El plugin abre el archivo en ese commit. Sin el dato, el perfil actual se etiqueta como actual en el panel.

Cuando Review o QA pidan corrección, conservá el ID del intento rechazado y el del último intento de Development. Emití `agent retry` con un ID de intento nuevo. Usá ese mismo ID al iniciar y terminar la corrección. Registrá la nueva revisión o repetición de QA con su propio ID. Dejá los logs crudos y transcripciones fuera de la bitácora y de los eventos.

Cuando el humano responda en Orca, el Orchestrator registra su identidad, respuesta e ID de solicitud mediante `human respond --confirmed` tras observar la entrega. El estado sale de espera al recibir ese evento.

El cambio se distribuye en [la skill auxiliar](../skills/software-factory-events/SKILL.md) y puede incorporarse manualmente al repositorio de conocimiento.
