import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { of, throwError } from 'rxjs';

import { FakeResource, answer, fail, fakeResource } from '../../../testing/fake-resource';
import { provideI18nTesting } from '../../../testing/i18n';
import { ApiError } from '../../core/api/api-error';
import { MediaApi, TreadmillStatus } from '../../data-access/media/media-api';
import { TreadmillRule } from './treadmill-rule';

const FOLLOWING: TreadmillStatus = {
  powered: true,
  working: false,
  power: 3.1,
  readAt: '2026-12-04T10:00:00',
  todaySeconds: 3_600,
  rule: {
    automation: true,
    phase: 'following',
    since: '2026-12-04T09:02:00',
    offAt: '2026-12-04T10:06:00',
  },
};

// HAS-539: the television rule of the treadmill (media-service >= 0.9.0) - a card of its own: why the television is on
// and the switch of the rule, written alone and read back, never flipped by itself
describe('TreadmillRule', () => {
  let treadmill: FakeResource<TreadmillStatus | null>;
  let refreshed: ReturnType<typeof vi.fn<() => Promise<void>>>;
  let saveTreadmillAutomation: ReturnType<typeof vi.fn>;
  let fixture: ComponentFixture<TreadmillRule>;

  beforeEach(() => {
    vi.useFakeTimers({ now: Date.parse('2026-12-04T09:00:00Z'), toFake: ['Date'] });
    refreshed = vi.fn<() => Promise<void>>(() => Promise.resolve());
    treadmill = { ...fakeResource<TreadmillStatus | null>(), refresh: refreshed };
    saveTreadmillAutomation = vi.fn(() => of(undefined));
    TestBed.configureTestingModule({
      providers: [
        provideI18nTesting(),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: MediaApi, useValue: { saveTreadmillAutomation } },
      ],
    });
    fixture = TestBed.createComponent(TreadmillRule);
    fixture.componentRef.setInput('treadmill', treadmill);
  });

  afterEach(() => vi.useRealTimers());

  const page = () => fixture.nativeElement as HTMLElement;
  const words = (element: Element | null | undefined) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const byId = (id: string) => page().querySelector<HTMLElement>(`[data-testid="${id}"]`);

  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function flip(): Promise<void> {
    byId('treadmill-switch')!.querySelector('button')!.click();
    await settle();
  }

  it('shows a progress bar until the first answer, and no switch', async () => {
    await settle();

    expect(page().querySelector('mat-progress-bar')).toBeTruthy();
    expect(byId('treadmill-switch')).toBeNull();
  });

  it('tells why the television is on and when it goes off', async () => {
    answer(treadmill, FOLLOWING);
    await settle();

    expect(byId('treadmill-rule')?.getAttribute('data-phase')).toBe('following');
    expect(words(byId('treadmill-lead'))).toBe('The television was switched on by the treadmill.');
    expect(words(byId('treadmill-since'))).toBe('Treadmill switched on at 09:02');
    expect(words(byId('treadmill-off-at'))).toBe(
      'The television goes off at 10:06 unless the belt runs again - and the plug of the treadmill right after it.',
    );
    expect(byId('treadmill-switch')!.querySelector('button')!.getAttribute('aria-checked')).toBe(
      'true',
    );
  });

  // HAS-585 (media-service >= 0.11.0): the television is off, the plug of the treadmill is next - no off time left
  it('tells that the plug of the treadmill goes off after its television', async () => {
    answer(treadmill, {
      rule: { automation: true, phase: 'switching plug off', since: '2026-12-04T09:02:00' },
    });
    await settle();

    expect(byId('treadmill-rule')?.getAttribute('data-phase')).toBe('switchingPlugOff');
    expect(words(byId('treadmill-lead'))).toBe(
      'The television is off - the plug of the treadmill goes off in a moment.',
    );
    expect(words(byId('treadmill-since'))).toBe('Treadmill switched on at 09:02');
    expect(byId('treadmill-off-at')).toBeNull();
  });

  it('says the rule is switched off, with no times', async () => {
    answer(treadmill, { rule: { automation: false, phase: 'idle' } });
    await settle();

    expect(words(byId('treadmill-lead'))).toBe(
      'Switched off - the treadmill does not control the television.',
    );
    expect(byId('treadmill-since')).toBeNull();
    expect(byId('treadmill-off-at')).toBeNull();
    expect(byId('treadmill-switch')!.querySelector('button')!.getAttribute('aria-checked')).toBe(
      'false',
    );
  });

  // a media-service before 0.9.0 answers without the rule: missing is never off, nothing to switch
  it('offers no switch for an answer without the rule', async () => {
    answer(treadmill, { todaySeconds: 0 });
    await settle();

    expect(words(byId('treadmill-lead'))).toBe('The rule of the treadmill is not known.');
    expect(byId('treadmill-switch')).toBeNull();
  });

  it('prints a phase this version does not know as it came', async () => {
    answer(treadmill, { rule: { automation: true, phase: 'cooling down' } });
    await settle();

    expect(words(byId('treadmill-lead'))).toBe('The rule of the treadmill is at: cooling down');
  });

  it('sends the opposite of the stored switch once, then reads the treadmill again', async () => {
    answer(treadmill, FOLLOWING);
    await settle();

    await flip();

    expect(saveTreadmillAutomation).toHaveBeenCalledTimes(1);
    expect(saveTreadmillAutomation).toHaveBeenCalledWith(false);
    expect(refreshed).toHaveBeenCalledTimes(1);
  });

  it('never flips the switch by itself - only the read-back moves it', async () => {
    answer(treadmill, FOLLOWING);
    await settle();

    await flip();

    expect(byId('treadmill-switch')!.querySelector('button')!.getAttribute('aria-checked')).toBe(
      'true',
    );
  });

  it('tells a switch the service refused by its code, and one without an answer as may have been carried out', async () => {
    saveTreadmillAutomation.mockReturnValue(
      throwError(() => new ApiError('client', 400, [{ code: 'INVALID_AUTOMATION', message: 'x' }])),
    );
    answer(treadmill, FOLLOWING);
    await settle();

    await flip();
    await settle();
    expect(words(page())).toContain('The rule of the treadmill was not switched.');
    expect(words(page())).toContain('The service refused the switch of the rule.');
    expect(refreshed).toHaveBeenCalledTimes(1);

    saveTreadmillAutomation.mockReturnValue(throwError(() => new ApiError('network', 0, [])));
    await flip();
    await settle();
    expect(words(page())).toContain('The switch got no answer and may have been carried out.');
  });

  it('tells a failed read and keeps the last answer', async () => {
    answer(treadmill, FOLLOWING);
    fail(treadmill, new ApiError('server', 503));
    await settle();

    expect(words(byId('treadmill-lead'))).toBe('The television was switched on by the treadmill.');
    expect(page().querySelector('app-api-error-strip')?.textContent?.trim()).not.toBe('');
  });
});
