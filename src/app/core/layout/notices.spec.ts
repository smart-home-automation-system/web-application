import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { Subject } from 'rxjs';

import { FakeResource, answer, fail, fakeResource } from '../../../testing/fake-resource';
import { provideI18nTesting, useLanguage } from '../../../testing/i18n';
import { Appliance, FailedAcknowledgement } from '../../data-access/appliance/appliance-api';
import { ApplianceStore } from '../../data-access/appliance/appliance-store';
import { Detector, SafetyRead, SafetyStatus } from '../../data-access/safety/safety-api';
import { SafetyStatusStore, SafetyStore } from '../../data-access/safety/safety-store';
import { FailedWasteChange, WasteCollection } from '../../data-access/waste/waste-api';
import { WasteStore } from '../../data-access/waste/waste-store';
import { DeviceCommands } from '../api/device-commands';
import { ApiError } from '../api/api-error';
import { ConnectionStore } from '../api/connection-store';
import { ProfileStore } from '../profile/profile-store';
import { AppUpdate } from '../pwa/app-update';
import { PushSubscriptionStore } from '../push/push-subscription-store';
import { ASK_AGAIN_MS, Notices } from './notices';

const STORAGE_KEY = 'smart-home.last-contact';
const NOON = new Date(2026, 9, 8, 12, 0).getTime();
const NO_ANSWER = new ApiError('network', 0);

describe('Notices', () => {
  let fixture: ComponentFixture<Notices>;
  let connection: ConnectionStore;
  const asking = signal(false);
  const refresh = vi.fn(() => Promise.resolve(true));
  const newVersion = signal(false);
  const reload = vi.fn();
  const member = signal<{ name: string } | undefined>(undefined);
  let appliances: FakeResource<readonly Appliance[] | null>;
  const acknowledgeFailure = signal<FailedAcknowledgement | undefined>(undefined);
  const acknowledge = vi.fn();
  let storesMade = 0;
  let pushes: Subject<unknown>;
  const applianceRefresh = vi.fn(() => Promise.resolve(true));
  let detectors: FakeResource<SafetyRead | null>;
  let monitor: FakeResource<SafetyStatus | null>;
  let sentToDetectors: string[];
  let safetyStoresMade = 0;
  let statusStoresMade = 0;
  let wasteDays: FakeResource<readonly WasteCollection[] | null>;
  let recipients: FakeResource<readonly string[] | null>;
  const wasteFailure = signal<FailedWasteChange | undefined>(undefined);
  const putOut = vi.fn();
  let wasteStoresMade = 0;

  function create(): void {
    TestBed.configureTestingModule({
      providers: [
        provideI18nTesting(),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: ProfileStore, useValue: { loading: asking, refresh, profile: member } },
        {
          provide: ApplianceStore,
          useFactory: () => {
            storesMade++;
            return {
              appliances: {
                ...appliances,
                refresh: applianceRefresh,
                acknowledging: signal(undefined),
                acknowledgeFailure,
                acknowledge,
              },
            };
          },
        },
        {
          provide: SafetyStore,
          useFactory: () => {
            safetyStoresMade++;
            return {
              safety: detectors,
              commands: new DeviceCommands<string>(),
              send: (id: number, command: string) => sentToDetectors.push(command + ' ' + id),
            };
          },
        },
        {
          provide: SafetyStatusStore,
          useFactory: () => {
            statusStoresMade++;
            return { status: monitor };
          },
        },
        {
          provide: WasteStore,
          useFactory: () => {
            wasteStoresMade++;
            return { collections: { ...wasteDays, failure: wasteFailure, putOut }, recipients };
          },
        },
        { provide: AppUpdate, useValue: { available: newVersion, reload } },
        { provide: PushSubscriptionStore, useValue: { messages: pushes } },
      ],
    });
    connection = TestBed.inject(ConnectionStore);
    fixture = TestBed.createComponent(Notices);
  }

  /** Two calls in a row without an answer: the house is out of reach. */
  function cutOff(): void {
    connection.failed(NO_ANSWER, Date.now());
    connection.failed(NO_ANSWER, Date.now());
  }

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function notice(name: 'offline' | 'update'): HTMLElement | null {
    return host().querySelector(`[data-testid="${name}-notice"]`);
  }

  function text(element: HTMLElement | null): string {
    return (element?.querySelector('.notice__text')?.textContent ?? '').replace(/\s+/g, ' ').trim();
  }

  function time(instant: number, options: Intl.DateTimeFormatOptions, locale = 'en-GB'): string {
    return new Intl.DateTimeFormat(locale, options).format(instant);
  }

  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEY);
    asking.set(false);
    newVersion.set(false);
    member.set(undefined);
    appliances = fakeResource();
    acknowledgeFailure.set(undefined);
    acknowledge.mockClear();
    storesMade = 0;
    pushes = new Subject<unknown>();
    applianceRefresh.mockClear();
    detectors = fakeResource();
    monitor = fakeResource();
    sentToDetectors = [];
    safetyStoresMade = 0;
    statusStoresMade = 0;
    wasteDays = fakeResource();
    recipients = fakeResource();
    wasteFailure.set(undefined);
    putOut.mockClear();
    wasteStoresMade = 0;
    refresh.mockClear();
    reload.mockClear();
    // the timers of the component and the clock; Angular keeps its own scheduling
    vi.useFakeTimers({ now: NOON, toFake: ['setInterval', 'clearInterval', 'Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.removeItem(STORAGE_KEY);
    document.querySelectorAll('.cdk-overlay-container').forEach((overlay) => overlay.remove());
  });

  // one service that hangs looks like this too, while the house is fine
  it('asks the house at once after a single call that got no answer, and shows nothing yet', async () => {
    create();
    connection.failed(NO_ANSWER, Date.now());
    await fixture.whenStable();

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(notice('offline')).toBeNull();
  });

  it('says nothing, and takes no room, while there is nothing to say', async () => {
    create();
    await fixture.whenStable();

    expect(notice('offline')).toBeNull();
    expect(notice('update')).toBeNull();
    expect(host().children).toHaveLength(0);
  });

  it('is announced by a screen reader without taking the focus', async () => {
    create();
    await fixture.whenStable();

    expect(host().getAttribute('aria-live')).toBe('polite');
  });

  describe('while the house cannot be reached', () => {
    it('says so, with the time it last answered', async () => {
      create();
      connection.succeeded();
      vi.setSystemTime(NOON + 600_000);
      cutOff();
      await fixture.whenStable();

      expect(text(notice('offline'))).toBe(
        `No connection to the house. Check the Wi-Fi or VPN. Last contact: ${time(NOON, { timeStyle: 'short' })}`,
      );
    });

    it('adds the date once the last answer is of another day', async () => {
      localStorage.setItem(STORAGE_KEY, String(NOON - 86_400_000));
      create();
      cutOff();
      await fixture.whenStable();

      expect(text(notice('offline'))).toContain(
        `Last contact: ${time(NOON - 86_400_000, { dateStyle: 'medium', timeStyle: 'short' })}`,
      );
    });

    it('names no time when the house never answered in this browser', async () => {
      create();
      cutOff();
      await fixture.whenStable();

      expect(text(notice('offline'))).toBe('No connection to the house. Check the Wi-Fi or VPN.');
    });

    it('speaks Polish, with the time in the Polish format', async () => {
      localStorage.setItem(STORAGE_KEY, String(NOON - 86_400_000));
      create();
      await useLanguage('pl');
      cutOff();
      await fixture.whenStable();

      expect(text(notice('offline'))).toBe(
        `Brak połączenia z domem. Sprawdź Wi-Fi lub VPN. Ostatnie połączenie: ${time(
          NOON - 86_400_000,
          { dateStyle: 'medium', timeStyle: 'short' },
          'pl-PL',
        )}`,
      );
    });

    it('asks the house again on request', async () => {
      create();
      cutOff();
      await fixture.whenStable();

      notice('offline')!.querySelector('button')!.click();

      expect(refresh).toHaveBeenCalledTimes(1);
    });

    // a question on its way is shared; a button that switches off under the finger loses the focus
    it('keeps the button usable while an answer is on its way', async () => {
      create();
      cutOff();
      asking.set(true);
      await fixture.whenStable();

      expect(notice('offline')!.querySelector('button')!.disabled).toBe(false);
    });

    // a page without polling would otherwise keep the banner until somebody taps it
    it('asks again by itself every half a minute, while the page is in view', async () => {
      const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      create();
      cutOff();
      await fixture.whenStable();

      vi.advanceTimersByTime(ASK_AGAIN_MS - 1);
      expect(refresh).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(refresh).toHaveBeenCalledTimes(1);

      visibility.mockReturnValue('hidden');
      vi.advanceTimersByTime(ASK_AGAIN_MS);
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('asks the moment the device is back online', async () => {
      create();
      cutOff();
      await fixture.whenStable();

      window.dispatchEvent(new Event('online'));

      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('goes with the first answer, and stops asking', async () => {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      create();
      cutOff();
      await fixture.whenStable();

      connection.succeeded();
      await fixture.whenStable();

      expect(notice('offline')).toBeNull();
      vi.advanceTimersByTime(ASK_AGAIN_MS * 3);
      expect(refresh).not.toHaveBeenCalled();
    });
  });

  it('asks nothing by itself while the house answers', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    create();
    await fixture.whenStable();

    vi.advanceTimersByTime(ASK_AGAIN_MS * 3);

    expect(refresh).not.toHaveBeenCalled();
  });

  describe('when a newer version is waiting', () => {
    it('says so and reloads on request', async () => {
      create();
      newVersion.set(true);
      await fixture.whenStable();

      expect(text(notice('update'))).toBe('A new version of the application is ready.');
      notice('update')!.querySelector('button')!.click();

      expect(reload).toHaveBeenCalledTimes(1);
    });

    it('says so next to the missing connection, not instead of it', async () => {
      create();
      newVersion.set(true);
      cutOff();
      await fixture.whenStable();

      expect(notice('offline')).toBeTruthy();
      expect(notice('update')).toBeTruthy();
    });
  });

  // HAS-282: a finished appliance waits to be emptied
  describe('when an appliance has finished', () => {
    const DRYER: Appliance = {
      id: 62,
      name: 'Dryer',
      state: 'finished',
      finishedAt: '2026-10-08T11:30:00',
      awaitingSince: '2026-10-08T11:40:00',
    };
    const WASHER: Appliance = { id: 61, name: 'Washing machine', state: 'running' };

    function applianceNotices(): HTMLElement[] {
      return [...host().querySelectorAll<HTMLElement>('[data-testid="appliance-notice"]')];
    }

    async function withProfile(): Promise<void> {
      create();
      member.set({ name: 'Ola' });
      await fixture.whenStable();
    }

    it('announces it with the time it began to wait, for a member with a profile', async () => {
      await withProfile();
      answer(appliances, [DRYER, WASHER]);
      await fixture.whenStable();

      expect(applianceNotices()).toHaveLength(1);
      expect(text(applianceNotices()[0])).toBe(
        'Finished: Dryer - waits to be emptied. Since 11:40',
      );
    });

    // a dishwasher that finished last night and still waits is not "since 23:40" of today
    it('names the date of a cycle that began to wait on another day', async () => {
      await withProfile();
      answer(appliances, [{ ...DRYER, awaitingSince: '2026-10-07T23:40:00' }]);
      await fixture.whenStable();

      expect(text(applianceNotices()[0])).toBe(
        `Finished: Dryer - waits to be emptied. Since ${time(
          new Date(2026, 9, 7, 23, 40).getTime(),
          { dateStyle: 'medium', timeStyle: 'short' },
        )}`,
      );
    });

    // the name is the registry's: a text with braces in it is printed, never substituted
    it('prints the name of the appliance as it is', async () => {
      await withProfile();
      answer(appliances, [{ ...DRYER, name: '{{ name }}' }]);
      await fixture.whenStable();

      expect(text(applianceNotices()[0])).toContain('Finished: {{ name }} - waits to be emptied.');
    });

    it('goes with the profile', async () => {
      await withProfile();
      answer(appliances, [DRYER]);
      await fixture.whenStable();

      member.set(undefined);
      await fixture.whenStable();

      expect(applianceNotices()).toHaveLength(0);
    });

    // the pages around the profiles: the appliances are not even asked for
    it('says nothing, and asks nothing, without a profile', async () => {
      create();
      await fixture.whenStable();

      expect(storesMade).toBe(0);
      expect(applianceNotices()).toHaveLength(0);
    });

    // HAS-347: as the member of the profile, whom the household messages then name
    it('acknowledges it on request, as the member of the profile', async () => {
      await withProfile();
      answer(appliances, [DRYER]);
      await fixture.whenStable();

      applianceNotices()[0].querySelector<HTMLButtonElement>('button')!.click();

      expect(acknowledge).toHaveBeenCalledWith(62, 'Ola');
    });

    // HAS-346: the administrator stops the reminders without claiming the chore; nobody else sees it
    it('offers the administrator alone to mute the reminders, without a member', async () => {
      await withProfile();
      answer(appliances, [DRYER]);
      await fixture.whenStable();

      expect(
        applianceNotices()[0].querySelector('[data-testid="appliance-notice-mute"]'),
      ).toBeNull();

      member.set({ name: 'Ola', role: 'admin' } as { name: string });
      await fixture.whenStable();
      applianceNotices()[0]
        .querySelector<HTMLButtonElement>('[data-testid="appliance-notice-mute"]')!
        .click();

      expect(acknowledge).toHaveBeenCalledWith(62);
    });

    it('tells an acknowledgement that got no answer as one that may have been carried out', async () => {
      await withProfile();
      answer(appliances, [DRYER]);
      acknowledgeFailure.set({ id: 62, error: NO_ANSWER });
      await fixture.whenStable();

      expect(
        applianceNotices()[0].querySelector('[data-testid="appliance-notice-failure"]')
          ?.textContent,
      ).toContain('may have been marked all the same');
    });

    it('goes for this visit when closed, and comes back with the next finished cycle', async () => {
      await withProfile();
      answer(appliances, [DRYER]);
      await fixture.whenStable();

      applianceNotices()[0].querySelectorAll<HTMLButtonElement>('button')[1].click();
      await fixture.whenStable();
      expect(applianceNotices()).toHaveLength(0);

      answer(appliances, [{ ...DRYER, awaitingSince: '2026-10-08T15:10:00' }]);
      await fixture.whenStable();
      expect(applianceNotices()).toHaveLength(1);
    });

    // HAS-284: a push that arrives while the application is open is told by the strip at once
    it('asks for the appliances again when a push arrives while the application is open', async () => {
      await withProfile();
      pushes.next({ notification: { title: 'Dryer' } });

      expect(applianceRefresh).toHaveBeenCalledTimes(1);
    });

    // the strip would tell a state the service may no longer have
    it('says nothing while the call of the appliances fails', async () => {
      await withProfile();
      answer(appliances, [DRYER]);
      fail(appliances, new ApiError('server', 502));
      await fixture.whenStable();

      expect(applianceNotices()).toHaveLength(0);
    });
  });

  // HAS-469: a fire alarm - a red strip per detector in alarm on every page, for every member with a profile
  describe('when a detector is in alarm', () => {
    const SINCE = '2026-10-08T11:58:00';
    const KITCHEN: Detector = {
      id: 71,
      name: 'Smoke detector',
      room: 'kitchen',
      alarm: { value: true, since: SINCE },
      muted: { value: false, since: SINCE },
    };
    const OFFICE: Detector = { id: 72, name: 'Office', room: 'office', alarm: { value: false } };

    function fireNotices(): HTMLElement[] {
      return [...host().querySelectorAll<HTMLElement>('[data-testid="fire-notice"]')];
    }

    async function as(role: 'admin' | 'resident'): Promise<void> {
      create();
      member.set({ name: 'Ola', role } as { name: string });
      await fixture.whenStable();
    }

    it('names the room and the detector, for a resident with no mute and no close', async () => {
      await as('resident');
      answer(detectors, { detectors: [KITCHEN, OFFICE] });
      await fixture.whenStable();

      expect(fireNotices()).toHaveLength(1);
      expect(text(fireNotices()[0])).toBe('Fire alarm kitchen · Smoke detector');
      expect(fireNotices()[0].querySelector('button')).toBeNull();
      // a strip of the notices, never a second alert of the page
      expect(fireNotices()[0].getAttribute('role')).toBeNull();
    });

    it('offers the administrator the mute, after a question', async () => {
      await as('admin');
      answer(detectors, { detectors: [KITCHEN] });
      await fixture.whenStable();

      fireNotices()[0]
        .querySelector<HTMLButtonElement>('[data-testid="fire-notice-mute"]')!
        .click();
      await vi.waitFor(() =>
        expect(document.querySelector('[data-testid="safety-question"]')).not.toBeNull(),
      );
      expect(sentToDetectors).toEqual([]);
      document.querySelector<HTMLButtonElement>('[data-testid="confirm-yes"]')!.click();
      await fixture.whenStable();

      expect(sentToDetectors).toEqual(['mute 71']);
    });

    it('says that a detector is muted, and offers no mute then', async () => {
      await as('admin');
      answer(detectors, { detectors: [{ ...KITCHEN, muted: { value: true, since: SINCE } }] });
      await fixture.whenStable();

      expect(text(fireNotices()[0])).toBe('Fire alarm kitchen · Smoke detector muted');
      expect(fireNotices()[0].querySelector('[data-testid="fire-notice-mute"]')).toBeNull();
    });

    // the strip would tell an alarm the service may no longer have
    it('says nothing while the call of the detectors fails, nor without a profile', async () => {
      create();
      await fixture.whenStable();
      expect(safetyStoresMade).toBe(0);

      member.set({ name: 'Ola' });
      answer(detectors, { detectors: [KITCHEN] });
      fail(detectors, new ApiError('server', 502));
      await fixture.whenStable();

      expect(fireNotices()).toHaveLength(0);
    });

    it('tells the administrator alone of a silent base, and asks a resident nothing of the monitor', async () => {
      await as('resident');
      answer(monitor, { bases: [{ stationSerial: 'SBS50ABCDEF01', silent: true }] });
      await fixture.whenStable();
      expect(statusStoresMade).toBe(0);
      expect(host().querySelector('[data-testid="safety-base-notice"]')).toBeNull();

      member.set({ name: 'Ola', role: 'admin' } as { name: string });
      await fixture.whenStable();

      expect(statusStoresMade).toBe(1);
      expect(text(host().querySelector('[data-testid="safety-base-notice"]'))).toBe(
        'The base station of the smoke detectors has not been heard for long: SBS50ABCDEF01',
      );
    });
  });

  // HAS-627: the waste to put out - the recipients alone, from noon of the day before until 07:00 of the collection
  describe('the waste', () => {
    const MONDAY = '2027-01-11';

    /** Aurelia, a recipient, with a collection on Monday 11 January, at this time of the house (UTC+1 then). */
    async function at(houseTime: string, name = 'aurelia'): Promise<void> {
      vi.setSystemTime(new Date(houseTime + '+01:00'));
      member.set({ name });
      create();
      answer(wasteDays, [{ date: MONDAY, fractions: ['bio', 'mixed', 'selective'] }]);
      answer(recipients, ['Aurelia']);
      await fixture.whenStable();
    }

    const strip = () => host().querySelector<HTMLElement>('[data-testid="waste-notice"]');
    const press = (testId: string) =>
      strip()!
        .querySelector<HTMLButtonElement>('[data-testid="' + testId + '"]')!
        .click();

    it('names the fractions of tomorrow, and sends the confirmation of the member at once', async () => {
      await at('2027-01-10T18:00:00');

      expect(text(strip())).toBe('Collection tomorrow: mixed waste, bio and recycling bags');
      press('waste-notice-confirm');

      expect(putOut).toHaveBeenCalledExactlyOnceWith(MONDAY, 'aurelia');
      // nothing optimistic: the strip waits for the read after it
      expect(strip()).not.toBeNull();

      answer(wasteDays, [{ date: MONDAY, putOutAt: '2027-01-10T18:00:05', putOutBy: 'Aurelia' }]);
      await fixture.whenStable();
      expect(strip()).toBeNull();
    });

    it('says today after midnight', async () => {
      await at('2027-01-11T06:59:00');

      expect(text(strip())).toContain('Collection today:');
    });

    it.each([
      ['on the Saturday of the advance reminder', '2027-01-09T18:00:00'],
      ['before noon of the day before', '2027-01-10T11:59:00'],
      ['from 07:00 of the collection day', '2027-01-11T07:00:00'],
    ])('stays away %s', async (_when, houseTime) => {
      await at(houseTime);

      expect(strip()).toBeNull();
    });

    it('stays away from a member who is no recipient, and while the recipients are not known', async () => {
      await at('2027-01-10T18:00:00', 'Damian');
      expect(strip()).toBeNull();

      member.set({ name: 'Aurelia' });
      recipients.value.set(undefined);
      await fixture.whenStable();
      expect(strip()).toBeNull();
    });

    it('says nothing while the days cannot be read - somebody may have confirmed since', async () => {
      await at('2027-01-10T18:00:00');
      fail(wasteDays, new ApiError('server', 502));
      await fixture.whenStable();

      expect(strip()).toBeNull();
    });

    it('tells a confirmation that failed in the strip', async () => {
      await at('2027-01-10T18:00:00');
      wasteFailure.set({ kind: 'putOut', date: MONDAY, error: NO_ANSWER });
      await fixture.whenStable();

      expect(strip()!.querySelector('[data-testid="waste-notice-failure"]')?.textContent).toContain(
        'may have been saved all the same',
      );
    });

    // the service is down: a strip that went now would read as a confirmation carried out
    it('stays with the failure when the read after a failed confirmation fails too', async () => {
      await at('2027-01-10T18:00:00');
      wasteFailure.set({ kind: 'putOut', date: MONDAY, error: new ApiError('server', 502) });
      fail(wasteDays, new ApiError('server', 502));
      await fixture.whenStable();

      expect(strip()!.querySelector('[data-testid="waste-notice-failure"]')).not.toBeNull();
    });

    it('closed, stays away for this visit from that collection alone', async () => {
      await at('2027-01-10T18:00:00');
      strip()!.querySelector<HTMLButtonElement>('.notice__close')!.click();
      await fixture.whenStable();
      expect(strip()).toBeNull();
      expect(putOut).not.toHaveBeenCalled();

      vi.setSystemTime(new Date('2027-01-24T18:00:00+01:00'));
      vi.advanceTimersByTime(60_000);
      answer(wasteDays, [{ date: MONDAY }, { date: '2027-01-25', fractions: ['bio'] }]);
      await fixture.whenStable();
      expect(text(strip())).toBe('Collection tomorrow: bio');
    });

    it('asks for nothing without a profile', async () => {
      create();
      await fixture.whenStable();

      expect(wasteStoresMade).toBe(0);
    });
  });
});
