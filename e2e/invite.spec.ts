import { expect, test } from '@playwright/test';

test('copies an invite link that prefills the join form', async ({ browser }) => {
  const hostContext = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  const guestContext = await browser.newContext();
  const host = await hostContext.newPage();
  const guest = await guestContext.newPage();

  try {
    await host.goto('/');
    await host.locator('#player').fill('Hosty');
    await host.getByRole('button', { name: /Create a room/ }).click();
    await expect(host.getByRole('heading', { name: 'Gather your squad' })).toBeVisible();
    const code = (await host.locator('.code-value').textContent())?.trim() ?? '';
    expect(code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{2}$/);

    await host.getByRole('button', { name: /COPY INVITE LINK/ }).click();
    await expect(host.getByText('Invite link copied. Send it to your friends.')).toBeVisible();

    const link = await host.evaluate(() => navigator.clipboard.readText());
    expect(new URL(link).origin).toBe(new URL(host.url()).origin);
    expect(new URL(link).searchParams.get('room')).toBe(code);

    await guest.goto(link);
    await expect(guest.locator('#code')).toHaveValue(code);
    await expect(guest.getByText(new RegExp(`Invite link for room ${code}`))).toBeVisible();

    await guest.locator('#player').fill('Invitee');
    await guest.getByRole('button', { name: 'Join squad' }).click();
    await expect(guest.getByRole('heading', { name: 'You joined the room' })).toBeVisible();
    expect(new URL(guest.url()).search).toBe('');

    await expect(host.getByText('2/4 players')).toBeVisible();
    await expect(host.locator('.seat-grid')).toContainText('Invitee');
  } finally {
    await hostContext.close();
    await guestContext.close();
  }
});

test('ignores malformed room codes in invite links', async ({ page }) => {
  await page.goto('/?room=NOPE');
  await expect(page.locator('#code')).toHaveCount(0);
  await page.getByRole('button', { name: /Joining a friend/ }).click();
  await expect(page.locator('#code')).toHaveValue('');
});
