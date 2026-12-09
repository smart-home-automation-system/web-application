import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideI18nTesting, useLanguage } from '../../../testing/i18n';
import { ApiError } from '../../core/api/api-error';
import {
  BoilerApi,
  BoilerDeviceStatus,
  BoilerPowerGuard,
  BoilerStatus,
} from '../../data-access/boiler/boiler-api';
import { FURNACE_READ_STALE_AFTER_MS, toDeviceView, toGuardView } from './boiler-device';
import { BoilerRoom, GUARD_SILENT_AFTER_MS } from './boiler-room';

/** 8 October 2026, 11:05:00 on the clocks of the house (Europe/Warsaw, summer time). */
const NOW = Date.parse('2026-10-08T09:05:00Z');

const note = (message: string, timestamp: string) => ({ message, timestamp });

/** The furnace burns for the heating; the hot-water pump stands. */
const HEATING_THE_HOUSE: BoilerStatus = {
  furnace: {
    working: true,
    lastMessageReply: note('Furnace status updated', '2026-10-08T11:04:40.596721712'),
  },
  pumps: {
    hot_water: {
      working: false,
      lastMessageReply: note('Pump status updated', '2026-10-08T11:04:40.363176145'),
    },
    heating: {
      working: true,
      lastMessageReply: note('Pump state changed to: true', '2026-10-08T11:02:00'),
    },
  },
};

/** A query resource that never answers - for the cards of the furnace history beside the schematic. */
function quietQuery() {
  return {
    value: signal(undefined),
    error: signal(undefined),
    loading: signal(true),
    stale: signal(false),
    lastUpdated: signal(undefined),
    settledFor: signal(undefined),
    refresh: () => Promise.resolve(),
  };
}

describe('BoilerRoom', () => {
  const value = signal<BoilerStatus | undefined>(undefined);
  const error = signal<ApiError | undefined>(undefined);
  const loading = signal(true);
  const stale = signal(false);
  const lastUpdated = signal<number | undefined>(undefined);
  let fixture: ComponentFixture<BoilerRoom>;

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setInterval', 'clearInterval'] });
    value.set(undefined);
    error.set(undefined);
    loading.set(true);
    stale.set(false);
    lastUpdated.set(undefined);
    TestBed.configureTestingModule({
      providers: [
        provideI18nTesting(),
        {
          provide: BoilerApi,
          useValue: {
            watchStatus: () => ({
              value,
              error,
              loading,
              stale,
              lastUpdated,
              refresh: () => Promise.resolve(),
            }),
            // HAS-575: the cards of the furnace history, never answered here - their own specs read them
            watchFurnaceDays: () => quietQuery(),
            watchFurnaceDay: () => quietQuery(),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(BoilerRoom);
  });

  afterEach(() => vi.useRealTimers());

  function answer(status: BoilerStatus): void {
    value.set(status);
    loading.set(false);
    lastUpdated.set(Date.now());
  }

  const words = (element: Element | null) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

  async function page(): Promise<HTMLElement> {
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  type Part = 'power-guard' | 'furnace' | 'hot-water-pump' | 'heating-pump';

  async function part(name: Part): Promise<HTMLElement> {
    return (await page()).querySelector(`[data-testid="${name}"]`)!;
  }

  async function pipes(): Promise<Record<string, boolean>> {
    const all = [...(await page()).querySelectorAll('.pipe')];
    return Object.fromEntries(
      all.map((pipe) => [
        [...pipe.classList].find((name) => name.startsWith('pipe--to-'))!.replace('pipe--to-', ''),
        pipe.classList.contains('pipe--flowing'),
      ]),
    );
  }

  it('shows a progress bar until the first answer, and no schematic', async () => {
    const shown = await page();

    expect(shown.querySelector('mat-progress-bar')).toBeTruthy();
    expect(shown.querySelector('.schematic')).toBeNull();
  });

  // only what the service reports: no boxes for the tank and the circuits behind the pumps
  it('draws the power guard, the furnace and its two pumps, and nothing else', async () => {
    answer(HEATING_THE_HOUSE);

    const names = [...(await page()).querySelectorAll('.schematic h3')].map(words);

    expect(names).toEqual(['Power guard', 'Furnace', 'Hot-water pump', 'Heating pump']);
    expect((await page()).querySelector('.schematic')?.getAttribute('aria-label')).toBe(
      'Schematic of the boiler room',
    );
  });

  describe('a device', () => {
    beforeEach(() => answer(HEATING_THE_HOUSE));

    it('says in words whether it runs: a furnace is on, a pump runs', async () => {
      expect(words((await part('furnace')).querySelector('.device__state'))).toBe('On');
      expect(words((await part('heating-pump')).querySelector('.device__state'))).toBe('Running');
      expect(words((await part('hot-water-pump')).querySelector('.device__state'))).toBe('Stopped');
    });

    it('is tinted while it runs', async () => {
      expect((await part('furnace')).classList).toContain('device--working');
      expect((await part('heating-pump')).classList).toContain('device--working');
      expect((await part('hot-water-pump')).classList).not.toContain('device--working');
    });

    it('shows the last thing the service noted about it, and how long ago', async () => {
      const pump = await part('heating-pump');

      expect(words(pump.querySelector('.device__message'))).toBe('Pump state changed to: true');
      // 11:02:00 on the clocks of the house, read at 11:05:00 - whatever the zone of this machine
      expect(words(pump.querySelector('.device__age'))).toBe('3 min ago');
      expect(words((await part('furnace')).querySelector('.device__age'))).toBe('20 sec ago');
    });

    it('lets the age move with the clock', async () => {
      expect(words((await part('heating-pump')).querySelector('.device__age'))).toBe('3 min ago');

      // the shared clock of the application ticks every five seconds
      vi.advanceTimersByTime(120_000);

      expect(words((await part('heating-pump')).querySelector('.device__age'))).toBe('5 min ago');
    });
  });

  // text from outside: printed as it is, never through the translations
  it('prints what the service said untouched, placeholders and markup included', async () => {
    answer({
      furnace: {
        working: false,
        lastMessageReply: note('{{ message }} <b>hot</b>', '2026-10-08T11:04:40'),
      },
    });

    const message = (await part('furnace')).querySelector('.device__message')!;

    expect(message.textContent).toBe('{{ message }} <b>hot</b>');
    expect(message.querySelector('b')).toBeNull();
  });

  // HAS-572: furnace.burning of boiler-service >= 1.8.0 - the relay only enables the furnace
  describe('whether the furnace burns', () => {
    const READ_JUST_NOW = note('Furnace status updated', '2026-10-08T11:04:40.596721712');
    const withFurnace = (furnace: BoilerDeviceStatus): BoilerStatus => ({
      ...HEATING_THE_HOUSE,
      furnace,
    });
    const state = async () => words((await part('furnace')).querySelector('.device__state'));

    it('says that an enabled furnace burns, tinted with the domain', async () => {
      answer(withFurnace({ working: true, burning: true, lastMessageReply: READ_JUST_NOW }));

      const furnace = await part('furnace');
      expect(await state()).toBe('Burning');
      expect(furnace.getAttribute('data-phase')).toBe('burning');
      expect(furnace.classList).toContain('device--working');
      expect(furnace.classList).not.toContain('device--enabled');
    });

    it('says that an enabled furnace does not burn, framed but not tinted', async () => {
      answer(withFurnace({ working: true, burning: false, lastMessageReply: READ_JUST_NOW }));

      const furnace = await part('furnace');
      expect(await state()).toBe('On, not burning');
      expect(furnace.getAttribute('data-phase')).toBe('idle');
      expect(furnace.classList).toContain('device--enabled');
      expect(furnace.classList).not.toContain('device--working');
    });

    it('says off for a furnace whose relay is off', async () => {
      answer(withFurnace({ working: false, burning: false, lastMessageReply: READ_JUST_NOW }));

      const furnace = await part('furnace');
      expect(await state()).toBe('Off');
      expect(furnace.hasAttribute('data-phase')).toBe(false);
      expect(furnace.classList).not.toContain('device--enabled');
    });

    // missing is never "not burning": a service older than 1.8.0, or not read since a switch-on
    it.each([
      ['left out', undefined],
      ['a text', 'false'],
      ['null', null],
    ])('keeps the words of before when burning is %s', async (_, burning) => {
      answer(
        withFurnace({
          working: true,
          burning: burning as boolean | undefined,
          lastMessageReply: READ_JUST_NOW,
        }),
      );

      const furnace = await part('furnace');
      expect(await state()).toBe('On');
      expect(furnace.hasAttribute('data-phase')).toBe(false);
      expect(furnace.classList).toContain('device--working');
    });

    // burning survives a read that failed, with the time of the last good one
    it('does not trust a burning that was read too long ago', async () => {
      answer(withFurnace({ working: true, burning: false, lastMessageReply: READ_JUST_NOW }));
      expect(await state()).toBe('On, not burning');

      // read 20 s before NOW: past the bound once the clock moved by it
      vi.advanceTimersByTime(FURNACE_READ_STALE_AFTER_MS);

      expect(await state()).toBe('On');
      expect((await part('furnace')).hasAttribute('data-phase')).toBe(false);
    });

    it('does not judge a burning without the time of its read', async () => {
      answer(withFurnace({ working: true, burning: true }));

      expect(await state()).toBe('On');
    });

    it('speaks Polish', async () => {
      await useLanguage('pl');
      answer(withFurnace({ working: true, burning: true, lastMessageReply: READ_JUST_NOW }));
      expect(await state()).toBe('Pali się');

      answer(withFurnace({ working: true, burning: false, lastMessageReply: READ_JUST_NOW }));
      expect(await state()).toBe('Włączony, nie pali');
    });
  });

  describe('toDeviceView', () => {
    it('reads burning only when it is a boolean', () => {
      expect(toDeviceView({ working: true, burning: true }).burning).toBe(true);
      expect(toDeviceView({ working: true, burning: false }).burning).toBe(false);
      expect(toDeviceView({ working: true }).burning).toBeUndefined();
      expect(
        toDeviceView({ working: true, burning: 'true' } as unknown as BoilerDeviceStatus).burning,
      ).toBeUndefined();
    });
  });

  // HAS-561: the power guard of the Pro 4, read once a minute by the service
  describe('the power guard', () => {
    const guarded = (powerGuard: BoilerPowerGuard | undefined): BoilerStatus => ({
      ...HEATING_THE_HOUSE,
      powerGuard,
    });
    // read 22 s before 11:05:00 on the clocks of the house
    const READ_JUST_NOW = note('Power guard status read', '2026-10-08T11:04:38.596721');

    const state = async () => words((await part('power-guard')).querySelector('.device__state'));
    const remark = async () => words((await part('power-guard')).querySelector('.device__remark'));
    const cableLive = async () =>
      (await page()).querySelector('.cable')!.classList.contains('cable--live');

    it('feeds and answers: the controller can be restarted', async () => {
      answer(guarded({ output: true, lastMessage: READ_JUST_NOW }));

      const guard = await part('power-guard');
      expect(await state()).toBe('Feeding');
      expect(await remark()).toBe('Answers - cutting its power can restart the controller');
      expect(words(guard.querySelector('.device__message'))).toBe('Power guard status read');
      expect(words(guard.querySelector('.device__age'))).toBe('22 sec ago');
      expect(guard.classList).toContain('device--working');
      expect(guard.classList).not.toContain('device--alert');
      expect(await cableLive()).toBe(true);
    });

    it('asks for a look when its relay is off: the controller has no power', async () => {
      answer(guarded({ output: false, lastMessage: READ_JUST_NOW }));

      const guard = await part('power-guard');
      expect(await state()).toBe('Power cut');
      expect(await remark()).toBe('The controller of the furnace and the pumps has no power');
      expect(guard.getAttribute('data-state')).toBe('off');
      expect(guard.classList).toContain('device--alert');
      expect(await cableLive()).toBe(false);
    });

    it('becomes silent once its last read is older than the bound, keeping the relay last read', async () => {
      answer(guarded({ output: true, lastMessage: READ_JUST_NOW }));
      expect(await remark()).toBe('Answers - cutting its power can restart the controller');

      // 22 s old now: past the bound once the clock moved by the rest of it and one tick
      vi.advanceTimersByTime(GUARD_SILENT_AFTER_MS - 22_000 + 5_000);

      const guard = await part('power-guard');
      expect(await remark()).toBe('Does not answer - no automatic restart; the state as last read');
      expect(await state()).toBe('Feeding');
      expect(guard.classList).toContain('device--alert');
      expect(guard.classList).not.toContain('device--working');
      expect(await cableLive()).toBe(false);
    });

    it('still answers exactly at the bound', async () => {
      answer(guarded({ output: true, lastMessage: READ_JUST_NOW }));

      vi.advanceTimersByTime(GUARD_SILENT_AFTER_MS - 22_000);

      expect(await remark()).toBe('Answers - cutting its power can restart the controller');
    });

    // left out until the service read it once: unknown, never off and never silent
    it.each([
      ['left out', undefined],
      ['an empty object', {}],
    ])('is not read yet when %s', async (_, powerGuard) => {
      answer(guarded(powerGuard as BoilerPowerGuard | undefined));

      const guard = await part('power-guard');
      expect(await state()).toBe('No status yet');
      expect(await remark()).toBe('Not read yet');
      expect(guard.classList).not.toContain('device--alert');
      expect(await cableLive()).toBe(false);
    });

    // half an answer: what it gives is shown, nothing is concluded from what it leaves out
    it.each([
      ['without a relay', { lastMessage: READ_JUST_NOW }, 'No status yet'],
      ['without the time of its read', { output: true }, 'Feeding'],
    ])('says nothing of a restart %s', async (_, powerGuard, shown) => {
      answer(guarded(powerGuard as BoilerPowerGuard));

      const guard = await part('power-guard');
      expect(await state()).toBe(shown);
      expect(guard.querySelector('.device__remark')).toBeNull();
      expect(guard.classList).not.toContain('device--alert');
      expect(await cableLive()).toBe(false);
    });

    // the page that hears nothing from the service does not blame the guard for it
    it('does not take a stale answer of the service for a silent guard', async () => {
      answer(guarded({ output: true, lastMessage: READ_JUST_NOW }));
      stale.set(true);
      vi.advanceTimersByTime(GUARD_SILENT_AFTER_MS);

      const guard = await part('power-guard');
      expect(guard.querySelector('.device__remark')).toBeNull();
      expect(guard.classList).not.toContain('device--alert');
      expect(await cableLive()).toBe(false);
    });

    it('is read only: the page has no control for it', async () => {
      answer(guarded({ output: true, lastMessage: READ_JUST_NOW }));

      expect((await page()).querySelector('.installation button')).toBeNull();
    });

    it('speaks Polish, except for what the service said', async () => {
      await useLanguage('pl');
      answer(guarded({ output: false, lastMessage: READ_JUST_NOW }));

      const guard = await part('power-guard');
      expect(words(guard.querySelector('h3'))).toBe('Zabezpieczenie zasilania');
      expect(await state()).toBe('Zasilanie odcięte');
      expect(await remark()).toBe('Sterownik pieca i pomp jest bez zasilania');
      expect(words(guard.querySelector('.device__message'))).toBe('Power guard status read');
    });
  });

  describe('toGuardView', () => {
    it('reads the relay of the guard as the state of a device', () => {
      expect(
        toGuardView({ output: false, lastMessage: { message: 'read', timestamp: 't' } }),
      ).toEqual({
        working: false,
        message: 'read',
        at: 't',
      });
    });

    it.each([
      ['no guard', undefined],
      ['null', null],
      ['a text', 'on'],
      ['a relay that is a text', { output: 'false' }],
    ])('does not take %s for a guard that is off', (_, guard) => {
      expect(toGuardView(guard as BoilerPowerGuard | undefined).working).toBeUndefined();
    });
  });

  describe('the pipes', () => {
    it('are drawn as flowing along the pump that runs', async () => {
      answer(HEATING_THE_HOUSE);

      expect(await pipes()).toEqual({ 'hot-water-pump': false, 'heating-pump': true });
    });

    // a wide screen draws one pipe out of the furnace that forks: each branch follows its pump,
    // the stub before the fork whichever of them runs
    it.each([
      ['only the heating pump', { hot_water: false, heating: true }, [true, false, true]],
      ['only the hot-water pump', { hot_water: true, heating: false }, [true, true, false]],
      ['both pumps', { hot_water: true, heating: true }, [true, true, true]],
      ['neither pump', { hot_water: false, heating: false }, [false, false, false]],
    ])('draw the fork out of the furnace for %s', async (_, running, expected) => {
      answer({
        furnace: { working: true },
        pumps: {
          hot_water: { working: running.hot_water },
          heating: { working: running.heating },
        },
      });

      const shown = await page();
      const flowing = ['.manifold__stub', '.manifold__branch--up', '.manifold__branch--down'].map(
        (selector) => shown.querySelector(selector)!.classList.contains('manifold--flowing'),
      );

      expect(flowing).toEqual(expected);
      // a drawing of what the boxes already say in words
      expect(shown.querySelector('.manifold')?.getAttribute('aria-hidden')).toBe('true');
    });

    // a pump moves the water whether or not the furnace burns
    it('follow the pump alone, also while the furnace is off', async () => {
      answer({
        furnace: { working: false },
        pumps: { hot_water: { working: true }, heating: { working: false } },
      });

      expect(await pipes()).toEqual({ 'hot-water-pump': true, 'heating-pump': false });
    });
  });

  describe('before the service has looked at the devices', () => {
    it('shows them as off, with nothing noted', async () => {
      answer({
        furnace: { working: false },
        pumps: { hot_water: { working: false }, heating: { working: false } },
      });

      const furnace = await part('furnace');

      expect(words(furnace.querySelector('.device__state'))).toBe('Off');
      expect(furnace.querySelector('.device__message')).toBeNull();
      expect(furnace.querySelector('.device__age')).toBeNull();
      expect(Object.values(await pipes())).toEqual([false, false]);
    });

    // JSON that is not the model must not read as "everything is off"
    it.each([
      ['an empty answer', {}],
      ['devices without a state', { furnace: {}, pumps: { hot_water: {}, heating: {} } }],
      ['pumps missing', { furnace: { working: 'yes' } }],
    ])('says "no status yet" for %s', async (_, body) => {
      answer(body as BoilerStatus);

      for (const name of ['furnace', 'hot-water-pump', 'heating-pump'] as const) {
        const device = await part(name);
        expect(words(device.querySelector('.device__state')), name).toBe('No status yet');
        expect(device.getAttribute('data-state'), name).toBe('unknown');
        expect(device.classList, name).not.toContain('device--working');
      }
      // ...and no pipe of a pump of unknown state is drawn as flowing
      expect(Object.values(await pipes())).toEqual([false, false]);
      expect((await page()).querySelectorAll('.manifold--flowing')).toHaveLength(0);
    });

    // a 200 without a body: the service answered, and said nothing
    it('draws the schematic with nothing known for an answer without a body', async () => {
      answer(null as unknown as BoilerStatus);

      const shown = await page();

      expect(shown.querySelector('.schematic')).toBeTruthy();
      expect(words((await part('furnace')).querySelector('.device__state'))).toBe('No status yet');
      expect(shown.querySelector('[role="alert"]')).toBeNull();
    });

    it('tells a pump of unknown state from one that stands', async () => {
      answer({ furnace: { working: true }, pumps: { hot_water: { working: false } } });

      expect(words((await part('hot-water-pump')).querySelector('.device__state'))).toBe('Stopped');
      expect(words((await part('heating-pump')).querySelector('.device__state'))).toBe(
        'No status yet',
      );
    });
  });

  describe('when the call fails', () => {
    it('says why, in place of the schematic, when there never was an answer', async () => {
      error.set(new ApiError('server', 502));
      loading.set(false);
      stale.set(true);

      const shown = await page();

      expect(words(shown.querySelector('[role="alert"]'))).toContain(
        'The service is not available right now (error 502).',
      );
      expect(shown.querySelector('.schematic')).toBeNull();
    });

    it('keeps the last state on screen next to the failure, marked as out of date', async () => {
      answer(HEATING_THE_HOUSE);
      error.set(new ApiError('network', 0));
      stale.set(true);

      const shown = await page();

      expect(shown.querySelector('.schematic')).toBeTruthy();
      expect(words(shown.querySelector('[role="alert"]'))).toContain(
        'The server cannot be reached.',
      );
      expect(shown.querySelector('app-data-freshness')?.classList).toContain('freshness--stale');
    });
  });

  it('speaks Polish - except for what the service said', async () => {
    answer(HEATING_THE_HOUSE);
    await useLanguage('pl');

    const shown = await page();

    expect(words(shown.querySelector('h1'))).toBe('Kotłownia');
    expect([...shown.querySelectorAll('.schematic h3')].map(words)).toEqual([
      'Zabezpieczenie zasilania',
      'Piec',
      'Pompa ciepłej wody',
      'Pompa ogrzewania',
    ]);
    const pump = await part('heating-pump');
    expect(words(pump.querySelector('.device__state'))).toBe('Pracuje');
    expect(words(pump.querySelector('.device__message'))).toBe('Pump state changed to: true');
    expect(words(pump.querySelector('.device__age'))).toBe('3 min temu');
  });
});

describe('toDeviceView', () => {
  it('reads a device as the service sends it', () => {
    expect(
      toDeviceView({
        working: true,
        lastMessageReply: note('Furnace status updated', '2026-10-08T11:02:41.596721712'),
      }),
    ).toEqual({
      working: true,
      message: 'Furnace status updated',
      at: '2026-10-08T11:02:41.596721712',
    });
  });

  it('reads a device nothing is noted about', () => {
    expect(toDeviceView({ working: false })).toEqual({
      working: false,
      message: undefined,
      at: undefined,
    });
  });

  it.each([
    ['no device', undefined],
    ['null', null],
    ['a text', 'on'],
    ['a list', []],
    ['a flag that is a text', { working: 'true' }],
    ['a flag that is a number', { working: 1 }],
  ])('does not take %s for a device that is off', (_, device) => {
    expect(toDeviceView(device as BoilerDeviceStatus | undefined).working).toBeUndefined();
  });

  it.each([
    ['a note that is a text', { working: true, lastMessageReply: 'fine' }],
    ['a note without its parts', { working: true, lastMessageReply: {} }],
    ['an empty message', { working: true, lastMessageReply: { message: '', timestamp: 5 } }],
  ])('keeps the state and drops %s', (_, device) => {
    expect(toDeviceView(device as BoilerDeviceStatus)).toEqual({
      working: true,
      message: undefined,
      at: undefined,
    });
  });
});
