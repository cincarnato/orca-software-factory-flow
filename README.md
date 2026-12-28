# Software Factory para Orca

Panel de observación de los bots de una Software Factory. Muestra tickets, intervenciones, devoluciones, workers y comunicaciones originales a partir de la actividad que Orca registra.

Para instalarlo, abrí **Settings → Plugins → Add plugin → From a Git URL…** y pegá `https://github.com/cincarnato/orca-software-factory-flow.git`. Después de habilitarlo, abrí **Software Factory** en la barra lateral derecha de un workspace. Los servidores Orca ya emparejados aparecen en el selector del panel. [Instalación y actualización](docs/installation.md)

El worker integrado consulta la CLI de Orca con operaciones de lectura y conserva el historial observado mediante `storage:own`. Los agentes y el Orchestrator siguen ejecutando sus workflows habituales.

## Desarrollo

Requiere Node.js 24 para compilar y ejecutar las pruebas.

```bash
npm ci
npm run package
npm run demo
```

La demo de desarrollo abre una interfaz con datos sintéticos marcados como prueba. El build de producción toma sus datos de Orca.

## Documentación y capturas

- [Arquitectura](docs/architecture.md) y [fuentes verificadas](docs/orca-integration-research.md)
- [Correlación de tickets e intervenciones](docs/correlation.md) y [límites](docs/limitations.md)
- [Manual de uso](docs/user-guide.md) y [preferencias](docs/configuration.md)
- [Pruebas](docs/testing.md) e [informe ejecutivo](docs/delivery.md)
- [Dashboard](docs/screenshots/dashboard.png) · [Flujo](docs/screenshots/workflow.png) · [Lector](docs/screenshots/lector.png) · [Panel claro](docs/screenshots/panel-claro.png)
