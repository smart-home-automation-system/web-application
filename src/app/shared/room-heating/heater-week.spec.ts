import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideI18nTesting } from '../../../testing/i18n';
import { HeaterWeek } from './heater-week';
import { SchedulePeriod } from './room-views';

/** Monday to Friday 06:00-08:00 warm, 08:00-20:00 cooler. */
const WARM: SchedulePeriod = { days: [0, 1, 2, 3, 4], start: 360, end: 480, temperature: 21.5 };
const COOL: SchedulePeriod = { days: [0, 1, 2, 3, 4], start: 480, end: 1200, temperature: 19 };

describe('HeaterWeek', () => {
  let fixture: ComponentFixture<HeaterWeek>;

  beforeEach(() => {
    // Thursday 8 October 2026, 14:30 in the house
    vi.useFakeTimers({
      now: Date.parse('2026-10-08T12:30:00Z'),
      toFake: ['Date', 'setInterval', 'clearInterval'],
    });
    TestBed.configureTestingModule({ providers: [provideI18nTesting()] });
    fixture = TestBed.createComponent(HeaterWeek);
  });

  afterEach(() => vi.useRealTimers());

  async function show(
    periods: readonly SchedulePeriod[],
    only: 'week' | 'today' = 'week',
  ): Promise<HTMLElement> {
    fixture.componentRef.setInput('periods', periods);
    fixture.componentRef.setInput('only', only);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const heatOf = (bar: Element) => (bar as HTMLElement).style.getPropertyValue('--heat');

  // owner, 2026-12-25: the words wrapped, and every bar stood at a height of its own
  it('writes the temperature in the bars of the week, the words left to a screen reader', async () => {
    const week = await show([WARM, COOL]);
    const monday = week.querySelector('.week__day')!;

    expect([...monday.querySelectorAll('.week__degrees')].map((e) => e.textContent)).toEqual([
      '21.5°',
      '19°',
    ]);
    expect(monday.querySelector('.week__lane')?.getAttribute('aria-hidden')).toBe('true');
    expect(monday.querySelector('.week__periods')?.classList).toContain('visually-hidden');
    expect(monday.querySelector('.week__periods')?.textContent).toContain('06:00–08:00');
    expect(week.querySelector('.week__hours')?.textContent?.trim().split(/\s+/)).toEqual([
      '0',
      '6',
      '12',
      '18',
      '24',
    ]);
  });

  it('draws the warmer period in the stronger colour, and a single temperature in the middle', async () => {
    const two = [...(await show([WARM, COOL])).querySelectorAll('.week__period')].slice(0, 2);
    expect(two.map(heatOf)).toEqual(['44%', '18%']);

    const one = (await show([WARM])).querySelector('.week__period')!;
    expect(heatOf(one)).toBe('44%');
  });

  it('keeps the words on screen for today alone, as My room shows it', async () => {
    const today = await show([WARM, COOL], 'today');

    expect(today.querySelectorAll('.week__day')).toHaveLength(1);
    expect(today.querySelector('.week__periods')?.classList).not.toContain('visually-hidden');
    expect(today.querySelector('.week__degrees')).toBeNull();
    expect(today.querySelector('.week__hours')).toBeNull();
    expect(heatOf(today.querySelector('.week__period')!)).toBe('');
  });
});
