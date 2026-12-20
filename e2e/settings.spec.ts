import { expect, test } from '@playwright/test';
import { rx, solveWeddingCase, startSoloCase } from './helpers';

test('persists name, sound and theme across reloads', async ({ page }) => {
  await page.goto('/');
  await page.locator('#player').fill('Persistent P');

  await expect(page.getByRole('button', { name: 'Turn sound off' })).toBeVisible();
  await page.getByRole('switch', { name: 'Switch to dark theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('switch', { name: 'Switch to light theme' })).toHaveAttribute('aria-checked', 'true');

  await page.getByRole('button', { name: 'Turn sound off' }).click();
  await expect(page.getByRole('button', { name: 'Turn sound on' })).toBeVisible();

  await page.reload();
  await expect(page.locator('#player')).toHaveValue('Persistent P');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('button', { name: 'Turn sound on' })).toBeVisible();

  await page.getByRole('switch', { name: 'Switch to light theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: 'Turn sound on' }).click();
  await expect(page.getByRole('button', { name: 'Turn sound off' })).toBeVisible();
});

test('saves the best result and shows it on the lobby', async ({ page }) => {
  await startSoloCase(page, 'Record Keeper');
  await solveWeddingCase(page);

  const saved = await page.evaluate(
    () => JSON.parse(localStorage.getItem('caseroom.progress') ?? '{}') as Record<string, { stars: number; xp: number }>,
  );
  expect(saved.wedding?.stars).toBe(3);
  expect(saved.wedding?.xp ?? 0).toBeGreaterThan(0);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Select your case' })).toBeVisible();
  await expect(page.locator('#player')).toHaveValue('Record Keeper');
  await expect(page.getByRole('button', { name: rx('The Groom Has No Shoes') })).toContainText('SOLVED ★★★');
});
