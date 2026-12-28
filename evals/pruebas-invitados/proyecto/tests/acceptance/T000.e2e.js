import { expect, test } from 'playwright/test';

test.beforeEach(({ request }) => request.post('/reiniciar'));

test('T000-C1: la portada saluda', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Fiesta' })).toBeVisible();
  await expect(page.getByText('Bienvenida')).toBeVisible();
});
