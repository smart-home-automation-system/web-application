import { Page } from '@playwright/test';

import { expect, test } from './support';

/**
 * No page can be dragged sideways on a phone (HAS-616). The page scrolls inside the content of the
 * shell (`main.shell__content`), not in the document, so the width of the document alone says
 * nothing: the Energy page was 497 px wide inside a document of 390 px, because a `.visually-hidden`
 * header - absolute - stood at the far end of a table that scrolls in a frame which was not its
 * containing block. Fed by the mock API.
 */

const ADMIN_PAGES = [
  '/overview',
  '/heating',
  '/water',
  '/boiler',
  '/weather',
  '/energy',
  '/aircon',
  '/safety',
  '/rooms',
  '/blinds',
  '/lights',
  '/appliances',
  '/gate',
  '/requests',
  '/waste',
  '/waste/segregation',
  '/media',
  '/sauna',
  '/presence',
  '/room',
  '/household',
  '/devices',
  '/settings',
  '/about',
  '/lights/rooms/office/rules',
  '/blinds/schedules/new',
];

// Celina: two rooms, the switch of the house and the unlock of the amplifier
const MEMBER_PAGES = [
  '/room',
  '/gate',
  '/appliances',
  '/requests',
  '/waste',
  '/waste/segregation',
  '/house-heating',
  '/media',
  '/settings',
];

/** By how many pixels the page and its scroll area are wider than what shows them. */
async function overflowOf(page: Page): Promise<{ document: number; content: number }> {
  return page.evaluate(() => {
    const root = document.documentElement;
    const content = document.querySelector('main.shell__content');
    return {
      document: root.scrollWidth - root.clientWidth,
      content: content === null ? -1 : content.scrollWidth - content.clientWidth,
    };
  });
}

async function expectNoSidewaysScroll(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // every first read answered: the cards of a page come with their answers
  await page.waitForLoadState('networkidle');

  expect(await overflowOf(page), path).toEqual({ document: 0, content: 0 });
}

test.beforeEach(async ({ page }, testInfo) => {
  testInfo.skip(testInfo.project.name !== 'phone', 'the width of a phone');
  await page.clock.setFixedTime(new Date('2026-10-08T12:30:00Z'));
});

test.describe('the administrator', () => {
  test.use({ profile: 'admin' });

  for (const path of ADMIN_PAGES) {
    test(`${path} is as wide as the phone`, async ({ page }) => {
      await expectNoSidewaysScroll(page, path);
    });
  }
});

test.describe('a member with every permission', () => {
  test.use({ profile: 'resident-two-rooms' });

  for (const path of MEMBER_PAGES) {
    test(`${path} is as wide as the phone`, async ({ page }) => {
      await expectNoSidewaysScroll(page, path);
    });
  }
});
