# Pruebas y evidencia

```bash
npm ci
npm run typecheck
npm test
npm run package
npx playwright install chromium
npm run test:e2e
bash scripts/test-orca.sh
```

Las pruebas de Node verifican normalización del inbox, payload objeto o string, tickets libres, separación de tickets en un Run, entradas faltantes, corridas múltiples, simultaneidad, bloqueos y resultado final, señales ambiguas, dispatches que reutilizan terminal, persistencia, cuota, pérdida de solapamiento, reintentos y recuperación de conexión.

Playwright usa el modo explícito de desarrollo. Los escenarios cubren tablero y filtros, Markdown extenso y HTML inerte, búsqueda, workers, tema claro en 392 px, comunicaciones y reconexión mediante un bridge de prueba. El test del SDK monta el worker distribuido y verifica la caché inicial y las preferencias propias.

Se instaló el archivo empaquetado en Orca Desktop 1.4.316 en Linux, en un perfil aislado. Se abrió el panel y se capturó la presentación vacía del perfil de prueba, con la primera sincronización confirmada y cero errores del panel. [Captura nativa](screenshots/orca-native.png)

Se ejecutó por separado el adaptador de producción con la CLI de Orca del servidor Linux. Recuperó 11 bots, 93 mensajes y 38 workers. En #1778 se reconstruyeron las participaciones del recorte 113 a 130, tres intentos de DevOps en ese tramo, los dos bloqueos, dos workers asociados de QA y uno de documentación. El resultado final observado es exitoso y el cierre del ticket queda desconocido. [Fuentes y versiones](orca-integration-research.md)

La prueba de un Mac con un servidor previamente emparejado queda pendiente. La selección remota y la pérdida de conexión se cubrieron con fixtures y un bridge de prueba.

## Capturas de desarrollo

[Tablero](screenshots/dashboard.png) · [Flujo](screenshots/workflow.png) · [Lector](screenshots/lector.png) · [Comunicaciones](screenshots/comunicaciones.png) · [Panel angosto claro](screenshots/panel-claro.png)
