import { ComponentFixture, TestBed } from '@angular/core/testing';

import { RecordedCharts, provideChartTesting } from '../../../testing/chart';
import {
  FakeQueryResource,
  answerQuery,
  failQuery,
  fakeQueryResource,
} from '../../../testing/fake-resource';
import { provideI18nTesting, useLanguage } from '../../../testing/i18n';
import { ApiError } from '../../core/api/api-error';
import { HistoryRange } from '../../core/time/history-range';
import {
  NO_MAINS_BELOW_BAR,
  PressureHistory as PressureHistoryAnswer,
  WaterApi,
} from '../../data-access/water/water-api';
import { PressureHistory } from './pressure-history';

// 18:30 in the house (winter time, UTC+1)
const NOW = new Date('2026-12-21T17:30:00Z');
const at = (dateTime: string) => Date.parse(`${dateTime}Z`);

const DAY: PressureHistoryAnswer = {
  from: '2026-12-20T19:00:00',
  to: '2026-12-21T19:00:00',
  bucketSeconds: 300,
  points: [
    { at: '2026-12-21T18:00:00', min: 4.85, max: 4.95, avg: 4.9 },
    { at: '2026-12-21T18:05:00', min: 3.3, max: 4.9, avg: 4.45 },
    // the bucket of 18:10 is missing: one missed bucket is drawn through
    { at: '2026-12-21T18:15:00', min: 4.86, max: 4.94, avg: 4.91 },
  ],
};

interface Drawn {
  legend: { data: string[] };
  xAxis: { min: number; max: number };
  series: { id: string; name: string; data: unknown; stack?: string; areaStyle?: unknown }[];
}

describe('PressureHistory', () => {
  let history: FakeQueryResource<HistoryRange, PressureHistoryAnswer | null>;
  let asked: () => HistoryRange;
  let charts: RecordedCharts;
  let fixture: ComponentFixture<PressureHistory>;

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setInterval', 'clearInterval'] });
    history = fakeQueryResource();
    charts = new RecordedCharts();
    TestBed.configureTestingModule({
      providers: [
        provideI18nTesting(),
        provideChartTesting(charts),
        {
          provide: WaterApi,
          useValue: {
            watchPressureHistory: (range: () => HistoryRange) => {
              asked = range;
              return history;
            },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(PressureHistory);
  });

  afterEach(() => vi.useRealTimers());

  const card = () => fixture.nativeElement as HTMLElement;
  const words = (element: Element | null | undefined) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const drawn = () => charts.drawn[0] as unknown as Drawn;
  const series = (id: string) => drawn().series.find((one) => one.id === id);

  async function settle(): Promise<void> {
    await fixture.whenStable();
    // the engine arrives as a promise, and the drawing follows the render after it
    await Promise.resolve();
    await fixture.whenStable();
  }

  function choose(label: string): void {
    const toggle = [...card().querySelectorAll('mat-button-toggle button')].find(
      (button) => words(button) === label,
    ) as HTMLButtonElement;
    toggle.click();
  }

  it('asks for the last 24 hours first, from a full hour of the house', async () => {
    await settle();

    expect(asked()).toEqual({ from: '2026-12-20T19:00:00', to: '2026-12-21T19:00:00' });
  });

  it('asks for 7 and 30 days as the other histories of the page', async () => {
    await settle();
    choose('7 days');
    await settle();
    expect(asked()).toEqual({ from: '2026-12-15T00:00:00', to: '2026-12-22T00:00:00' });

    choose('30 days');
    await settle();
    expect(asked()).toEqual({ from: '2026-11-22T00:00:00', to: '2026-12-22T00:00:00' });
  });

  it('shows a progress bar and no chart until the answer for the period has arrived', async () => {
    await settle();

    expect(card().querySelector('mat-progress-bar')).toBeTruthy();
    expect(charts.drawn).toHaveLength(0);
  });

  it('draws the average as a line over the range that was asked for', async () => {
    answerQuery(history, asked(), DAY);
    await settle();

    expect(words(card().querySelector('mat-card-title'))).toBe('Water pressure');
    expect(drawn().xAxis.min).toBe(at('2026-12-20T19:00:00'));
    expect(drawn().xAxis.max).toBe(at('2026-12-21T19:00:00'));
    expect(series('pressure')?.data).toEqual([
      [at('2026-12-21T18:00:00'), 4.9],
      [at('2026-12-21T18:05:00'), 4.45],
      [at('2026-12-21T18:15:00'), 4.91],
    ]);
  });

  it('draws the lowest - highest of every bucket as a band stacked behind the line', async () => {
    answerQuery(history, asked(), DAY);
    await settle();

    const low = series('pressure-low');
    const high = series('pressure-high');
    expect(low?.data).toEqual([
      [at('2026-12-21T18:00:00'), 4.85],
      [at('2026-12-21T18:05:00'), 3.3],
      [at('2026-12-21T18:15:00'), 4.86],
    ]);
    // the band is the distance from the lowest up to the highest, stacked on the lowest
    const heights = (high?.data as [number, number][]).map(([, height]) => height);
    expect(heights.map((height) => Math.round(height * 100) / 100)).toEqual([0.1, 1.6, 0.08]);
    expect(high?.stack).toBe(low?.stack);
    expect(high?.areaStyle).toBeTruthy();
    expect(drawn().legend.data).toEqual(['Average', 'No mains water', 'Lowest – highest']);
  });

  it('draws the bound of the no-mains alarm as a dashed line across the whole axis', async () => {
    answerQuery(history, asked(), DAY);
    await settle();

    expect(NO_MAINS_BELOW_BAR).toBe(1);
    expect(series('no-mains')?.data).toEqual([
      [at('2026-12-20T19:00:00'), 1],
      [at('2026-12-21T19:00:00'), 1],
    ]);
  });

  // HAS-374 / HAS-375: a bucket the service leaves out is a gap, never a 0
  it('breaks the line and the band in a silence longer than two buckets, never drawing a 0', async () => {
    answerQuery(history, asked(), {
      ...DAY,
      points: [
        { at: '2026-12-21T18:00:00', min: 4.85, max: 4.95, avg: 4.9 },
        { at: '2026-12-21T18:20:00', min: 4.86, max: 4.94, avg: 4.91 },
      ],
    });
    await settle();

    expect(series('pressure')?.data).toEqual([
      [at('2026-12-21T18:00:00'), 4.9],
      [at('2026-12-21T18:10:00'), null],
      [at('2026-12-21T18:20:00'), 4.91],
    ]);
    expect((series('pressure-low')?.data as unknown[])[1]).toEqual([
      at('2026-12-21T18:10:00'),
      null,
    ]);
    expect((series('pressure-high')?.data as unknown[])[1]).toEqual([
      at('2026-12-21T18:10:00'),
      null,
    ]);
    expect(card().querySelector('[data-testid="chart-gaps"]')).toBeTruthy();
  });

  it('says in numbers what the chart shows', async () => {
    answerQuery(history, asked(), DAY);
    await settle();

    expect(words(card().querySelector('[data-testid="pressure-facts"]'))).toBe(
      'Average 4.45 – 4.91 bar Readings 3.30 – 4.95 bar',
    );
  });

  it('says what the band and the dashed line are, in Polish too', async () => {
    answerQuery(history, asked(), DAY);
    await settle();
    expect(words(card().querySelector('.history__note'))).toContain('below 1.0 bar');

    await useLanguage('pl');
    await settle();
    expect(words(card().querySelector('.history__note'))).toContain('poniżej 1,0 bar');
    expect(words(card().querySelector('mat-card-title'))).toBe('Ciśnienie wody');
  });

  it('says that a period has no reading - also before the first stored minute', async () => {
    answerQuery(history, asked(), { ...DAY, points: [] });
    await settle();

    expect(card().querySelector('[data-testid="history-empty"]')).toBeTruthy();
    expect(charts.drawn).toHaveLength(0);
  });

  // a water-service below 0.20.0 has no such endpoint: the gateway answers 404
  it('tells the 404 of an older service in the card', async () => {
    failQuery(history, asked(), new ApiError('client', 404, []));
    await settle();

    expect(card().querySelector('[role="alert"]')).toBeTruthy();
    expect(charts.drawn).toHaveLength(0);
  });

  it('words a refused range in the words of the water page', async () => {
    failQuery(
      history,
      asked(),
      new ApiError('client', 400, [{ message: 'from must be before to', code: 'INVALID_RANGE' }]),
    );
    await settle();

    expect(words(card().querySelector('[role="alert"]'))).toContain(
      'The service did not take this range.',
    );
  });
});
