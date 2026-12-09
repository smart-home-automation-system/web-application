import { WritableSignal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { RecordedCharts, provideChartTesting } from '../../../testing/chart';
import { provideI18nTesting } from '../../../testing/i18n';
import { ApiError } from '../../core/api/api-error';
import { Answered } from '../../core/api/query-resource';
import { HistoryRange } from '../../core/time/history-range';
import { BoilerApi, FurnaceDay, FurnaceDayHistory } from '../../data-access/boiler/boiler-api';
import { FurnaceDayCard } from './furnace-day-card';
import { FurnaceDaysCard } from './furnace-days-card';

/** 9 December 2026, 12:00 on the clocks of the house (Europe/Warsaw, winter time). */
const NOW = Date.parse('2026-12-09T11:00:00Z');

interface Stub<Q, T> {
  readonly value: WritableSignal<Answered<Q, T> | undefined>;
  readonly error: WritableSignal<ApiError | undefined>;
  readonly loading: WritableSignal<boolean>;
  readonly stale: WritableSignal<boolean>;
  readonly lastUpdated: WritableSignal<number | undefined>;
  readonly settledFor: WritableSignal<{ readonly query: Q } | undefined>;
  readonly refresh: () => Promise<void>;
}

function stub<Q, T>(): Stub<Q, T> {
  return {
    value: signal(undefined),
    error: signal(undefined),
    loading: signal(true),
    stale: signal(false),
    lastUpdated: signal(undefined),
    settledFor: signal(undefined),
    refresh: () => Promise.resolve(),
  };
}

const words = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

const day = (date: string, extra: Partial<FurnaceDay> = {}): FurnaceDay => ({
  date,
  enabledMinutes: 600,
  burningMinutes: 240,
  unknownMinutes: 0,
  burnerStarts: 120,
  ...extra,
});

describe('the furnace history cards', () => {
  const charts = new RecordedCharts();
  let days: Stub<HistoryRange, readonly FurnaceDay[] | null>;
  let history: Stub<string, FurnaceDayHistory>;
  let range: () => HistoryRange;
  let asked: () => string;

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setInterval', 'clearInterval'] });
    charts.drawn.length = 0;
    days = stub();
    history = stub();
    TestBed.configureTestingModule({
      providers: [
        provideI18nTesting(),
        provideChartTesting(charts),
        {
          provide: BoilerApi,
          useValue: {
            watchFurnaceDays: (of: () => HistoryRange) => {
              range = of;
              return days;
            },
            watchFurnaceDay: (of: () => string) => {
              asked = of;
              return history;
            },
          },
        },
      ],
    });
  });

  afterEach(() => vi.useRealTimers());

  function answerDays(answer: readonly FurnaceDay[] | null): void {
    const query = range();
    days.value.set({ query, answer });
    days.settledFor.set({ query });
    days.loading.set(false);
    days.lastUpdated.set(Date.now());
  }

  function failDays(error: ApiError): void {
    const query = range();
    days.error.set(error);
    days.settledFor.set({ query });
    days.loading.set(false);
  }

  async function daysCard(): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(FurnaceDaysCard);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  describe('the days', () => {
    it('asks for the last 7 days, today included', async () => {
      await daysCard();
      expect(range()).toEqual({ from: '2026-12-03T00:00:00', to: '2026-12-10T00:00:00' });
    });

    // HAS-575 DoD: a missing day is no bar and "no data", never zero
    it('draws a day the answer leaves out as no bar, with no data in its tooltip', async () => {
      const fixture = TestBed.createComponent(FurnaceDaysCard);
      await fixture.whenStable();
      answerDays([day('2026-12-08'), day('2026-12-09', { unknownMinutes: 19 })]);
      await fixture.whenStable();
      await vi.waitFor(() => expect(charts.drawn[0]).toBeDefined());

      const series = charts.drawn[0]?.['series'] as {
        readonly id: string;
        readonly data: readonly (number | null)[];
        readonly stack?: string;
      }[];
      expect(series.map((bars) => bars.id)).toEqual(['burning', 'idle', 'unknown']);
      expect(series.every((bars) => bars.stack === 'all')).toBe(true);
      expect(series[0].data).toEqual([null, null, null, null, null, 4, 4]);
      expect(series[1].data).toEqual([null, null, null, null, null, 6, 6]);
      // HAS-575 DoD: the unknown time shown as such
      expect(series[2].data).toEqual([null, null, null, null, null, 0, 19 / 60]);

      const tooltip = charts.drawn[0]?.['tooltip'] as {
        readonly formatter: (hovered: unknown) => string;
      };
      expect(tooltip.formatter([{ seriesIndex: 0, dataIndex: 0 }])).toContain('No data');
      // the head is the category as the browser formats it: only its end is pinned
      expect(tooltip.formatter([{ seriesIndex: 0, dataIndex: 6, marker: '' }])).toContain(
        '9 Dec<br>Burning: <strong>4 h 0 min</strong><br>Burning 40 % of the time on<br>Burner starts: 120',
      );
    });

    it('adds up the known days and says how many of the period they are', async () => {
      const fixture = TestBed.createComponent(FurnaceDaysCard);
      await fixture.whenStable();
      answerDays([day('2026-12-08'), day('2026-12-09', { unknownMinutes: 19 })]);
      await fixture.whenStable();
      const card = fixture.nativeElement as HTMLElement;

      expect(words(card.querySelector('[data-testid="furnace-known"]'))).toBe('(2 of 7 days)');
      expect(words(card.querySelector('[data-testid="furnace-total-enabled"]'))).toBe('20 h 0 min');
      expect(words(card.querySelector('[data-testid="furnace-total-burning"]'))).toBe(
        '8 h 0 min · 40 % of the time on',
      );
      expect(words(card.querySelector('[data-testid="furnace-total-starts"]'))).toBe('240');
      expect(words(card.querySelector('[data-testid="furnace-total-unknown"]'))).toBe('19 min');
    });

    it('says no day has data rather than adding up zeros', async () => {
      const fixture = TestBed.createComponent(FurnaceDaysCard);
      await fixture.whenStable();
      answerDays([]);
      await fixture.whenStable();
      const card = fixture.nativeElement as HTMLElement;

      expect(card.querySelector('[data-testid="furnace-totals"]')).toBeNull();
      expect(words(card.querySelector('[data-testid="furnace-no-days"]'))).toBe(
        'No day of this period has data yet.',
      );
    });

    // HAS-575 DoD: a boiler-service older than 1.10.0 - its 404 told on the card
    it('tells the 404 of an older service', async () => {
      const fixture = TestBed.createComponent(FurnaceDaysCard);
      await fixture.whenStable();
      failDays(new ApiError('client', 404));
      await fixture.whenStable();
      const card = fixture.nativeElement as HTMLElement;

      expect(words(card)).toContain('404');
      expect(card.querySelector('app-bars-chart')).toBeNull();
    });

    it('words the refused period', async () => {
      const fixture = TestBed.createComponent(FurnaceDaysCard);
      await fixture.whenStable();
      failDays(new ApiError('client', 400, [{ message: 'too long', code: 'INVALID_PERIOD' }]));
      await fixture.whenStable();

      expect(words(fixture.nativeElement as HTMLElement)).toContain(
        'The service refused the period of the history.',
      );
    });
  });

  describe('the course of a day', () => {
    async function dayCard(date = '2026-12-09') {
      const fixture = TestBed.createComponent(FurnaceDayCard);
      fixture.componentRef.setInput('date', date);
      await fixture.whenStable();
      return fixture;
    }

    function answerDay(answer: FurnaceDayHistory): void {
      const query = asked();
      history.value.set({ query, answer });
      history.settledFor.set({ query });
      history.loading.set(false);
      history.lastUpdated.set(Date.now());
    }

    it('draws the periods of the day on its strip and adds up each state, the unknown too', async () => {
      const fixture = await dayCard();
      expect(asked()).toBe('2026-12-09');
      answerDay({
        day: day('2026-12-09', {
          enabledMinutes: 5,
          burningMinutes: 2,
          unknownMinutes: 19,
          burnerStarts: 1,
        }),
        periods: [
          { start: '2026-12-09T00:00:00', end: '2026-12-09T05:00:00', state: 'off' },
          { start: '2026-12-09T05:00:00', end: '2026-12-09T05:02:00', state: 'burning' },
          { start: '2026-12-09T05:02:00', end: '2026-12-09T05:05:00', state: 'idle' },
          { start: '2026-12-09T05:05:00', end: '2026-12-09T05:24:00', state: 'unknown' },
        ],
      });
      await fixture.whenStable();
      const card = fixture.nativeElement as HTMLElement;

      const periods = [...card.querySelectorAll<HTMLElement>('.strip__period')];
      expect(periods.map((period) => period.className.replace('strip__period ', ''))).toEqual([
        'strip__period--off',
        'strip__period--burning',
        'strip__period--idle',
        'strip__period--unknown',
      ]);
      expect(periods[1].style.left).toBe(`${(300 / 1440) * 100}%`);
      const legend = [...card.querySelectorAll('[data-testid="furnace-legend"] li')].map((entry) =>
        [...entry.children].map(words).filter(Boolean).join(' '),
      );
      expect(legend).toEqual([
        'Burning 2 min',
        'On, not burning 3 min',
        'Off 5 h 0 min',
        'Not read 19 min',
      ]);
      expect(words(card.querySelector('[data-testid="furnace-day-summary"]'))).toBe(
        'Burning 40 % of the time on · Burner starts: 1',
      );
      // today: no day after it
      expect(
        card.querySelector<HTMLButtonElement>('[data-testid="furnace-day-next"]')?.disabled,
      ).toBe(true);
    });

    // HAS-575 DoD: a day without data is told as such, never as a day off
    it('says a day without data has none', async () => {
      const fixture = await dayCard('2026-11-20');
      answerDay({ day: undefined, periods: [] });
      await fixture.whenStable();
      const card = fixture.nativeElement as HTMLElement;

      expect(words(card.querySelector('[data-testid="furnace-day-empty"]'))).toBe(
        'No data for this day.',
      );
      expect(card.querySelector('[data-testid="furnace-strip"]')).toBeNull();
      expect(words(card.querySelector('[data-testid="furnace-day-today"]'))).toBe('Today');
    });

    it('tells the 404 of an older service', async () => {
      const fixture = await dayCard();
      history.error.set(new ApiError('client', 404));
      history.settledFor.set({ query: '2026-12-09' });
      history.loading.set(false);
      await fixture.whenStable();
      const card = fixture.nativeElement as HTMLElement;

      expect(words(card)).toContain('404');
      expect(card.querySelector('[data-testid="furnace-strip"]')).toBeNull();
    });

    it('moves to the day before, never past today', async () => {
      const fixture = await dayCard();
      const chosen: string[] = [];
      fixture.componentInstance.dateChange.subscribe((date) => chosen.push(date));
      const card = fixture.nativeElement as HTMLElement;

      card.querySelector<HTMLButtonElement>('[data-testid="furnace-day-previous"]')?.click();
      expect(chosen).toEqual(['2026-12-08']);
    });
  });
});
