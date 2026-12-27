# Pruebas

```bash
npm ci
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
bash scripts/test-orca.sh
npm audit --omit=dev
```

Las pruebas TypeScript validan el contrato, proyección, omisiones, correcciones, correlación, idempotencia, persistencia, separación por proyecto, archivos, perfiles Git, SSE y cola de la CLI. Playwright ejecuta el runtime demo en un puerto aislado y verifica la navegación, reintentos, temas, panel angosto, solicitudes humanas y desconexión.

El script de Orca ejecuta `plugin validate`, `plugin check` y el test oficial del worker con `orca/testing`. Usalo con la CLI de una distribución Desktop que incluya `orca-test-register.mjs`. La línea de comandos del servidor Linux activo validó el manifiesto y reportó que su runtime no tenía servicio de plugins. En una distribución separada de Orca Desktop 1.4.316, con un perfil temporal sobre Xvfb, se aprobó e instaló el paquete y se ejecutó `plugin shot`. El mismo Desktop ejecutó el kit oficial del worker. Un segundo smoke cargó el panel en modo live, autenticado a un servicio auxiliar que recibió eventos de la CLI para un ticket sintético.

Las capturas de [dashboard](screenshots/dashboard.png), [flujo](screenshots/workflow.png), [detalle](screenshots/intervention.png) y [modo claro angosto](screenshots/mobile-light.png) se generan al ejecutar Playwright.

La captura de [Orca Desktop con la demo](screenshots/orca-native.png) y la del [panel nativo con eventos emitidos por la CLI](screenshots/orca-native-live.png) se obtuvieron con `orca-ide plugin shot`.
