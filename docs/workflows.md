# Workflows declarativos

El archivo [software-factory.json](../workflows/software-factory.json) contiene el workflow inicial. El orden de `steps` es el orden de visualización. `orchestrator` es un supervisor permanente con ID de etapa reservado `orchestrator`.

Cada etapa registra `id`, `agent`, `name`, `icon` y opcionalmente `profile`, `results`, `continueOn` y `waitHumanOn`. Si `profile` está ausente, el runtime busca `agents-sf/<agent>.md`. Los iconos desconocidos usan el icono genérico. El campo `optional` documenta que una etapa puede omitirse. El Orchestrator emite el evento de omisión con el motivo.

Las referencias de `onRejected` apuntan al agente de retorno y a la etapa desde la que se retomará el flujo. Las correcciones se cuentan por etapa que las solicita y por intento de rechazo. Revisiones y QA tienen dos ciclos cada una. El Orchestrator emite `human.required` cuando necesita intervención o agota el límite.

Al iniciar el servicio se validan los IDs, referencias, resultados y versiones de todas las definiciones. Agregá agentes en el archivo, subí el número de versión y reiniciá el runtime para que las nuevas ejecuciones usen la versión actual. Cada ejecución guarda su propia definición. Las etapas concurrentes entre tickets se muestran de forma independiente.
