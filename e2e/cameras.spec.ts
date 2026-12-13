import { Page, TestInfo } from '@playwright/test';

import { expect, test } from './support';

/**
 * The cameras of the driveway on the gate page (HAS-611), fed by the mock relay (`src/mocks/mock-camera.ts`): a frame
 * drawn in the page per camera and a moving canvas for the live picture. On a desktop a card per camera, each playing
 * by itself while seen (owner, 2026-12-13); on a phone one card with a choice of the camera, played on a tap.
 */

async function useCameraMode(
  page: Page,
  mode: 'silent' | 'relay-missing' | 'no-live',
): Promise<void> {
  await page.addInitScript((value) => localStorage.setItem('mock-camera', value), mode);
}

/** The gate page with its cameras on the screen - a picture out of view reads nothing (below the fold on a phone). */
async function openGate(page: Page): Promise<void> {
  await page.goto('/gate');
  // once the cards of the gates are in: they push the cameras down as they come
  await expect(page.getByTestId('gate-last-opening')).toContainText(/\S/);
  await page.getByTestId('camera-picture').first().scrollIntoViewIfNeeded();
}

/** A test of one layout: the cards of a desktop, or the one card of a phone. */
function onlyOn(testInfo: TestInfo, project: 'desktop' | 'phone', why: string): void {
  testInfo.skip(testInfo.project.name !== project, why);
}

const cameras = (page: Page) => page.getByTestId('gate-cameras');
const picture = (page: Page, place: string) =>
  cameras(page).locator(`[data-testid="camera-picture"][data-place="${place}"]`);

test('shows the four cameras between the gates and the timeline, each with its frame', async ({
  page,
}, testInfo) => {
  onlyOn(testInfo, 'desktop', 'a card per camera on a desktop');
  await openGate(page);

  await expect(cameras(page).getByTestId('camera-card')).toHaveCount(4);
  await expect(cameras(page).locator('mat-card-title')).toHaveText([
    'Gate',
    'Garage',
    'Front',
    'Driveway',
  ]);
  for (const place of ['gate', 'garage', 'front', 'driveway']) {
    await expect(picture(page, place).getByTestId('camera-frame')).toBeVisible();
  }
  // every picture of one height: the front panorama is twice as wide
  const gate = await picture(page, 'gate').boundingBox();
  const front = await picture(page, 'front').boundingBox();
  expect(Math.abs((gate?.height ?? 0) - (front?.height ?? 0))).toBeLessThan(4);
  expect((front?.width ?? 0) / (front?.height ?? 1)).toBeCloseTo(8 / 3, 1);
});

// owner, 2026-12-13: on a desktop the live picture starts by itself while it is seen
test('plays every camera by itself on a desktop, and a tap stops one', async ({
  page,
}, testInfo) => {
  onlyOn(testInfo, 'desktop', 'autoplay is the desktop layout');
  await openGate(page);

  for (const place of ['gate', 'garage', 'front', 'driveway']) {
    await expect(picture(page, place)).toHaveAttribute('data-live', 'playing');
  }
  await expect(picture(page, 'gate').getByTestId('camera-live')).toHaveText('Live');

  await picture(page, 'gate').getByTestId('camera-tap').click();

  await expect(picture(page, 'gate')).toHaveAttribute('data-live', 'off');
  await expect(picture(page, 'gate').getByTestId('camera-frame')).toBeVisible();
  // a tap holds it: with the frame back on screen nothing starts it again by itself
  await expect(
    cameras(page)
      .locator('[data-testid="camera-card"][data-place="gate"]')
      .getByTestId('camera-time'),
  ).toContainText('Frame of');
  await expect(picture(page, 'gate')).toHaveAttribute('data-live', 'off');
});

test('enlarges a camera into a window that plays it, and gives the card its stream back', async ({
  page,
}, testInfo) => {
  onlyOn(testInfo, 'desktop', 'the cards of a desktop');
  await openGate(page);
  const card = cameras(page).locator('[data-testid="camera-card"][data-place="front"]');
  await expect(picture(page, 'front')).toHaveAttribute('data-live', 'playing');

  await card.getByRole('button', { name: 'Enlarge: Front' }).click();

  const window = page.getByTestId('camera-dialog');
  await expect(window.getByTestId('camera-picture')).toHaveAttribute('data-live', 'playing');
  await expect(picture(page, 'front')).toHaveAttribute('data-live', 'off');
  await page.getByTestId('camera-dialog-close').click();
  await expect(window).toHaveCount(0);
  await expect(picture(page, 'front')).toHaveAttribute('data-live', 'playing');
});

test('shows one camera with a choice on a phone, played on a tap', async ({ page }, testInfo) => {
  onlyOn(testInfo, 'phone', 'the phone layout');
  await openGate(page);

  await expect(cameras(page).getByTestId('camera-card')).toHaveCount(1);
  await expect(cameras(page).getByTestId('camera-picture')).toHaveCount(1);
  await expect(picture(page, 'gate').getByTestId('camera-frame')).toBeVisible();
  // a tap plays it - nothing starts by itself on a phone
  await expect(picture(page, 'gate')).toHaveAttribute('data-live', 'off');
  await picture(page, 'gate').getByTestId('camera-tap').click();
  await expect(picture(page, 'gate')).toHaveAttribute('data-live', 'playing');

  await cameras(page).getByRole('radio', { name: 'Driveway' }).click();

  await expect(cameras(page).getByTestId('camera-picture')).toHaveCount(1);
  await expect(picture(page, 'driveway').getByTestId('camera-frame')).toBeVisible();
  await expect(picture(page, 'driveway')).toHaveAttribute('data-live', 'off');
});

test('tells a silent camera in words while the others show their picture', async ({
  page,
}, testInfo) => {
  await useCameraMode(page, 'silent');
  await openGate(page);
  if (testInfo.project.name === 'phone') {
    await cameras(page).getByRole('radio', { name: 'Garage' }).click();
    await picture(page, 'garage').scrollIntoViewIfNeeded();
  }

  // the relay answers a silent camera within 3.6 s, as the mock does
  await expect(picture(page, 'garage').getByTestId('camera-missing')).toContainText(
    'No picture from the camera',
    { timeout: 10_000 },
  );
  await expect(picture(page, 'garage').getByTestId('camera-frame')).toHaveCount(0);
  if (testInfo.project.name === 'desktop') {
    await expect(picture(page, 'gate').getByTestId('camera-frame')).toBeVisible();
  }
});

test('tells a missing relay on every camera and the rest of the page works', async ({ page }) => {
  await useCameraMode(page, 'relay-missing');
  await openGate(page);

  await expect(cameras(page).getByTestId('camera-missing').first()).toContainText(
    'No picture from the camera',
  );
  await expect(cameras(page).getByTestId('camera-frame')).toHaveCount(0);
  await expect(page.getByTestId('gate-bridge')).toHaveText('Connected');
  await page.getByTestId('gate-open').click();
  await expect(page.getByTestId('gate-open-sent')).toBeVisible();
});

test('tells a live picture that does not start within its bound', async ({ page }, testInfo) => {
  test.slow();
  await useCameraMode(page, 'no-live');
  await openGate(page);
  if (testInfo.project.name === 'phone') {
    await picture(page, 'gate').getByTestId('camera-tap').click();
  }

  await expect(picture(page, 'gate').getByTestId('camera-missing')).toContainText(
    'The live picture did not start',
    { timeout: 20_000 },
  );
  await expect(picture(page, 'gate')).toHaveAttribute('data-live', 'off');
});

test.describe('a resident', () => {
  test.use({ profile: 'resident' });

  test('sees the cameras on the gate page', async ({ page }) => {
    await openGate(page);

    await expect(cameras(page).getByTestId('camera-frame').first()).toBeVisible();
  });
});
