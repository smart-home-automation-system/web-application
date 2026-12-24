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

// HAS-628: a day added, changed and removed, and the recipients changed - on the mock API alone
test.describe('the waste administration', () => {
  /** Starts the mock house with this setting. */
  const mock = (page: Page, key: string, value: string) =>
    page.addInitScript(([name, text]) => localStorage.setItem(name, text), [key, value]);

  test('adds a day, changes its fractions and removes it', async ({ page }) => {
    await at(page, SUNDAY, '1');
    await page.goto('/waste');
    await daysAreRead(page);

    await page.getByTestId('waste-add').click();
    await page.getByTestId('waste-day-date').click();
    await page.getByRole('button', { name: '13 January 2027' }).click();
    await page.getByRole('checkbox', { name: 'bio' }).check();
    await page.getByTestId('waste-day-save').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const added = page.locator('[data-testid="waste-day"][data-date="2027-01-13"]');
    await expect(added).toContainText('bio');

    await added.getByRole('button', { name: 'Change 13 January' }).click();
    await page.getByRole('checkbox', { name: 'bio' }).uncheck();
    await page.getByRole('checkbox', { name: 'textiles' }).check();
    await page.getByTestId('waste-day-save').click();
    await expect(added).toContainText('textiles');
    await expect(added).not.toContainText('bio');

    await added.getByRole('button', { name: 'Remove 13 January' }).click();
    const question = page.getByRole('dialog');
    await expect(question).toContainText('Wednesday 13 January');
    await question.getByRole('button', { name: 'Remove' }).click();
    await expect(added).toHaveCount(0);
  });

  test('changes who gets the reminders', async ({ page }) => {
    await page.goto('/waste');
    const recipients = page.getByTestId('waste-recipient');
    await expect(recipients).toHaveText(['Aurelia', 'Borys']);

    await page.getByTestId('waste-recipients-change').click();
    await page.getByRole('checkbox', { name: 'Borys' }).uncheck();
    await page.getByRole('checkbox', { name: 'Celina' }).check();
    await page.getByTestId('waste-recipients-save').click();

    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(recipients).toHaveText(['Aurelia', 'Celina']);
  });

  test('keeps a refused change in its window, with the reason', async ({ page }) => {
    await mock(page, 'mock-waste-refuses', 'true');
    await page.goto('/waste');

    await page.getByTestId('waste-recipients-change').click();
    await page.getByRole('checkbox', { name: 'Celina' }).check();
    await page.getByTestId('waste-recipients-save').click();

    await expect(page.getByTestId('waste-recipients-failure')).toContainText('was refused');
    await expect(page.getByRole('checkbox', { name: 'Celina' })).toBeChecked();
  });

  test('says that nobody is reminded', async ({ page }) => {
    await mock(page, 'mock-waste-recipients', 'none');
    await page.goto('/waste');

    await expect(page.getByTestId('waste-recipients-none')).toBeVisible();
  });

  test.describe('for a resident', () => {
    test.use({ profile: 'resident' });

    test('is not there, the segregation sheet is', async ({ page }) => {
      await page.goto('/waste');
      await daysAreRead(page);
      for (const testId of ['waste-add', 'waste-change', 'waste-remove', 'waste-recipients']) {
        await expect(page.getByTestId(testId)).toHaveCount(0);
      }

      await page.getByTestId('waste-guide').click();
      await expect(page).toHaveURL(/\/waste\/segregation$/);
      await expect(page.getByTestId('segregation-card')).toHaveCount(8);
      await page.getByTestId('segregation-back').click();
      await expect(page).toHaveURL(/\/waste$/);
    });
  });
});

test('the segregation sheet says what goes in and what does not, in Polish', async ({ page }) => {
  await startIn(page, 'pl');
  await page.goto('/waste/segregation');

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Co gdzie wrzucać');
  const textiles = page.locator('[data-rule="textiles"]');
  await expect(textiles).toContainText('„Odzież/Tekstylia”');
  await expect(page.locator('[data-rule="bulky"]')).toContainText('PSZOK');
  await expect(page.locator('[data-rule="mixed"] .out')).toContainText('chemikalia');
  await expect(page.locator('[data-rule="bio"] .remember')).toContainText('kompostowanie');
  await expect(page.getByTestId('segregation-complaint')).toContainText('3 dni');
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
