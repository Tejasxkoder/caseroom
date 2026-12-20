import { expect, type Page } from '@playwright/test';

export const WEDDING_TITLE = 'The Groom Has No Shoes';

/** Escape a literal string for use inside a RegExp-based accessible name match. */
export function rx(text: string): RegExp {
  return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
}

/** Lobby → briefing → interrogation for a solo game. */
export async function startSoloCase(page: Page, name = 'Test Detective', caseTitle = WEDDING_TITLE): Promise<void> {
  await page.goto('/');
  await page.locator('#player').fill(name);
  if (caseTitle !== WEDDING_TITLE) {
    await page.getByRole('button', { name: rx(caseTitle) }).click();
  }
  await page.getByRole('button', { name: 'PLAY SOLO' }).click();
  await expect(page.getByRole('heading', { name: caseTitle })).toBeVisible();
  await page.getByRole('button', { name: 'OPEN THE CASE' }).click();
  await expect(page.getByRole('button', { name: rx('Pinky Kapoor') })).toBeVisible();
}

export async function pickSuspect(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: rx(name) }).first().click();
}

export async function ask(page: Page, question: string): Promise<void> {
  await page.getByRole('button', { name: rx(question) }).click();
}

export async function showEvidence(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: /SHOW EVIDENCE/ }).click();
  await page.getByRole('button', { name: rx(title) }).click();
}

/** Play the wedding case to a three-star verdict (all five lies, right proof). */
export async function solveWeddingCase(page: Page): Promise<void> {
  await ask(page, 'Was Bunty guarding the shoes?');
  await pickSuspect(page, 'Bunty Singh');
  await showEvidence(page, 'Golgappa tally');
  await expect(page.getByText('LIE CAUGHT').first()).toBeVisible();

  await pickSuspect(page, 'Pinky Kapoor');
  await showEvidence(page, 'Joota gang chat');

  const twist = page.getByRole('dialog');
  await expect(twist).toBeVisible();
  await twist.getByRole('button', { name: 'KEEP DIGGING' }).click();
  await expect(twist).toBeHidden();

  await pickSuspect(page, 'DJ Sonu');
  await ask(page, 'What was playing from 9:15?');
  await showEvidence(page, 'DJ laptop log');
  await ask(page, 'Who else did you see in the parking?');

  await pickSuspect(page, 'Bunty Singh');
  await ask(page, 'Who else was near the mandap?');

  await pickSuspect(page, 'Gupta Uncle');
  await showEvidence(page, 'Dance floor photo');
  await showEvidence(page, 'Valet register');

  await page.getByRole('button', { name: 'Accuse' }).click();
  await page.getByRole('button', { name: rx('Gupta Uncle') }).click();
  await page.getByRole('button', { name: rx('Valet register') }).click();
  await page.getByRole('button', { name: 'LOCK ACCUSATION' }).click();

  await expect(page.getByRole('heading', { name: 'CASE CLOSED!' })).toBeVisible();
  await expect(page.getByRole('img', { name: '3 of 3 stars' })).toBeVisible();
}
