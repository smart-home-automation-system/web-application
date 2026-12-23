import { Page } from '@playwright/test';

import { expect, startIn, test, useScenario } from './support';

/**
 * The waste collections (HAS-627, epic HAS-622; database-service 0.31.0): the strip of the shell the evening before a
 * collection, its confirmation and the undo on the Waste page, and the tile of the overview. Fed by the mock API:
 * `mock-waste` says in how many days the next collection is, Aurelia and Borys are the recipients of the reminders.
 */

/** The page at this time of the house (UTC+1 in January), the next collection `next` days away. */
async function at(page: Page, houseTime: string, next: string): Promise<void> {
  await page.clock.setFixedTime(new Date(`${houseTime}+01:00`));
  await page.addInitScript((value) => localStorage.setItem('mock-waste', value), next);
}

// Sunday 10 January 2027, the day before the first collection
const SUNDAY = '2027-01-10T18:00:00';
const strip = (page: Page) => page.getByTestId('waste-notice');

/** The days are read: what is not on screen now is not on its way. */
async function daysAreRead(page: Page): Promise<void> {
  await expect(page.getByTestId('waste-day').first()).toBeVisible();
  await page.waitForLoadState('networkidle');
}

test.describe('the waste strip', () => {
  test('asks a recipient the evening before, is confirmed at once, and comes back with the undo', async ({
    page,
  }) => {
    await at(page, SUNDAY, '1');
    await page.goto('/waste');

    await expect(strip(page)).toContainText('Collection tomorrow:');
    await strip(page).getByRole('button', { name: 'Waste put out' }).click();

    await expect(strip(page)).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const tomorrow = page.getByTestId('waste-day').first();
    await expect(tomorrow.getByTestId('waste-put-out')).toContainText('Aurelia');

    await tomorrow.getByRole('button', { name: 'Undo' }).click();

    await expect(strip(page)).toBeVisible();
    await expect(tomorrow.getByTestId('waste-put-out')).toHaveCount(0);
  });

  test('can be closed for the visit, on every page', async ({ page }) => {
    await at(page, SUNDAY, '1');
    await page.goto('/overview');

    await strip(page).getByRole('button', { name: 'Close the waste reminder' }).click();

    await expect(strip(page)).toHaveCount(0);
  });

  test('stays once a confirmation failed, and says so', async ({ page }) => {
    await useScenario(page, 'writes-fail');
    await at(page, SUNDAY, '1');
    await page.goto('/waste');

    await strip(page).getByRole('button', { name: 'Waste put out' }).click();

    await expect(page.getByTestId('waste-notice-failure')).toBeVisible();
    await expect(strip(page)).toBeVisible();
  });

  for (const [when, houseTime, next] of [
    ['on the Saturday of the advance reminder', '2027-01-09T18:00:00', '2'],
    ['before noon of the day before', '2027-01-10T11:59:00', '1'],
    ['from 07:00 of the collection day', '2027-01-11T07:00:00', '0'],
    ['once somebody else confirmed', SUNDAY, 'confirmed'],
  ]) {
    test(`is not there ${when}`, async ({ page }) => {
      await at(page, houseTime, next);
      await page.goto('/waste');
      await daysAreRead(page);

      await expect(strip(page)).toHaveCount(0);
    });
  }

  test('says today in the morning of the collection', async ({ page }) => {
    await at(page, '2027-01-11T06:30:00', '0');
    await page.goto('/waste');

    await expect(strip(page)).toContainText('Collection today:');
  });

  test.describe('for a resident who is a recipient', () => {
    test.use({ profile: 'resident' });

    test('is on their room too', async ({ page }) => {
      await at(page, SUNDAY, '1');
      await page.goto('/room');

      await expect(strip(page)).toBeVisible();
    });
  });

  test.describe('for a member who is no recipient', () => {
    test.use({ profile: 'resident-no-room' });

    test('is not there, the page is', async ({ page }) => {
      await at(page, SUNDAY, '1');
      await page.goto('/waste');
      await daysAreRead(page);

      await expect(strip(page)).toHaveCount(0);
      await expect(page.getByTestId('waste-days-left').first()).toHaveText('tomorrow');
    });
  });
});

test.describe('the waste page', () => {
  test('lists the days to come and those past of the year, five at a time', async ({ page }) => {
    await at(page, '2027-07-06T18:00:00', '1');
    await page.goto('/waste');

    await expect(page.getByRole('heading', { level: 1, name: 'Waste' })).toBeVisible();
    await expect(page.getByTestId('waste-day')).toHaveCount(5);
    const past = page.getByTestId('waste-past-day');
    await expect(past).toHaveCount(5);
    await expect(past.filter({ hasText: 'not confirmed' })).not.toHaveCount(0);
    await expect(past.filter({ hasText: 'Borys' })).not.toHaveCount(0);
    await expect(page.getByTestId('waste-past').getByTestId('waste-undo')).toHaveCount(0);

    await page.getByTestId('waste-past-more').click();
    await expect(past).toHaveCount(10);
  });

  test('says that the schedule is empty, in Polish', async ({ page }) => {
    await startIn(page, 'pl');
    await at(page, SUNDAY, 'empty');
    await page.goto('/waste');

    await expect(page.getByRole('heading', { level: 1, name: 'Śmieci' })).toBeVisible();
    await expect(page.getByTestId('waste-empty')).toBeVisible();
    await expect(strip(page)).toHaveCount(0);
  });
});

test('the tile of the overview tells the next collection and leads to the page', async ({
  page,
}) => {
  await at(page, SUNDAY, '1');
  await page.goto('/overview');
  const tile = page.getByTestId('tile-waste');

  await expect(tile.getByTestId('waste-next')).toContainText('Monday 11 January');
  await expect(tile.getByTestId('waste-next')).toContainText('tomorrow');
  await expect(tile.getByTestId('waste-last')).toContainText('28 December');
  await expect(tile.getByRole('button')).toHaveCount(0);

  await tile.getByRole('link', { name: 'Waste' }).click();
  await expect(page).toHaveURL(/\/waste$/);
});
