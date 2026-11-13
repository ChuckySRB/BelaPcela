import { expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

// Optional private fixture, supplied locally. Never put real family data in the repo.
export async function checkFamily(page, filename, screenshots) {
  const { archive } = JSON.parse(await readFile(filename, 'utf8'));
  await page.getByRole('button', { name: 'Подешавања', exact: true }).click();
  await page.getByRole('button', { name: 'Резервна копија и увоз', exact: true }).click();
  await page.getByLabel('ZIP или JSON за увоз').setInputFiles(filename);
  await expect(page.getByRole('heading', { name: `Преглед увоза: ${archive.name}` })).toBeVisible();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Потврди увоз', exact: true }).click();
  await expect(page.locator('.person-node')).toHaveCount(archive.people.length);
  await expect(page.getByText('Размештамо породичне приче…')).not.toBeVisible();
  const graph = page.getByTestId('graph-canvas');
  const initialFocus = archive.people[0];
  await expect(graph).toHaveAttribute('data-focus-person', initialFocus.id);
  const card = id => page.locator(`[data-id="person:${id}"] .person-node`);
  for (const gender of ['male', 'female', 'unknown']) {
    await expect(page.locator(`.person-node[data-gender="${gender}"]`)).toHaveCount(archive.people.filter(p => (p.gender || 'unknown') === gender).length);
  }
  await page.screenshot({ path: path.join(screenshots, 'private-family-overview.png') });
  // Magnify around the reference person using the canvas controls.
  const closeInspector = page.getByRole('button', { name: 'Затвори инспектор' });
  if (await closeInspector.isVisible()) await closeInspector.click();
  await page.getByRole('button', { name: 'Уклопи приказ' }).click();
  // Pan the reference into the center before zooming, away from mobile overlays.
  const canvasBox = await graph.boundingBox();
  const referenceBox = await card(initialFocus.id).boundingBox();
  const emptyPoint = await graph.locator('.react-flow__pane').evaluate(pane => {
    const rect = pane.getBoundingClientRect();
    for (const x of [0.12, 0.4, 0.7]) for (const y of [0.22, 0.4, 0.6]) {
      const point = { x: rect.x + rect.width * x, y: rect.y + rect.height * y };
      if (document.elementFromPoint(point.x, point.y) === pane) return point;
    }
  });
  expect(emptyPoint).toBeTruthy();
  await page.mouse.move(emptyPoint.x, emptyPoint.y);
  await page.mouse.down();
  await page.mouse.move(emptyPoint.x + canvasBox.x + canvasBox.width / 2 - referenceBox.x - referenceBox.width / 2, emptyPoint.y + canvasBox.y + canvasBox.height / 2 - referenceBox.y - referenceBox.height / 2, { steps: 8 });
  await page.mouse.up();
  for (let attempt = 0; attempt < 20; attempt++) {
    const zoom = Number((await graph.getAttribute('data-viewport')).split(',')[2]);
    if (zoom >= 0.65) break;
    await page.getByRole('button', { name: 'Увећај', exact: true }).click();
    await expect.poll(async () => Number((await graph.getAttribute('data-viewport')).split(',')[2])).toBeGreaterThan(zoom);
  }
  await expect(card(initialFocus.id)).toHaveAttribute('data-kinship', 'self');
  for (const theme of ['light', 'dark']) {
    const toggle = page.getByRole('button', { name: theme === 'light' ? 'Укључи светлу тему' : 'Укључи тамну тему' });
    if (await toggle.isVisible()) await toggle.click();
    await page.screenshot({ path: path.join(screenshots, `private-family-${theme}.png`) });
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(results.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => ({ target: n.target, summary: n.failureSummary })) }))).toEqual([]);
  }
  // Find a uniquely named person with exactly one partner, without assuming names or IDs.
  const anchor = archive.people.find(p => p.name && archive.people.filter(other => other.name === p.name).length === 1 && archive.partnerships.filter(r => r.personIds.includes(p.id)).length === 1);
  expect(anchor).toBeTruthy();
  const partnerId = archive.partnerships.find(r => r.personIds.includes(anchor.id)).personIds.find(id => id !== anchor.id);
  await page.keyboard.press('Control+k');
  await page.getByRole('textbox', { name: 'Претражи особе' }).fill(anchor.name);
  await page.getByRole('dialog').getByRole('button').filter({ hasText: anchor.name }).click();
  await expect(graph).toHaveAttribute('data-focus-person', initialFocus.id); // selection alone is not focus
  await page.getByRole('button', { name: 'Фокусирај изабрану особу' }).click();
  await expect(graph).toHaveAttribute('data-focus-person', anchor.id);
  await expect(card(anchor.id)).toHaveAttribute('data-kinship', 'self');
  await expect(card(partnerId)).toHaveAttribute('data-kinship', 'partner');
  await page.getByRole('button', { name: 'Цело стабло', exact: true }).click();
  await expect(page.locator('.person-node')).toHaveCount(archive.people.length);
  await page.getByRole('button', { name: 'Додај сродника', exact: true }).click();
  await page.getByRole('button', { name: /^Дете/ }).click();
  await expect(page.getByRole('combobox', { name: /Други родитељ/ })).toHaveValue(partnerId);
  await page.getByRole('textbox', { name: /Име и презиме/ }).fill('Провера уноса');
  await page.getByRole('combobox', { name: 'Пол', exact: true }).selectOption('female');
  await page.getByRole('button', { name: /Прегледај везу/ }).click();
  await page.getByRole('button', { name: 'Потврди и сачувај', exact: true }).click();
  await expect(page.locator('.person-node')).toHaveCount(archive.people.length + 1);
  const newCard = page.locator('.person-node').filter({ hasText: 'Провера уноса' });
  await expect(newCard).toHaveAttribute('data-gender', 'female');
  await expect(newCard.locator('.person-kinship-label')).toHaveText('Ћерка');
  await page.getByRole('button', { name: 'Обриши особу', exact: true }).click();
  const deletion = page.getByRole('dialog', { name: 'Обриши особу', exact: true });
  await expect(deletion.getByRole('button', { name: 'Потврди брисање особе' })).toBeDisabled();
  await expect(deletion).toContainText('2 породичних веза');
  await deletion.getByRole('checkbox').check();
  await deletion.getByRole('button', { name: 'Потврди брисање особе' }).click();
  await expect(page.locator('.person-node')).toHaveCount(archive.people.length);
  await page.keyboard.press('Control+z');
  await expect(page.locator('.person-node')).toHaveCount(archive.people.length + 1);
  await page.keyboard.press('Control+Shift+z');
  await expect(page.locator('.person-node')).toHaveCount(archive.people.length);
  await page.reload();
  await expect(page.locator('.person-node')).toHaveCount(archive.people.length);
  process.stdout.write(`Private fixture: ${archive.people.length} people, gender, reference focus, partner suggestion, child creation, person deletion/undo/redo, persistence, light/dark accessibility passed.\n`);
}
