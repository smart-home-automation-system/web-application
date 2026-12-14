import { expect, test } from './support';

/**
 * The Sauna page (HAS-599), fed by the mock API: the sauna lit 80 minutes ago and ready after 50, the cabin probe of
 * sauna-service with its history, the sessions of the months before, and the two LED lights of the room of the sauna
 * from light-service. The page is the administrator's.
 */

test('tells the state of the sauna, its lights, the chart, the sessions and the statistics', async ({
  page,
}) => {
  await page.goto('/sauna');

  await expect(page.getByRole('heading', { level: 1, name: 'Sauna' })).toBeVisible();
  await expect(page.getByTestId('sauna-phase')).toHaveAttribute('data-phase', 'ready');
  await expect(page.getByTestId('sauna-end')).toBeVisible();

  // the LEDs: the colour of a light only while it is on
  const leds = page.getByTestId('sauna-led');
  await expect(leds).toHaveCount(2);
  await expect(leds.nth(0)).toHaveAttribute('data-state', 'on');
  await expect(leds.nth(1)).toHaveAttribute('data-state', 'off');

  await expect(page.getByTestId('sauna-chart-facts')).toContainText('°C');
  // owner, 2026-12-10: ten sessions, "Show more" at the bottom; the months of half a year
  await expect(page.getByTestId('sauna-session')).toHaveCount(10);
  await expect(page.getByTestId('sauna-sessions-more')).toBeVisible();
  await expect(page.getByTestId('sauna-statistics-month')).toHaveCount(6);
  await expect(page.getByTestId('sauna-statistics-older')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('turns both lights off at once, with no question, and reads them back', async ({ page }) => {
  await page.goto('/sauna');
  await expect(page.getByTestId('sauna-led').nth(0)).toHaveAttribute('data-state', 'on');

  await page.getByTestId('sauna-lights-off').click();

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('sauna-led').nth(0)).toHaveAttribute('data-state', 'off');
  await expect(page.getByTestId('sauna-led').nth(1)).toHaveAttribute('data-state', 'off');
});

test('ends the session by hand after a question, and lists how it ended', async ({ page }) => {
  await page.goto('/sauna');

  await page.getByTestId('sauna-end').click();
  await expect(page.getByTestId('sauna-end-question')).toBeVisible();
  await page.getByRole('dialog').getByTestId('confirm-yes').click();

  await expect(page.getByTestId('sauna-phase')).toHaveAttribute('data-phase', 'idle');
  await expect(page.getByTestId('sauna-end')).toHaveCount(0);
  await expect(page.getByTestId('sauna-session').first()).toContainText('from the dashboard');
});

test('switches the preheat off at once and on after a question, and its automation', async ({
  page,
}) => {
  await page.goto('/sauna');
  const preheat = page.getByTestId('sauna-preheat');
  // the mock session switched the heater on with the automation
  await expect(preheat.getByTestId('preheat-state')).toHaveAttribute('data-power', 'on');
  await expect(preheat.getByTestId('preheat-reason')).toHaveText('with the session');

  await preheat.getByTestId('power-off').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(preheat.getByTestId('preheat-state')).toHaveAttribute('data-power', 'off');

  await preheat.getByTestId('power-on').click();
  await expect(page.getByTestId('preheat-question')).toBeVisible();
  await page.getByRole('dialog').getByTestId('confirm-yes').click();
  await expect(preheat.getByTestId('preheat-state')).toHaveAttribute('data-power', 'on');
  await expect(preheat.getByTestId('preheat-reason')).toHaveText('by hand');

  const automation = preheat.getByRole('switch', { name: 'Preheat with the session' });
  await expect(automation).toBeChecked();
  await automation.click();
  await expect(automation).not.toBeChecked();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

// HAS-600: the camera of the sauna is the shared camera row of the gate page, with the place sauna
test('shows the sauna camera beside the chart, its picture live', async ({ page }, testInfo) => {
  await page.goto('/sauna');
  const camera = page.getByTestId('sauna-camera');
  await camera.scrollIntoViewIfNeeded();

  await expect(camera.getByTestId('camera-card')).toHaveCount(1);
  await expect(camera.locator('mat-card-title')).toHaveText('Sauna camera');
  await expect(camera.getByTestId('camera-choice')).toHaveCount(0);
  await expect(camera.getByTestId('camera-frame')).toBeVisible();
  const box = await camera.getByTestId('camera-picture').boundingBox();
  expect((box?.width ?? 0) / (box?.height ?? 1)).toBeCloseTo(16 / 9, 1);
  // a desktop plays it by itself, a phone on a tap
  if (testInfo.project.name === 'phone') {
    await camera.getByTestId('camera-tap').click();
  }
  await expect(camera.getByTestId('camera-live')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('tells calmly that the camera is off with the preheat plug, and reads nothing', async ({
  page,
}) => {
  // the automation only logs: the mock plug stays off
  await page.addInitScript(() => localStorage.setItem('mock-preheat', 'dry-run'));
  await page.goto('/sauna');
  const camera = page.getByTestId('sauna-camera');
  await camera.scrollIntoViewIfNeeded();

  await expect(camera.getByTestId('camera-off')).toHaveText(
    /The camera is off with the preheat of the vestibule/,
  );
  await expect(camera.getByTestId('camera-frame')).toHaveCount(0);
  await expect(camera.getByTestId('camera-tap')).toHaveCount(0);
  await expect(camera.getByTestId('camera-missing')).toHaveCount(0);

  // switched on by hand, the camera is read again
  await page.getByTestId('sauna-preheat').getByTestId('power-on').click();
  await page.getByRole('dialog').getByTestId('confirm-yes').click();
  await expect(camera.getByTestId('camera-off')).toHaveCount(0);
  // a picture out of view reads nothing (the preheat card is above it on a phone)
  await camera.scrollIntoViewIfNeeded();
  await expect(camera.getByTestId('camera-frame')).toBeVisible();
});

test.describe('a resident', () => {
  test.use({ profile: 'resident' });

  // the administrator's alone (owner, 2026-12-08): no entry, and the address leads to the member's room
  test('is offered no sauna and is sent to their room from its address', async ({ page }) => {
    await page.goto('/room');
    await expect(page.locator('.shell__side-nav .mat-mdc-list-item-title')).not.toContainText([
      'Sauna',
    ]);

    await page.goto('/sauna');
    await expect(page).toHaveURL(/\/room/);
  });
});
