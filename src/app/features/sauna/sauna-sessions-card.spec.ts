import { ComponentFixture, TestBed } from '@angular/core/testing';

import { answerQuery, fakeQueryResource } from '../../../testing/fake-resource';
import { provideI18nTesting } from '../../../testing/i18n';
import { HistoryRange } from '../../core/time/history-range';
import { SaunaSessions } from '../../data-access/sauna/sauna-api';
import { SaunaSessionsCard } from './sauna-sessions-card';
import { SaunaSessionRow } from './sauna-views';

const RANGE: HistoryRange = { from: '2025-12-11T00:00:00', to: '2026-12-11T00:00:00' };

const row = (day: number): SaunaSessionRow => ({
  startedAt: `2026-11-${String(day).padStart(2, '0')}T17:30:00`,
  readyAt: `2026-11-${String(day).padStart(2, '0')}T18:20:00`,
  secondsToReady: 3_000,
  peak: 85,
  endedAt: `2026-11-${String(day).padStart(2, '0')}T20:30:00`,
  endedBy: 'cooled',
  seconds: 10_800,
  ongoing: false,
});

// HAS-599: the sessions of a year, ten at a time (owner, 2026-12-10: the card as tall as the statistics beside it)
describe('SaunaSessionsCard', () => {
  let fixture: ComponentFixture<SaunaSessionsCard>;
  let resource: ReturnType<typeof fakeQueryResource<HistoryRange, SaunaSessions | null>>;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideI18nTesting()] });
    resource = fakeQueryResource<HistoryRange, SaunaSessions | null>();
    answerQuery(resource, RANGE, { sessions: [] });
    fixture = TestBed.createComponent(SaunaSessionsCard);
    fixture.componentRef.setInput('resource', resource);
  });

  async function card(): Promise<HTMLElement> {
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const sessions = async () => (await card()).querySelectorAll('[data-testid="sauna-session"]');

  it('shows the newest ten, ten more with every "Show more"', async () => {
    fixture.componentRef.setInput(
      'rows',
      Array.from({ length: 23 }, (_, index) => row(28 - index)),
    );

    expect(await sessions()).toHaveLength(10);
    (await card()).querySelector<HTMLButtonElement>('[data-testid="sauna-sessions-more"]')!.click();
    expect(await sessions()).toHaveLength(20);
    (await card()).querySelector<HTMLButtonElement>('[data-testid="sauna-sessions-more"]')!.click();
    expect(await sessions()).toHaveLength(23);
    expect((await card()).querySelector('[data-testid="sauna-sessions-more"]')).toBeNull();
  });

  it('tells a list not known apart from no session', async () => {
    fixture.componentRef.setInput('rows', undefined);
    expect((await card()).querySelector('[data-testid="sauna-sessions-unknown"]')).toBeTruthy();

    fixture.componentRef.setInput('rows', []);
    expect((await card()).querySelector('[data-testid="sauna-sessions-none"]')).toBeTruthy();
  });
});
