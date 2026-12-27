import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function dashboard(page: Page) {
  await page.goto('/');
  await expect(page.getByText('Modo demo')).toBeVisible();
  await expect(page.getByRole('button', { name: /#1758/ })).toBeVisible();
}
async function ticket(page: Page, id: number) {
  await page.getByRole('button', { name: new RegExp(`#${id}(?: |$)`) }).click();
  await expect(page.locator('#ticket-title')).toBeVisible();
}

test('dashboard, filtros, agente activo y persistencia de la URL', async ({ page }) => {
  await dashboard(page);
  await page.screenshot({ path: 'docs/screenshots/dashboard.png' });
  await page.getByRole('searchbox').fill('1758');
  await expect(page.getByText('1 ejecución', { exact: true })).toBeVisible();
  await ticket(page, 1758);
  await expect(page.getByRole('region', { name: 'Orchestrator' })).toBeVisible();
  await expect(page.locator('[data-active="true"]')).toContainText('Code Reviewer');
  await expect(page.getByRole('article')).toHaveCount(8);
  await page.screenshot({ path: 'docs/screenshots/workflow.png' });
  await page.reload();
  await expect(page.locator('#ticket-title')).toContainText('Renombrar diseños');
  await expect(page.locator('[data-active="true"]')).toContainText('Code Reviewer');
});

test('conserva distintas entradas, salidas y retornos por corrección', async ({ page }) => {
  await dashboard(page);
  await ticket(page, 1768);
  await expect(page.getByRole('button', { name: /Code Reviewer → Software Developer/ })).toBeVisible();
  await page.getByRole('article', { name: 'Software Developer' }).getByRole('button', { name: 'Entrada' }).click();
  const drawer = page.getByRole('complementary', { name: 'Detalle del agente' });
  await expect(drawer.getByText('Agregar fallback', { exact: false })).toBeVisible();
  await drawer.getByRole('combobox', { name: 'Intervención' }).selectOption({ label: 'Intento 1 · COMPLETED' });
  await expect(drawer.getByText('Decisión', { exact: true })).toBeVisible();
  await drawer.getByRole('button', { name: 'Salida', exact: true }).click();
  await expect(drawer.locator('pre')).toContainText('"classic"');
  await drawer.getByRole('button', { name: 'Expandir contenido' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/intervention.png' });
  await drawer.getByRole('button', { name: 'Cerrar detalle' }).click();
  await expect(drawer).toBeHidden();
  await page.getByRole('button', { name: 'Ejecuciones' }).click();
  await ticket(page, 1771);
  await expect(page.getByRole('button', { name: /QA Engineer → Software Developer/ })).toBeVisible();
});

test('solicitud humana e indicadores móviles en tema claro', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await dashboard(page);
  await ticket(page, 1765);
  await page.getByRole('button', { name: 'Cambiar a tema claro' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('.human-banner')).toContainText('Functional Analyst');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({ path: 'docs/screenshots/mobile-light.png' });
  await page.getByRole('button', { name: 'Ver solicitud' }).click();
  const drawer = page.getByRole('complementary', { name: 'Detalle del agente' });
  await expect(drawer.getByRole('heading', { name: 'Solicitud de intervención' })).toBeVisible();
  await expect(drawer.getByText('Conservar el texto histórico', { exact: true })).toBeVisible();
  await expect(drawer.getByText('Respondé en la sesión original.')).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar detalle' }).click();
  await page.getByRole('button', { name: 'Ejecuciones' }).click();
  await ticket(page, 1776);
  await expect(page.getByRole('article', { name: 'Software Architect' })).toContainText('Omitido');
});

test('muestra desconexión y recupera el estado sin recargar', async ({ page, context }) => {
  await dashboard(page);
  await ticket(page, 1758);
  await context.setOffline(true);
  await expect(page.getByText('Conexión interrumpida', { exact: false })).toBeVisible({ timeout: 25_000 });
  await expect(page.locator('[data-active="true"]')).toContainText('Code Reviewer');
  await context.setOffline(false);
  await expect(page.getByText('Conectado', { exact: true })).toBeVisible();
  await expect(page.locator('[data-active="true"]')).toContainText('Code Reviewer');
});

test('actualiza una ejecución real al recibir un evento autenticado', async ({ page }) => {
  const { createServer } = await import('../src/runtime/server.ts');
  const { Store } = await import('../src/runtime/store.ts');
  const { attempt, create, definitions, event, forRun } = await import('./fixtures.ts');
  const readToken = 'prueba-lector-browser-factory';
  const writeToken = 'prueba-emisor-browser-factory';
  const { app } = createServer({
    store: new Store(':memory:', definitions()),
    projects: { example: { root: process.cwd(), readToken, writeToken } },
    webRoot: process.cwd() + '/dist/web',
  });
  const url = await app.listen({ port: 0, host: '127.0.0.1' });
  try {
    const push = async (payload: object) => {
      const response = await app.inject({ method: 'POST', url: '/api/events',
        headers: { authorization: `Bearer ${writeToken}` }, payload });
      expect(response.statusCode).toBe(201);
    };
    await page.goto(url);
    await page.getByRole('button', { name: 'Ingresar token' }).click();
    await page.getByLabel('Token de lectura').fill(readToken);
    await page.getByRole('button', { name: 'Conectar', exact: true }).click();
    await expect(page.getByText('Conectado', { exact: true })).toBeVisible();
    await expect(page.getByText('Modo demo')).toHaveCount(0);
    const run = create();
    const context = forRun(run);
    await push(run);
    await push(event('workflow.started', {}, 1, context));
    await ticket(page, 1758);
    await expect(page.getByRole('article', { name: 'Functional Analyst' })).toContainText('Pendiente');
    const active = { ...context, ...attempt('analysis') };
    await push(event('agent.started', { input: 'Entrada instrumentada por el productor' }, 2, active));
    await expect(page.locator('[data-active=true]')).toContainText('Functional Analyst');
    await page.getByRole('article', { name: 'Functional Analyst' }).getByRole('button', { name: 'Entrada' }).click();
    await expect(page.getByText('Entrada instrumentada por el productor')).toBeVisible();
    await push(event('agent.completed', { result: 'READY', output: 'Salida observada' }, 3, active));
    await page.getByRole('complementary').getByRole('button', { name: 'Salida', exact: true }).click();
    await expect(page.getByText('Salida observada')).toBeVisible();
  } finally {
    await page.goto('about:blank').catch(() => undefined);
    await app.close();
  }
});
