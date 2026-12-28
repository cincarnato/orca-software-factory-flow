import { expect, test } from '@playwright/test';
import { demoData } from './fixtures/orca.ts';

test('tablero: filtros, varios agentes activos y capturas en escritorio', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Datos de prueba')).toBeVisible();
  await expect(page.getByText('Activo · sf-software-developer, sf-qa-engineer')).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/dashboard.png' });
  await page.getByRole('searchbox', { name: 'Buscar ticket o texto' }).fill('1778');
  await expect(page.locator('.ticket-card')).toHaveCount(1);
  await page.getByRole('button', { name: /Validar integración y despliegue/ }).click();
  await expect(page.getByRole('heading', { name: 'Flujo observado' })).toBeVisible();
  await expect(page.getByRole('article', { name: /sf-devops/ })).toHaveCount(3);
  await expect(page.getByText('Último resultado · Completado', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/workflow.png', fullPage: true });
});

test('salida completa con Markdown, búsqueda, y workers con terminal reutilizada', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Validar integración y despliegue/ }).click();
  const qa = page.getByRole('article', { name: /sf-qa-engineer/ });
  await qa.getByRole('button', { name: 'Salida', exact: true }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer.locator('table')).toHaveCount(1);
  await expect(drawer.locator('pre code')).toContainText('const outcome = true');
  await expect(drawer.getByText('RESULTADO AL FINAL DEL MENSAJE')).toBeVisible();
  expect(await page.evaluate(() => Reflect.has(window, '__injected'))).toBe(false);
  await drawer.getByRole('searchbox', { name: 'Buscar dentro del mensaje' }).fill('RESULTADO AL FINAL DEL MENSAJE');
  await expect(drawer.locator('mark')).toHaveCount(1);
  await drawer.getByRole('searchbox', { name: 'Buscar dentro del mensaje' }).fill('');
  await drawer.getByRole('button', { name: 'Expandir panel' }).click();
  await page.screenshot({ path: 'docs/screenshots/lector.png' });
  await drawer.getByRole('button', { name: 'Workers', exact: true }).click();
  await expect(drawer.locator('.worker-row')).toHaveCount(2);
  await drawer.getByRole('button', { name: /regresión/ }).click();
  await drawer.getByRole('button', { name: 'Metadatos' }).click();
  await expect(drawer.getByText('ctx_qa_two', { exact: true })).toBeVisible();
});

test('comunicaciones, navegación y tema claro en panel angosto', async ({ page }) => {
  await page.setViewportSize({ width: 392, height: 910 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Cambiar tema' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: 'Comunicaciones' }).click();
  await page.getByRole('searchbox', { name: 'Buscar en mensajes' }).fill('SUCCESS');
  await expect(page.locator('.message-open')).toHaveCount(1);
  await page.getByRole('button', { name: '#1778', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar detalle' }).click();
  await expect(page.locator('#ticket-title')).toContainText('1778');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(392);
  await page.screenshot({ path: 'docs/screenshots/panel-claro.png' });
});

test('los mensajes técnicos pueden consultarse y conservan su estado de lectura', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Comunicaciones' }).click();
  await expect(page.getByText('worker_done', { exact: false })).toHaveCount(1); // Selector de tipos.
  await page.getByRole('checkbox', { name: 'Mostrar mensajes técnicos' }).check();
  await page.getByRole('combobox', { name: 'Tipo de mensaje' }).selectOption('worker_done');
  await expect(page.locator('.message-open')).toHaveCount(3);
  await expect(page.locator('.message-open').first().getByText('Leído', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/comunicaciones.png' });
});

test('el panel conectado conserva caché y se recupera en el mismo entorno', async ({ page }) => {
  const payload = JSON.stringify(demoData());
  const env = demoData()[0].env;
  await page.addInitScript(({ payload, env }) => {
    const mock = { failed: false, calls: [] as string[] };
    Object.assign(window, { factoryMock: mock, orca: {
      on: () => ({ dispose() {} }),
      plugin: { async request(method: string) {
        mock.calls.push(method);
        if (method === 'factory.chunk') return payload;
        const stale = method === 'factory.sync' && mock.failed;
        return { environments: [{ env, stale, lastSync: Date.now(), partial: false, issues: stale ? ['timeout'] : [],
          messages: 10, bots: 6 }], preferences: { coordinator: 'sf-orchestrator', retentionDays: 30 },
          revision: 1, chunks: 1, discoveryIssue: null, storageIssue: null };
      } },
    } });
  }, { payload, env });
  await page.goto('/');
  await expect(page.getByRole('button', { name: /Validar integración y despliegue/ })).toBeVisible();
  await page.evaluate(() => { (window as Window & { factoryMock?: { failed: boolean } }).factoryMock!.failed = true; });
  // Development builds hide the refresh button in demo mode. The real bridge still drives periodic snapshots.
  await expect(page.getByText('Caché · Servidor de prueba')).toBeVisible({ timeout: 8000 });
  await expect(page.getByRole('button', { name: /Validar integración y despliegue/ })).toBeVisible();
  await page.evaluate(() => { (window as Window & { factoryMock?: { failed: boolean } }).factoryMock!.failed = false; });
  await expect(page.getByText('Caché · Servidor de prueba')).not.toBeVisible({ timeout: 8000 });
});
