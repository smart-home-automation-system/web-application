import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';

import { FakeResource, answer, fakeResource } from '../../../testing/fake-resource';
import { provideI18nTesting } from '../../../testing/i18n';
import { ApiError } from '../../core/api/api-error';
import { Automation, EnergyApi, SheddingState } from '../../data-access/energy/energy-api';
import { EnergySheddingCard } from './energy-shedding-card';

const AUTOMATION: Automation = {
  chargeBeforeOutage: false,
  targetSoc: 100,
  chargePowerKw: 5,
  marginMinutes: 60,
  loadShedding: true,
};

const ACTIVE: SheddingState = {
  shedding: { active: true, since: '2026-11-29T17:50:00' },
  plugs: [
    { name: 'KETTLE', rule: 'at once', state: 'cut', since: '2026-11-29T17:50:00' },
    { name: 'WASHING MACHINE', rule: 'when idle', state: 'waiting', power: 1850 },
    { name: 'THERMOMIX', rule: 'when idle', state: 'none', reachable: false },
  ],
};

// the load shedding card (HAS-527): the state the service says, every plug while it lasts, the switch written alone -
// turning it off while it lasts asked first, the rest sent at once, both read back after every write
describe('EnergySheddingCard', () => {
  let shedding: FakeResource<SheddingState | null>;
  let automation: FakeResource<Automation | null>;
  let saveShedding: ReturnType<typeof vi.fn>;
  let refreshedShedding: ReturnType<typeof vi.fn<() => Promise<void>>>;
  let refreshedAutomation: ReturnType<typeof vi.fn<() => Promise<void>>>;
  let fixture: ComponentFixture<EnergySheddingCard>;

  beforeEach(() => {
    refreshedShedding = vi.fn<() => Promise<void>>(() => Promise.resolve());
    refreshedAutomation = vi.fn<() => Promise<void>>(() => Promise.resolve());
    shedding = { ...fakeResource<SheddingState | null>(), refresh: refreshedShedding };
    automation = { ...fakeResource<Automation | null>(), refresh: refreshedAutomation };
    saveShedding = vi.fn(() => of(undefined));
    TestBed.configureTestingModule({
      providers: [
        provideI18nTesting(),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: EnergyApi, useValue: { saveShedding } },
      ],
    });
    fixture = TestBed.createComponent(EnergySheddingCard);
    fixture.componentRef.setInput('shedding', shedding);
    fixture.componentRef.setInput('automation', automation);
  });

  afterEach(() => {
    TestBed.inject(MatDialog).closeAll();
  });

  const page = () => fixture.nativeElement as HTMLElement;
  const words = (element: Element | null | undefined) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const byId = (id: string) => page().querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const plug = (name: string) =>
    page().querySelector<HTMLElement>(`[data-testid="shedding-plug"][data-name="${name}"]`);
  const inWindow = async (id: string) => {
    await fixture.whenStable();
    return document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  };

  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function flip(): Promise<void> {
    byId('shedding-switch')!.querySelector('button')!.click();
    await settle();
  }

  it('tells a load shedding that lasts, until the grid is back, and every plug', async () => {
    answer(shedding, ACTIVE);
    answer(automation, AUTOMATION);
    await settle();

    expect(byId('shedding-state')!.dataset['state']).toBe('active');
    expect(words(byId('shedding-state'))).toContain('Load shedding since 29 Nov 2026, 17:50');
    expect(words(byId('shedding-end'))).toBe('Until the grid is back and stays for 10 minutes.');
    expect(words(byId('shedding-counts'))).toBe('Cut: 1, waiting for their device to finish: 1');
    expect(page().querySelectorAll('[data-testid="shedding-plug"]')).toHaveLength(3);
    expect(plug('KETTLE')!.dataset['tone']).toBe('cut');
    expect(words(plug('KETTLE'))).toBe('KETTLE cut at once cut 29 Nov 2026, 17:50');
    expect(words(plug('WASHING MACHINE'))).toContain('working · 1.85 kW');
    expect(words(plug('THERMOMIX'))).toContain('no answer untouched');
    expect(plug('KETTLE')!.querySelector('[data-testid="shedding-plug-silent"]')).toBeNull();
  });

  it('counts nothing while the answer holds no list of plugs - never 0', async () => {
    answer(shedding, { shedding: { active: true } });
    answer(automation, AUTOMATION);
    await settle();

    expect(words(byId('shedding-state'))).toContain('Load shedding is on');
    expect(byId('shedding-counts')).toBeNull();
    expect(byId('shedding-plugs')).toBeNull();
  });

  it('tells when the plugs come back once the grid is back', async () => {
    answer(shedding, {
      ...ACTIVE,
      shedding: { active: true, since: '2026-11-29T17:50:00', endsAt: '2026-11-29T19:31:00' },
    });
    answer(automation, AUTOMATION);
    await settle();

    expect(words(byId('shedding-end'))).toBe(
      'The grid is back - the plugs come back on at 29 Nov 2026, 19:31',
    );
  });

  it('names the list in one sentence while nothing lasts, and the plugs still held after it', async () => {
    answer(shedding, {
      shedding: { active: false },
      plugs: [
        { name: 'KETTLE', state: 'none' },
        { name: 'IRON', state: 'none' },
      ],
    });
    answer(automation, AUTOMATION);
    await settle();

    expect(words(byId('shedding-state'))).toContain('Not on - it starts when the grid is lost.');
    expect(byId('shedding-plugs')).toBeNull();
    expect(words(byId('shedding-list'))).toBe('The plugs it cuts: KETTLE, IRON.');

    answer(shedding, {
      shedding: { active: false },
      plugs: [
        { name: 'KETTLE', state: 'cut' },
        { name: 'IRON', state: 'none' },
      ],
    });
    await settle();
    expect(page().querySelectorAll('[data-testid="shedding-plug"]')).toHaveLength(1);
    expect(plug('KETTLE')).not.toBeNull();
  });

  it('says the switch is off when the service stored it so', async () => {
    answer(shedding, { shedding: { active: false }, plugs: [] });
    answer(automation, { ...AUTOMATION, loadShedding: false });
    await settle();

    expect(words(byId('shedding-state'))).toContain('Switched off - nothing is cut in an outage.');
  });

  it('reads a load shedding left out as not known, and offers no switch the answer does not name', async () => {
    answer(shedding, {});
    answer(automation, { ...AUTOMATION, loadShedding: undefined });
    await settle();

    expect(byId('shedding-state')!.dataset['state']).toBe('notKnown');
    expect(byId('shedding-switch')).toBeNull();
    expect(byId('shedding-list')).toBeNull();
  });

  it('turns the switch off while it lasts only once the question is answered yes', async () => {
    answer(shedding, ACTIVE);
    answer(automation, AUTOMATION);
    await settle();

    await flip();
    expect(saveShedding).not.toHaveBeenCalled();
    expect(words(await inWindow('shedding-question'))).toContain('Stop the load shedding now?');
    expect((await inWindow('confirm-cancel'))!.hasAttribute('cdkfocusinitial')).toBe(true);

    (await inWindow('confirm-yes'))!.click();
    await settle();
    expect(saveShedding).toHaveBeenCalledWith(false);
    expect(refreshedShedding).toHaveBeenCalled();
    expect(refreshedAutomation).toHaveBeenCalled();
  });

  it('sends nothing when the question is answered no', async () => {
    answer(shedding, ACTIVE);
    answer(automation, AUTOMATION);
    await settle();

    await flip();
    (await inWindow('confirm-cancel'))!.click();
    await settle();
    expect(saveShedding).not.toHaveBeenCalled();
  });

  // the rule of the question: it goes for good once the state it was asked in is gone
  it('closes the question once the load shedding is over', async () => {
    answer(shedding, ACTIVE);
    answer(automation, AUTOMATION);
    await settle();
    await flip();
    expect(await inWindow('shedding-question')).not.toBeNull();

    answer(shedding, { shedding: { active: false }, plugs: [] });
    await settle();
    expect(await inWindow('shedding-question')).toBeNull();
    expect(saveShedding).not.toHaveBeenCalled();
  });

  it('sends the switch at once while nothing lasts, both ways', async () => {
    answer(shedding, { shedding: { active: false }, plugs: [] });
    answer(automation, AUTOMATION);
    await settle();

    await flip();
    expect(await inWindow('shedding-question')).toBeNull();
    expect(saveShedding).toHaveBeenLastCalledWith(false);

    answer(automation, { ...AUTOMATION, loadShedding: false });
    await settle();
    await flip();
    expect(saveShedding).toHaveBeenLastCalledWith(true);
  });

  it('never flips the switch by itself - only the read-back moves it', async () => {
    answer(shedding, { shedding: { active: false }, plugs: [] });
    answer(automation, AUTOMATION);
    await settle();

    await flip();
    const button = byId('shedding-switch')!.querySelector('button')!;
    expect(button.getAttribute('aria-checked')).toBe('true');
  });

  it('tells a write the service refused, and one without an answer as may have been carried out', async () => {
    saveShedding.mockReturnValue(
      throwError(() => new ApiError('client', 400, [{ code: 'INVALID_AUTOMATION', message: 'x' }])),
    );
    answer(shedding, { shedding: { active: false }, plugs: [] });
    answer(automation, AUTOMATION);
    await settle();

    await flip();
    await settle();
    expect(words(page())).toContain('The switch could not be changed.');

    saveShedding.mockReturnValue(throwError(() => new ApiError('network', 0, [])));
    await flip();
    await settle();
    expect(words(page())).toContain('The command got no answer - it may have been carried out');
  });
});
