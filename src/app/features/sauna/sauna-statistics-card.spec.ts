import { ComponentFixture, TestBed } from '@angular/core/testing';

import { answer, fakeResource } from '../../../testing/fake-resource';
import { provideI18nTesting } from '../../../testing/i18n';
import { SaunaApi, SaunaStatistics } from '../../data-access/sauna/sauna-api';
import { SAUNA_MONTHS_SHOWN, SaunaStatisticsCard } from './sauna-statistics-card';

// HAS-599: the statistics of every session - the months of half a year, so the card never grows (owner, 2026-12-10)
describe('SaunaStatisticsCard', () => {
  let statistics: ReturnType<typeof fakeResource<SaunaStatistics | null>>;
  let fixture: ComponentFixture<SaunaStatisticsCard>;

  beforeEach(() => {
    statistics = fakeResource<SaunaStatistics | null>();
    TestBed.configureTestingModule({
      providers: [
        provideI18nTesting(),
        { provide: SaunaApi, useValue: { watchStatistics: () => statistics } },
      ],
    });
    fixture = TestBed.createComponent(SaunaStatisticsCard);
  });

  async function card(): Promise<HTMLElement> {
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const months = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
      month: `2026-${String(index + 1).padStart(2, '0')}`,
      sessions: 2,
    }));

  it('lists the newest six months and says the older ones are in the total', async () => {
    answer(statistics, { months: months(9), total: { sessions: 18 } });
    const shown = await card();
    const rows = shown.querySelectorAll('[data-testid="sauna-statistics-month"]');

    expect(SAUNA_MONTHS_SHOWN).toBe(6);
    expect(rows).toHaveLength(6);
    expect(rows[0].textContent).toContain('September 2026');
    expect(shown.querySelector('[data-testid="sauna-statistics-older"]')!.textContent).toContain(
      'Older months (3)',
    );
  });

  it('says nothing of older months while every one is listed', async () => {
    answer(statistics, { months: months(2), total: { sessions: 4 } });

    expect((await card()).querySelectorAll('[data-testid="sauna-statistics-month"]')).toHaveLength(
      2,
    );
    expect((await card()).querySelector('[data-testid="sauna-statistics-older"]')).toBeNull();
  });
});
