import { expect, startIn, test } from './support';

/**
 * The televisions of the media page (HAS-536), fed by the mock API: the LG of the bedroom on since an hour on HDMI 2,
 * the Samsung of sanctum off for two hours, 40 days of sessions of each. The page is the administrator's.
 */

// owner, the preview of HAS-536: a row is a room, named in a strip on the left; the amplifier in the row of cinema
test('puts every television with its chart in the row of its room, the amplifier in cinema', async ({
  page,
}) => {
  await page.goto('/media');

  await expect(page.locator('app-media-room')).toHaveCount(3);
  await expect(page.locator('app-media-room .strip__name')).toHaveText([
    'bedroom',
    'sanctum',
    'cinema',
  ]);
  const bedroom = page.locator('app-media-room[data-room="bedroom"]');
  await expect(bedroom.getByTestId('television-title')).toHaveText('LG television');
  await expect(bedroom.getByTestId('television-days').locator('mat-card-title')).toHaveText(
    'LG television chart',
  );
  const sanctum = page.locator('app-media-room[data-room="sanctum"]');
  await expect(sanctum.getByTestId('television-title')).toHaveText('Samsung television');
  await expect(
    page.locator('app-media-room[data-room="cinema"]').getByTestId('amplifier'),
  ).toBeVisible();
});

test('tells the state of each television, its input, today and its sessions', async ({ page }) => {
  await page.goto('/media');
  const lg = page.locator('[data-testid="television"][data-television="1"]');
  const samsung = page.locator('[data-testid="television"][data-television="2"]');

  await expect(lg.getByTestId('television-state')).toHaveAttribute('data-state', 'on');
  await expect(lg.getByTestId('television-input')).toHaveText('HDMI 2');
  await expect(lg.getByTestId('session').first()).toContainText('still on');
  await expect(samsung.getByTestId('television-state')).toHaveAttribute('data-state', 'off');
  await expect(samsung.getByTestId('television-input')).toHaveText('-');
  await expect(samsung.getByTestId('television-checked')).toContainText('ago');

  // a week is more than a page of sessions: the newest five, five more with every press
  await expect(lg.getByTestId('session')).toHaveCount(5);
  await lg.getByTestId('sessions-more').click();
  await expect(lg.getByTestId('session')).toHaveCount(10);
});

// the sessions of both cards start at one height whatever a card says (owner, the preview of HAS-536)
test('keeps the sessions of the two televisions level', async ({ page }) => {
  await page.goto('/media');
  await expect(page.locator('.sessions__title')).toHaveCount(2);
  // the charts load their library later and grow their rows: measured once they are drawn, in one step
  for (const chart of await page.getByTestId('television-days').all()) {
    await expect(chart.locator('svg').first()).toBeVisible();
  }

  const offsets = await page.evaluate(() =>
    [1, 2].map((id) => {
      const card = document.querySelector(`[data-testid="television"][data-television="${id}"]`)!;
      const title = card.querySelector('.sessions__title')!;
      return Math.round(title.getBoundingClientRect().top - card.getBoundingClientRect().top);
    }),
  );
  expect(offsets[0]).toBe(offsets[1]);
});

test('asks for the sessions of another period', async ({ page }) => {
  await page.goto('/media');
  const lg = page.locator('[data-testid="television"][data-television="1"]');
  await expect(lg.getByTestId('session').first()).toBeVisible();

  const shown = lg.locator('.history__more .note');
  const week = Number(/of (\d+)/.exec(await shown.innerText())?.[1]);

  await lg.getByRole('radio', { name: '30 days' }).click();

  // the mock house watches about two sessions a day: a month holds about four times the week
  await expect
    .poll(async () => Number(/of (\d+)/.exec(await shown.innerText())?.[1]))
    .toBeGreaterThan(week * 3);
  await expect(lg.getByTestId('session')).toHaveCount(5);
});

// HAS-531: a state the service leaves out is not known - never off
test('reads a television the service says nothing of as not known', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mock-televisions', 'unknown'));
  await page.goto('/media');

  await expect(page.getByTestId('television-state')).toHaveCount(2);
  for (const state of await page.getByTestId('television-state').all()) {
    await expect(state).toHaveAttribute('data-state', 'unknown');
  }
  await expect(page.getByTestId('television-since')).toHaveCount(0);
});

// a media-service older than 0.10.0: the 404 told on one card, the amplifier still works
test('tells the 404 of an older service on one card and keeps the amplifier', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mock-televisions', 'old'));
  await page.goto('/media');

  const placeholder = page.getByTestId('televisions');
  await expect(placeholder).toContainText('Televisions');
  await expect(placeholder).toContainText('404');
  await expect(page.getByTestId('television')).toHaveCount(0);
  await expect(page.getByTestId('amplifier-unlock')).toBeEnabled();
});

test('names the televisions in Polish', async ({ page }) => {
  await startIn(page, 'pl');
  await page.goto('/media');

  await expect(page.getByTestId('television-title')).toHaveText([
    'Telewizor LG',
    'Telewizor Samsung',
  ]);
  await expect(page.getByTestId('television-days').locator('mat-card-title')).toHaveText([
    'Wykres telewizora LG',
    'Wykres telewizora Samsung',
  ]);
  await expect(page.getByTestId('amplifier').locator('mat-card-title')).toHaveText(
    'Wzmacniacz Harman Kardon',
  );
});
