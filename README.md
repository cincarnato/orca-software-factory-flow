# Software Factory para Orca

Panel para supervisar el workflow existente del Orchestrator. Muestra ejecuciones por ticket, actividad, entradas y salidas por intento, retornos de revisión y QA, solicitudes humanas y trazabilidad Markdown.

## Ver la demo

Requiere Node.js 24.

```bash
npm ci
npm run demo
```

Abrí `http://127.0.0.1:4173`. El ticket #1758 presenta una revisión en curso. La demo vive en memoria y contiene diez ejecuciones reproducibles.

## Instalar

```bash
npm ci
npm run package
```

Descomprimí `dist/software-factory-orca.tar.gz` en la Mac. En Orca Desktop 1.4.316 o posterior, elegí **Settings → Plugins → Add plugin → From a folder…** y seleccioná la carpeta `plugin`. Una vez habilitado, **Software Factory** aparece en la barra lateral derecha del workspace.

Para ver ejecuciones reales, el panel se conecta al servicio que recibe y guarda los eventos en Linux. Podés iniciarlo con `npm start` y conectarlo a la Mac por un túnel SSH sobre Tailscale. [Guía de instalación](docs/installation.md) · [Arquitectura](docs/architecture.md)

## Documentación

- [Investigación de Orca](docs/orca-integration-research.md) y [arquitectura](docs/architecture.md)
- [Instalación macOS/Linux](docs/installation.md) y [configuración](docs/configuration.md)
- [Workflows declarativos](docs/workflows.md), [contrato de eventos](docs/events.md) y [adaptación de traceability](docs/traceability-integration.md)
- [Manual de usuario](docs/user-guide.md) y [pruebas](docs/testing.md) e [informe de entrega](docs/delivery.md)

## Capturas

[Dashboard](docs/screenshots/dashboard.png) · [Workflow](docs/screenshots/workflow.png) · [Historial](docs/screenshots/intervention.png) · [Panel angosto en tema claro](docs/screenshots/mobile-light.png) · [Panel nativo en Orca](docs/screenshots/orca-native-live.png)
