---
name: software-factory-events
description: Emitir eventos observables de una ejecución de Software Factory mediante sf-events.
---

# Eventos de Software Factory

1. Si el emisor está configurado, ejecutá `workflow create` y `workflow begin` desde el Orchestrator. Conservá el UUID informado y la ruta exacta del Markdown compartido.
2. Propagá el run ID, la etapa y el número de intento a cada agente. Al iniciar, pasá la entrada real en un archivo Markdown y conservá el attempt ID. Registrá la sesión exacta que Orca identifica y la revisión de perfil utilizada cuando estén disponibles.
3. Durante el intento, emití `agent progress` para hitos observables. Al finalizar, emití `agent complete`, `agent reject` o `agent fail` con el mismo attempt ID, el resultado funcional y el archivo de salida. Conservá el registro en Markdown de traceability.
4. Al volver a Development desde Review o QA, registrá `agent retry` con el ID de la etapa que solicitó el retorno, su intento rechazado y el intento anterior de Development. Continuá con el nuevo ID que devuelve la CLI. Para una omisión, usá `agent skip` e indicá el motivo.
5. Para intervención humana, emití `human request` y conservá su ID. Emití `human respond --confirmed` después de verificar la entrega de la respuesta en la sesión real.
6. Cerrá la ejecución con el evento correspondiente y el resumen final. Si el envío queda pendiente, la CLI conserva la cola. Podés continuar el trabajo y ejecutar `flush` cuando se recupere la conexión.

Compartí artefactos que las personas con acceso al proyecto puedan leer. Usá archivos o stdin para contenidos y metadatos. Los eventos registran resultados observables del trabajo.
