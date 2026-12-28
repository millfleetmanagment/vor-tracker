import { expect, type Page } from '@playwright/test';

export const btn = (p: Page, name: string | RegExp) => p.getByRole('button', { name, exact: typeof name === 'string' });
export const saved = (p: Page) => p.getByRole('status');

export async function logNew(p: Page, reg: string, reason: string) {
  await btn(p, '+ VOR').click();
  await p.getByLabel('Vehicle').fill(reg);
  await btn(p, `Add ${reg.toUpperCase()} as a new vehicle`).click();
  await btn(p, reason).click();
  await btn(p, 'Save VOR').click();
  await expect(saved(p)).toContainText('logged as VOR');
}
export const count = (p: Page, label: string) => p.locator('.count', { hasText: label }).locator('b');

