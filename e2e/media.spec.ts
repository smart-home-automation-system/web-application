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

// HAS-539, owner on the preview: the television rule of the treadmill is a card of its own beside the LG and its chart,
// the chart drawn down to the bottom of its card, the columns of every room the same
test('puts the card of the treadmill beside the LG and its chart, all of one height', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/media');
  const bedroom = page.locator('app-media-room[data-room="bedroom"]');
  await expect(bedroom.getByTestId('treadmill-rule')).toBeVisible();
  for (const chart of await page.getByTestId('television-days').all()) {
    await expect(chart.locator('svg').first()).toBeVisible();
  }

  const boxes = await page.evaluate(() => {
    const box = (selector: string) => {
      const rect = document.querySelector(selector)!.getBoundingClientRect();
      return {
        left: Math.round(rect.left),
        top: Math.round(rect.top),
        bottom: Math.round(rect.bottom),
      };
    };
    return {
      lg: box('[data-testid="television"][data-television="1"]'),
      chart: box('[data-testid="television-days"][data-television="1"]'),
      total: box(
        '[data-testid="television-days"][data-television="1"] [data-testid="television-total"]',
      ),
      treadmill: box('[data-testid="treadmill-rule"]'),
      samsung: box('[data-testid="television"][data-television="2"]'),
      samsungChart: box('[data-testid="television-days"][data-television="2"]'),
    };
  });
  expect(boxes.treadmill.top).toBe(boxes.lg.top);
  expect(boxes.treadmill.bottom).toBe(boxes.lg.bottom);
  expect(boxes.treadmill.left).toBeGreaterThan(boxes.chart.left);
  // the chart down to the bottom of its card: no more than the padding of the card under its total
  expect(boxes.chart.bottom - boxes.total.bottom).toBeLessThan(40);
  // the rooms share their columns
  expect(boxes.samsung.left).toBe(boxes.lg.left);
  expect(boxes.samsungChart.left).toBe(boxes.chart.left);
});

test('tells why the television is on and switches the rule of the treadmill, read back', async ({
  page,
}) => {
  await page.goto('/media');
  const card = page.getByTestId('treadmill-rule');
  await expect(card).toHaveAttribute('data-phase', 'following');
  await expect(card.getByTestId('treadmill-lead')).toHaveText(
    'The television was switched on by the treadmill.',
  );
  await expect(card.getByTestId('treadmill-off-at')).toContainText(
    'unless the belt runs again - and the plug of the treadmill right after it',
  );
  const toggle = card.getByRole('switch', { name: 'Television with the treadmill' });
  await expect(toggle).toBeChecked();

  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(card).toHaveAttribute('data-phase', 'idle');
  await expect(card.getByTestId('treadmill-lead')).toHaveText(
    'Switched off - the treadmill does not control the television.',
  );
  await expect(card.getByTestId('treadmill-off-at')).toHaveCount(0);

  await toggle.click();
  await expect(toggle).toBeChecked();
});

// HAS-585 (media-service >= 0.11.0): the television is off and the plug of the treadmill goes off next
test('tells that the plug of the treadmill goes off after its television', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mock-treadmill', 'plug-off'));
  await page.goto('/media');
  const card = page.getByTestId('treadmill-rule');

  await expect(card).toHaveAttribute('data-phase', 'switchingPlugOff');
  await expect(card.getByTestId('treadmill-lead')).toHaveText(
    'The television is off - the plug of the treadmill goes off in a moment.',
  );
  await expect(card.getByTestId('treadmill-since')).toContainText('Treadmill switched on at');
  await expect(card.getByTestId('treadmill-off-at')).toHaveCount(0);
  await expect(card.getByRole('switch', { name: 'Television with the treadmill' })).toBeChecked();
});

// a media-service before 0.9.0 answers the treadmill without its rule: no switch, never off
test('offers no switch of the treadmill against a service without the rule', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mock-treadmill', 'old'));
  await page.goto('/media');
  const card = page.getByTestId('treadmill-rule');

  await expect(card.getByTestId('treadmill-lead')).toHaveText(
    'The rule of the treadmill is not known.',
  );
  await expect(card.getByTestId('treadmill-switch')).toHaveCount(0);
});

test('words the treadmill in Polish', async ({ page }) => {
  await startIn(page, 'pl');
  await page.addInitScript(() => localStorage.setItem('mock-treadmill', 'input-failed'));
  await page.goto('/media');
  const card = page.getByTestId('treadmill-rule');

  await expect(card.locator('mat-card-title')).toHaveText('Bieżnia');
  await expect(card.getByTestId('treadmill-lead')).toHaveText(
    'Telewizor włączyła bieżnia, ale nie przełączył się na jej wejście.',
  );
  await expect(card.getByRole('switch', { name: 'Telewizor sterowany bieżnią' })).toBeChecked();
});
