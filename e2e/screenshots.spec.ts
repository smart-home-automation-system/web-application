import { Page } from '@playwright/test';

import {
  Language,
  expect,
  onAnIPhone,
  screenshotPath,
  startIn,
  test,
  useScenario,
} from './support';

/**
 * Not assertions but evidence: one picture per layout, colour scheme and language, written to
 * `screenshots/` and attached to the pull request.
 */
const TEXTS = {
  en: {
    enabled: 'Enabled',
    notFound: 'Page not found',
    myRoom: 'My room',
    noProfile: 'This link does not open a profile',
    install: 'Add to the Home Screen',
    warmEnough: 'Warm enough',
    switchOff: 'Switch off',
    disabled: 'Disabled',
    noRoomHeated: 'No room is being heated',
    furnace: 'Furnace',
    more: 'More',
    offline: 'No connection to the house',
  },
  pl: {
    enabled: 'Włączone',
    notFound: 'Nie znaleziono strony',
    myRoom: 'Mój pokój',
    noProfile: 'Ten link nie otwiera żadnego profilu',
    install: 'Dodaj do ekranu początkowego',
    warmEnough: 'Wystarczająco ciepła',
    switchOff: 'Wyłącz',
    disabled: 'Wyłączone',
    noRoomHeated: 'Żaden pokój nie jest ogrzewany',
    furnace: 'Piec',
    more: 'Więcej',
    offline: 'Brak połączenia z domem',
  },
} as const;

for (const language of ['en', 'pl'] as const) {
  for (const scheme of ['light', 'dark'] as const) {
    test.describe(`screenshots, ${language}, ${scheme}`, () => {
      test.use({ colorScheme: scheme });
      test.beforeEach(async ({ page }) => startIn(page, language));

      test('overview', async ({ page }, testInfo) => {
        await page.goto('/');
        await expect(
          page.getByTestId('heating-state').getByText(TEXTS[language].enabled),
        ).toBeVisible();
        await page.screenshot({ path: shot(testInfo.project.name, scheme, language, 'overview') });
      });

      test('overview, backend unreachable', async ({ page }, testInfo) => {
        await useScenario(page, 'offline');
        await page.goto('/');
        // every call has told its failure before the picture is taken (HAS-282: eleven of them)
        await expect(page.getByRole('alert')).toHaveCount(28, { timeout: 15_000 });
        await expect(page.getByTestId('offline-notice')).toContainText(TEXTS[language].offline);
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'overview-offline'),
        });
      });

      // the banner with the time of the last answer: the house answered, then the connection went
      test('overview, connection lost', async ({ page }, testInfo) => {
        await page.goto('/');
        await expect(
          page.getByTestId('heating-state').getByText(TEXTS[language].enabled),
        ).toBeVisible();
        await page.evaluate(() => localStorage.setItem('mock-scenario', 'offline'));
        await page.reload();
        await expect(page.getByTestId('offline-notice')).toContainText(/\d{2}:\d{2}/);
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'overview-connection-lost'),
        });
      });

      // the switch of the heating: the question it asks, the house after the answer, and a
      // change the house did not carry out
      test('heating, the switch', async ({ page }, testInfo) => {
        await page.goto('/heating');
        const card = page.getByTestId('heating-switch');
        await card.getByRole('button', { name: TEXTS[language].switchOff }).click();
        await expect(page.getByRole('dialog').getByTestId('heating-switch-question')).toBeVisible();
        await page.waitForFunction(
          () =>
            document
              .getAnimations()
              .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
              .length === 0,
        );
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'heating-question'),
        });

        await page.getByRole('dialog').getByTestId('confirm-yes').click();
        await expect(page.getByTestId('heating-state')).toContainText(TEXTS[language].disabled);
        await expect(page.getByTestId('activity')).toContainText(TEXTS[language].noRoomHeated);
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'heating-switched-off'),
        });
      });

      test('heating, a switch that failed', async ({ page }, testInfo) => {
        await useScenario(page, 'writes-fail');
        await page.goto('/heating');
        const card = page.getByTestId('heating-switch');
        await card.getByRole('button', { name: TEXTS[language].switchOff }).click();
        await page.getByRole('dialog').getByTestId('confirm-yes').click();
        await expect(card.getByRole('alert')).toBeVisible();
        await expect(card.locator('mat-progress-bar')).toHaveCount(0);
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'heating-switch-failed'),
        });
      });

      // the schedule of a room in its window, on a Thursday afternoon of the house
      test('heating, a room with its week', async ({ page }, testInfo) => {
        await page.clock.setFixedTime(new Date('2026-10-08T12:30:00Z'));
        await page.goto('/heating');
        const room = page.getByTestId('rooms').locator('[data-room="living room"]');
        await room.getByTestId('room-schedule').click();
        const window = page.getByRole('dialog');
        // the history of the room is drawn before the picture is taken
        await expect(window.locator('.chart__plot svg')).toBeVisible();
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'heating-room-week'),
        });
      });

      // HAS-357: the periods of a heater with the form of one open, a rule broken
      test('heating, a period being changed', async ({ page }, testInfo) => {
        await page.clock.setFixedTime(new Date('2026-10-08T12:30:00Z'));
        await page.goto('/heating');
        await page
          .getByTestId('rooms')
          .locator('[data-room="office"]')
          .getByTestId('room-schedule')
          .click();
        const window = page.getByRole('dialog');
        await window.getByTestId('period-edit').first().click();
        await window.getByTestId('period-temperature').fill('20,3');
        await window.getByTestId('period-save').click();
        await expect(window.getByTestId('period-problems')).toBeVisible();
        await window.getByTestId('period-form').scrollIntoViewIfNeeded();
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'heating-period-editor'),
        });
      });

      // HAS-353: the state of every room at a glance on a Thursday afternoon of the house, then
      // with the heating of the house switched off - every room with a heater neutral
      test('heating, the states of the rooms', async ({ page }, testInfo) => {
        await page.clock.setFixedTime(new Date('2026-10-08T12:30:00Z'));
        await page.goto('/heating');
        const rooms = page.getByTestId('rooms');
        // the tile and the card of the one room
        await expect(rooms.locator('[data-heating-state="waiting"]')).toHaveCount(2);
        await photoIsShown(page);
        // a phone scrolls inside the shell: the rooms are brought into its view, not the page
        await rooms.locator('[data-room="tobi"]').scrollIntoViewIfNeeded();
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'heating-room-states'),
          fullPage: testInfo.project.name === 'desktop',
        });

        const card = page.getByTestId('heating-switch');
        await card.getByRole('button', { name: TEXTS[language].switchOff }).click();
        await page.getByRole('dialog').getByTestId('confirm-yes').click();
        await expect(page.getByTestId('heating-off')).toBeVisible();
        await photoIsShown(page);
        // a phone scrolls inside the shell: the rooms are brought into its view, not the page
        await rooms.locator('[data-room="tobi"]').scrollIntoViewIfNeeded();
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'heating-room-states-off'),
          fullPage: testInfo.project.name === 'desktop',
        });
      });

      // the water softener (HAS-402): its card, its history and the alerts of its cloud
      test('water softener', async ({ page }, testInfo) => {
        await page.goto('/water');
        await expect(
          page.getByTestId('softener-salt-history').locator('.chart__plot svg'),
        ).toBeVisible();
        await expect(page.getByTestId('softener-days').locator('.chart__plot svg')).toBeVisible();
        await page.getByTestId('softener').scrollIntoViewIfNeeded();
        await photoIsShown(page);
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'water-softener'),
          fullPage: true,
        });
      });

      // the history of the hot water over a week: the hour the sensor of the mock house was
      // silent is a break in both lines
      test('hot water, the history of 7 days', async ({ page }, testInfo) => {
        await page.clock.setFixedTime(new Date('2026-10-08T12:30:00Z'));
        await page.goto('/water');
        const card = page.getByTestId('water-history');
        await card.getByRole('radio').nth(1).click();
        await expect(card.locator('.chart__plot svg')).toBeVisible();
        await card.scrollIntoViewIfNeeded();
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'hot-water-history-week'),
        });
      });

      // the pressure of the water valve (HAS-620): its average, the band of its lowest - highest and the no-mains line
      test('water pressure, the history of 24 hours', async ({ page }, testInfo) => {
        await page.clock.setFixedTime(new Date('2026-10-08T12:30:00Z'));
        await page.goto('/water');
        const card = page.getByTestId('pressure-history');
        await expect(card.locator('.chart__plot svg')).toBeVisible();
        await card.scrollIntoViewIfNeeded();
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'water-pressure-history'),
        });
      });

      // the dashboards, each in its usual state, just after a start of its service (nothing
      // measured or noted yet) and while the service fails
      for (const [scenario, suffix] of [
        ['default', ''],
        ['no-readings', '-no-readings'],
        ['server-error', '-failing'],
      ] as const) {
        test(`heating${suffix}`, async ({ page }, testInfo) => {
          await useScenario(page, scenario);
          await page.goto('/heating');
          await expect(page.getByRole('main').locator('mat-progress-bar')).toHaveCount(0);
          if (scenario === 'default') {
            await expect(page.getByTestId('room-card').first()).toBeVisible();
          }
          await photoIsShown(page);
          await page.screenshot({
            path: shot(testInfo.project.name, scheme, language, `heating${suffix}`),
            fullPage: true,
          });
        });

        test(`water${suffix}`, async ({ page }, testInfo) => {
          await useScenario(page, scenario);
          await page.goto('/water');
          await expect(page.getByTestId('demand').locator('mat-progress-bar')).toHaveCount(0);
          await expect(page.getByTestId('temperatures').locator('mat-progress-bar')).toHaveCount(0);
          await expect(page.getByTestId('water-history').locator('mat-progress-bar')).toHaveCount(
            0,
          );
          await expect(page.getByTestId('valve').locator('mat-progress-bar')).toHaveCount(0);
          await expect(page.getByTestId('consumption').locator('mat-progress-bar')).toHaveCount(0);
          await expect(page.getByTestId('softener').locator('mat-progress-bar')).toHaveCount(0);
          if (scenario === 'default') {
            await expect(page.getByText(TEXTS[language].warmEnough)).toBeVisible();
            // the softener (HAS-402): its two charts drawn before the picture is taken
            await expect(
              page.getByTestId('softener-salt-history').locator('.chart__plot svg'),
            ).toBeVisible();
            await expect(
              page.getByTestId('softener-days').locator('.chart__plot svg'),
            ).toBeVisible();
            // the history and the consumption are drawn before the picture is taken
            await expect(
              page.getByTestId('water-history').locator('.chart__plot svg'),
            ).toBeVisible();
            await expect(page.getByTestId('consumption').locator('.chart__plot svg')).toBeVisible();
          }
          await photoIsShown(page);
          await page.screenshot({
            path: shot(testInfo.project.name, scheme, language, `water${suffix}`),
            fullPage: true,
          });
        });

        test(`weather${suffix}`, async ({ page }, testInfo) => {
          await useScenario(page, scenario);
          await page.goto('/weather');
          await expect(page.getByRole('main').locator('mat-progress-bar')).toHaveCount(0);
          if (scenario === 'default') {
            // the nine charts are drawn before the picture is taken
            await expect(page.locator('.chart__plot svg')).toHaveCount(9);
          }
          await photoIsShown(page);
          await page.screenshot({
            path: shot(testInfo.project.name, scheme, language, `weather${suffix}`),
            fullPage: true,
          });
        });

        test(`boiler room${suffix}`, async ({ page }, testInfo) => {
          await useScenario(page, scenario);
          await page.goto('/boiler');
          await expect(page.locator('.installation mat-progress-bar')).toHaveCount(0);
          if (scenario !== 'server-error') {
            await expect(
              page.getByRole('heading', { name: TEXTS[language].furnace, exact: true }),
            ).toBeVisible();
          }
          await photoIsShown(page);
          await page.screenshot({
            path: shot(testInfo.project.name, scheme, language, `boiler-room${suffix}`),
          });
        });
      }

      // presence: the usual week, a period that begins before the history does, the calendar,
      // nothing stored yet, and the service failing. The mock household lives by the clock.
      test.describe('presence', () => {
        test.beforeEach(async ({ page }) => {
          await page.clock.setFixedTime(new Date('2026-10-08T13:30:00Z'));
        });

        for (const [scenario, suffix] of [
          ['default', ''],
          ['no-readings', '-no-readings'],
          ['server-error', '-failing'],
        ] as const) {
          test(`presence${suffix}`, async ({ page }, testInfo) => {
            await useScenario(page, scenario);
            await page.goto('/presence');
            await expect(page.getByRole('main').locator('mat-progress-bar')).toHaveCount(0);
            if (scenario === 'default') {
              await expect(page.getByTestId('house').locator('.day')).toHaveCount(7);
            }
            await photoIsShown(page);
            await page.screenshot({
              path: shot(testInfo.project.name, scheme, language, `presence${suffix}`),
              fullPage: true,
            });
          });
        }

        test('presence, thirty days and the calendar', async ({ page }, testInfo) => {
          await page.goto('/presence');
          await page.getByTestId('period').getByRole('radio').nth(2).click();
          await expect(page.getByTestId('house').locator('.day')).toHaveCount(13);
          await page.screenshot({
            path: shot(testInfo.project.name, scheme, language, 'presence-30-days'),
            fullPage: true,
          });

          await page.getByTestId('period').locator('mat-date-range-input').click();
          await expect(page.getByRole('dialog')).toBeVisible();
          await expect(page.locator('.mat-datepicker-content')).toHaveCSS('opacity', '1');
          await page.screenshot({
            path: shot(testInfo.project.name, scheme, language, 'presence-calendar'),
          });
        });
      });

      // only a phone has the bar, and only the bar has "More"
      test('navigation, what did not fit in the bottom bar', async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'phone', 'the bottom bar is the navigation of a phone');
        await page.goto('/water');
        await page.getByRole('button', { name: TEXTS[language].more }).click();
        await expect(page.locator('.mat-mdc-menu-panel')).toHaveCSS('opacity', '1');
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'navigation-more'),
        });
      });

      test('about', async ({ page }, testInfo) => {
        await page.goto('/about');
        await expect(page.getByTestId('app-version')).toBeVisible();
        await page.screenshot({ path: shot(testInfo.project.name, scheme, language, 'about') });
      });

      test('settings', async ({ page }, testInfo) => {
        await page.goto('/settings');
        await expect(page.getByTestId('palette')).toBeVisible();
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'settings'),
          fullPage: true,
        });
      });

      test('not found', async ({ page }, testInfo) => {
        await page.goto('/no/such/page');
        await expect(page.getByRole('heading', { name: TEXTS[language].notFound })).toBeVisible();
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'not-found'),
        });
      });

      test.describe('without a profile', () => {
        test.use({ profile: 'none' });

        test('profile picker', async ({ page }, testInfo) => {
          await page.goto('/');
          await expect(page.getByRole('link', { name: /Aurelia/ })).toBeVisible();
          await page.screenshot({
            path: shot(testInfo.project.name, scheme, language, 'profiles'),
          });
        });

        // what a browser on an iPhone shows
        test('personal link, how to add it to the home screen', async ({ page }, testInfo) => {
          await onAnIPhone(page, 'in a tab');
          await page.goto('/u/Borys');
          await expect(page.getByRole('heading', { name: TEXTS[language].install })).toBeVisible();
          await page.screenshot({
            path: shot(testInfo.project.name, scheme, language, 'install'),
          });
        });

        test('personal link that opens nobody', async ({ page }, testInfo) => {
          await page.goto('/u/nobody');
          await expect(
            page.getByRole('heading', { name: TEXTS[language].noProfile }),
          ).toBeVisible();
          await page.screenshot({
            path: shot(testInfo.project.name, scheme, language, 'personal-link-unknown'),
          });
        });
      });

      test.describe('as a resident', () => {
        test.use({ profile: 'resident-two-rooms' });

        // a Thursday afternoon of the house: the schedule of "today" depends on the day
        test('my room', async ({ page }, testInfo) => {
          await page.clock.setFixedTime(new Date('2026-10-08T12:30:00Z'));
          await page.goto('/');
          await expect(page.getByRole('heading', { name: TEXTS[language].myRoom })).toBeVisible();
          await expect(page.getByTestId('room-temperature')).toBeVisible();
          await expect(page.getByTestId('room-blinds')).toBeVisible();
          await expect(page.getByRole('main').locator('mat-progress-bar')).toHaveCount(0);
          await page.screenshot({ path: shot(testInfo.project.name, scheme, language, 'my-room') });
          // the blinds of the room (HAS-254), below the heating on a phone: the card by itself
          await page.getByTestId('room-blinds').screenshot({
            path: shot(testInfo.project.name, scheme, language, 'my-room-blinds'),
          });

          await page.getByTestId('room-switcher').getByRole('radio').last().click();
          await expect(page.getByTestId('room-heating')).toContainText('wardrobe');
          await expect(page.getByTestId('room-temperature')).toBeVisible();
          await page.screenshot({
            path: shot(testInfo.project.name, scheme, language, 'my-room-second'),
          });
        });
      });

      // HAS-438: the pages of a resident besides their room - Celina also has the heating of the house
      test.describe('as a resident, their own pages', () => {
        test.use({ profile: 'resident-two-rooms' });

        for (const [path, name, ready] of [
          ['/appliances', 'resident-appliances', 'appliances'],
          ['/requests', 'resident-requests', 'my-requests'],
          ['/waste', 'resident-waste', 'waste-upcoming'],
          ['/settings', 'resident-settings', 'device-notifications'],
          ['/house-heating', 'resident-house-heating', 'heating-switch'],
          ['/media', 'resident-media', 'amplifier'],
        ]) {
          test(name, async ({ page }, testInfo) => {
            await page.clock.setFixedTime(new Date('2026-10-08T12:30:00Z'));
            await page.goto(path);
            await expect(page.getByTestId(ready)).toBeVisible();
            await expect(page.getByRole('main').locator('mat-progress-bar')).toHaveCount(0);
            await page.screenshot({ path: shot(testInfo.project.name, scheme, language, name) });
          });
        }
      });

      test.describe('as a resident without a room', () => {
        test.use({ profile: 'resident-no-room' });

        test('my room, none assigned', async ({ page }, testInfo) => {
          await page.goto('/');
          await expect(page.getByTestId('no-rooms')).toBeVisible();
          await expect(page.getByRole('main').locator('mat-progress-bar')).toHaveCount(0);
          await page.screenshot({
            path: shot(testInfo.project.name, scheme, language, 'my-room-none'),
          });
        });
      });

      test.describe('as the administrator', () => {
        test('my room, two heaters', async ({ page }, testInfo) => {
          await page.clock.setFixedTime(new Date('2026-10-08T12:30:00Z'));
          await page.goto('/room');
          await page.getByTestId('room-switcher').getByRole('radio').last().click();
          await expect(page.getByTestId('room-heating').locator('.week__day')).toHaveCount(2);
          await page.screenshot({
            path: shot(testInfo.project.name, scheme, language, 'my-room-heaters'),
          });
        });

        // HAS-369: the sensors card of the office - occupied, motion going on, each sensor heard
        test('my room, the sensors', async ({ page }, testInfo) => {
          await page.clock.setFixedTime(new Date('2026-10-08T12:30:00Z'));
          await page.goto('/room');
          const sensors = page.getByTestId('room-sensors');
          await expect(sensors.getByTestId('motion-now')).toBeVisible();
          await sensors.screenshot({
            path: shot(testInfo.project.name, scheme, language, 'my-room-sensors'),
          });
        });

        // HAS-394: the air conditioner of the office - cooling at 23 °C, the compressor running
        test('my room, the air conditioner', async ({ page }, testInfo) => {
          await page.clock.setFixedTime(new Date('2026-10-08T12:30:00Z'));
          await page.goto('/room');
          const aircon = page.getByTestId('room-aircon');
          await expect(aircon.getByTestId('aircon-compressor')).toBeVisible();
          await aircon.screenshot({
            path: shot(testInfo.project.name, scheme, language, 'my-room-aircon'),
          });
        });
      });

      // the administration of the household: the registry as it is, a member being changed
      // with a question open in another card, and a refusal of the form
      test('household', async ({ page }, testInfo) => {
        await page.goto('/household');
        await expect(page.getByTestId('member')).toHaveCount(5);
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'household'),
        });

        await page.locator('[data-member="Celina"] .block__action').last().click();
        await expect(page.locator('[data-member="Celina"]').getByRole('img')).toBeVisible();
        await page.locator('[data-member="Borys"] .member__actions button').first().click();
        await page.locator('[data-member="Borys"] input').first().fill('Bo');
        await page.locator('[data-member="Borys"] input').last().fill('500 100 102');
        await page.locator('[data-member="Borys"] button[type="submit"]').click();
        await page.locator('[data-member="Damian"] .member__actions button').last().click();
        await expect(page.locator('[data-member="Damian"]').getByRole('group')).toBeVisible();
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'household-editing'),
        });
        // the form is taller than the window: the card by itself
        await page.locator('[data-member="Borys"]').screenshot({
          path: shot(testInfo.project.name, scheme, language, 'household-form'),
        });
      });

      // the room view (HAS-232): a card per room with the rows of the owner, and the window of a
      // room with its lights and blinds
      test('rooms', async ({ page }, testInfo) => {
        await page.goto('/rooms');
        await expect(page.locator('[data-room-tile]').first()).toBeVisible();
        await page.screenshot({ path: shot(testInfo.project.name, scheme, language, 'rooms') });

        await page.locator('[data-room-tile="office"] .room__actions button').click();
        await expect(page.getByTestId('blind-pause').first()).toBeVisible();
        await page.waitForFunction(
          () =>
            document
              .getAnimations()
              .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
              .length === 0,
        );
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'rooms-office'),
        });
      });

      // the blinds (HAS-252): the holidays and the whole house, a card of one size per room, and
      // the window of the schedules of a room
      test('blinds', async ({ page }, testInfo) => {
        await page.clock.setFixedTime(new Date('2026-10-20T10:00:00+02:00'));
        await page.goto('/blinds');
        await expect(page.getByTestId('blind-room').first()).toBeVisible();
        await expect(page.getByTestId('holiday')).toHaveCount(1);
        await page.screenshot({ path: shot(testInfo.project.name, scheme, language, 'blinds') });

        await page.locator('[data-room="office"] [data-testid="room-schedules"]').click();
        await expect(page.getByTestId('schedule').first()).toBeVisible();
        await page.waitForFunction(
          () =>
            document
              .getAnimations()
              .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
              .length === 0,
        );
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'blinds-schedules'),
        });
      });

      // the editor of a schedule (HAS-253): a stored one with its line of today, the whole form
      test('blinds schedule editor', async ({ page }, testInfo) => {
        await page.clock.setFixedTime(new Date('2026-10-20T10:00:00+02:00'));
        await page.goto('/blinds/schedules/2');
        await expect(page.getByTestId('today-decision')).toBeVisible();
        await expect(page.getByTestId('condition-row')).toHaveCount(2);
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'blinds-schedule-editor'),
          fullPage: true,
        });
      });

      // the lights (HAS-266): the whole house and the empty house, a card of one size per room with
      // its occupancy and rule, and the window of a room with the brightness and the colour
      test('lights', async ({ page }, testInfo) => {
        await page.goto('/lights');
        await expect(page.getByTestId('light-room').first()).toBeVisible();
        await expect(page.getByTestId('empty-house-night')).toBeVisible();
        await page.screenshot({ path: shot(testInfo.project.name, scheme, language, 'lights') });

        await page.locator('[data-room="living room"] [data-testid="room-details"]').click();
        await expect(page.getByTestId('window-light').first()).toBeVisible();
        await page.waitForFunction(
          () =>
            document
              .getAnimations()
              .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
              .length === 0,
        );
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'lights-room'),
        });
      });

      // the appliances (HAS-283): the whole house, the card of each appliance and the draw of its plug
      test('appliances', async ({ page }, testInfo) => {
        await page.goto('/appliances');
        await expect(page.getByTestId('appliance-61')).toBeVisible();
        await expect(page.getByTestId('power-61').locator('.chart__plot')).toBeVisible();
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'appliances'),
        });
      });

      // the energy of the house (HAS-341): the flow, the devices, the alarms, the charts and the settlement
      test('energy', async ({ page }, testInfo) => {
        await page.goto('/energy');
        await expect(
          page.getByRole('main').locator('mat-progress-bar[mode="indeterminate"]'),
        ).toHaveCount(0);
        // the charts of the history - the power, the battery, the voltage, the current and the frequency (HAS-507) - the
        // bars of the days and the 48 hours of the forecast are drawn before the picture
        await expect(page.locator('.chart__plot svg')).toHaveCount(7);
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'energy'),
          fullPage: true,
        });
      });

      // the house on a generator of Tauron (HAS-504): the grid frequency off its band on the sources and the meter
      test('energy generator', async ({ page }, testInfo) => {
        await page.addInitScript(() => localStorage.setItem('mock-generator', 'on'));
        await page.goto('/energy');
        await expect(
          page.getByTestId('card-alerts-now').getByTestId('alert-frequency'),
        ).toBeVisible();
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'energy-generator'),
        });
      });

      // the meter of Tauron (HAS-417): the days beside the 3EM, and the hours of the night the clocks went back
      test('energy operator', async ({ page }, testInfo) => {
        await page.clock.setFixedTime(new Date('2026-10-28T10:00:00+01:00'));
        await page.goto('/energy');
        const operator = page.getByTestId('energy-operator');
        await expect(operator.getByTestId('operator-total')).toBeVisible();
        await operator.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'energy-operator'),
        });
        await operator.locator('[data-day="2026-10-25"]').getByTestId('operator-hours').click();
        const window = page.getByRole('dialog');
        await expect(window.locator('.chart__plot svg')).toBeVisible();
        await page.waitForFunction(
          () =>
            document
              .getAnimations()
              .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
              .length === 0,
        );
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'energy-operator-day'),
        });
      });

      // the production forecast (HAS-373): the sentence, the closed days, seven days and 48 hours
      test('energy forecast', async ({ page }, testInfo) => {
        await page.goto('/energy');
        const card = page.getByTestId('card-forecast');
        await expect(card.getByTestId('forecast-outlook')).toBeVisible();
        await expect(card.locator('.chart__plot svg')).toBeVisible();
        await card.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'energy-forecast'),
        });
      });

      // the charge of the battery (HAS-342): a charge going on, the automation and the planned outages
      test('energy charge', async ({ page }, testInfo) => {
        await page.goto('/energy');
        await page.getByTestId('charge-start').click();
        // the question before a charge, a window over the darkened page (owner, 2026-11-11)
        const question = page.getByRole('dialog');
        await expect(question.getByTestId('charge-question')).toBeVisible();
        await page.waitForFunction(
          () =>
            document
              .getAnimations()
              .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
              .length === 0,
        );
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'energy-charge-question'),
        });
        await question.getByTestId('confirm-yes').click();
        await expect(page.getByTestId('charge-state')).toBeVisible();
        await page.locator('app-energy-control').screenshot({
          path: shot(testInfo.project.name, scheme, language, 'energy-charge'),
        });
      });

      // the gates (HAS-454): the driveway gate, the garage gates - Right open with its warning -, the timeline
      test('gate', async ({ page }, testInfo) => {
        await page.goto('/gate');
        await expect(page.getByTestId('gate-alert')).toHaveCount(1);
        // HAS-555: the driveway gate closed by its sensor
        await expect(page.getByTestId('gate-driveway-state')).toBeVisible();
        await expect(page.locator('.event').first()).toBeVisible();
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'gate'),
          fullPage: true,
        });
      });

      // the media page of the administrator (HAS-536): a row per room - the LG on, the Samsung off, the amplifier
      test('media', async ({ page }, testInfo) => {
        await page.goto('/media');
        await expect(page.getByTestId('session').first()).toBeVisible();
        await expect(page.getByTestId('television-total')).toHaveCount(2);
        await expect(page.getByTestId('amplifier')).toBeVisible();
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'media'),
          fullPage: true,
        });
      });

      // the gate tile of the overview (HAS-454)
      test('overview, the gate tile', async ({ page }, testInfo) => {
        await page.goto('/overview');
        const tile = page.getByTestId('tile-gate');
        await expect(tile.getByTestId('gate-garage')).toHaveCount(2);
        await expect(tile.getByTestId('gate-driveway')).toBeVisible();
        await tile.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'overview-gate'),
        });
      });

      // the fire detectors (HAS-469): every detector by floor, the base, the switches, the alarms and the reactions
      test('safety', async ({ page }, testInfo) => {
        await page.goto('/safety');
        await expect(page.getByTestId('safety-detector')).toHaveCount(7);
        await expect(page.getByTestId('safety-alarm').first()).toBeVisible();
        await expect(page.getByTestId('safety-run').first()).toBeVisible();
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'safety'),
          fullPage: true,
        });
      });

      // a fire alarm (HAS-469): the red banner over a page, the tile of the overview in alarm
      test('safety, a fire alarm', async ({ page }, testInfo) => {
        await page.addInitScript(() => localStorage.setItem('mock-fire', 'on'));
        await page.goto('/overview');
        await expect(page.getByTestId('fire-notice')).toBeVisible();
        await expect(page.getByTestId('tile-safety').getByTestId('tile-signal')).toBeVisible();
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'safety-fire'),
        });
        await page.getByTestId('tile-safety').screenshot({
          path: shot(testInfo.project.name, scheme, language, 'overview-safety'),
        });
      });

      // the question before a mute, a window over the darkened page
      test('safety, the question of a mute', async ({ page }, testInfo) => {
        // a mute is offered only while the detector sounds (HAS-464)
        await page.addInitScript(() => localStorage.setItem('mock-fire', 'on'));
        await page.goto('/safety');
        await page.locator('[data-detector="71"]').getByTestId('detector-mute').click();
        await expect(page.getByRole('dialog').getByTestId('safety-question')).toBeVisible();
        await page.waitForFunction(
          () =>
            document
              .getAnimations()
              .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
              .length === 0,
        );
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'safety-question'),
        });
      });

      // the air conditioners (HAS-395): every unit with its filter and rule, the plugs and their draw
      test('aircon', async ({ page }, testInfo) => {
        await page.goto('/aircon');
        await expect(
          page.getByRole('main').locator('mat-progress-bar[mode="indeterminate"]'),
        ).toHaveCount(0);
        await expect(page.locator('.chart__plot svg')).toHaveCount(2);
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'aircon'),
          fullPage: true,
        });
      });

      // the editor of the rule of a unit open (HAS-395)
      test('aircon rule', async ({ page }, testInfo) => {
        await page.goto('/aircon');
        const sanctum = page.locator('[data-unit="144"]');
        await sanctum.getByTestId('rule-edit').click();
        await expect(sanctum.getByTestId('rule-form')).toBeVisible();
        await sanctum.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'aircon-rule'),
        });
      });

      // the page an NFC tag opens (HAS-346): the claim recorded, and the question of a browser that
      // knows nobody (its own context, no remembered profile)
      test('tag page', async ({ page, browser }, testInfo) => {
        await page.goto('/t?picc_data=62000000000000000000000000000062&cmac=1111111111111111');
        await expect(page.getByTestId('tag-done')).toBeVisible();
        await page.screenshot({ path: shot(testInfo.project.name, scheme, language, 'tag-done') });

        const stranger = await browser.newPage({
          colorScheme: scheme,
          viewport: page.viewportSize(),
        });
        await startIn(stranger, language);
        await stranger.goto('/t?picc_data=62000000000000000000000000000062&cmac=1111111111111111');
        await expect(stranger.getByTestId('tag-choose').getByRole('button').first()).toBeVisible();
        await stranger.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'tag-choose'),
        });
        await stranger.close();
      });

      // the editor of the rule of a room (HAS-267): what the rule can rely on, auto-off, motion-on
      // with its periods and their colour, the hold, the switch of the resident and the runs
      test('lights rule editor', async ({ page }, testInfo) => {
        await page.goto('/lights/rooms/hall%20up/rules');
        await expect(page.getByTestId('period-row')).toHaveCount(2);
        await expect(page.getByTestId('run').first()).toBeVisible();
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'lights-rule-editor'),
          fullPage: true,
        });

        // a room on Eaton PIRs only: told at the top, before anything is entered
        await page.goto('/lights/rooms/hall%20down/rules');
        await expect(page.getByTestId('room-blocked')).toBeVisible();
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'lights-rule-eaton'),
        });
      });

      // the administration of the devices (HAS-290): a card per room, floor by floor; the window
      // of a room with a device being changed and a question open; the window opened with "Add"
      test('devices', async ({ page }, testInfo) => {
        const card = (room: string) => page.locator(`[data-room-card="${room}"]`);
        await page.goto('/devices');
        await expect(page.locator('[data-room-card]').first()).toBeVisible();
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'devices'),
        });

        await card('office').locator('.room__actions button').first().click();
        const dialog = page.getByRole('dialog');
        await expect(dialog.getByTestId('device')).toHaveCount(8);
        // the window fades in: a picture of it once nothing moves any more
        await page.waitForFunction(
          () =>
            document
              .getAnimations()
              .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
              .length === 0,
        );
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'devices-room'),
        });

        // the form of blinds with the sensors of their window
        await page.locator('[data-device="1"] .device__actions button').first().click();
        await expect(
          page.locator('[data-device="1"] [data-testid="opening-sensors"]'),
        ).toBeVisible();
        await page.locator('[data-device="1"] [data-testid="opening-sensors"]').hover();
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'devices-window-sensors'),
        });
        await page
          .locator('[data-device="1"] app-smart-device-form button[type="button"]')
          .last()
          .click();

        // a question open in the window
        await page.locator('[data-device="4"] .device__actions button').last().click();
        await expect(page.locator('[data-device="4"]').getByRole('group')).toBeVisible();
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'devices-editing'),
        });
        // the window stays open over a question: it is answered first
        await page
          .locator('[data-device="4"]')
          .getByRole('group')
          .getByRole('button')
          .first()
          .click();
        await expect(page.locator('[data-device="4"]').getByRole('group')).toHaveCount(0);
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);

        // "Add" of a card: the window with the form open; the list of a select over it
        await card('loft').locator('.room__actions button').last().click();
        await expect(dialog.locator('app-smart-device-form')).toBeVisible();
        await page.waitForFunction(
          () =>
            document
              .getAnimations()
              .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
              .length === 0,
        );
        await dialog.locator('app-smart-device-form input').first().fill('Lo');
        await dialog.locator('app-smart-device-form [data-testid="kind"]').click();
        await expect(page.locator('.mat-mdc-select-panel')).toHaveCSS('opacity', '1');
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'devices-select'),
        });
        await page
          .getByRole('option', { name: language === 'pl' ? 'Rolety' : 'Blinds', exact: true })
          .click();
        await dialog.locator('button[type="submit"]').click();
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'devices-new'),
        });
      });

      test('language menu', async ({ page }, testInfo) => {
        await page.goto('/');
        await expect(
          page.getByTestId('heating-state').getByText(TEXTS[language].enabled),
        ).toBeVisible();
        await page.locator('.language-menu__trigger').click();
        await expect(page.getByRole('menuitemradio', { name: 'Polski' })).toBeVisible();
        // the menu fades in: wait until it is fully opaque
        await expect(page.locator('.mat-mdc-menu-panel')).toHaveCSS('opacity', '1');
        await page.screenshot({
          path: shot(testInfo.project.name, scheme, language, 'language-menu'),
        });
      });
    });
  }
}

/** The photo behind the view fades in once its file has arrived: wait until it is fully there. */
async function photoIsShown(page: Page): Promise<void> {
  await expect(page.locator('.view-background__photo--shown')).toHaveCSS('opacity', '1');
}

function shot(project: string, scheme: string, language: Language, name: string): string {
  return screenshotPath(project, `${scheme}-${language}-${name}`);
}
