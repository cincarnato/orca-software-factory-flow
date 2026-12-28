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
  const workersTab = drawer.getByRole('button', { name: 'Workers', exact: true });
  const optionsButton = drawer.getByRole('button', { name: 'Configurar pestañas' });
  const options = drawer.getByRole('group', { name: 'Pestañas visibles' });
  const workersOption = options.getByRole('checkbox', { name: 'Workers' });
  await expect(workersTab).toHaveCount(0);
  await optionsButton.click();
  await expect(workersOption).not.toBeChecked();
  await workersOption.check();
  await expect(drawer.getByRole('button', { name: 'Salida', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(optionsButton).toBeFocused();
  await workersTab.click();
  await expect(drawer.locator('.worker-row')).toHaveCount(2);
  await optionsButton.click();
  await workersOption.uncheck();
  await expect(drawer.getByRole('button', { name: 'Entrada', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await workersOption.check();
  await options.getByRole('checkbox', { name: 'Entrada' }).uncheck();
  await expect(drawer.getByRole('button', { name: 'Salida', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await optionsButton.click();
  await workersTab.click();
  await drawer.getByRole('button', { name: /regresión/ }).click();
  await drawer.getByRole('button', { name: 'Metadatos' }).click();
  await expect(drawer.getByText('ctx_qa_two', { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: /Validar integración y despliegue/ }).click();
  await expect(qa.getByRole('button', { name: 'Entrada', exact: true })).toHaveCount(0);
  await qa.getByRole('button', { name: /Workers · 2/ }).click();
  await expect(workersTab).toHaveAttribute('aria-pressed', 'true');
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

test('conserva la pestaña y el estado de lectura durante el polling', async ({ page }) => {
  const data = demoData();
  const original = JSON.stringify(data);
  const qaOutput = data[0].messages.find(message => message.sequence === 119)!;
  qaOutput.body += '\n\nEvidencia recibida en la primera actualización.';
  const firstUpdate = JSON.stringify(data);
  qaOutput.body += '\n\nEvidencia recibida en la segunda actualización.';
  const secondUpdate = JSON.stringify(data);
  await page.addInitScript(({ payloads, env }) => {
    Object.assign(window, { orca: {
      on: () => ({ dispose() {} }),
      plugin: { async request(method: string, value: { revision: number }) {
        if (method === 'factory.chunk') return payloads[value.revision - 1];
        const revision = Number(document.documentElement.dataset.fixtureRevision ?? 1);
        return {
          environments: [{ env, stale: false, lastSync: Date.now(), partial: false, issues: [], messages: 10, bots: 6 }],
          preferences: { coordinator: 'sf-orchestrator', retentionDays: 30 },
          revision, chunks: 1, discoveryIssue: null, storageIssue: null,
        };
      } },
    } });
  }, { payloads: [original, firstUpdate, secondUpdate], env: data[0].env });
  await page.clock.install();
  await page.goto('/');
  await page.getByRole('button', { name: /Validar integración y despliegue/ }).click();
  await page.getByRole('article', { name: /sf-qa-engineer/ }).getByRole('button', { name: 'Entrada', exact: true }).click();
  const drawer = page.getByRole('dialog');
  const outputTab = drawer.getByRole('button', { name: 'Salida', exact: true });
  const search = drawer.getByRole('searchbox', { name: 'Buscar dentro del mensaje' });
  await outputTab.click();
  await drawer.getByRole('button', { name: 'Texto original' }).click();
  await search.fill('RESULTADO AL FINAL DEL MENSAJE');
  const body = drawer.locator('.reader-body');
  const scrollTop = await body.evaluate(element => {
    element.scrollTop = 450;
    return element.scrollTop;
  });
  expect(scrollTop).toBeGreaterThan(0);

  await page.evaluate(() => { document.documentElement.dataset.fixtureRevision = '2'; });
  await page.clock.runFor(5000);
  await expect(drawer.getByText('Evidencia recibida en la primera actualización.', { exact: false })).toBeAttached();
  await expect(outputTab).toHaveAttribute('aria-pressed', 'true');
  await expect(search).toHaveValue('RESULTADO AL FINAL DEL MENSAJE');
  await expect(drawer.getByRole('button', { name: 'Markdown', exact: true })).toBeVisible();
  expect(await body.evaluate(element => element.scrollTop)).toBe(scrollTop);

  const conversation = drawer.getByRole('button', { name: 'Conversación', exact: true });
  await conversation.click();
  const selector = drawer.getByRole('combobox', { name: 'Mensaje original' });
  await selector.selectOption(qaOutput.id);
  await page.evaluate(() => { document.documentElement.dataset.fixtureRevision = '3'; });
  await page.clock.runFor(5000);
  await expect(drawer.getByText('Evidencia recibida en la segunda actualización.')).toBeAttached();
  await expect(conversation).toHaveAttribute('aria-pressed', 'true');
  await expect(selector).toHaveValue(qaOutput.id);
});
