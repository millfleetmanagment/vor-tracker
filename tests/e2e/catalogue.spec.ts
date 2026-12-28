import { expect, test } from '@playwright/test';
import { btn, saved } from './helpers';

test('the parts catalogue is filled in by model and used on a VOR', async ({ page }) => {
  await page.goto('/#/import');
  await page.getByLabel('Or paste rows').fill('Reg,Make and model\nZZ18 AAA,Test Coach 3\nZZ19 BBB,Test Bus');
  await btn(page, 'Add 2 vehicles').click();
  await expect(saved(page)).toContainText('2 added');

  await page.goto('/#/parts');
  await btn(page, /Parts catalogue/).click();
  await btn(page, 'Add a part').click();
  await page.getByLabel('Part number').fill('ex-100');
  await page.getByLabel('What it is').fill('Front pads');
  await page.getByLabel(/Test Coach 3/).check();
  await btn(page, 'Save and add another').click();
  await expect(saved(page)).toContainText('EX-100 saved');
  await expect(page.getByLabel(/Test Coach 3/)).toBeChecked();
  await page.getByLabel('Part number').fill('EX 100');
  await expect(page.getByText('Already in the catalogue: Front pads.')).toBeVisible();
  await page.getByLabel('Part number').fill('EX200');
  await page.getByLabel('What it is').fill('Mirror arm');
  await page.getByLabel(/Test Coach 3/).uncheck();
  await page.getByLabel(/Test Bus/).check();
  await btn(page, 'Save part').click();
  await expect(page.locator('.part')).toHaveCount(2);
  await page.getByLabel('Make and model').selectOption('Test Bus');
  await expect(page.locator('.part')).toHaveCount(1);

  // On a VOR, this vehicle's parts are offered first, and one tap fills everything in.
  await page.goto('/#/log?q=ZZ18');
  await page.locator('.card', { hasText: 'ZZ18 AAA' }).click();
  await btn(page, 'Brakes').click();
  await btn(page, 'Save VOR').click();
  await expect(saved(page)).toContainText('logged as VOR');
  await btn(page, 'Add a part').click();
  await expect(page.locator('.pickpart')).toHaveCount(1);
  await page.getByLabel('Part name').fill('mirror');
  await expect(page.locator('.pickpart')).toContainText('Not listed for this vehicle');
  await page.getByLabel('Part name').fill('');
  await page.locator('.pickpart').click();
  await expect(page.getByLabel('Part number')).toHaveValue('EX-100');
  await expect(page.getByText('Save to my catalogue')).toHaveCount(0);
  await btn(page, 'Save part').click();
  await expect(page.locator('.part')).toContainText('EX-100');

  // A new number can go in the catalogue at the same time, and Undo removes both.
  await btn(page, 'Add a part').click();
  await page.getByLabel('Part name').fill('Caliper');
  await page.getByLabel('Part number').fill('ex300');
  await page.getByLabel(/Save to my catalogue/).check();
  await btn(page, 'Save part').click();
  await expect(page.locator('.part')).toHaveCount(2);
  await page.locator('.plate-link').click();
  await expect(btn(page, 'Parts for this model (2)')).toBeVisible();
  await btn(page, 'Undo').click();
  await expect(btn(page, 'Parts for this model (1)')).toBeVisible();

  // Deleting from the catalogue leaves the VOR alone, and survives a reload.
  await btn(page, 'Parts for this model (1)').click();
  await page.locator('.part-main').click();
  await btn(page, 'Delete from catalogue').click();
  await btn(page, 'Delete part').click();
  await expect(page.getByText('No parts for this model yet')).toBeVisible();
  await page.reload();
  await page.goto('/#/parts');
  await expect(page.locator('.part')).toContainText('EX-100');
});
