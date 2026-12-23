import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { FakeResource, answer, fail, fakeResource } from '../../../testing/fake-resource';
import { provideI18nTesting, useLanguage } from '../../../testing/i18n';
import { ApiError } from '../../core/api/api-error';
import { ProfileStore } from '../../core/profile/profile-store';
import { FailedWasteChange, WasteCollection } from '../../data-access/waste/waste-api';
import { WasteStore } from '../../data-access/waste/waste-store';
import { WastePage } from './waste-page';

const MONDAY: WasteCollection = { date: '2027-01-11', fractions: ['mixed', 'bio'] };
const CONFIRMED: WasteCollection = {
  ...MONDAY,
  putOutAt: '2027-01-10T17:40:12.482913',
  putOutBy: 'Borys',
};

describe('WastePage', () => {
  let days: FakeResource<readonly WasteCollection[] | null>;
  const failure = signal<FailedWasteChange | undefined>(undefined);
  const undo = vi.fn();
  let fixture: ComponentFixture<WastePage>;

  /** The page at this time of the house (UTC+1 in January). */
  function open(houseTime: string): void {
    vi.useFakeTimers({
      now: new Date(`${houseTime}+01:00`),
      toFake: ['Date', 'setInterval', 'clearInterval'],
    });
    fixture = TestBed.createComponent(WastePage);
  }

  beforeEach(() => {
    days = fakeResource();
    failure.set(undefined);
    undo.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideI18nTesting(),
        provideRouter([]),
        // a resident: what the administrator is offered besides is waste-admin.spec.ts
        {
          provide: ProfileStore,
          useValue: { profile: signal({ name: 'Borys', role: 'resident' }) },
        },
        { provide: WasteStore, useFactory: () => ({ collections: { ...days, failure, undo } }) },
      ],
    });
  });

  afterEach(() => vi.useRealTimers());

  const host = () => fixture.nativeElement as HTMLElement;
  const find = (testId: string) => host().querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  const all = (testId: string) => [
    ...host().querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`),
  ];
  const words = (element: Element | null | undefined) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

  it('shows the days to come with what is left, and those past of this year with who confirmed', async () => {
    open('2027-01-20T10:00:00');
    answer(days, [
      { date: '2026-12-28', fractions: ['bio'] },
      { date: '2027-01-04', fractions: ['mixed'] },
      CONFIRMED,
      { date: '2027-01-25', fractions: ['textiles'] },
    ]);
    await fixture.whenStable();

    expect(all('waste-day').map((day) => day.dataset['date'])).toEqual(['2027-01-25']);
    expect(words(find('waste-days-left'))).toBe('in 5 days');
    expect(all('waste-past-day').map((day) => day.dataset['date'])).toEqual([
      '2027-01-11',
      '2027-01-04',
    ]);
    expect(words(all('waste-past-day')[0])).toMatch(/Borys\s?10 Jan, 17:40$/);
    expect(words(all('waste-past-day')[1])).toContain('not confirmed');
    // a collection gone by offers nothing
    expect(find('waste-undo')).toBeNull();
  });

  it('takes a confirmation back while the strip could still ask', async () => {
    open('2027-01-10T18:00:00');
    answer(days, [CONFIRMED]);
    await fixture.whenStable();

    expect(words(find('waste-put-out'))).toContain('Put out 10 Jan, 17:40 · Borys');
    find('waste-undo')!.click();

    expect(undo).toHaveBeenCalledExactlyOnceWith('2027-01-11');
    // nothing optimistic: the page waits for the read after it
    expect(find('waste-put-out')).not.toBeNull();
  });

  it('offers no undo from 07:00 of the collection day, nor for a day nobody confirmed', async () => {
    open('2027-01-11T07:00:00');
    answer(days, [CONFIRMED]);
    await fixture.whenStable();
    expect(find('waste-put-out')).not.toBeNull();
    expect(find('waste-undo')).toBeNull();

    answer(days, [MONDAY]);
    await fixture.whenStable();
    expect(find('waste-put-out')).toBeNull();
  });

  it('tells an undo that failed at its day, and not a confirmation that failed in the strip', async () => {
    open('2027-01-10T18:00:00');
    answer(days, [CONFIRMED]);
    failure.set({ kind: 'undo', date: '2027-01-11', error: new ApiError('network', 0) });
    await fixture.whenStable();
    expect(words(find('waste-day'))).toContain('may have been taken back all the same');

    failure.set({ kind: 'putOut', date: '2027-01-11', error: new ApiError('network', 0) });
    await fixture.whenStable();
    expect(find('waste-day')!.querySelector('[role="alert"]')).toBeNull();
  });

  it('shows five days of each list, and five more with every "Show more"', async () => {
    open('2027-06-30T10:00:00');
    const month = (number: number) => String(number).padStart(2, '0');
    answer(
      days,
      Array.from({ length: 12 }, (_, index) => [
        { date: `2027-${month(index + 1)}-05`, fractions: ['bio'] },
        { date: `2027-${month(index + 1)}-20`, fractions: ['mixed'] },
      ]).flat(),
    );
    await fixture.whenStable();
    expect(all('waste-day')).toHaveLength(5);
    expect(all('waste-past-day')).toHaveLength(5);
    expect(words(find('waste-upcoming'))).toContain('Shown 5 of 12');

    find('waste-upcoming-more')!.click();
    find('waste-past-more')!.click();
    await fixture.whenStable();
    expect(all('waste-day')).toHaveLength(10);
    expect(all('waste-past-day')).toHaveLength(10);

    find('waste-past-more')!.click();
    await fixture.whenStable();
    expect(all('waste-past-day')).toHaveLength(12);
    expect(find('waste-past-more')).toBeNull();
  });

  it('tells an empty schedule from one that could not be read', async () => {
    open('2027-01-10T18:00:00');
    answer(days, []);
    await fixture.whenStable();
    expect(find('waste-empty')).not.toBeNull();

    answer(days, null);
    await fixture.whenStable();
    expect(find('waste-empty')).toBeNull();
    expect(find('waste-unreadable')).not.toBeNull();
  });

  // a database-service older than 0.31.0
  it('tells a failed call once, and draws no empty schedule for it', async () => {
    open('2027-01-10T18:00:00');
    fail(days, new ApiError('client', 404));
    await fixture.whenStable();

    expect(host().querySelectorAll('[role="alert"]')).toHaveLength(1);
    expect(find('waste-empty')).toBeNull();
    expect(find('waste-upcoming')).toBeNull();
  });

  it('prints a fraction it does not know, and says so for fractions the answer leaves out', async () => {
    open('2027-01-10T18:00:00');
    answer(days, [{ date: '2027-01-11', fractions: ['glass'] }, { date: '2027-01-25' }]);
    await fixture.whenStable();

    expect(words(all('waste-day')[0])).toContain('glass');
    expect(words(all('waste-day')[1])).toContain('fractions not known');
  });

  it('speaks Polish', async () => {
    open('2027-01-10T18:00:00');
    answer(days, [CONFIRMED]);
    await useLanguage('pl');
    await fixture.whenStable();

    expect(words(host().querySelector('h1'))).toBe('Śmieci');
    expect(words(find('waste-days-left'))).toBe('jutro');
    expect(words(find('waste-undo'))).toContain('Cofnij');
  });
});
