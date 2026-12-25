import { expect, test, useScenario } from './support';

/**
 * The heating, the hot water and the boiler room, fed by the mock API: what the pages show in
 * the usual case, just after a start of the services, and while a service fails. The switch of
 * the heating is pressed here and nowhere else - the mock house is the only one a test may
 * switch.
 */
test.describe('heating', () => {
  test('shows the switch, whether rooms are heated and the sensors, the silent ones first', async ({
    page,
  }) => {
    await page.goto('/heating');

    await expect(page.getByRole('heading', { level: 1, name: 'Heating' })).toBeVisible();
    await expect(page.getByTestId('heating-state')).toContainText('Enabled');
    await expect(page.getByTestId('heating-switch')).toContainText(
      'Switched on: 28 Sept 2026, 06:45',
    );
    await expect(page.getByTestId('activity')).toContainText('Rooms are being heated');

    const card = page.getByTestId('sensors');
    await expect(card.getByTestId('sensor-summary')).toContainText('Silent: 2 of 8');
    // a red light by the title while a sensor is silent; the list is in a window
    await expect(card.getByTestId('sensors-signal')).toHaveAttribute(
      'aria-label',
      'Silent sensors: 2 of 8.',
    );
    await expect(card.getByRole('table')).toHaveCount(0);
    await card.getByRole('button', { name: 'Details' }).click();
    const sensors = page.getByRole('dialog');
    await expect(sensors.getByRole('rowheader')).toHaveText([
      'bathroom down',
      'garden',
      'office',
      'living room',
      'bedroom',
      'wardrobe',
      'bathroom up',
      'loft',
    ]);
    // the mock dates the readings from the call, on the clock of the house - the ages must come
    // out the same in whatever zone this browser runs
    await expect(sensors.getByRole('row', { name: /bathroom down/ })).toContainText('3 days ago');
    await expect(sensors.getByRole('row', { name: /bathroom down/ })).toContainText('Silent');
    await expect(sensors.getByRole('row', { name: /garden/ })).toContainText('Muted');
    await expect(sensors.getByRole('row', { name: /office/ })).toContainText('2 min ago');
    await expect(sensors.getByRole('row', { name: /office/ })).toContainText('Reporting');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('asks before it switches the heating off, and shows what the house then says', async ({
    page,
  }) => {
    await page.goto('/heating');
    const card = page.getByTestId('heating-switch');

    await card.getByRole('button', { name: 'Switch off' }).click();

    // the question is a window over the page (HAS-438), the card keeps its size
    const question = page.getByRole('dialog');
    await expect(question.getByTestId('heating-switch-question')).toHaveText(
      'Switch the heating of the whole house off?',
    );
    await expect(question.getByRole('button', { name: 'Cancel' })).toBeFocused();
    // nothing has been sent yet
    await expect(page.getByTestId('heating-state')).toContainText('Enabled');

    await question.getByRole('button', { name: 'Switch off' }).click();

    await expect(page.getByTestId('heating-state')).toContainText('Disabled');
    // the card next to it is asked again at once, not at its next turn half a minute later
    await expect(page.getByTestId('activity')).toContainText('No room is being heated');
    await expect(card).toContainText('Switched off:');
    await expect(question).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'Switch on' })).toBeEnabled();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('switches nothing when the question is answered with "Cancel"', async ({ page }) => {
    await page.goto('/heating');
    const card = page.getByTestId('heating-switch');
    await card.getByRole('button', { name: 'Switch off' }).click();

    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();

    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByTestId('heating-state')).toContainText('Enabled');
    await expect(card.getByRole('button', { name: 'Switch off' })).toBeFocused();
    // a reload is the mock house as it started: had anything been sent, this would still say so
    await expect(card).toContainText('Switched on: 28 Sept 2026, 06:45');
  });

  // the house did not carry the change out: the page says so and stays with what the house says
  test('reports a switch that failed and returns to the state of the house', async ({ page }) => {
    await useScenario(page, 'writes-fail');
    await page.goto('/heating');
    const card = page.getByTestId('heating-switch');

    await card.getByRole('button', { name: 'Switch off' }).click();
    await page.getByRole('dialog').getByTestId('confirm-yes').click();

    await expect(card.getByRole('alert')).toContainText(
      'The heating could not be switched off. The service is not available right now (error 500).',
    );
    await expect(page.getByText('Mock scenario')).toHaveCount(0);
    await expect(page.getByTestId('heating-state')).toContainText('Enabled');
    // and it can be tried again
    await expect(card.getByRole('button', { name: 'Switch off' })).toBeEnabled();
    await expect(page.getByTestId('offline-notice')).toBeHidden();
  });

  test.describe('the rooms', () => {
    // Thursday 8 October 2026, 14:30 on the clocks of the house: what a schedule asks for
    // depends on the day and the hour
    test.beforeEach(async ({ page }) => {
      await page.clock.setFixedTime(new Date('2026-10-08T12:30:00Z'));
    });

    test('shows every room on a card, with its temperature, target and heaters', async ({
      page,
    }) => {
      await page.goto('/heating');
      const rooms = page.getByTestId('rooms');

      // HAS-599: the sauna has a page of its own
      await expect(rooms.locator('[data-room]')).toHaveCount(10);
      // the floors are named in the strip alone, the cards are one grid in their order (HAS-642)
      const strip = page.getByTestId('rooms-strip');
      await expect(strip.getByTestId('strip-floor')).toHaveText([
        /^\s*Ground floor/,
        /^\s*Upper floor/,
        /^\s*Attic/,
        /^\s*Outside/,
      ]);
      await expect(strip.locator('[data-floor="upper"] [data-strip-room]')).toHaveCount(5);

      const livingRoom = rooms.locator('[data-room="living room"]');
      await expect(livingRoom).toContainText('20.4 °C');
      await expect(livingRoom).not.toContainText('Measured');
      await expect(livingRoom).toContainText('Target 21.5 °C');
      await expect(livingRoom).toContainText('Radiator: heating');
      await expect(livingRoom).toContainText('Floor heating: off');

      // warm enough: the target stays on the card, and nothing calls for heat
      const office = rooms.locator('[data-room="office"]');
      await expect(office).toContainText('Target 20.5 °C');
      await expect(office).toContainText('Radiator: off');

      // a relay that has not answered is not "off"
      await expect(rooms.locator('[data-room="wardrobe"]')).toContainText(
        'Floor heating: no status yet',
      );
      await expect(rooms.locator('[data-room="bedroom"]')).toContainText('No schedule right now');
      // HAS-599: the sauna is a wood fire of sauna-service, on a page of its own - not a room of the heating
      await expect(rooms.locator('[data-room="sauna"]')).toHaveCount(0);
      await expect(page.getByTestId('floor-pump')).toContainText('Running');
      await expect(page.getByTestId('floor-pump')).toContainText('Reported 2 min ago');
      await expect(page.getByRole('alert')).toHaveCount(0);
    });

    // HAS-353: the state of every room at a glance - the word, its icon and the edge in its colour
    test('tells the state of the heating of every room, and the light of its schedule', async ({
      page,
    }) => {
      await page.goto('/heating');
      const rooms = page.getByTestId('rooms');
      const state = (room: string) => rooms.locator(`[data-room="${room}"]`);

      const expected: Record<string, [string, string]> = {
        'living room': ['heating', 'Heating'],
        'bathroom up': ['heating', 'Heating'],
        tobi: ['waiting', 'Waiting for heat'],
        cinema: ['reached', 'Warm enough'],
        office: ['reached', 'Warm enough'],
        bedroom: ['held', 'Window open'],
        wardrobe: ['unknown', 'Not known'],
        'bathroom down': ['outside', 'No schedule now'],
        loft: ['noHeater', ''],
        garden: ['noHeater', ''],
      };
      for (const [room, [value, words]] of Object.entries(expected)) {
        await expect(state(room)).toHaveAttribute('data-heating-state', value);
        await expect(rooms.locator(`[data-strip-room="${room}"]`)).toHaveAttribute(
          'data-heating-state',
          value,
        );
        // the word follows the ligature of its icon; a room without a heater keeps the line empty
        await expect(state(room).getByTestId('room-state')).toHaveText(
          words === '' ? '' : new RegExp(`\\s${words}\\s*$`),
        );
      }

      // the light: a schedule covers the room now, none does, or nothing to tell without heaters
      await expect(state('office').getByTestId('schedule-led')).toHaveAttribute('data-led', 'on');
      await expect(state('bedroom').getByTestId('schedule-led')).toHaveAttribute('data-led', 'off');
      // the temperature marked by its distance to the target, never by the colour of its text
      await expect(state('tobi').getByTestId('room-temperature')).toHaveAttribute(
        'data-distance',
        'below',
      );
      await expect(state('office').getByTestId('room-temperature')).toHaveAttribute(
        'data-distance',
        'above',
      );
      await expect(page.getByTestId('heating-off')).toHaveCount(0);

      await state('office').getByTestId('schedule-led').hover();
      await expect(page.locator('.mat-mdc-tooltip-surface')).toHaveText(
        'A schedule covers the room now · 07:00–17:00 · 20.5 °C',
      );
    });

    // the switch of the house comes first: off, no room is heated whatever its schedule says
    test('makes every room with a heater neutral while the heating of the house is off', async ({
      page,
    }) => {
      await page.goto('/heating');
      const card = page.getByTestId('heating-switch');
      await card.getByRole('button', { name: 'Switch off' }).click();
      await page.getByRole('dialog').getByTestId('confirm-yes').click();

      const rooms = page.getByTestId('rooms');
      await expect(page.getByTestId('heating-off')).toContainText(
        'The heating of the house is switched off',
      );
      // the tile and the card of each room
      await expect(rooms.locator('[data-heating-state="systemOff"]')).toHaveCount(16);
      await expect(rooms.locator('[data-heating-state="noHeater"]')).toHaveCount(4);
      await expect(rooms.locator('[data-distance]')).toHaveCount(0);
    });

    test('opens the schedule of a room in a window, and closes it again', async ({ page }) => {
      await page.goto('/heating');
      const livingRoom = page.getByTestId('rooms').locator('[data-room="living room"]');

      await livingRoom.getByRole('button', { name: 'Schedule living room' }).click();

      const window = page.getByRole('dialog');
      await expect(window).toContainText('living room');
      await expect(window.getByTestId('schedule-editable')).toBeVisible();
      // the age of the reading is told here, not on the card (HAS-642)
      await expect(window.getByTestId('room-reading')).toContainText('Measured 4 min ago');
      // the week of each heater, then the history of the room
      await expect(window.getByRole('heading', { level: 3 })).toHaveText([
        /Radiator\s*$/,
        /Floor heating\s*$/,
      ]);
      await expect(window.getByRole('heading', { level: 4 })).toHaveText([
        'Periods',
        'Periods',
        'Temperature history',
      ]);
      // several periods a day, and other ones at the weekend
      const floor = window.locator('.schedule').nth(1);
      await expect(floor.locator('.week__name')).toHaveText([
        /Mon/,
        /Tue/,
        /Wed/,
        /Thu\s+\(today\)/,
        /Fri/,
        /Sat/,
        /Sun/,
      ]);
      // in words for a screen reader, drawn for everybody else
      await expect(floor.locator('.week__periods')).toHaveText([
        /06:00–08:00\s·\s21\s°C\s+15:00–22:00\s·\s21\.5\s°C/,
        /06:00–08:00\s·\s21\s°C\s+15:00–22:00\s·\s21\.5\s°C/,
        /06:00–08:00\s·\s21\s°C\s+15:00–22:00\s·\s21\.5\s°C/,
        /06:00–08:00\s·\s21\s°C\s+15:00–22:00\s·\s21\.5\s°C/,
        /06:00–08:00\s·\s21\s°C\s+15:00–22:00\s·\s21\.5\s°C/,
        /08:00–22:30\s·\s21\.5\s°C/,
        /08:00–22:30\s·\s21\.5\s°C/,
      ]);
      await expect(floor.locator('.week__now')).toHaveCount(1);

      await window.getByRole('button', { name: 'Close' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);

      // a heater without a schedule
      await page
        .getByTestId('rooms')
        .locator('[data-room="bathroom down"]')
        .getByRole('button', { name: /Schedule/ })
        .click();
      await expect(page.getByRole('dialog')).toContainText('No schedule.');
    });

    // HAS-357: the periods of a heater written in the window, each write read back
    test('adds, switches, changes and removes a period of a heater', async ({ page }) => {
      await page.clock.setFixedTime(new Date('2026-10-08T12:30:00Z'));
      await page.goto('/heating');
      await page
        .getByTestId('rooms')
        .locator('[data-room="office"]')
        .getByRole('button', { name: /Schedule/ })
        .click();
      const window = page.getByRole('dialog');
      const periods = window.getByTestId('schedule-period');
      // the weekdays, and a Saturday switched off - listed, not in the week
      await expect(periods).toHaveCount(2);
      await expect(periods.nth(1)).toHaveClass(/period--off/);
      await expect(window.locator('.week__day').nth(5)).toContainText('no heating');

      // a rule is checked before anything is sent
      await window.getByTestId('period-add').click();
      await window.getByTestId('period-days').getByRole('button', { name: 'Sun' }).click();
      await window.getByTestId('period-start').fill('10:00');
      await window.getByTestId('period-end').fill('09:00');
      await window.getByTestId('period-temperature').fill('21,5');
      await window.getByTestId('period-save').click();
      await expect(window.getByTestId('period-problems')).toContainText(
        'The period has to end after it starts, before midnight.',
      );

      await window.getByTestId('period-end').fill('14:00');
      await window.getByTestId('period-save').click();
      await expect(window.getByTestId('period-form')).toHaveCount(0);
      await expect(periods).toHaveCount(3);
      await expect(periods.nth(2)).toContainText(/Sun\s+10:00–14:00\s+21\.5\s°C/);
      await expect(window.locator('.week__day').nth(6)).toContainText('10:00–14:00 · 21.5 °C');

      // switched off: the switch moves with the read-back, and the week loses it
      await periods.nth(2).getByTestId('period-switch').getByRole('switch').click();
      await expect(periods.nth(2)).toHaveClass(/period--off/);
      await expect(window.locator('.week__day').nth(6)).toContainText('no heating');

      // changed: what it was itself is no overlap
      await periods.nth(2).getByTestId('period-edit').click();
      await window.getByTestId('period-start').fill('09:30');
      await window.getByTestId('period-save').click();
      await expect(periods.nth(2)).toContainText('09:30–14:00');

      // removed after the question, "Cancel" focused
      await periods.nth(2).getByTestId('period-remove').click();
      await expect(window.getByTestId('period-remove-cancel')).toBeFocused();
      await window.getByTestId('period-remove-confirm').click();
      await expect(periods).toHaveCount(2);
    });

    test('tells a write the service refused, with the period left as stored', async ({ page }) => {
      await useScenario(page, 'writes-fail');
      await page.goto('/heating');
      await page
        .getByTestId('rooms')
        .locator('[data-room="office"]')
        .getByRole('button', { name: /Schedule/ })
        .click();
      const window = page.getByRole('dialog');
      await window.getByTestId('period-switch').first().getByRole('switch').click();

      await expect(window.getByRole('alert')).toContainText('The period was not switched.');
      await expect(window.getByTestId('schedule-period').first()).not.toHaveClass(/period--off/);
    });

    test('can be opened from the keyboard', async ({ page }) => {
      await page.goto('/heating');
      const button = page
        .getByTestId('rooms')
        .locator('[data-room="office"]')
        .getByRole('button', { name: /Schedule/ });

      await button.focus();
      await page.keyboard.press('Enter');

      await expect(page.getByRole('dialog')).toContainText('07:00–17:00 · 20.5 °C');
    });

    test('leads from the strip to the card of a room, the focus on its name', async ({ page }) => {
      await page.goto('/heating');
      const garden = page.locator('[data-room="garden"]');

      await page.locator('[data-strip-room="garden"]').focus();
      await page.keyboard.press('Enter');

      await expect(garden.getByRole('heading', { level: 3 })).toBeFocused();
      await expect(garden.getByRole('heading', { level: 3 })).toBeInViewport();
    });

    // each history is a call of its own: only for the cards somebody looks at
    test('asks for the history of a room once its card is on the screen', async ({ page }) => {
      await page.goto('/heating');
      const chart = (room: string) => page.locator(`[data-room="${room}"] app-room-history`);
      await expect(page.getByTestId('room-card')).toHaveCount(10);
      await expect(chart('garden')).toHaveCount(0);

      await page.locator('[data-room="garden"]').scrollIntoViewIfNeeded();
      await expect(chart('garden').locator('.chart__plot svg')).toBeVisible();

      // one switch for the chart of every room
      await page.getByTestId('rooms-period').getByRole('radio', { name: '7 days' }).click();
      await page.locator('[data-room="garden"]').scrollIntoViewIfNeeded();
      await expect(chart('garden').getByTestId('history-facts')).toBeVisible();
    });

    // the words of the week for a screen reader stuck out of the content and gave the window a second, empty scroll
    test('scrolls the schedule window in its content alone', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/heating');
      await page.locator('[data-room="living room"]').getByTestId('room-schedule').click();
      await expect(page.getByRole('dialog').locator('.chart__plot svg')).toBeVisible();

      const beyond = await page
        .locator('.mat-mdc-dialog-surface')
        .evaluate((surface) => surface.scrollHeight - surface.clientHeight);
      expect(beyond).toBe(0);
    });

    // owner, 2026-12-25: the rows of two heaters stood at heights of their own, and a cancelled form left the
    // window taller than it was
    test('keeps the parts of two heaters level, and the window its height after a form', async ({
      page,
    }) => {
      // two columns stand side by side at this width alone, whatever the project
      await page.setViewportSize({ width: 1600, height: 1400 });
      await page.goto('/heating');
      await page
        .locator('[data-room="living room"]')
        .getByRole('button', { name: /Schedule/ })
        .click();
      const window = page.getByRole('dialog');
      await expect(window.locator('.chart__plot svg')).toBeVisible();
      // the window grows as it opens: measured before it stands still, every length is off by a fraction
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              document
                .getAnimations()
                .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
                .length,
          ),
        )
        .toBe(0);
      const tops = (selector: string) =>
        window
          .locator(selector)
          .evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().top)));

      for (const part of ['app-heater-week', '[data-testid="period-add"]', '.periods']) {
        const [first, second] = await tops(part);
        expect(second, part).toBe(first);
      }
      const rows = await window
        .locator('.week__lane')
        .evaluateAll((all) => all.map((e) => e.getBoundingClientRect().height));
      expect(new Set(rows).size).toBe(1);

      const height = async () => Math.round((await window.boundingBox())!.height);
      const before = await height();
      await window.getByTestId('period-add').first().click();
      await expect(window.getByTestId('period-form')).toBeVisible();
      await expect.poll(height).toBeGreaterThan(before);
      await window.getByTestId('period-cancel').click();
      await expect.poll(height).toBe(before);
    });

    test('gives every room a card of one size', async ({ page }) => {
      await page.goto('/heating');
      const tiles = page.getByTestId('room-card');
      await expect(tiles).toHaveCount(10);

      const sizes = await tiles.evaluateAll((all) =>
        all.map((tile) => {
          const box = tile.getBoundingClientRect();
          return `${Math.round(box.width)}x${Math.round(box.height)}`;
        }),
      );

      expect(new Set(sizes).size).toBe(1);
    });

    // heating-service just after a start: it knows its rooms and schedules and nothing else
    test('claims nothing the service has not measured, heard or decided yet', async ({ page }) => {
      await useScenario(page, 'no-readings');

      await page.goto('/heating');
      const rooms = page.getByTestId('rooms');

      await expect(rooms.locator('[data-room]')).toHaveCount(10);
      await expect(rooms.getByText('No reading yet')).toHaveCount(10);
      await expect(rooms.getByTestId('room-temperature')).toHaveCount(0);
      await expect(rooms.locator('.heater[data-state="unknown"]')).toHaveCount(10);
      await expect(rooms.locator('.heater:not([data-state="unknown"])')).toHaveCount(0);
      await expect(rooms.getByTestId('heater-works')).toHaveCount(0);
      // the one thing the service works out when asked
      await expect(rooms.locator('[data-room="office"]')).toContainText('Target 20.5 °C');
      await expect(page.getByTestId('floor-pump')).toContainText('No status yet');
      await expect(page.getByRole('alert')).toHaveCount(0);
    });

    test('fits a phone with the schedule of a room open, without horizontal scrolling', async ({
      page,
    }) => {
      await page.goto('/heating');
      const overflow = () =>
        page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
      expect(await overflow()).toBe(0);

      await page
        .getByTestId('rooms')
        .locator('[data-room="living room"]')
        .getByRole('button', { name: /Schedule/ })
        .click();
      await expect(page.getByRole('dialog')).toBeVisible();

      expect(await overflow()).toBe(0);
    });

    test('speaks Polish, except for the identifiers of the rooms', async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('smart-home.language.Aurelia', 'pl'));

      await page.goto('/heating');
      const livingRoom = page.getByTestId('rooms').locator('[data-room="living room"]');

      await expect(page.getByTestId('strip-floor').first()).toContainText('Parter');
      await expect(livingRoom).toContainText('living room');
      await expect(livingRoom).toContainText('20,4 °C');
      await expect(livingRoom).toContainText('Cel 21,5 °C');
      await expect(livingRoom).toContainText('Grzejnik: grzeje');
      await expect(page.getByTestId('floor-pump')).toContainText('Pracuje');
    });
  });

  // a room that never reported is not in the answer of the service
  test('says that no sensor has reported yet just after the first start of the service', async ({
    page,
  }) => {
    await useScenario(page, 'no-readings');

    await page.goto('/heating');

    await expect(page.getByTestId('sensors')).toContainText('No sensor has reported yet.');
    await expect(page.getByRole('table')).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  // five calls feed the page: each failure is told once, in the card of its call
  test('says in each card that the service is failing, and offers no switch', async ({ page }) => {
    await useScenario(page, 'server-error');

    await page.goto('/heating');

    const alerts = page.getByRole('alert');
    await expect(alerts).toHaveCount(5);
    for (const alert of await alerts.all()) {
      await expect(alert).toContainText('The service is not available right now (error 502).');
    }
    await expect(page.getByRole('main').getByRole('button', { name: /Switch/ })).toHaveCount(0);
    await expect(page.getByTestId('room-card')).toHaveCount(0);
  });

  test('fits a phone without horizontal scrolling, the window of the sensors included', async ({
    page,
  }) => {
    await page.goto('/heating');
    await page.getByTestId('sensors-details').click();
    await expect(page.getByRole('table')).toBeVisible();

    const overflow = await page.evaluate(() => ({
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      card: (() => {
        const table = document.querySelector('app-sensors-dialog table')!;
        return table.scrollWidth - table.clientWidth;
      })(),
    }));

    expect(overflow).toEqual({ page: 0, card: 0 });
  });

  test('speaks Polish, except for the identifiers of the rooms', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('smart-home.language.Aurelia', 'pl'));

    await page.goto('/heating');

    await expect(page.getByRole('heading', { level: 1, name: 'Ogrzewanie' })).toBeVisible();
    const card = page.getByTestId('heating-switch');
    await expect(page.getByTestId('heating-state')).toContainText('Włączone');
    await card.getByRole('button', { name: 'Wyłącz' }).click();
    await expect(page.getByRole('dialog').getByTestId('heating-switch-question')).toHaveText(
      'Wyłączyć ogrzewanie całego domu?',
    );
    await page.getByRole('dialog').getByRole('button', { name: 'Anuluj' }).click();
    await expect(page.getByTestId('sensor-summary')).toContainText('Milczy: 2 z 8');
    await page.getByRole('button', { name: 'Szczegóły' }).click();
    const row = page.getByRole('dialog').getByRole('row', { name: /bathroom down/ });
    await expect(row).toContainText('3 dni temu');
    await expect(row).toContainText('Milczy');
  });
});

// HAS-322: the water of the house - the valve of the garage and the consumption - above the hot water
test.describe('the water of the house', () => {
  test('shows the valve and the consumption of today, a week and a year', async ({ page }) => {
    await page.goto('/water');

    const valve = page.getByTestId('valve');
    await expect(valve.getByTestId('valve-state')).toContainText('Open');
    await expect(valve.getByTestId('valve-flow')).toHaveText('Flow 6.5 l/min');
    await expect(valve.getByTestId('valve-pressure')).toHaveText('Pressure 4.92 bar');
    await expect(page.getByTestId('usage').getByTestId('valve-usage-counter')).toHaveText(
      'Counter, in all 61.896 m³',
    );
    await expect(page.getByTestId('usage').getByTestId('valve-usage-day')).toContainText(' L');
    await expect(valve.getByTestId('valve-measured')).toContainText('Reported');

    const consumption = page.getByTestId('consumption');
    await expect(consumption.locator('.chart__plot svg')).toBeVisible();
    await expect(consumption.getByTestId('consumption-total')).toContainText(' L');
    await expect(consumption.getByTestId('consumption-after')).toBeDisabled();

    await consumption.getByRole('radio', { name: 'Week' }).click();
    await expect(consumption.getByTestId('consumption-total')).toContainText(' L');
    await consumption.getByRole('radio', { name: 'Year' }).click();
    await expect(consumption.getByTestId('consumption-total')).toContainText('m³');
    await consumption.getByTestId('consumption-before').click();
    await expect(consumption.getByTestId('consumption-after')).toBeEnabled();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  // just after a start water-service has heard nothing of the valve and watched nothing: not known, never zeros
  test('says the valve has reported nothing and draws no consumption before the first readings', async ({
    page,
  }) => {
    await useScenario(page, 'no-readings');
    await page.goto('/water');

    await expect(page.getByTestId('valve-nothing')).toHaveText(
      'The valve has reported nothing yet.',
    );
    await expect(page.getByTestId('consumption').getByTestId('history-empty')).toBeVisible();
  });
});

// HAS-402: the water softener on the water page - its state, its history, the alerts of its cloud, a regeneration
// after a question and the live flow
test.describe('the water softener', () => {
  test('shows the salt, the water, the regeneration, the history and the alerts of the cloud', async ({
    page,
  }) => {
    await page.goto('/water');

    const softener = page.getByTestId('softener');
    await expect(softener.getByTestId('softener-salt-days')).toHaveText('Lasts 18 days');
    await expect(softener.getByTestId('softener-used-today')).toHaveText('Used today 214 l');
    await expect(softener.getByTestId('softener-hardness')).toHaveText(
      'Hardness of the water 205 mg/l CaCO₃',
    );
    await expect(softener.getByTestId('softener-regeneration-state')).toHaveText(
      'No regeneration planned',
    );
    await expect(softener.getByTestId('softener-measured')).toContainText('Read from the cloud');
    await expect(
      page.getByTestId('softener-salt-history').locator('.chart__plot svg'),
    ).toBeVisible();
    await expect(page.getByTestId('softener-regeneration-marks')).toHaveText('Regenerations: 5');
    await expect(page.getByTestId('softener-days').locator('.chart__plot svg')).toBeVisible();
    const alerts = page.getByTestId('softener-alerts');
    // the salt in amber, apart from the warnings (owner, 2026-11-09)
    await expect(alerts.locator('[data-level="salt"]')).toContainText('Low Salt');
    // only what is not read in the iQua application (HAS-412): the connection lost, read there, is left out
    await expect(alerts.locator('.softener-alerts__item')).toHaveCount(1);
    await expect(alerts).not.toContainText('Disconnected');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('schedules a regeneration after a question, and offers its cancel', async ({ page }) => {
    await page.goto('/water');
    const softener = page.getByTestId('softener');

    await expect(softener.getByTestId('softener-tonight')).toBeVisible();
    const height = (await softener.boundingBox())!.height;
    await softener.getByTestId('softener-tonight').click();
    // the question is a window over the page; the card keeps its size (owner, 2026-11-09)
    const question = page.getByRole('dialog');
    await expect(question.getByTestId('softener-question')).toHaveText(
      'Schedule a regeneration for tonight?',
    );
    await expect(question.getByRole('button', { name: 'Keep as it is' })).toBeFocused();
    expect((await softener.boundingBox())!.height).toBe(height);
    await question.getByTestId('confirm-yes').click();
    await expect(question).toHaveCount(0);

    await expect(softener.getByTestId('softener-regeneration-state')).toHaveText(
      'A regeneration is scheduled for tonight',
    );
    await expect(softener.getByTestId('softener-cancel')).toBeVisible();
  });

  // the keyboard: Escape answers no, and the focus comes back to the button the question was asked from
  test('gives the focus back to the command after the question', async ({ page }) => {
    await page.goto('/water');
    const tonight = page.getByTestId('softener').getByTestId('softener-tonight');

    await tonight.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog').getByTestId('confirm-cancel')).toBeFocused();
    await page.keyboard.press('Escape');

    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(tonight).toBeFocused();
    await expect(page.getByTestId('softener-regeneration-state')).toHaveText(
      'No regeneration planned',
    );
  });

  test('shows the flow live while the switch is on', async ({ page }) => {
    await page.goto('/water');
    const softener = page.getByTestId('softener');
    await expect(softener.getByTestId('softener-flow')).toHaveText('Flow 0.0 l/min');

    await expect(softener.getByTestId('softener-flow-note')).toHaveText(
      'The last value the cloud had.',
    );

    await softener.getByTestId('softener-live').getByRole('switch').click();

    await expect(softener.getByTestId('softener-flow')).toHaveText('Flow 6.4 l/min');
    await expect(softener.getByTestId('softener-flow-note')).toContainText('Live until');
    await expect(softener.getByTestId('softener-live-panel')).toHaveClass(/softener__live--on/);
  });

  // just after a start water-service has not read the cloud: the code worded, never zeros
  test('words a softener not read yet', async ({ page }) => {
    await useScenario(page, 'no-readings');
    await page.goto('/water');

    await expect(page.getByTestId('softener-not-read')).toHaveText(
      'The softener has not been read from the iQua cloud yet.',
    );
    await expect(page.getByTestId('softener').getByRole('alert')).toHaveCount(0);
  });
});

// HAS-323: the writes of the water page - the valve after a question, the bills of the waterworks
test.describe('the valve and the bills', () => {
  test('closes and opens the valve, each after a question', async ({ page }) => {
    await page.goto('/water');
    const valve = page.getByTestId('valve');
    await expect(valve.getByTestId('valve-state')).toContainText('Open');

    await valve.getByTestId('valve-close').click();
    // a window over the page, "Cancel" focused; a click outside answers no (owner, 2026-11-09)
    const question = page.getByRole('dialog');
    await expect(question.getByTestId('valve-question')).toContainText(
      'It cuts the water of the whole house.',
    );
    await expect(question.getByTestId('confirm-cancel')).toBeFocused();
    await page.mouse.click(5, 5);
    await expect(question).toHaveCount(0);
    await expect(valve.getByTestId('valve-state')).toContainText('Open');

    await valve.getByTestId('valve-close').click();
    await question.getByTestId('confirm-yes').click();
    await expect(valve.getByTestId('valve-state')).toContainText('Closed');

    await valve.getByTestId('valve-open').click();
    await question.getByTestId('confirm-yes').click();
    await expect(valve.getByTestId('valve-state')).toContainText('Open');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('adds a bill chosen on the calendar, changes it and removes it', async ({ page }) => {
    await page.goto('/water');
    const bills = page.getByTestId('bills');
    await expect(bills.getByTestId('bill')).toHaveCount(2);

    await bills.getByTestId('bill-add').click();
    // both days in the month before: on the 1st of a month the 2nd is still ahead, and disabled
    await bills.getByRole('button', { name: 'Open calendar' }).first().click();
    await page.getByRole('button', { name: 'Previous month' }).click();
    await page
      .locator('.mat-calendar-body-cell:not(.mat-calendar-body-disabled)')
      .getByText('1', { exact: true })
      .click();
    await bills.getByRole('button', { name: 'Open calendar' }).nth(1).click();
    // the second calendar opens on the month of the first day once one is chosen
    await expect(page.locator('mat-calendar .mat-calendar-body-cell').first()).toBeVisible();
    const secondDisabled = page
      .locator('.mat-calendar-body-cell.mat-calendar-body-disabled')
      .getByText('2', { exact: true });
    if ((await secondDisabled.count()) > 0) {
      await page.getByRole('button', { name: 'Previous month' }).click();
    }
    await page
      .locator('.mat-calendar-body-cell:not(.mat-calendar-body-disabled)')
      .getByText('2', { exact: true })
      .click();
    await bills.getByTestId('bill-billed-input').fill('0,5');
    await bills.getByTestId('bill-amount-input').fill('12,30');
    await bills.getByTestId('bill-save').click();
    await expect(bills.getByTestId('bill')).toHaveCount(3);
    const added = bills.getByTestId('bill').first();
    await expect(added.getByTestId('bill-billed')).toHaveText('Billed 0.5 m³');
    await expect(added.getByTestId('bill-amount')).toHaveText('Amount 12.30 zł');

    await added.getByTestId('bill-edit').click();
    await bills.getByTestId('bill-amount-input').fill('15');
    await bills.getByTestId('bill-save').click();
    await expect(bills.getByTestId('bill').first().getByTestId('bill-amount')).toHaveText(
      'Amount 15.00 zł',
    );

    await bills.getByTestId('bill').first().getByTestId('bill-remove').click();
    await bills.getByTestId('bill-remove-confirm').click();
    await expect(bills.getByTestId('bill')).toHaveCount(2);
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});

test.describe('hot water', () => {
  test('shows both temperatures, the band on the gauge and that the water is warm enough', async ({
    page,
  }) => {
    await page.goto('/water');

    await expect(page.getByRole('heading', { level: 1, name: 'Water' })).toBeVisible();
    const temperatures = page.getByTestId('temperatures');
    await expect(page.getByTestId('tank')).toHaveText('40.6 °C');
    const gauge = temperatures.getByRole('meter');
    await expect(gauge).toHaveAttribute('aria-valuetext', '40.6 °C; kept between 38 and 42 °C');
    await expect(temperatures).toContainText('Heated below 38\u00a0°C, up to 42\u00a0°C.');
    await expect(page.getByTestId('pump-state')).toHaveText(/Stopped/);
    await expect(page.getByTestId('pump-return')).toHaveText(/Return\s+26\.4 °C/);
    await expect(page.getByTestId('demand')).toContainText('Warm enough');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('draws the marker inside the band while the water is in it', async ({ page }) => {
    await page.goto('/water');
    // the gauge of the tank - the salt of the softener has one too (HAS-402)
    const tank = page.getByTestId('temperatures');
    const band = tank.locator('.gauge__band');
    await expect(band).toBeVisible();

    const [bandBox, markerBox] = await Promise.all([
      band.boundingBox(),
      tank.locator('.gauge__marker').boundingBox(),
    ]);
    const marker = markerBox!.x + markerBox!.width / 2;

    // 40.56 °C between 38 and 42, on a scale of 20 to 80 °C (HAS-322)
    expect(marker).toBeGreaterThan(bandBox!.x);
    expect(marker).toBeLessThan(bandBox!.x + bandBox!.width);
    expect(bandBox!.width).toBeGreaterThan(10);
  });

  // The owner's layout (2026-11-05, HAS-322, the heating page): the valve, the tank, the demand and the circulation in
  // one row of cards of one height on a wide screen, one under the other on a phone; the consumption under them
  test('stands the four cards in one row of one height, the consumption under them', async ({
    page,
  }, testInfo) => {
    await page.goto('/water');
    await expect(page.getByTestId('pump-state')).toHaveText(/Stopped/);
    await expect(page.getByTestId('demand')).toContainText('Warm enough');

    const box = async (name: string) => (await page.getByTestId(name).boundingBox())!;
    const cards = [
      await box('valve'),
      await box('temperatures'),
      await box('demand'),
      await box('circulation-card'),
    ];
    const consumption = await box('consumption');

    if (testInfo.project.name === 'phone') {
      for (let index = 1; index < cards.length; index += 1) {
        expect(cards[index].y).toBeGreaterThan(cards[index - 1].y + cards[index - 1].height - 1);
      }
    } else {
      expect(new Set(cards.map((card) => Math.round(card.y))).size).toBe(1);
      expect(new Set(cards.map((card) => Math.round(card.height))).size).toBe(1);
    }
    expect(consumption.y).toBeGreaterThan(cards[3].y + cards[3].height - 1);
  });

  // water-service answers 200 with no body until its first reading
  test('says that nothing was measured yet just after a start of the service', async ({ page }) => {
    await useScenario(page, 'no-readings');

    await page.goto('/water');

    await expect(page.getByTestId('temperatures')).toContainText(
      'No temperature has been measured yet.',
    );
    // the pump read nothing yet: not known, never stopped (HAS-406)
    await expect(page.getByTestId('pump-state')).toHaveText(/State not known/);
    await expect(page.getByTestId('circulation-runs')).toContainText('No run today.');
    await expect(page.getByTestId('tank')).toHaveCount(0);
    await expect(page.getByRole('meter')).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByTestId('offline-notice')).toBeHidden();
  });

  // two calls feed the page: each failure is told once, in the card of its call
  test('says in each card that the service is failing, without quoting it', async ({ page }) => {
    await useScenario(page, 'server-error');

    await page.goto('/water');

    // sixteen calls, seventeen cards that tell them - the valve, the totals and the consumption (HAS-322), the bills
    // (HAS-323), the temperatures, the demand, the history in the cards of the tank and of the circulation (one call,
    // a card each since 2026-11-09), the pressure history (HAS-620), the pump and its runs of today (HAS-406), and the
    // softener (HAS-402): its state, the salt and the regenerations, the days and the meter, the alerts of the cloud
    const alerts = page.getByRole('alert');
    await expect(alerts).toHaveCount(17);
    for (const alert of await alerts.all()) {
      await expect(alert).toContainText('The service is not available right now (error 502).');
    }
    await expect(page.getByText('Mock scenario')).toHaveCount(0);
    await expect(page.getByTestId('tank')).toHaveCount(0);
  });

  // HAS-406: a start without a question (owner, 2026-11-06); the pump is read again and the run is listed
  test('starts the circulation pump and lists the run of today', async ({ page }) => {
    await page.goto('/water');
    const card = page.getByTestId('circulation-card');
    await expect(page.getByTestId('pump-state')).toHaveText(/Stopped/);

    await card.getByRole('button', { name: 'Start circulation' }).click();

    await expect(page.getByTestId('pump-state')).toHaveText(/Running/);
    await expect(page.getByTestId('pump-trigger')).toHaveText(
      /Started by:\s+By hand\s+\(dashboard\)/,
    );
    await expect(card.getByRole('button', { name: 'Start circulation' })).toBeDisabled();
    const run = page.getByTestId('circulation-runs').getByTestId('run').first();
    await expect(run).toContainText('By hand (dashboard)');
    await expect(run.getByTestId('run-ended')).toHaveText('going on');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('tells a start the house did not carry out', async ({ page }) => {
    await useScenario(page, 'writes-fail');
    await page.goto('/water');
    const card = page.getByTestId('circulation-card');
    await expect(page.getByTestId('pump-state')).toHaveText(/Stopped/);

    await card.getByRole('button', { name: 'Start circulation' }).click();

    await expect(card.getByRole('alert')).toContainText('The pump did not start.');
    await expect(page.getByTestId('pump-state')).toHaveText(/Stopped/);
  });

  test('fits a phone without horizontal scrolling', async ({ page }) => {
    await page.goto('/water');
    await expect(page.getByTestId('tank')).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );

    expect(overflow).toBe(0);
  });
});

test.describe('boiler room', () => {
  test('draws the furnace and its two pumps, with their state', async ({ page }) => {
    await page.goto('/boiler');

    await expect(page.getByRole('heading', { level: 1, name: 'Boiler room' })).toBeVisible();
    const schematic = page.getByRole('group', { name: 'Schematic of the boiler room' });
    await expect(schematic.getByRole('heading', { level: 3 })).toHaveText([
      'Power guard',
      'Furnace',
      'Hot-water pump',
      'Heating pump',
    ]);
    // HAS-572: the mock furnace is enabled and burns
    await expect(page.getByTestId('furnace')).toContainText('Burning');
    await expect(page.getByTestId('heating-pump')).toContainText('Running');
    await expect(page.getByTestId('hot-water-pump')).toContainText('Stopped');
  });

  // HAS-572: furnace.burning of boiler-service >= 1.8.0 - missing or too old is never "not burning"
  for (const [state, words, phase, tile] of [
    ['burning', 'Burning', 'burning', /^\s*Furnace\s+Burning\s*$/],
    ['idle', 'On, not burning', 'idle', /^\s*Furnace\s+On, not burning\s*$/],
    ['unknown', 'On', null, /^\s*Furnace\s+On\s*$/],
    ['stale', 'On', null, /^\s*Furnace\s+On\s*$/],
    ['off', 'Off', null, /^\s*Furnace\s+Off\s*$/],
  ] as const) {
    test(`tells whether the furnace burns: ${state}`, async ({ page }) => {
      await page.addInitScript(
        (value) => localStorage.setItem('mock-boiler-furnace', value),
        state,
      );

      await page.goto('/boiler');

      const furnace = page.getByTestId('furnace');
      await expect(furnace.locator('.device__state')).toHaveText(words);
      if (phase === null) {
        await expect(furnace).not.toHaveAttribute('data-phase');
      } else {
        await expect(furnace).toHaveAttribute('data-phase', phase);
      }
      if (phase === 'idle') {
        await expect(furnace).toHaveClass(/device--enabled/);
        await expect(furnace).not.toHaveClass(/device--working/);
      }

      await page.goto('/overview');
      await expect(page.getByTestId('tile-boiler').locator('.tile__row').first()).toHaveText(tile);
    });
  }

  test('shows the last note of the service about a device, and how long ago it was', async ({
    page,
  }) => {
    await page.goto('/boiler');

    const pump = page.getByTestId('heating-pump');
    await expect(pump.locator('.device__message')).toHaveText('Pump state changed to: true');
    // the mock dates it three minutes before the call, on the clock of the house - the age must
    // come out the same in whatever zone this browser runs
    await expect(pump.locator('.device__age')).toHaveText('3 min ago');
    await expect(page.getByTestId('furnace').locator('.device__age')).toHaveText(/sec ago$/);
  });

  test('draws a pipe in the colour of the boiler room only along a pump that runs', async ({
    page,
  }) => {
    await page.goto('/boiler');
    await expect(page.getByTestId('furnace')).toBeVisible();

    await expect(page.locator('.pipe--to-heating-pump')).toHaveClass(/pipe--flowing/);
    await expect(page.locator('.manifold__branch--down')).toHaveClass(/manifold--flowing/);
    await expect(page.locator('.pipe--to-hot-water-pump')).not.toHaveClass(/pipe--flowing/);
    await expect(page.locator('.manifold__branch--up')).not.toHaveClass(/manifold--flowing/);
  });

  test('lays the schematic out for the width of the screen', async ({ page }, testInfo) => {
    await page.goto('/boiler');
    const furnace = await page.getByTestId('furnace').boundingBox();
    const pump = await page.getByTestId('heating-pump').boundingBox();

    if (testInfo.project.name === 'phone') {
      // from top to bottom
      expect(pump!.y).toBeGreaterThan(furnace!.y + furnace!.height);
    } else {
      // from left to right
      expect(pump!.x).toBeGreaterThan(furnace!.x + furnace!.width);
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });

  // The card is as wide as its place allows, up to what the schematic needs - whatever it holds.
  // Sized by its content it once was a strip of 172 px on a phone while it held a progress bar.
  test('keeps the width of its card whatever the card holds', async ({ page }, testInfo) => {
    const widths = async () => {
      const card = page.locator('.installation');
      await expect(card.locator('mat-progress-bar')).toHaveCount(0);
      return card.evaluate((element) => {
        // the scrolling area of the shell: the element of the page itself is an inline box
        const place = element.closest('main')!;
        const style = getComputedStyle(place);
        return {
          card: element.getBoundingClientRect().width,
          place: place.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
        };
      });
    };

    await page.goto('/boiler');
    await expect(page.getByTestId('furnace')).toBeVisible();
    const drawn = await widths();

    // with nothing in it but the explanation of a failed call
    await page.evaluate(() => localStorage.setItem('mock-scenario', 'server-error'));
    await page.reload();
    await expect(page.locator('.installation').getByRole('alert')).toBeVisible();
    const failed = await widths();

    expect(failed.card).toBeCloseTo(drawn.card, 0);
    if (testInfo.project.name === 'phone') {
      // the whole width of the screen, like the cards of every other view
      expect(drawn.card).toBeCloseTo(drawn.place, 0);
    } else {
      // no wider than its boxes need: a wide screen is not filled with empty boxes
      expect(drawn.card).toBeLessThan(drawn.place - 100);
      expect(drawn.card).toBeGreaterThan(400);
    }
  });

  test('shows the devices as off, with nothing noted, just after a start of the service', async ({
    page,
  }) => {
    await useScenario(page, 'no-readings');

    await page.goto('/boiler');

    for (const device of ['furnace', 'hot-water-pump', 'heating-pump']) {
      await expect(page.getByTestId(device)).toHaveAttribute('data-state', 'off');
      await expect(page.getByTestId(device).locator('.device__message')).toHaveCount(0);
    }
    await expect(page.locator('.pipe--flowing')).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    // the guard not read yet is left out of the answer: unknown, never off
    await expect(page.getByTestId('power-guard')).toHaveAttribute('data-state', 'unknown');
    await expect(page.getByTestId('power-guard')).toContainText('Not read yet');
  });

  // HAS-561: read only - the page has no control that switches the guard
  test('shows the power guard above the furnace, and whether it answers', async ({ page }) => {
    await page.goto('/boiler');

    const guard = page.getByTestId('power-guard');
    await expect(guard).toHaveAttribute('data-state', 'on');
    await expect(guard).toContainText('Feeding');
    await expect(guard).toContainText('Answers - cutting its power can restart the controller');
    await expect(guard.locator('.device__age')).toHaveText(/sec ago$/);
    await expect(page.locator('.cable')).toHaveClass(/cable--live/);
    await expect(page.locator('.installation').getByRole('button')).toHaveCount(0);

    const box = await guard.boundingBox();
    const furnace = await page.getByTestId('furnace').boundingBox();
    expect(furnace!.y).toBeGreaterThan(box!.y + box!.height);
  });

  for (const [state, words, relay] of [
    ['off', 'The controller of the furnace and the pumps has no power', 'off'],
    ['silent', 'Does not answer - no automatic restart; the state as last read', 'on'],
  ] as const) {
    test(`asks for a look at a power guard that is ${state}`, async ({ page }) => {
      await page.addInitScript((value) => localStorage.setItem('mock-boiler-guard', value), state);

      await page.goto('/boiler');

      const guard = page.getByTestId('power-guard');
      await expect(guard).toHaveAttribute('data-state', relay);
      await expect(guard).toHaveClass(/device--alert/);
      await expect(guard).toContainText(words);
      await expect(page.locator('.cable')).not.toHaveClass(/cable--live/);
    });
  }

  test('says that the service is failing in place of the schematic', async ({ page }) => {
    await useScenario(page, 'server-error');

    await page.goto('/boiler');

    // each card of the page tells it - the schematic and the two of the furnace history (HAS-575)
    await expect(page.locator('.installation').getByRole('alert')).toContainText(
      'The service is not available right now (error 502).',
    );
    await expect(page.locator('.schematic')).toHaveCount(0);
  });

  // HAS-575: the daily times of the furnace and the course of a day (boiler-service >= 1.10.0)
  test('charts the days of the furnace and the course of today, the unknown time too', async ({
    page,
  }) => {
    // an afternoon: the first period of the mock day ends at 05:00, so a run at night saw it still open
    await page.clock.setFixedTime(new Date('2026-10-08T12:30:00Z'));
    await page.goto('/boiler');

    const days = page.getByTestId('furnace-days');
    await expect(days.getByRole('img', { name: /^Hours the furnace burned/ })).toBeVisible();
    await expect(days.locator('.chart__plot')).toContainText('Burning');
    await expect(days.getByTestId('furnace-total-starts')).toHaveText(/^\d+$/);
    // the mock Pro 4 did not answer for 19 minutes three days ago
    await expect(days.getByTestId('furnace-total-unknown')).toHaveText('19 min');
    await expect(days.getByTestId('furnace-known')).toHaveCount(0);

    const day = page.getByTestId('furnace-day');
    await expect(day.getByTestId('furnace-strip')).toBeVisible();
    await expect(day.getByTestId('furnace-day-next')).toBeDisabled();
    await expect(day.getByTestId('furnace-legend')).toContainText('Burning');
    await expect(day.getByTestId('furnace-legend')).toContainText('On, not burning');
    await expect(day.getByTestId('furnace-day-summary')).toContainText('Burner starts:');

    // the first hour of the day is off in the mock house
    // a press reads the period under it - a finger on a phone, the mouse here
    await day.getByTestId('furnace-strip').click({ position: { x: 2, y: 20 } });
    await expect(day.getByTestId('furnace-readout')).toContainText('00:00–05:00 · Off · 5 h 0 min');

    await day.getByTestId('furnace-day-previous').click();
    // the period read on today is forgotten with the day
    await expect(day.getByTestId('furnace-readout')).toContainText('Point at the strip');
    await expect(day.getByTestId('furnace-day-today')).toBeVisible();
    await expect(day.getByTestId('furnace-day-next')).toBeEnabled();
  });

  // a day before the first stored row is no data, never zero
  test('counts only the days with data and says how many', async ({ page }) => {
    await page.goto('/boiler');

    const days = page.getByTestId('furnace-days');
    await days.getByRole('radio', { name: '30 days' }).click();
    await expect(days.getByTestId('furnace-known')).toHaveText('(18 of 30 days)');
  });

  // a boiler-service older than 1.10.0: the 404 on the two cards, the schematic still there
  test('tells the 404 of an older service on the furnace cards and keeps the schematic', async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem('mock-boiler-history', 'old'));
    await page.goto('/boiler');

    await expect(page.getByTestId('furnace-days').getByRole('alert')).toContainText('404');
    await expect(page.getByTestId('furnace-day').getByRole('alert')).toContainText('404');
    await expect(page.getByTestId('furnace-strip')).toHaveCount(0);
    await expect(page.getByTestId('furnace')).toContainText('Burning');
  });

  test('speaks Polish, except for what the service said', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('smart-home.language.Aurelia', 'pl'));

    await page.goto('/boiler');

    await expect(page.getByRole('heading', { level: 1, name: 'Kotłownia' })).toBeVisible();
    const pump = page.getByTestId('heating-pump');
    await expect(pump).toContainText('Pompa ogrzewania');
    await expect(pump).toContainText('Pracuje');
    await expect(pump.locator('.device__message')).toHaveText('Pump state changed to: true');
    await expect(pump.locator('.device__age')).toHaveText('3 min temu');
  });
});

test.describe('the navigation with more destinations than a phone has room for', () => {
  test('reaches every page', async ({ page }, testInfo) => {
    await page.goto('/');

    if (testInfo.project.name === 'phone') {
      const bar = page.locator('.shell__bottom-nav');
      // the owner's order (2026-10-17, HAS-232): the overview, my room, the weather - and the energy
      // after the weather since HAS-341, which moves the rooms behind "More"; the gate after my room since HAS-454,
      // which moves the energy behind it
      await expect(bar.locator('.shell__bottom-label')).toHaveText([
        'Overview',
        'My room',
        'Gate',
        'Weather',
        'More',
      ]);

      await bar.getByRole('link', { name: 'Gate' }).click();
      await expect(page).toHaveURL(/\/gate$/);

      // what did not fit is one tap further
      await bar.getByRole('button', { name: 'More' }).click();
      await expect(page.getByRole('menuitem')).toHaveText([
        /Energy/,
        /Air conditioning/,
        /Safety/,
        /Blinds/,
        /Lights/,
        /Appliances/,
        /Requests/,
        /Waste/,
        // HAS-517: the media page is the administrator's
        /Media/,
        /Sauna/,
        /Heating/,
        /Water/,
        /Boiler room/,
        /Presence/,
        /Household/,
        /Rooms/,
        /Devices/,
        /Settings/,
        /About/,
      ]);
      await page.getByRole('menuitem', { name: 'About' }).click();

      await expect(page).toHaveURL(/\/about$/);
      await expect(bar.getByRole('button', { name: 'More' })).toHaveClass(
        /shell__bottom-link--active/,
      );
    } else {
      const side = page.locator('.shell__side-nav');
      await expect(side.getByRole('link')).toHaveText([
        /Overview/,
        /My room/,
        /Gate/,
        /Weather/,
        /Energy/,
        /Air conditioning/,
        /Safety/,
        /Blinds/,
        /Lights/,
        /Appliances/,
        /Requests/,
        /Waste/,
        // HAS-517: the media page is the administrator's
        /Media/,
        /Sauna/,
        /Heating/,
        /Water/,
        /Boiler room/,
        /Presence/,
        /Household/,
        /Rooms/,
        /Devices/,
        /Settings/,
        /About/,
      ]);
      await expect(page.locator('.shell__bottom-more')).toBeHidden();

      await side.getByRole('link', { name: 'Water', exact: true }).click();

      await expect(page).toHaveURL(/\/water$/);
    }
  });
});
