import { getDebugNode, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { MatDatepickerInput, MatDatepickerInputEvent } from '@angular/material/datepicker';
import { provideRouter } from '@angular/router';

import { FakeResource, answer, fakeResource } from '../../../testing/fake-resource';
import { provideI18nTesting } from '../../../testing/i18n';
import { ApiError } from '../../core/api/api-error';
import { ChangeOutcome } from '../../core/api/registry-changes';
import { ProfileStore } from '../../core/profile/profile-store';
import { WasteCollection } from '../../data-access/waste/waste-api';
import { WasteStore } from '../../data-access/waste/waste-store';
import { WastePage } from './waste-page';

const MONDAY: WasteCollection = { date: '2027-01-11', fractions: ['mixed', 'bio'] };
const LATER: WasteCollection = { date: '2027-01-25', fractions: ['textiles'] };
const CARRIED_OUT: ChangeOutcome = { carriedOut: true };
const NO_ANSWER: ChangeOutcome = { carriedOut: false, failure: new ApiError('network', 0) };
const refusedWith = (code: string, status = 400): ChangeOutcome => ({
  carriedOut: false,
  failure: new ApiError('client', status, [{ message: 'no', code }]),
});

// HAS-628: the corrections of the schedule and the recipients, offered to the administrator alone
describe('the waste administration', () => {
  let days: FakeResource<readonly WasteCollection[] | null>;
  let recipients: FakeResource<readonly string[] | null>;
  const profile = signal<{ name: string; role: string } | undefined>(undefined);
  const members = signal<readonly { name: string }[] | undefined>(undefined);
  const membersError = signal<ApiError | undefined>(undefined);
  const refreshMembers = vi.fn(() => Promise.resolve(true));
  const setDay = vi.fn<(date: string, fractions: readonly string[]) => Promise<ChangeOutcome>>();
  const removeDay = vi.fn<(date: string) => Promise<ChangeOutcome>>();
  const replace = vi.fn<(names: readonly string[]) => Promise<ChangeOutcome>>();
  const editing = signal(false);
  const changing = signal<unknown>(undefined);
  let fixture: ComponentFixture<WastePage>;

  beforeEach(async () => {
    vi.useFakeTimers({
      now: new Date('2027-01-08T10:00:00+01:00'),
      toFake: ['Date', 'setInterval', 'clearInterval'],
    });
    days = fakeResource();
    recipients = fakeResource();
    profile.set({ name: 'Aurelia', role: 'admin' });
    members.set([{ name: 'Aurelia' }, { name: 'Borys' }, { name: 'Celina' }]);
    membersError.set(undefined);
    editing.set(false);
    changing.set(undefined);
    refreshMembers.mockClear();
    for (const write of [setDay, removeDay, replace]) {
      write.mockReset().mockResolvedValue(CARRIED_OUT);
    }
    TestBed.configureTestingModule({
      providers: [
        provideI18nTesting(),
        provideRouter([]),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        {
          provide: ProfileStore,
          useValue: { profile, members, error: membersError, refresh: refreshMembers },
        },
        {
          provide: WasteStore,
          useFactory: () => ({
            collections: {
              ...days,
              failure: signal(undefined),
              changing,
              editing,
              setDay,
              removeDay,
            },
            recipients: { ...recipients, changing: signal(false), replace },
          }),
        },
      ],
    });
    fixture = TestBed.createComponent(WastePage);
    answer(days, [MONDAY, LATER]);
    answer(recipients, ['Aurelia']);
    await settled();
  });

  afterEach(() => {
    TestBed.inject(MatDialog).closeAll();
    vi.useRealTimers();
  });

  async function settled(): Promise<void> {
    await fixture.whenStable();
    await Promise.resolve();
    await fixture.whenStable();
  }

  // the windows are outside the fixture
  const find = (testId: string) =>
    document.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`);
  const words = (element: Element | null | undefined) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const box = (attribute: string, value: string) =>
    document.querySelector<HTMLInputElement>(`[data-${attribute}="${value}"] input`)!;

  async function press(testId: string): Promise<void> {
    find(testId)!.click();
    await settled();
  }

  async function tick(attribute: string, value: string): Promise<void> {
    box(attribute, value).click();
    await settled();
  }

  async function answerQuestion(answered: boolean): Promise<void> {
    TestBed.inject(MatDialog).openDialogs[0].close(answered);
    await settled();
  }

  /** The day picked on the calendar: the field is never typed in. */
  async function pick(day: Date): Promise<void> {
    const field = getDebugNode(find('waste-day-date')!)!.injector.get(MatDatepickerInput<Date>);
    field.dateChange.emit(new MatDatepickerInputEvent(field, find('waste-day-date')!));
    field.value = day;
    field.dateChange.emit(new MatDatepickerInputEvent(field, find('waste-day-date')!));
    await settled();
  }

  it('is not offered to a resident, nor is the list of the recipients', async () => {
    profile.set({ name: 'Borys', role: 'resident' });
    await settled();

    for (const testId of ['waste-add', 'waste-change', 'waste-remove', 'waste-recipients']) {
      expect(find(testId), testId).toBeNull();
    }
    expect(find('waste-guide')).not.toBeNull();
    expect(words(fixture.nativeElement as Element)).not.toContain('Recipients of the reminders');
  });

  it('offers no new day while the schedule was not read: it could be there already', async () => {
    answer(days, null);
    await settled();

    expect(find('waste-add')).toBeNull();
  });

  it('offers a new day over an empty schedule', async () => {
    answer(days, []);
    await settled();

    expect(find('waste-add')!.disabled).toBe(false);
    expect(find('waste-recipients')).not.toBeNull();
  });

  it('offers no correction while a write is on its way', async () => {
    changing.set({ kind: 'undo', date: MONDAY.date });
    await settled();

    expect(find('waste-add')!.disabled).toBe(true);
    expect(find('waste-change')!.disabled).toBe(true);
    expect(find('waste-remove')!.disabled).toBe(true);
  });

  describe('the window of a day', () => {
    it('asks for a date and a fraction before anything is sent', async () => {
      await press('waste-add');
      expect(find('waste-day-problems')).toBeNull();
      await press('waste-day-save');

      expect(words(find('waste-day-problems'))).toBe(
        'Choose the collection day.Choose at least one fraction.',
      );
      expect(setDay).not.toHaveBeenCalled();
    });

    it('adds the day picked, with the fractions in their order', async () => {
      await press('waste-add');
      await pick(new Date(2027, 1, 8));
      await tick('fraction', 'bio');
      await tick('fraction', 'mixed');
      await press('waste-day-save');

      expect(setDay).toHaveBeenCalledExactlyOnceWith('2027-02-08', ['mixed', 'bio']);
      expect(find('waste-day-form')).toBeNull();
    });

    it('refuses a day that is in the schedule, which a save would replace unseen', async () => {
      await press('waste-add');
      await pick(new Date(2027, 0, 25));
      await tick('fraction', 'bio');
      expect(words(find('waste-day-problems'))).toContain('in the schedule already');
      await press('waste-day-save');

      expect(setDay).not.toHaveBeenCalled();
    });

    it('changes the fractions of a stored day, and keeps one it does not know', async () => {
      answer(days, [{ date: MONDAY.date, fractions: ['mixed', 'glass'] }]);
      await settled();
      await press('waste-change');
      expect(box('fraction', 'mixed').checked).toBe(true);
      expect(box('fraction', 'glass').checked).toBe(true);
      await tick('fraction', 'bio');
      await press('waste-day-save');

      expect(setDay).toHaveBeenCalledExactlyOnceWith(MONDAY.date, ['mixed', 'bio', 'glass']);
    });

    it('closes without a call when nothing was changed', async () => {
      await press('waste-change');
      await press('waste-day-save');

      expect(setDay).not.toHaveBeenCalled();
      expect(find('waste-day-form')).toBeNull();
    });

    it('stays with what was chosen when the service refuses, and says why', async () => {
      setDay.mockResolvedValue(refusedWith('INVALID_WASTE_SCHEDULE'));
      await press('waste-change');
      await tick('fraction', 'bio');
      await press('waste-day-save');

      expect(words(find('waste-day-failure'))).toContain('The schedule refused this day');
      expect(box('fraction', 'bio').checked).toBe(false);
    });

    it('says that a change without an answer may have been saved', async () => {
      setDay.mockResolvedValue(NO_ANSWER);
      await press('waste-change');
      await tick('fraction', 'bio');
      await press('waste-day-save');

      expect(words(find('waste-day-failure'))).toContain('may have been saved all the same');
    });

    // the read after it may have failed too: the list on screen says nothing of what is stored
    it('sends the old fractions again after a save without an answer', async () => {
      setDay.mockResolvedValueOnce(NO_ANSWER);
      await press('waste-change');
      await tick('fraction', 'bio');
      await press('waste-day-save');
      await tick('fraction', 'bio');
      await press('waste-day-save');

      expect(setDay).toHaveBeenLastCalledWith(MONDAY.date, ['mixed', 'bio']);
      expect(setDay).toHaveBeenCalledTimes(2);
      expect(find('waste-day-form')).toBeNull();
    });

    it('closes when a change without an answer reads as asked', async () => {
      setDay.mockImplementation((date, fractions) => {
        answer(days, [{ date, fractions }, LATER]);
        return Promise.resolve(NO_ANSWER);
      });
      await press('waste-change');
      await tick('fraction', 'bio');
      await press('waste-day-save');

      expect(find('waste-day-form')).toBeNull();
    });
  });

  describe('a removal', () => {
    it('asks first, with the day named, and sends nothing for a no', async () => {
      await press('waste-remove');
      expect(words(document.querySelector('mat-dialog-container'))).toContain('Monday 11 January');
      await answerQuestion(false);

      expect(removeDay).not.toHaveBeenCalled();
    });

    it('is sent for a yes', async () => {
      await press('waste-remove');
      await answerQuestion(true);

      expect(removeDay).toHaveBeenCalledExactlyOnceWith(MONDAY.date);
      expect(find('waste-remove-failure')).toBeNull();
    });

    it('of a day somebody else removed before is no failure', async () => {
      removeDay.mockResolvedValue(refusedWith('NOT_FOUND_WASTE_COLLECTION', 404));
      await press('waste-remove');
      await answerQuestion(true);

      expect(find('waste-remove-failure')).toBeNull();
    });

    it('that failed is told at its day', async () => {
      removeDay.mockResolvedValue(NO_ANSWER);
      await press('waste-remove');
      await answerQuestion(true);

      expect(words(find('waste-remove-failure'))).toContain('may have been removed all the same');
      expect(find('waste-remove-failure')!.closest<HTMLElement>('li')!.dataset['date']).toBe(
        MONDAY.date,
      );
    });
  });

  describe('the recipients', () => {
    const listed = () =>
      [...document.querySelectorAll('[data-testid="waste-recipient"]')].map(words);

    it('tells nobody from a list that is not known, which cannot be changed', async () => {
      answer(recipients, []);
      await settled();
      expect(find('waste-recipients-none')).not.toBeNull();
      expect(find('waste-recipients-change')!.disabled).toBe(false);

      answer(recipients, null);
      await settled();
      expect(find('waste-recipients-none')).toBeNull();
      expect(find('waste-recipients-unknown')).not.toBeNull();
      expect(find('waste-recipients-change')!.disabled).toBe(true);
    });

    it('marks one switched off, only once the members are known', async () => {
      members.set(undefined);
      answer(recipients, ['Aurelia', 'Emil']);
      await settled();
      expect(listed()).toEqual(['Aurelia', 'Emil']);

      members.set([{ name: 'Aurelia' }]);
      await settled();
      expect(listed()).toEqual(['Aurelia', 'Emil (switched off, gets none)']);
    });

    it('are the active members ticked, sent as a whole', async () => {
      await press('waste-recipients-change');
      expect(refreshMembers).toHaveBeenCalled();
      expect(box('member', 'Aurelia').checked).toBe(true);
      expect(box('member', 'Borys').checked).toBe(false);
      await tick('member', 'Borys');
      await press('waste-recipients-save');

      expect(replace).toHaveBeenCalledExactlyOnceWith(['Aurelia', 'Borys']);
      expect(find('waste-recipients-form')).toBeNull();
    });

    it('are not sent when nothing was changed', async () => {
      await press('waste-recipients-change');
      await press('waste-recipients-save');

      expect(replace).not.toHaveBeenCalled();
      expect(find('waste-recipients-form')).toBeNull();
    });

    it('lose the one switched off with a save, which the window says first', async () => {
      answer(recipients, ['Aurelia', 'Emil']);
      await settled();
      await press('waste-recipients-change');
      expect(words(find('waste-recipients-leaving'))).toContain('Emil');
      await press('waste-recipients-save');

      expect(replace).toHaveBeenCalledExactlyOnceWith(['Aurelia']);
    });

    it('may be nobody, which the window says', async () => {
      await press('waste-recipients-change');
      await tick('member', 'Aurelia');
      expect(find('waste-recipients-nobody')).not.toBeNull();
      await press('waste-recipients-save');

      expect(replace).toHaveBeenCalledExactlyOnceWith([]);
    });

    it('cannot be saved while the members are not known: the list would be emptied', async () => {
      members.set(undefined);
      membersError.set(new ApiError('network', 0));
      await settled();
      await press('waste-recipients-change');

      expect(find('waste-recipients-save')!.disabled).toBe(true);
      expect(words(find('waste-recipients-form'))).toContain('household could not be read');
    });

    it('are sent as they were after a save without an answer', async () => {
      replace.mockResolvedValueOnce(NO_ANSWER);
      await press('waste-recipients-change');
      await tick('member', 'Borys');
      await press('waste-recipients-save');
      await tick('member', 'Borys');
      await press('waste-recipients-save');

      expect(replace).toHaveBeenLastCalledWith(['Aurelia']);
      expect(replace).toHaveBeenCalledTimes(2);
      expect(find('waste-recipients-form')).toBeNull();
    });

    it('stay as chosen in the window when the service refuses them', async () => {
      replace.mockResolvedValue(refusedWith('INVALID_WASTE_RECIPIENTS'));
      await press('waste-recipients-change');
      await tick('member', 'Celina');
      await press('waste-recipients-save');

      expect(words(find('waste-recipients-failure'))).toContain('The list was refused');
      expect(box('member', 'Celina').checked).toBe(true);
    });
  });
});
