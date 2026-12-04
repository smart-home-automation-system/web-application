import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';

import { RecordedCharts, provideChartTesting } from '../../../testing/chart';
import {
  FakeQueryResource,
  FakeResource,
  answer,
  answerQuery,
  fail,
  fakeQueryResource,
  fakeResource,
} from '../../../testing/fake-resource';
import { provideI18nTesting } from '../../../testing/i18n';
import { ApiError } from '../../core/api/api-error';
import { HistoryRange } from '../../core/time/history-range';
import {
  MediaApi,
  Television,
  TelevisionDay,
  TelevisionSession,
  TreadmillStatus,
} from '../../data-access/media/media-api';
import { TelevisionCards } from './television-cards';

const TELEVISIONS: readonly Television[] = [
  {
    id: 1,
    vendor: 'lg',
    room: 'bedroom',
    state: 'on',
    since: '2026-12-04T09:35:00',
    checkedAt: '2026-12-04T09:59:30',
    input: 'HDMI_2',
    todaySeconds: 3_900,
  },
  // off, so no input - and a state the service may leave out is not known
  {
    id: 2,
    vendor: 'samsung',
    room: 'sanctum',
    state: 'off',
    since: '2026-12-04T08:00:00',
    checkedAt: '2026-12-04T09:59:40',
    todaySeconds: 0,
  },
];

/** Seven sessions of the LG, the last one still going on. */
const SESSIONS: readonly TelevisionSession[] = [
  ...Array.from({ length: 6 }, (_, day) => ({
    id: day + 1,
    startedAt: `2026-11-2${day + 2}T20:00:00`,
    endedAt: `2026-11-2${day + 2}T21:30:00`,
    seconds: 5_400,
  })),
  { id: 7, startedAt: '2026-12-04T09:35:00', seconds: 1_500 },
];

// HAS-536: the televisions of media-service >= 0.10.0 on the media page - a row per room, a card and a chart each
describe('TelevisionCards', () => {
  let fixture: ComponentFixture<TelevisionCards>;
  let televisions: FakeResource<readonly Television[] | null>;
  let treadmill: FakeResource<TreadmillStatus | null>;
  let sessions: Map<number, FakeQueryResource<HistoryRange, readonly TelevisionSession[] | null>>;
  let sessionRanges: Map<number, () => HistoryRange>;
  let days: Map<number, FakeQueryResource<HistoryRange, readonly TelevisionDay[] | null>>;
  let dayRanges: Map<number, () => HistoryRange>;
  let charts: RecordedCharts;

  beforeEach(() => {
    vi.useFakeTimers({ now: Date.parse('2026-12-04T09:00:00Z'), toFake: ['Date'] });
    televisions = fakeResource();
    treadmill = fakeResource();
    sessions = new Map();
    sessionRanges = new Map();
    days = new Map();
    dayRanges = new Map();
    charts = new RecordedCharts();
    TestBed.configureTestingModule({
      providers: [
        provideI18nTesting(),
        provideChartTesting(charts),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        {
          provide: MediaApi,
          useValue: {
            watchTelevisions: () => televisions,
            watchTreadmill: () => treadmill,
            // the id is read lazily, as the real resource reads it when the call is made
            watchTelevisionSessions: (id: () => number, range: () => HistoryRange) => {
              const resource = fakeQueryResource<
                HistoryRange,
                readonly TelevisionSession[] | null
              >();
              queueMicrotask(() => {
                sessions.set(id(), resource);
                sessionRanges.set(id(), range);
              });
              return resource;
            },
            watchTelevisionDays: (id: () => number, range: () => HistoryRange) => {
              const resource = fakeQueryResource<HistoryRange, readonly TelevisionDay[] | null>();
              queueMicrotask(() => {
                days.set(id(), resource);
                dayRanges.set(id(), range);
              });
              return resource;
            },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(TelevisionCards);
  });

  afterEach(() => vi.useRealTimers());

  const words = (element: Element | null | undefined) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

  async function page(): Promise<HTMLElement> {
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  async function card(id: number): Promise<HTMLElement> {
    return (await page()).querySelector<HTMLElement>(
      `[data-testid="television"][data-television="${id}"]`,
    )!;
  }

  it('shows one card with a progress bar until the first answer', async () => {
    const placeholder = (await page()).querySelector('[data-testid="televisions"]');

    expect(words(placeholder?.querySelector('mat-card-title'))).toBe('Televisions');
    expect(placeholder?.querySelector('mat-progress-bar')).toBeTruthy();
  });

  // a media-service older than 0.10.0 answers 404 - told on that card, the rest of the page works
  it('tells a failure before any answer on that card', async () => {
    fail(televisions, new ApiError('client', 404));

    const placeholder = (await page()).querySelector('[data-testid="televisions"]');
    expect(placeholder?.querySelector('mat-progress-bar')).toBeNull();
    expect(words(placeholder)).toContain('404');
    expect((await page()).querySelector('[data-testid="television"]')).toBeNull();
  });

  it('says there is no television when the service lists none, and not known for no list', async () => {
    answer(televisions, []);
    expect((await page()).querySelector('[data-testid="televisions-none"]')).toBeTruthy();

    answer(televisions, null);
    expect((await page()).querySelector('[data-testid="televisions-unknown"]')).toBeTruthy();
  });

  // owner, the preview of HAS-536: a row is a room, named in a strip on the left - never in the card
  it('puts every television with its chart in the row of its room', async () => {
    answer(televisions, TELEVISIONS);
    const rows = [...(await page()).querySelectorAll('app-media-room')].map((row) => [
      row.getAttribute('data-room'),
      words(row.querySelector('.strip__name')),
      [...row.querySelectorAll('[data-television]')].map(
        (element) =>
          `${element.getAttribute('data-testid')} ${element.getAttribute('data-television')}`,
      ),
    ]);

    expect(rows).toEqual([
      ['bedroom', 'bedroom', ['television 1', 'television-days 1']],
      ['sanctum', 'sanctum', ['television 2', 'television-days 2']],
    ]);
    expect(words((await card(1)).querySelector('[data-testid="television-title"]'))).toBe(
      'LG television',
    );
    expect(words((await card(2)).querySelector('[data-testid="television-title"]'))).toBe(
      'Samsung television',
    );
  });

  // HAS-539, owner on the preview: the rule of the treadmill is a card of its own beside the LG and its chart
  it('puts the card of the treadmill rule in the row of the LG alone', async () => {
    answer(televisions, TELEVISIONS);
    answer(treadmill, { rule: { automation: true, phase: 'idle' } });
    const rows = [...(await page()).querySelectorAll('app-media-room')].map((row) => [
      row.getAttribute('data-room'),
      [...row.querySelectorAll('.cards > *')].map((element) => element.tagName.toLowerCase()),
    ]);

    expect(rows).toEqual([
      ['bedroom', ['app-television-card', 'app-television-days-card', 'app-treadmill-rule']],
      ['sanctum', ['app-television-card', 'app-television-days-card']],
    ]);
    expect(words((await page()).querySelector('[data-testid="treadmill-lead"]'))).toBe(
      'Waits for the treadmill to be switched on.',
    );
  });

  it('tells the state, since when, the time on today and the input of a television that is on', async () => {
    answer(televisions, TELEVISIONS);
    const lg = await card(1);

    expect(lg.querySelector('[data-testid="television-state"]')?.getAttribute('data-state')).toBe(
      'on',
    );
    expect(words(lg.querySelector('[data-testid="television-state"]'))).toContain('On');
    expect(words(lg.querySelector('[data-testid="television-since"]'))).toBe('since 09:35');
    expect(words(lg.querySelector('[data-testid="television-today"]'))).toBe('1 h 5 min');
    expect(words(lg.querySelector('[data-testid="television-input"]'))).toBe('HDMI 2');
  });

  // the same three lines on every card, so the sessions start at one height (owner, the preview of HAS-536)
  it('keeps the line of the input on a television that is off', async () => {
    answer(televisions, TELEVISIONS);
    const samsung = await card(2);

    expect(words(samsung.querySelector('[data-testid="television-state"]'))).toContain('Off');
    expect(words(samsung.querySelector('[data-testid="television-input"]'))).toBe('-');
    expect(words(samsung.querySelector('[data-testid="television-today"]'))).toBe('0 min');
  });

  // HAS-531: missing is never off
  it('reads a television the service says nothing of as not known', async () => {
    answer(televisions, [{ id: 2, vendor: 'samsung', room: 'sanctum' }]);
    const samsung = await card(2);

    expect(
      samsung.querySelector('[data-testid="television-state"]')?.getAttribute('data-state'),
    ).toBe('unknown');
    expect(samsung.querySelector('[data-testid="television-since"]')).toBeNull();
    expect(words(samsung.querySelector('[data-testid="television-today"]'))).toBe('not known');
    expect(words(samsung.querySelector('[data-testid="television-checked"]'))).not.toBe('');
  });

  it('keeps the cards with their last state when a later call fails, each telling it', async () => {
    answer(televisions, TELEVISIONS);
    await page();
    fail(televisions, new ApiError('network', 0));

    expect((await card(1)).querySelector('app-api-error-strip')?.textContent).not.toBe('');
    expect((await card(2)).querySelector('[data-testid="television-state"]')).toBeTruthy();
  });

  it('lists the newest five sessions first, five more with every press', async () => {
    answer(televisions, TELEVISIONS);
    await page();
    await page();
    answerQuery(sessions.get(1)!, sessionRanges.get(1)!(), SESSIONS);
    const lg = await card(1);

    const rows = [...lg.querySelectorAll('[data-testid="session"]')].map((row) => words(row));
    expect(rows).toHaveLength(5);
    expect(rows[0]).toContain('still on');
    expect(rows[0]).toContain('25 min');
    expect(rows[1]).toContain('1 h 30 min');

    lg.querySelector<HTMLButtonElement>('[data-testid="sessions-more"]')!.click();
    expect((await card(1)).querySelectorAll('[data-testid="session"]')).toHaveLength(7);
    expect((await card(1)).querySelector('[data-testid="sessions-more"]')).toBeNull();
  });

  it('tells no session apart from sessions not known', async () => {
    answer(televisions, TELEVISIONS);
    await page();
    await page();
    answerQuery(sessions.get(1)!, sessionRanges.get(1)!(), []);
    answerQuery(sessions.get(2)!, sessionRanges.get(2)!(), null);

    expect((await card(1)).querySelector('[data-testid="sessions-none"]')).toBeTruthy();
    expect((await card(2)).querySelector('[data-testid="sessions-unknown"]')).toBeTruthy();
  });

  // a day the service does not list is no bar - not known, never 0
  it('draws the hours of every day of the period, the total under the chart', async () => {
    answer(televisions, TELEVISIONS);
    await page();
    await page();
    const range = dayRanges.get(1)!();
    answerQuery(days.get(1)!, range, [
      { date: '2026-12-02', sessions: 1, seconds: 5_400 },
      { date: '2026-12-03', sessions: 0, seconds: 0 },
      { date: '2026-12-04', sessions: 1, seconds: 1_500 },
    ]);
    await page();
    await page();

    const chart = (await page()).querySelector(
      '[data-testid="television-days"][data-television="1"]',
    );
    expect(words(chart?.querySelector('mat-card-title'))).toBe('LG television chart');
    expect(words(chart?.querySelector('[data-testid="television-total"]'))).toContain('1 h 55 min');
    const line = charts.lines().find((drawn) => drawn.name === 'LG television');
    expect(line?.data).toHaveLength(7);
    expect(line?.data.slice(-3)).toEqual([1.5, 0, 0.42]);
    expect(line?.data[0]).toBeNull();
  });

  it('says the period had no television on, and not known for days without their seconds', async () => {
    answer(televisions, TELEVISIONS);
    await page();
    await page();
    answerQuery(days.get(1)!, dayRanges.get(1)!(), [
      { date: '2026-12-03', sessions: 0, seconds: 0 },
    ]);
    answerQuery(days.get(2)!, dayRanges.get(2)!(), [{ date: '2026-12-03', sessions: 1 }]);
    const shown = await page();

    expect(
      words(shown.querySelector('[data-television="1"] [data-testid="television-total"]')),
    ).toContain('Not on in this period.');
    expect(
      words(shown.querySelector('[data-television="2"] [data-testid="television-total"]')),
    ).toContain('not known');
  });
});
