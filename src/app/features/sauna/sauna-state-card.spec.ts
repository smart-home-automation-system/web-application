import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';

import { FakeResource, answer, fakeResource } from '../../../testing/fake-resource';
import { provideI18nTesting } from '../../../testing/i18n';
import { Profile } from '../../core/profile/profile';
import { ProfileStore } from '../../core/profile/profile-store';
import { SaunaState } from '../../data-access/sauna/sauna-api';
import { SaunaStateCard } from './sauna-state-card';

const AURELIA: Profile = { name: 'Aurelia', role: 'admin', rooms: [] };
const END = '/home/sauna/session/end';
const READY: SaunaState = {
  temperature: 81.4,
  measuredAt: '2026-12-10T18:40:00',
  stale: false,
  session: {
    state: 'ready',
    startedAt: '2026-12-10T17:30:00',
    readyAt: '2026-12-10T18:20:00',
    peak: 81.4,
  },
};

// HAS-599: the state of the sauna, and the end of a session by hand - asked first, sent once, read back
describe('SaunaStateCard', () => {
  let profile: WritableSignal<Profile | undefined>;
  let state: FakeResource<SaunaState | null>;
  let refresh: ReturnType<typeof vi.fn<() => Promise<void>>>;
  let refreshSessions: ReturnType<typeof vi.fn<() => Promise<void>>>;
  let http: HttpTestingController;
  let fixture: ComponentFixture<SaunaStateCard>;

  beforeEach(() => {
    profile = signal<Profile | undefined>(AURELIA);
    TestBed.configureTestingModule({
      providers: [
        provideI18nTesting(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: ProfileStore, useValue: { profile, members: signal(undefined) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    refresh = vi.fn<() => Promise<void>>(() => Promise.resolve());
    refreshSessions = vi.fn<() => Promise<void>>(() => Promise.resolve());
    state = { ...fakeResource<SaunaState | null>(), refresh };
    fixture = TestBed.createComponent(SaunaStateCard);
    fixture.componentRef.setInput('resource', state);
    fixture.componentRef.setInput('refreshSessions', refreshSessions);
  });

  afterEach(() => {
    http.verify();
    fixture.destroy();
  });

  const words = (element: Element | null | undefined) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

  async function card(): Promise<HTMLElement> {
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const inWindow = async (id: string) => {
    await fixture.whenStable();
    return document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  };

  it('tells a ready sauna with its cabin and its peak, and offers the end', async () => {
    answer(state, READY);
    const shown = await card();

    expect(shown.querySelector('[data-testid="sauna-phase"]')!.getAttribute('data-phase')).toBe(
      'ready',
    );
    expect(words(shown.querySelector('[data-testid="sauna-temperature"]'))).toContain('81.4');
    expect(shown.querySelector('[data-testid="sauna-end"]')).toBeTruthy();
  });

  // HAS-602
  it('tells when a heating session is expected to be ready, and nothing when the service does not say', async () => {
    answer(state, {
      temperature: 45,
      measuredAt: '2026-12-10T17:40:00',
      stale: false,
      session: {
        state: 'heating',
        startedAt: '2026-12-10T17:30:00',
        peak: 45,
        readyForecastAt: '2026-12-10T17:48:12',
      },
    });
    let shown = await card();
    expect(words(shown.querySelector('[data-testid="sauna-forecast"]'))).toContain('17:48');

    answer(state, READY);
    shown = await card();
    expect(shown.querySelector('[data-testid="sauna-forecast"]')).toBeNull();
  });

  it('offers no end while no session is open, and tells a missing reading as none - never 0', async () => {
    answer(state, { stale: false });
    const shown = await card();

    expect(shown.querySelector('[data-testid="sauna-phase"]')!.getAttribute('data-phase')).toBe(
      'idle',
    );
    expect(words(shown.querySelector('[data-testid="sauna-temperature"]'))).not.toContain('0 °C');
    expect(shown.querySelector('[data-testid="sauna-end"]')).toBeNull();
  });

  // HAS-603: the vestibule beside the cabin - its thermometer with the age of its reading
  it('tells the vestibule beside the cabin, out of date when the service says so', async () => {
    answer(state, {
      ...READY,
      vestibule: { temperature: 9.8, measuredAt: '2026-12-10T18:39:00', stale: false },
    });
    let shown = await card();
    expect(words(shown.querySelector('[data-testid="sauna-cabin"]'))).toContain('81.4');
    expect(words(shown.querySelector('[data-testid="vestibule-temperature"]'))).toContain('9.8');
    expect(words(shown.querySelector('[data-testid="vestibule-measured"]'))).not.toContain(
      'out of date',
    );

    answer(state, {
      ...READY,
      vestibule: { temperature: 9.8, measuredAt: '2026-12-10T18:30:00', stale: true },
    });
    shown = await card();
    expect(words(shown.querySelector('[data-testid="vestibule-measured"]'))).toContain(
      'out of date',
    );
  });

  it('tells a vestibule not read yet as no reading - never 0', async () => {
    answer(state, READY);
    const shown = await card();

    expect(words(shown.querySelector('[data-testid="vestibule-temperature"]'))).toBe(
      'No reading yet',
    );
    expect(words(shown.querySelector('[data-testid="vestibule-measured"]'))).toBe('not read yet');
  });

  it('asks in a window first and sends nothing for the safe answer', async () => {
    answer(state, READY);
    (await card()).querySelector<HTMLButtonElement>('[data-testid="sauna-end"]')!.click();

    expect(await inWindow('sauna-end-question')).toBeTruthy();
    (await inWindow('confirm-cancel'))!.click();
    await fixture.whenStable();

    http.expectNone(END);
  });

  it('sends the end once for the member of the profile, then reads the sauna and the sessions again', async () => {
    answer(state, READY);
    (await card()).querySelector<HTMLButtonElement>('[data-testid="sauna-end"]')!.click();
    (await inWindow('confirm-yes'))!.click();
    await fixture.whenStable();

    const sent = http.expectOne((call) => call.url === END);
    expect(sent.request.method).toBe('POST');
    expect(sent.request.params.get('source')).toBe('dashboard');
    expect(sent.request.params.get('member')).toBe('Aurelia');
    sent.flush(null, { status: 202, statusText: 'Accepted' });
    await fixture.whenStable();

    expect(refresh).toHaveBeenCalled();
    expect(refreshSessions).toHaveBeenCalled();
  });

  it('tells the refusal of a session already over in words of its own', async () => {
    answer(state, READY);
    (await card()).querySelector<HTMLButtonElement>('[data-testid="sauna-end"]')!.click();
    (await inWindow('confirm-yes'))!.click();
    await fixture.whenStable();

    http
      .expectOne((call) => call.url === END)
      .flush(
        { errors: [{ message: 'No session', code: 'NO_SESSION' }] },
        { status: 409, statusText: 'Conflict' },
      );
    await fixture.whenStable();

    // the failure is told once the sauna was read again
    await vi.waitFor(async () =>
      expect(words((await card()).querySelector('[data-testid="sauna-end-failure"]'))).toContain(
        'No session is open',
      ),
    );
  });

  it('closes the question for good when the session ends by itself', async () => {
    answer(state, READY);
    (await card()).querySelector<HTMLButtonElement>('[data-testid="sauna-end"]')!.click();
    expect(await inWindow('sauna-end-question')).toBeTruthy();

    answer(state, { temperature: 70, stale: false });
    await fixture.whenStable();
    await vi.waitFor(() =>
      expect(document.querySelector('[data-testid="sauna-end-question"]')).toBeNull(),
    );

    http.expectNone(END);
  });
});
