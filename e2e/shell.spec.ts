import { expect, test, useScenario } from './support';

test.describe('application shell', () => {
  test('opens the overview with the heating tile fed by the API', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveURL(/\/overview$/);
    await expect(page).toHaveTitle('Overview · Smart Home');
    await expect(page.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
    const tile = page.locator('mat-card', { hasText: 'Heating system' });
    await expect(tile.getByText('Enabled')).toBeVisible();
    // house wall-clock time of the fixture, shown as sent whatever the zone of the browser
    await expect(tile.getByText(/Switched on: 28 Sept? 2026, 06:45/)).toBeVisible();
    await expect(tile.getByText(/^Updated/)).toBeVisible();
  });

  test('centres the icon in the badge of the heating tile', async ({ page }) => {
    await page.goto('/');

    const tile = page.locator('mat-card', { hasText: 'Heating system' });
    const badge = tile.locator('.domain-badge');
    await expect(badge.locator('mat-icon')).toBeVisible();
    // until the icon font is in, the icon is its name as text - wider than any box
    await page.evaluate(() => document.fonts.load('24px "Material Symbols Outlined"'));

    // The glyph itself (the text of the icon), not the 24 px box of <mat-icon>: an icon can be
    // centred as an element and still draw its glyph off centre. 0.4.0 shipped the glyph in the
    // top-left corner - a Material rule of equal specificity, appended after the stylesheet,
    // took the centring away from the badge.
    const offset = await badge.evaluate((element) => {
      const icon = element.querySelector('mat-icon');
      if (!icon) throw new Error('the badge must hold its icon');
      const range = document.createRange();
      range.selectNodeContents(icon);
      const box = element.getBoundingClientRect();
      const glyph = range.getBoundingClientRect();
      return {
        x: glyph.x + glyph.width / 2 - (box.x + box.width / 2),
        y: glyph.y + glyph.height / 2 - (box.y + box.height / 2),
      };
    });
    expect(Math.abs(offset.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(offset.y)).toBeLessThanOrEqual(1);
  });

  test('shows one navigation, matching the width of the screen', async ({ page }, testInfo) => {
    await page.goto('/');

    const side = page.locator('.shell__side-nav');
    const bottom = page.locator('.shell__bottom-nav');
    if (testInfo.project.name === 'phone') {
      await expect(bottom).toBeVisible();
      await expect(side).toBeHidden();
    } else {
      await expect(side).toBeVisible();
      await expect(bottom).toBeHidden();
    }
  });

  test('navigates to the about page, which shows the running version', async ({
    page,
  }, testInfo) => {
    await page.goto('/');

    if (testInfo.project.name === 'phone') {
      // the bar of a phone has no room for it: it is behind "More"
      await page.getByRole('button', { name: 'More' }).click();
      await page.getByRole('menuitem', { name: 'About' }).click();
    } else {
      await page.getByRole('link', { name: 'About' }).click();
    }

    await expect(page).toHaveURL(/\/about$/);
    if (testInfo.project.name !== 'phone') {
      await expect(page.getByRole('link', { name: 'About' })).toHaveAttribute(
        'aria-current',
        'page',
      );
    }
    await expect(page.getByTestId('app-version')).toHaveText('0.0.0-dev');
  });

  test('opens a deep link directly and survives a reload', async ({ page }) => {
    await page.goto('/about');
    await expect(page.getByRole('heading', { level: 1, name: 'About' })).toBeVisible();

    await page.reload();

    await expect(page.getByRole('heading', { level: 1, name: 'About' })).toBeVisible();
  });

  test('shows the not-found page for an unknown address and leads back', async ({ page }) => {
    await page.goto('/no/such/page');

    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();

    await page.getByRole('link', { name: 'Go to the overview' }).click();

    await expect(page).toHaveURL(/\/overview$/);
  });

  test('fits the screen without horizontal scrolling', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Heating system')).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );

    expect(overflow).toBe(0);
  });
});

test.describe('when the backend fails', () => {
  test('explains that the server cannot be reached', async ({ page }) => {
    await useScenario(page, 'offline');
    await page.goto('/');

    // a failure per call of the overview - three in the heating tile, two in the lights tile, one in
    // the appliance tile (HAS-282), four in the energy tile (HAS-341, the forecast HAS-373), two in the water tile
    // (HAS-322), two in the air conditioning tile (HAS-394), the salt of the softener (HAS-402), the requests (HAS-438), two in the gate tile (HAS-454), the safety tile (HAS-469), the waste tile (HAS-627) - and nothing received in any tile
    const alerts = page.getByRole('alert');
    await expect(alerts).toHaveCount(28);
    for (const alert of await alerts.all()) {
      await expect(alert).toContainText('The server cannot be reached');
    }
    // a tile per domain, sixteen since the waste tile (HAS-627)
    await expect(page.getByText('No data received')).toHaveCount(16);
    // the shell keeps working without the backend
    await expect(
      page.getByRole('navigation').getByRole('link', { name: 'Weather' }).first(),
    ).toBeVisible();
  });

  test('explains that the service is failing, without quoting it', async ({ page }) => {
    await useScenario(page, 'server-error');
    await page.goto('/');

    const alerts = page.getByRole('alert');
    await expect(alerts).toHaveCount(28);
    for (const alert of await alerts.all()) {
      await expect(alert).toContainText('error 502');
      await expect(alert).not.toContainText('Mock scenario');
    }
  });
});
