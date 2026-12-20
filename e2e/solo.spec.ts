import { expect, test } from '@playwright/test';
import { rx, solveWeddingCase, startSoloCase } from './helpers';

test('solves a case solo with the right culprit and proof', async ({ page }) => {
  await startSoloCase(page, 'Detective Test');
  await solveWeddingCase(page);

  await expect(page.getByText('This run: 5 lies caught · 8/9 clues found · 16 energy left.')).toBeVisible();

  await page.getByRole('button', { name: 'PLAY ANOTHER CASE' }).click();
  await expect(page.getByRole('heading', { name: 'Select your case' })).toBeVisible();
  await expect(page.getByRole('button', { name: rx('The Groom Has No Shoes') })).toContainText('SOLVED ★★★');
});

test('replays a case after a weak accusation', async ({ page }) => {
  await startSoloCase(page, 'Weak Proof');

  await page.getByRole('button', { name: 'Accuse' }).click();
  await page.getByRole('button', { name: rx('Gupta Uncle') }).click();
  await page.getByRole('button', { name: rx('Petal trail') }).click();
  await page.getByRole('button', { name: 'LOCK ACCUSATION' }).click();

  await expect(page.getByRole('heading', { name: 'Right person, weak proof' })).toBeVisible();
  await page.getByRole('button', { name: 'Replay this case' }).click();
  await expect(page.getByRole('heading', { name: 'The Groom Has No Shoes' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'OPEN THE CASE' })).toBeVisible();
});
