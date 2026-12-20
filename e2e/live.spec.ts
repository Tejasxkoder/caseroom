import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { rx } from './helpers';

async function openLobby(browser: Browser, name: string): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/');
  await page.locator('#player').fill(name);
  return { context, page };
}

async function createRoom(page: Page): Promise<string> {
  await page.getByRole('button', { name: /Create a room/ }).click();
  await expect(page.getByRole('heading', { name: 'Gather your squad' })).toBeVisible();
  const code = (await page.locator('.code-value').textContent())?.trim() ?? '';
  expect(code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{2}$/);
  return code;
}

async function joinRoom(page: Page, code: string): Promise<void> {
  await page.getByRole('button', { name: /Joining a friend/ }).click();
  await page.locator('#code').fill(code);
  await page.getByRole('button', { name: 'Join squad' }).click();
  await expect(page.getByRole('heading', { name: 'You joined the room' })).toBeVisible();
}

test('two detectives can gather, start a case and chat', async ({ browser }) => {
  const host = await openLobby(browser, 'Hosty');
  const guest = await openLobby(browser, 'Guesty');

  try {
    const code = await createRoom(host.page);
    await joinRoom(guest.page, code);

    await expect(host.page.getByText('2/4 players')).toBeVisible();
    await expect(host.page.locator('.seat-grid')).toContainText('Guesty');

    await guest.page.getByRole('button', { name: 'I AM READY' }).click();
    await expect(guest.page.getByRole('button', { name: 'WAITING FOR HOST…' })).toBeDisabled();
    await expect(host.page.locator('.seat-grid')).toContainText('READY');

    // Starting resets every detective to their own private briefing.
    await host.page.getByRole('button', { name: 'START CASE' }).click();
    await expect(host.page.getByRole('heading', { name: 'The Groom Has No Shoes' })).toBeVisible();
    await expect(guest.page.getByRole('heading', { name: 'The Groom Has No Shoes' })).toBeVisible();

    for (const page of [host.page, guest.page]) {
      await page.getByRole('button', { name: 'OPEN THE CASE' }).click();
      await expect(page.getByRole('button', { name: rx('Pinky Kapoor') })).toBeVisible();
    }

    // Squad chat is shared through the Feed tab.
    await guest.page.getByRole('button', { name: 'Squad feed and chat' }).click();
    await guest.page.getByRole('textbox', { name: 'Message your squad' }).fill('Meet at the mandap');
    await guest.page.getByRole('button', { name: 'Send message to squad' }).click();
    await expect(guest.page.getByText('Meet at the mandap')).toBeVisible();

    await host.page.getByRole('button', { name: 'Squad feed and chat' }).click();
    await expect(host.page.getByText('Meet at the mandap')).toBeVisible();
  } finally {
    await host.context.close();
    await guest.context.close();
  }
});
