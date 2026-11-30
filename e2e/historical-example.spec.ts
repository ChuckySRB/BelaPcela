import { expect, test } from '@playwright/test';

test('opens the dynasty as a separate collection with local pictures and cited events', async ({ page }) => {
  await page.goto('/');
  const picker = page.getByRole('combobox', { name: 'Изабрана збирка' });
  const dynasty = 'Немањићи · породица и задужбине';
  await page.route('**/examples/nemanjici.zip', route => route.abort(), { times: 1 });
  await picker.selectOption({ label: dynasty });
  await expect(page.getByRole('alert')).toContainText('Проверите везу');
  await expect(picker).toHaveValue('demo-petronic');
  await picker.selectOption({ label: dynasty });
  await expect(page.getByTestId('graph-canvas')).toHaveAttribute('data-focus-person', 'nem');
  await page.reload();
  await expect(page.locator('[data-id="person:nem"] img')).toBeVisible();
  const savedId = await picker.inputValue();

  await page.getByRole('button', { name: 'Догађаји', exact: true }).click();
  await page.getByLabel('Претражи догађаје').fill('Обнова Хиландара');
  await page.getByRole('link').filter({ hasText: 'Обнова Хиландара' }).click();
  await expect(page.getByRole('heading', { name: 'Извори' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'sr.wikipedia.org' })).toHaveAttribute('href', /^https:\/\/sr\.wikipedia\.org\//);
  await expect(page.getByRole('link', { name: 'Хиландар', exact: true })).toBeVisible();

  await picker.selectOption('demo-petronic');
  await expect(page.locator('.person-node')).toHaveCount(11);
  await page.route('**/examples/nemanjici.zip', route => route.abort());
  await expect(picker.getByRole('option', { name: dynasty })).toHaveCount(1);
  await picker.selectOption({ label: dynasty });
  await expect(picker).toHaveValue(savedId);
  await expect(page.locator('[data-id="person:nem"] img')).toBeVisible();
});
