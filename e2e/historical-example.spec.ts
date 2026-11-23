import { expect, test } from '@playwright/test';

test('opens the dynasty as a separate collection with local pictures and cited events', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Подешавања', exact: true }).click();
  await page.getByRole('button', { name: 'Отвори историјски пример' }).click();
  await expect(page.getByTestId('graph-canvas')).toHaveAttribute('data-focus-person', 'nem');
  await page.reload();
  await expect(page.locator('[data-id="person:nem"] img')).toBeVisible();

  await page.getByRole('button', { name: 'Догађаји', exact: true }).click();
  await page.getByLabel('Претражи догађаје').fill('Обнова Хиландара');
  await page.getByRole('link').filter({ hasText: 'Обнова Хиландара' }).click();
  await expect(page.getByRole('heading', { name: 'Извори' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'sr.wikipedia.org' })).toHaveAttribute('href', /^https:\/\/sr\.wikipedia\.org\//);
  await expect(page.getByRole('link', { name: 'Хиландар', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Подешавања', exact: true }).click();
  await page.getByLabel('Сачуване збирке').selectOption('demo-petronic');
  await page.getByRole('button', { name: 'Отвори изабрану збирку' }).click();
  await expect(page.locator('.person-node')).toHaveCount(11);
});
