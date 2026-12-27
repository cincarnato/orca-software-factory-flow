# Informe de entrega

Se implementó Software Factory 0.1.0 como panel nativo de Orca Desktop con un worker y un runtime auxiliar en Linux. La CLI transmite hechos del Orchestrator y de los especialistas. Fastify y SQLite preservan los intentos, y SSE sincroniza el panel sin recargar. SQLite cubre la persistencia local en un único servidor con la distribución de Node 24.

| Estado | Alcance |
| --- | --- |
| Implementado y verificado | Instalación, apertura del panel y captura en Orca Desktop 1.4.316 con un perfil Linux aislado. Un smoke con el runtime en modo live mostró el ticket sintético #90001 y su agente activo después de emitir eventos con la CLI. |
| Implementado y verificado | Dashboard con filtros y múltiples tickets; flujo declarativo; supervisor permanente; entradas, salidas e historial; retornos de revisión y QA; solicitudes humanas; estados técnicos y resultados funcionales; demo; temas claro y oscuro. |
| Implementado y verificado | Persistencia tras reinicio, redacción de secretos, reenvío, perfiles desde Git, lectura restringida de trazabilidad y archivos, respuesta a SSE y reconexión. |
| Implementado pendiente de validación externa | Túnel y panel en el cliente macOS del usuario. Foco de una sesión real en un Orca Server emparejado. Se verificó el focus contra el SDK oficial y se requiere una identidad coincidente devuelta por el host conectado. |
| Alcance de Orca | La interfaz pública no entrega un contrato de decisiones funcionales, entradas y salidas por intento y aceptación de una aprobación. Los hechos funcionales los emite el Orchestrator. Para responder, se muestra el acceso a la sesión original cuando está disponible. |
| Próximo despliegue | Incorporar el bloque de observabilidad a traceability, elegir un ticket de prueba y verificar el recorrido desde un Mac conectado por Tailscale. La instalación activa, ai-skills y Redmine se reservaron para ese despliegue. |

## Evidencia

- 10 pruebas de modelo y servicio, 5 escenarios Playwright y 1 prueba con el SDK oficial de Orca.
- El build, TypeScript, validación del manifiesto, revisión de dependencias de producción y empaquetado se ejecutaron localmente.
- [Dashboard](screenshots/dashboard.png) · [Flujo](screenshots/workflow.png) · [Detalle de intervención](screenshots/intervention.png) · [Modo claro angosto](screenshots/mobile-light.png) · [Panel nativo live](screenshots/orca-native-live.png)

El paquete se genera con `npm run package`. Para la demo, ejecutá `npm ci` y `npm run demo`, y abrí `http://127.0.0.1:4173`. Para conectarte desde macOS, seguí la [instalación Linux/macOS](installation.md). La [propuesta para traceability](traceability-integration.md) conserva el archivo por ticket y añade el emisor estructurado con cola local.

Para una segunda versión, la investigación deja como puntos de validación la disponibilidad de sesiones remotas por proveedor y un contrato nativo de confirmación humana si Orca lo incorpora. [Investigación de Orca](orca-integration-research.md)
