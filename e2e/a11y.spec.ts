import { expect, test } from '@playwright/test';
import { ask, pickSuspect, rx, showEvidence, startSoloCase } from './helpers';

test('skip link jumps to main content and the title follows the screen', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('CaseRoom — co-op detective game');
  await expect(page.locator('.sr-only[role="status"]')).toHaveText('Lobby. Selected case: The Groom Has No Shoes.');

  const skip = page.getByRole('link', { name: 'Skip to main content' });
  expect((await skip.boundingBox())!.y).toBeLessThan(0);
  await page.keyboard.press('Tab');
  await expect(skip).toBeFocused();
  await expect.poll(async () => (await skip.boundingBox())!.y).toBeGreaterThanOrEqual(0);
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();

  await page.locator('#player').fill('Skip Tester');
  await page.getByRole('button', { name: 'PLAY SOLO' }).click();
  await expect(page).toHaveTitle('Briefing: The Groom Has No Shoes — CaseRoom');
  await expect(page.locator('.sr-only[role="status"]')).toHaveText('Briefing: The Groom Has No Shoes.');
  await page.getByRole('button', { name: 'OPEN THE CASE' }).click();
  await expect(page).toHaveTitle('The Groom Has No Shoes — CaseRoom');
  await expect(page.locator('.sr-only[role="status"]')).toHaveText('Interrogation: The Groom Has No Shoes.');
});

test('supports keyboard tabs, slash search and Escape overlays', async ({ page }) => {
  await startSoloCase(page, 'Keyboard Kid');

  const goals = page.getByRole('tab', { name: 'Goals' });
  const clues = page.getByRole('tab', { name: /^Clues/ });
  const feed = page.getByRole('tab', { name: 'Feed' });

  await goals.focus();
  await page.keyboard.press('ArrowRight');
  await expect(clues).toBeFocused();
  await expect(clues).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#tabpanel-evidence')).toBeVisible();

  await page.keyboard.press('End');
  await expect(feed).toBeFocused();
  await expect(feed).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#tabpanel-notes')).toBeVisible();

  await page.keyboard.press('Home');
  await expect(goals).toBeFocused();
  await expect(goals).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#tabpanel-goals')).toBeVisible();

  await goals.blur();
  await page.keyboard.press('/');
  const search = page.getByRole('searchbox', { name: 'Search suspects or messages' });
  await expect(search).toBeFocused();
  await page.keyboard.type('gupta');
  await expect(page.getByRole('button', { name: rx('Gupta Uncle') })).toBeVisible();
  await expect(page.getByRole('button', { name: rx('Pinky Kapoor') })).toHaveCount(0);
  await search.fill('');

  await page.getByRole('button', { name: 'Help' }).click();
  await expect(page.getByRole('heading', { name: 'How to crack the case' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'How to crack the case' })).toHaveCount(0);

  await page.getByRole('button', { name: /SHOW EVIDENCE/ }).click();
  await expect(page.getByRole('heading', { name: /Pick a clue to put in front of/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: /Pick a clue to put in front of/ })).toHaveCount(0);
});

test('keeps keyboard focus inside the plot twist dialog', async ({ page }) => {
  await startSoloCase(page, 'Twist Tester');
  await ask(page, 'Was Bunty guarding the shoes?');
  await pickSuspect(page, 'Bunty Singh');
  await showEvidence(page, 'Golgappa tally');
  await pickSuspect(page, 'Pinky Kapoor');
  await page.getByRole('button', { name: /SHOW EVIDENCE/ }).click();
  await page.getByRole('button', { name: rx('Joota gang chat') }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const keepDigging = dialog.getByRole('button', { name: 'KEEP DIGGING' });
  await expect(keepDigging).toBeFocused();

  await page.keyboard.press('Tab');
  await expect(keepDigging).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(keepDigging).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test.describe('mobile layout', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('shows search and docks the game nav within reach', async ({ page }) => {
    await startSoloCase(page, 'Phone Sleuth');

    const search = page.getByRole('searchbox', { name: 'Search suspects or messages' });
    await expect(search).toBeVisible();
    await search.fill('gupta');
    await expect(page.getByRole('button', { name: rx('Gupta Uncle') })).toBeVisible();
    await expect(page.getByRole('button', { name: rx('Pinky Kapoor') })).toHaveCount(0);
    await search.fill('');

    const nav = page.locator('.side-nav');
    await expect(nav).toBeVisible();
    const box = await nav.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeGreaterThan(838);
    expect(Math.round(box!.x)).toBe(0);
    expect(Math.round(box!.width)).toBe(390);

    await page.locator('.notes').scrollIntoViewIfNeeded();
    const afterScroll = await nav.boundingBox();
    expect(afterScroll!.y + afterScroll!.height).toBeGreaterThan(838);

    await nav.getByRole('button', { name: 'Board' }).click();
    await expect(page.getByRole('heading', { name: 'Every clue, every contradiction' })).toBeVisible();
  });
});
