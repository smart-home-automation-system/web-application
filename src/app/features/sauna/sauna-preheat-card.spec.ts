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
import { SaunaPreheatCard } from './sauna-preheat-card';

const AURELIA: Profile = { name: 'Aurelia', role: 'admin', rooms: [] };
const PREHEAT = '/home/sauna/preheat';
const AUTOMATION = '/home/sauna/preheat/automation';
const OFF: SaunaState = {
  preheat: { reachable: true, on: false, power: 0, automation: { enabled: true, automatic: true } },
};
const ON: SaunaState = {
  preheat: {
    reachable: true,
    on: true,
    power: 2012.4,
    since: '2026-12-11T08:00:00',
    reason: 'manual',
    endsAt: '2026-12-11T10:00:00',
    safetyOffAt: '2026-12-11T10:15:00',
    automation: { enabled: true, automatic: true },
  },
};

// HAS-599 with HAS-595 / HAS-596: the preheat plug - on after a question, off at once, the automation read back
describe('SaunaPreheatCard', () => {
  let profile: WritableSignal<Profile | undefined>;
  let state: FakeResource<SaunaState | null>;
  let refresh: ReturnType<typeof vi.fn<() => Promise<void>>>;
  let http: HttpTestingController;
  let fixture: ComponentFixture<SaunaPreheatCard>;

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
    state = { ...fakeResource<SaunaState | null>(), refresh };
    fixture = TestBed.createComponent(SaunaPreheatCard);
    fixture.componentRef.setInput('resource', state);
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

  const press = async (id: 'power-on' | 'power-off') =>
    (await card()).querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)!.click();

  it('tells a plug on by hand with its draw, its end and the timer of the plug', async () => {
    answer(state, ON);
    const shown = await card();

    expect(shown.querySelector('[data-testid="preheat-state"]')!.getAttribute('data-power')).toBe(
      'on',
    );
    expect(words(shown.querySelector('[data-testid="preheat-draw"]'))).toBe('2,012 W');
    expect(words(shown.querySelector('[data-testid="preheat-reason"]'))).toBe('by hand');
    expect(shown.querySelector('[data-testid="preheat-ends-at"]')).toBeTruthy();
    expect(shown.querySelector('[data-testid="preheat-safety"]')).toBeTruthy();
    expect(shown.querySelector('[data-testid="preheat-explain"]')).toBeTruthy();
  });

  it('tells a plug that does not answer as not known - never off', async () => {
    answer(state, { preheat: { reachable: false, automation: { enabled: true } } });
    const shown = await card();

    expect(shown.querySelector('[data-testid="preheat-state"]')!.getAttribute('data-power')).toBe(
      'unknown',
    );
    expect(shown.querySelector('[data-testid="preheat-unreachable"]')).toBeTruthy();
    expect(words(shown.querySelector('[data-testid="preheat-draw"]'))).toBe('not known');
  });

  it('says a service without the plug has none, and offers no command', async () => {
    answer(state, { temperature: 20 });
    const shown = await card();

    expect(shown.querySelector('[data-testid="preheat-missing"]')).toBeTruthy();
    expect(shown.querySelector('[data-testid="power-on"]')).toBeNull();
  });

  it('asks before on and sends nothing for the safe answer', async () => {
    answer(state, OFF);
    await press('power-on');

    expect(await inWindow('preheat-question')).toBeTruthy();
    (await inWindow('confirm-cancel'))!.click();
    await fixture.whenStable();

    http.expectNone((call) => call.url === PREHEAT);
  });

  it('sends on once for the member of the profile after the question, then reads the sauna again', async () => {
    answer(state, OFF);
    await press('power-on');
    (await inWindow('confirm-yes'))!.click();

    const sent = await vi.waitFor(() => http.expectOne((call) => call.url === PREHEAT));
    expect(sent.request.method).toBe('POST');
    expect(sent.request.params.get('state')).toBe('on');
    expect(sent.request.params.get('source')).toBe('dashboard');
    expect(sent.request.params.get('member')).toBe('Aurelia');
    sent.flush(null, { status: 202, statusText: 'Accepted' });

    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('sends off at once, with no question', async () => {
    answer(state, ON);
    await press('power-off');

    expect(document.querySelector('[data-testid="preheat-question"]')).toBeNull();
    const sent = await vi.waitFor(() => http.expectOne((call) => call.url === PREHEAT));
    expect(sent.request.params.get('state')).toBe('off');
    sent.flush(null, { status: 202, statusText: 'Accepted' });
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('closes the question for good when the plug reads on anyway', async () => {
    answer(state, OFF);
    await press('power-on');
    expect(await inWindow('preheat-question')).toBeTruthy();

    answer(state, ON);
    await fixture.whenStable();
    await vi.waitFor(() =>
      expect(document.querySelector('[data-testid="preheat-question"]')).toBeNull(),
    );

    http.expectNone((call) => call.url === PREHEAT);
  });

  it('switches the automation once, reads it back, and never flips the switch by itself', async () => {
    answer(state, OFF);
    const shown = await card();
    const toggle = shown.querySelector<HTMLButtonElement>(
      '[data-testid="preheat-automation"] button',
    )!;
    expect(toggle.getAttribute('aria-checked')).toBe('true');

    toggle.click();
    await fixture.whenStable();
    const sent = http.expectOne((call) => call.url === AUTOMATION);
    expect(sent.request.method).toBe('PUT');
    expect(sent.request.body).toEqual({ enabled: false });
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    sent.flush({ enabled: false, automatic: true });

    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('tells a failed switch of the automation, next to the state the service gives', async () => {
    answer(state, OFF);
    (await card())
      .querySelector<HTMLButtonElement>('[data-testid="preheat-automation"] button')!
      .click();
    await fixture.whenStable();
    http
      .expectOne((call) => call.url === AUTOMATION)
      .flush(
        { errors: [{ message: 'No value', code: 'INVALID_AUTOMATION' }] },
        { status: 400, statusText: 'Bad Request' },
      );

    await vi.waitFor(async () =>
      expect(words(await card())).toContain('The automation was not switched.'),
    );
  });

  it('tells the trial mode of the automation, and no switch against a service before 0.6.0', async () => {
    answer(state, {
      preheat: { reachable: true, on: false, automation: { enabled: true, automatic: false } },
    });
    expect((await card()).querySelector('[data-testid="preheat-dry-run"]')).toBeTruthy();

    answer(state, { preheat: { reachable: true, on: false } });
    const shown = await card();
    expect(shown.querySelector('[data-testid="preheat-automation"]')).toBeNull();
    expect(shown.querySelector('[data-testid="preheat-automation-missing"]')).toBeTruthy();
  });
});
