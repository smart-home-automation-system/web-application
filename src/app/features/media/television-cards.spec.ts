import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { Observable, Subject } from 'rxjs';

import { RecordedCharts, provideChartTesting } from '../../../testing/chart';
import {
  FakeQueryResource,
  FakeResource,
  answer,
  answerQuery,
  fail,
  fakeQueryResource,
  fakeResource,
} from '../../../testing/fake-resource';
import { provideI18nTesting } from '../../../testing/i18n';
import { ApiError } from '../../core/api/api-error';
import { Profile } from '../../core/profile/profile';
import { ProfileStore } from '../../core/profile/profile-store';
import { HistoryRange } from '../../core/time/history-range';
import { Ticker } from '../../core/time/ticker';
import {
  Amplifier,
  MediaApi,
  Television,
  TelevisionDay,
  TelevisionSession,
  TreadmillDay,
  TreadmillSession,
  TreadmillStatus,
} from '../../data-access/media/media-api';
import { TelevisionCards } from './television-cards';

const TELEVISIONS: readonly Television[] = [
  {
    id: 1,
    vendor: 'lg',
    room: 'bedroom',
    state: 'on',
    since: '2026-12-04T09:35:00',
    checkedAt: '2026-12-04T09:59:30',
    input: 'HDMI_2',
    todaySeconds: 3_900,
  },
  // off, so no input - and a state the service may leave out is not known
  {
    id: 2,
    vendor: 'samsung',
    room: 'sanctum',
    state: 'off',
    since: '2026-12-04T08:00:00',
    checkedAt: '2026-12-04T09:59:40',
    todaySeconds: 0,
  },
];

const AURELIA: Profile = { name: 'Aurelia', role: 'admin', rooms: [], permissions: [] };

/** Seven sessions of the LG, the last one still going on. */
const SESSIONS: readonly TelevisionSession[] = [
  ...Array.from({ length: 6 }, (_, day) => ({
    id: day + 1,
    startedAt: `2026-11-2${day + 2}T20:00:00`,
    endedAt: `2026-11-2${day + 2}T21:30:00`,
    seconds: 5_400,
  })),
  { id: 7, startedAt: '2026-12-04T09:35:00', seconds: 1_500 },
];

// HAS-536: the televisions of media-service >= 0.10.0 on the media page - a row per room, a card and a chart each
describe('TelevisionCards', () => {
  let fixture: ComponentFixture<TelevisionCards>;
  let televisions: FakeResource<readonly Television[] | null>;
  let treadmill: FakeResource<TreadmillStatus | null>;
  let sessions: Map<number, FakeQueryResource<HistoryRange, readonly TelevisionSession[] | null>>;
  let sessionRanges: Map<number, () => HistoryRange>;
  let days: Map<number, FakeQueryResource<HistoryRange, readonly TelevisionDay[] | null>>;
  let dayRanges: Map<number, () => HistoryRange>;
  let charts: RecordedCharts;
  let treadmillSessions: FakeQueryResource<HistoryRange, readonly TreadmillSession[] | null>;
  let treadmillSessionRange: () => HistoryRange;
  let treadmillDays: FakeQueryResource<HistoryRange, readonly TreadmillDay[] | null>;
  let treadmillDayRange: () => HistoryRange;
  let amplifiers: FakeResource<readonly Amplifier[] | null>;
  // the power commands sent, each answered by the test through its subject
  let powered: { readonly target: string; readonly answer: Subject<void> }[];

  const command =
    (kind: string) =>
    (id: number, on: boolean, member: string): Observable<void> => {
      const reply = new Subject<void>();
      powered.push({ target: `${kind} ${id} ${on ? 'on' : 'off'} ${member}`, answer: reply });
      return reply;
    };

  beforeEach(() => {
    vi.useFakeTimers({ now: Date.parse('2026-12-04T09:00:00Z'), toFake: ['Date'] });
    televisions = fakeResource();
    treadmill = fakeResource();
    amplifiers = fakeResource();
    powered = [];
    sessions = new Map();
    sessionRanges = new Map();
    days = new Map();
    dayRanges = new Map();
    charts = new RecordedCharts();
    TestBed.configureTestingModule({
      providers: [
        provideI18nTesting(),
        provideChartTesting(charts),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        {
          provide: ProfileStore,
          useValue: { profile: signal(AURELIA), members: signal(undefined) },
        },
        { provide: Ticker, useValue: { now: signal(Date.now()) } },
        {
          provide: MediaApi,
          useValue: {
            watchTelevisions: () => televisions,
            watchAmplifiers: () => amplifiers,
            televisionPower: command('television'),
            amplifierPower: command('amplifier'),
            watchTreadmill: () => treadmill,
            watchTreadmillSessions: (range: () => HistoryRange) => {
              treadmillSessions = fakeQueryResource();
              treadmillSessionRange = range;
              return treadmillSessions;
            },
            watchTreadmillDays: (range: () => HistoryRange) => {
              treadmillDays = fakeQueryResource();
              treadmillDayRange = range;
              return treadmillDays;
            },
            // the id is read lazily, as the real resource reads it when the call is made
            watchTelevisionSessions: (id: () => number, range: () => HistoryRange) => {
              const resource = fakeQueryResource<
                HistoryRange,
                readonly TelevisionSession[] | null
              >();
              queueMicrotask(() => {
                sessions.set(id(), resource);
                sessionRanges.set(id(), range);
              });
              return resource;
            },
            watchTelevisionDays: (id: () => number, range: () => HistoryRange) => {
              const resource = fakeQueryResource<HistoryRange, readonly TelevisionDay[] | null>();
              queueMicrotask(() => {
                days.set(id(), resource);
                dayRanges.set(id(), range);
              });
              return resource;
            },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(TelevisionCards);
  });

  afterEach(() => vi.useRealTimers());

  const words = (element: Element | null | undefined) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

  async function page(): Promise<HTMLElement> {
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  async function card(id: number): Promise<HTMLElement> {
    return (await page()).querySelector<HTMLElement>(
      `[data-testid="television"][data-television="${id}"]`,
    )!;
  }

  it('shows one card with a progress bar until the first answer', async () => {
    const placeholder = (await page()).querySelector('[data-testid="televisions"]');

    expect(words(placeholder?.querySelector('mat-card-title'))).toBe('Televisions');
    expect(placeholder?.querySelector('mat-progress-bar')).toBeTruthy();
  });

  // a media-service older than 0.10.0 answers 404 - told on that card, the rest of the page works
  it('tells a failure before any answer on that card', async () => {
    fail(televisions, new ApiError('client', 404));

    const placeholder = (await page()).querySelector('[data-testid="televisions"]');
    expect(placeholder?.querySelector('mat-progress-bar')).toBeNull();
    expect(words(placeholder)).toContain('404');
    expect((await page()).querySelector('[data-testid="television"]')).toBeNull();
  });

  it('says there is no television when the service lists none, and not known for no list', async () => {
    answer(televisions, []);
    expect((await page()).querySelector('[data-testid="televisions-none"]')).toBeTruthy();

    answer(televisions, null);
    expect((await page()).querySelector('[data-testid="televisions-unknown"]')).toBeTruthy();
  });

  // owner, the preview of HAS-536: a row is a room, named in a strip on the left - never in the card
  it('puts every television with its chart in the row of its room', async () => {
    answer(televisions, TELEVISIONS);
    const rows = [...(await page()).querySelectorAll('app-media-room')].map((row) => [
      row.getAttribute('data-room'),
      words(row.querySelector('.strip__name')),
      [...row.querySelectorAll('[data-television]')].map(
        (element) =>
          `${element.getAttribute('data-testid')} ${element.getAttribute('data-television')}`,
      ),
    ]);

    expect(rows).toEqual([
      ['bedroom', 'bedroom', ['television 1', 'television-days 1']],
      ['sanctum', 'sanctum', ['television 2', 'television-days 2']],
    ]);
    expect(words((await card(1)).querySelector('[data-testid="television-title"]'))).toBe(
      'LG television',
    );
    expect(words((await card(2)).querySelector('[data-testid="television-title"]'))).toBe(
      'Samsung television',
    );
  });

  // HAS-539, owner on the preview: the rule of the treadmill is a card of its own beside the LG and its chart
  // HAS-541, owner on the preview: every card of the bedroom in one row, the rule of the treadmill last
  it('puts the cards of the treadmill in the row of the LG alone, its rule last', async () => {
    answer(televisions, TELEVISIONS);
    answer(treadmill, { rule: { automation: true, phase: 'idle' } });
    const rows = [...(await page()).querySelectorAll('app-media-room')].map((row) => [
      row.getAttribute('data-room'),
      [...row.querySelectorAll('.cards > *')].map((element) => element.tagName.toLowerCase()),
    ]);

    expect(rows).toEqual([
      [
        'bedroom',
        [
          'app-television-card',
          'app-television-days-card',
          'app-treadmill-usage',
          'app-treadmill-days-card',
          'app-treadmill-rule',
        ],
      ],
      // the card of the amplifiers waits for their first answer in the row of sanctum (HAS-580)
      ['sanctum', ['app-television-card', 'app-television-days-card', 'app-amplifier-card']],
    ]);
    expect(words((await page()).querySelector('[data-testid="treadmill-lead"]'))).toBe(
      'Waits for the treadmill to be switched on.',
    );
  });

  it('tells the state, since when, the time on today and the input of a television that is on', async () => {
    answer(televisions, TELEVISIONS);
    const lg = await card(1);

    expect(lg.querySelector('[data-testid="television-state"]')?.getAttribute('data-state')).toBe(
      'on',
    );
    expect(words(lg.querySelector('[data-testid="television-state"]'))).toContain('On');
    expect(words(lg.querySelector('[data-testid="television-since"]'))).toBe('since 09:35');
    expect(words(lg.querySelector('[data-testid="television-today"]'))).toBe('1 h 5 min');
    expect(words(lg.querySelector('[data-testid="television-input"]'))).toBe('HDMI 2');
  });

  // the same three lines on every card, so the sessions start at one height (owner, the preview of HAS-536)
  it('keeps the line of the input on a television that is off', async () => {
    answer(televisions, TELEVISIONS);
    const samsung = await card(2);

    expect(words(samsung.querySelector('[data-testid="television-state"]'))).toContain('Off');
    expect(words(samsung.querySelector('[data-testid="television-input"]'))).toBe('-');
    expect(words(samsung.querySelector('[data-testid="television-today"]'))).toBe('0 min');
  });

  // HAS-531: missing is never off
  it('reads a television the service says nothing of as not known', async () => {
    answer(televisions, [{ id: 2, vendor: 'samsung', room: 'sanctum' }]);
    const samsung = await card(2);

    expect(
      samsung.querySelector('[data-testid="television-state"]')?.getAttribute('data-state'),
    ).toBe('unknown');
    expect(samsung.querySelector('[data-testid="television-since"]')).toBeNull();
    expect(words(samsung.querySelector('[data-testid="television-today"]'))).toBe('not known');
    expect(words(samsung.querySelector('[data-testid="television-checked"]'))).not.toBe('');
  });

  it('keeps the cards with their last state when a later call fails, each telling it', async () => {
    answer(televisions, TELEVISIONS);
    await page();
    fail(televisions, new ApiError('network', 0));

    expect((await card(1)).querySelector('app-api-error-strip')?.textContent).not.toBe('');
    expect((await card(2)).querySelector('[data-testid="television-state"]')).toBeTruthy();
  });

  it('lists the newest five sessions first, five more with every press', async () => {
    answer(televisions, TELEVISIONS);
    await page();
    await page();
    answerQuery(sessions.get(1)!, sessionRanges.get(1)!(), SESSIONS);
    const lg = await card(1);

    const rows = [...lg.querySelectorAll('[data-testid="session"]')].map((row) => words(row));
    expect(rows).toHaveLength(5);
    expect(rows[0]).toContain('still on');
    expect(rows[0]).toContain('25 min');
    expect(rows[1]).toContain('1 h 30 min');

    lg.querySelector<HTMLButtonElement>('[data-testid="sessions-more"]')!.click();
    expect((await card(1)).querySelectorAll('[data-testid="session"]')).toHaveLength(7);
    expect((await card(1)).querySelector('[data-testid="sessions-more"]')).toBeNull();
  });

  it('tells no session apart from sessions not known', async () => {
    answer(televisions, TELEVISIONS);
    await page();
    await page();
    answerQuery(sessions.get(1)!, sessionRanges.get(1)!(), []);
    answerQuery(sessions.get(2)!, sessionRanges.get(2)!(), null);

    expect((await card(1)).querySelector('[data-testid="sessions-none"]')).toBeTruthy();
    expect((await card(2)).querySelector('[data-testid="sessions-unknown"]')).toBeTruthy();
  });

  // a day the service does not list is no bar - not known, never 0
  it('draws the hours of every day of the period, the total under the chart', async () => {
    answer(televisions, TELEVISIONS);
    await page();
    await page();
    const range = dayRanges.get(1)!();
    answerQuery(days.get(1)!, range, [
      { date: '2026-12-02', sessions: 1, seconds: 5_400 },
      { date: '2026-12-03', sessions: 0, seconds: 0 },
      { date: '2026-12-04', sessions: 1, seconds: 1_500 },
    ]);
    await page();
    await page();

    const chart = (await page()).querySelector(
      '[data-testid="television-days"][data-television="1"]',
    );
    expect(words(chart?.querySelector('mat-card-title'))).toBe('LG television chart');
    expect(words(chart?.querySelector('[data-testid="television-total"]'))).toContain('1 h 55 min');
    const line = charts.lines().find((drawn) => drawn.name === 'LG television');
    expect(line?.data).toHaveLength(7);
    expect(line?.data.slice(-3)).toEqual([1.5, 0, 0.42]);
    expect(line?.data[0]).toBeNull();
  });

  it('says the period had no television on, and not known for days without their seconds', async () => {
    answer(televisions, TELEVISIONS);
    await page();
    await page();
    answerQuery(days.get(1)!, dayRanges.get(1)!(), [
      { date: '2026-12-03', sessions: 0, seconds: 0 },
    ]);
    answerQuery(days.get(2)!, dayRanges.get(2)!(), [{ date: '2026-12-03', sessions: 1 }]);
    const shown = await page();

    expect(
      words(shown.querySelector('[data-television="1"] [data-testid="television-total"]')),
    ).toContain('Not on in this period.');
    expect(
      words(shown.querySelector('[data-television="2"] [data-testid="television-total"]')),
    ).toContain('not known');
  });

  // HAS-580: on and off of the televisions and of the Denon AV receiver (media-service >= 0.13.0)
  describe('the power', () => {
    const DENON: readonly Amplifier[] = [{ id: 1, vendor: 'denon', state: 'off' }];

    const pressed = (root: Element | null, id: string) =>
      root?.querySelector(`[data-testid="${id}"]`)?.getAttribute('aria-pressed');

    it('puts the Denon in the row of sanctum, its state as the service read it', async () => {
      answer(televisions, TELEVISIONS);
      answer(amplifiers, DENON);
      const sanctum = (await page()).querySelector('app-media-room[data-room="sanctum"]');
      const denon = sanctum?.querySelector('[data-testid="amplifier-power"]') ?? null;

      expect(words(denon?.querySelector('[data-testid="amplifier-power-title"]'))).toBe(
        'Denon receiver',
      );
      expect(
        denon?.querySelector('[data-testid="amplifier-state"]')?.getAttribute('data-state'),
      ).toBe('off');
      expect(pressed(denon, 'power-off')).toBe('true');
      expect(pressed(denon, 'power-on')).toBe('false');
    });

    // missing is never off: a state left out presses neither
    it('reads a receiver the service could not ask as not known', async () => {
      answer(televisions, TELEVISIONS);
      answer(amplifiers, [{ id: 1, vendor: 'denon' }]);
      const denon = (await page()).querySelector('[data-testid="amplifier-power"]');

      expect(words(denon?.querySelector('.state__word'))).toBe('State not known');
      expect(pressed(denon, 'power-off')).toBe('false');
      expect(pressed(denon, 'power-on')).toBe('false');
    });

    // a media-service older than 0.13.0 answers 404 - told on the card of the receivers, the televisions work
    it('tells a failure of the receivers before any answer on their card', async () => {
      answer(televisions, TELEVISIONS);
      fail(amplifiers, new ApiError('client', 404));
      const shown = await page();

      expect(words(shown.querySelector('[data-testid="amplifier-power"]'))).toContain('404');
      expect(
        shown.querySelector('[data-testid="amplifier-power"] [data-testid="power-on"]'),
      ).toBeNull();
      expect(shown.querySelector('[data-television="1"] [data-testid="power-on"]')).toBeTruthy();
    });

    it('sends the power of a television once with the member of the profile, then reads the televisions', async () => {
      answer(televisions, TELEVISIONS);
      const refresh = vi.spyOn(televisions, 'refresh');
      const lg = await card(1);
      expect(pressed(lg, 'power-on')).toBe('true');

      lg.querySelector<HTMLButtonElement>('[data-testid="power-off"]')!.click();
      expect(powered.map((sent) => sent.target)).toEqual(['television 1 off Aurelia']);
      // one command at a time: the buttons wait for the answer
      expect(
        (await card(1)).querySelector<HTMLButtonElement>('[data-testid="power-off"]')!.disabled,
      ).toBe(true);

      powered[0].answer.complete();
      await page();
      expect(refresh).toHaveBeenCalled();
      expect(words((await card(1)).querySelector('[data-testid="power-sent"]'))).toContain(
        'the state follows with the next reading',
      );
      // the answer of the POST moves nothing: the television is on until a read says otherwise
      expect(pressed(await card(1), 'power-on')).toBe('true');
    });

    it('tells a refused television in its own words', async () => {
      answer(televisions, TELEVISIONS);
      (await card(2)).querySelector<HTMLButtonElement>('[data-testid="power-on"]')!.click();
      powered[0].answer.error(
        new ApiError('server', 502, [
          { message: 'Television pairing lost', code: 'TELEVISION_PAIRING_LOST' },
        ]),
      );

      expect(words((await card(2)).querySelector('[data-testid="power-failure"]'))).toContain(
        'has to be paired again',
      );
    });

    it('sends the power of the Denon and reads the receivers again', async () => {
      answer(televisions, TELEVISIONS);
      answer(amplifiers, DENON);
      const refresh = vi.spyOn(amplifiers, 'refresh');
      (await page())
        .querySelector<HTMLButtonElement>(
          '[data-testid="amplifier-power"] [data-testid="power-on"]',
        )!
        .click();
      expect(powered.map((sent) => sent.target)).toEqual(['amplifier 1 on Aurelia']);

      powered[0].answer.error(new ApiError('network', 0));
      const denon = (await page()).querySelector('[data-testid="amplifier-power"]');
      expect(refresh).toHaveBeenCalled();
      expect(words(denon?.querySelector('[data-testid="power-failure"]'))).toContain(
        'may have been carried out',
      );

      // the notice goes once the receiver reads as asked - it was carried out after all
      answer(amplifiers, [{ id: 1, vendor: 'denon', state: 'on' }]);
      expect(
        words(
          (await page()).querySelector(
            '[data-testid="amplifier-power"] [data-testid="power-failure"]',
          ),
        ),
      ).toBe('');
    });

    // a refusal that says nothing was switched stays, whatever the state reads
    it('keeps a refusal of the receiver after the read-back', async () => {
      answer(televisions, TELEVISIONS);
      answer(amplifiers, [{ id: 1, vendor: 'denon', state: 'on' }]);
      (await page())
        .querySelector<HTMLButtonElement>(
          '[data-testid="amplifier-power"] [data-testid="power-on"]',
        )!
        .click();
      powered[0].answer.error(
        new ApiError('server', 503, [
          { message: 'Amplifier unavailable', code: 'AMPLIFIER_UNAVAILABLE' },
        ]),
      );

      expect(
        words(
          (await page()).querySelector(
            '[data-testid="amplifier-power"] [data-testid="power-failure"]',
          ),
        ),
      ).toContain('cannot be reached');
    });
  });

  // HAS-541: the use of the treadmill - now, today, the draw and the last reading, from the read the rule card has too
  describe('the use of the treadmill', () => {
    async function usage(): Promise<HTMLElement> {
      answer(televisions, TELEVISIONS);
      await page();
      return (await page()).querySelector<HTMLElement>('[data-testid="treadmill-usage"]')!;
    }

    function treadmillChart(): number {
      return charts.drawn.findIndex((_, index) =>
        charts.lines(index).some((line) => line.name === 'Treadmill'),
      );
    }

    it('tells that the belt runs, since when, today, its draw and its last reading', async () => {
      answer(treadmill, {
        powered: true,
        working: true,
        power: 412.6,
        readAt: '2026-12-04T09:59:50',
        since: '2026-12-04T09:40:00',
        todaySeconds: 1_260,
      });
      const card = await usage();

      const state = card.querySelector('[data-testid="treadmill-state"]');
      expect(state?.getAttribute('data-state')).toBe('working');
      expect(words(state)).toContain('Running');
      expect(words(card.querySelector('[data-testid="treadmill-session-since"]'))).toBe(
        'session since 09:40',
      );
      expect(words(card.querySelector('[data-testid="treadmill-today"]'))).toBe('21 min');
      expect(words(card.querySelector('[data-testid="treadmill-power"]'))).toBe('413 W');
      expect(words(card.querySelector('[data-testid="treadmill-read"]'))).not.toBe('');
    });

    it('tells a stopped belt and a plug that is off apart', async () => {
      answer(treadmill, { powered: true, working: false, power: 3.1, todaySeconds: 0 });
      const card = await usage();
      expect(words(card.querySelector('[data-testid="treadmill-state"]'))).toContain(
        'Belt stopped',
      );
      expect(words(card.querySelector('[data-testid="treadmill-power"]'))).toBe('3.1 W');

      answer(treadmill, { powered: false, working: false, power: 0, todaySeconds: 0 });
      await page();
      expect(words(card.querySelector('[data-testid="treadmill-state"]'))).toContain('Plug off');
      expect(words(card.querySelector('[data-testid="treadmill-today"]'))).toBe('0 min');
    });

    // the plug not answering: media-service leaves its fields out - not known, never off
    it('reads a reading that did not answer as not known, never off', async () => {
      answer(treadmill, { todaySeconds: 600, rule: { automation: true, phase: 'idle' } });
      const card = await usage();

      expect(
        card.querySelector('[data-testid="treadmill-state"]')?.getAttribute('data-state'),
      ).toBe('unknown');
      expect(words(card.querySelector('[data-testid="treadmill-power"]'))).toBe('not known');
      expect(words(card.querySelector('[data-testid="treadmill-read"]'))).toBe('not read yet');
      expect(words(card.querySelector('[data-testid="treadmill-today"]'))).toBe('10 min');
    });

    it('lists the sessions the newest first, each with its length and energy', async () => {
      answer(treadmill, { powered: false, working: false, todaySeconds: 0 });
      await usage();
      answerQuery(treadmillSessions, treadmillSessionRange(), [
        {
          id: 1,
          startedAt: '2026-12-02T06:40:00',
          endedAt: '2026-12-02T07:22:00',
          seconds: 2_520,
          energyWh: 285.4,
        },
        { id: 2, startedAt: '2026-12-04T06:40:00', seconds: 600 },
        {
          id: 3,
          startedAt: '2026-12-03T06:40:00',
          endedAt: '2026-12-03T07:40:00',
          seconds: 3_600,
          energyWh: 1_240,
        },
      ]);
      const card = (await page()).querySelector('[data-testid="treadmill-usage"]')!;

      const rows = [...card.querySelectorAll('[data-testid="treadmill-session"]')].map((row) =>
        words(row),
      );
      expect(rows).toHaveLength(3);
      expect(rows[0]).toContain('still running');
      expect(rows[0]).toContain('–');
      expect(rows[1]).toContain('1.24 kWh');
      expect(rows[1]).toContain('1 h 0 min');
      expect(rows[2]).toContain('285 Wh');
      expect(rows[2]).toContain('42 min');
    });

    it('tells no session apart from sessions not known', async () => {
      answer(treadmill, { todaySeconds: 0 });
      await usage();
      answerQuery(treadmillSessions, treadmillSessionRange(), []);
      expect((await page()).querySelector('[data-testid="treadmill-sessions-none"]')).toBeTruthy();

      answerQuery(treadmillSessions, treadmillSessionRange(), null);
      expect(
        (await page()).querySelector('[data-testid="treadmill-sessions-unknown"]'),
      ).toBeTruthy();
    });

    // a day the service does not list is no bar - not known, never 0; the energy of a day in its tooltip
    it('draws the minutes of every day, the energy in the tooltip and the totals under it', async () => {
      answer(treadmill, { todaySeconds: 0 });
      await usage();
      answerQuery(treadmillDays, treadmillDayRange(), [
        { date: '2026-12-02', sessions: 1, seconds: 2_520, energyWh: 285.4 },
        { date: '2026-12-03', sessions: 0, seconds: 0, energyWh: 0 },
        { date: '2026-12-04', sessions: 2, seconds: 3_690, energyWh: 960 },
      ]);
      await page();
      await page();
      const shown = await page();

      const index = treadmillChart();
      const bars = charts.lines(index).find((line) => line.name === 'Treadmill');
      expect(bars?.data).toHaveLength(7);
      expect(bars?.data.slice(-3)).toEqual([42, 0, 61.5]);
      expect(bars?.data[0]).toBeNull();
      const tooltip = charts.drawn[index]?.['tooltip'] as {
        readonly formatter: (hovered: unknown) => string;
      };
      expect(tooltip.formatter([{ seriesIndex: 0, dataIndex: 6, marker: '' }])).toContain(
        'Energy: 960 Wh',
      );

      const totals = shown.querySelector('[data-testid="treadmill-totals"]');
      expect(words(totals?.querySelector('[data-testid="treadmill-total-time"]'))).toBe(
        '1 h 43 min',
      );
      expect(words(totals?.querySelector('[data-testid="treadmill-total-energy"]'))).toBe(
        '1.25 kWh',
      );
      expect(words(totals?.querySelector('[data-testid="treadmill-total-sessions"]'))).toBe('3');
    });

    it('says the period had no use, and not known for days without their seconds or energy', async () => {
      answer(treadmill, { todaySeconds: 0 });
      await usage();
      answerQuery(treadmillDays, treadmillDayRange(), [{ date: '2026-12-03', sessions: 1 }]);
      const totals = (await page()).querySelector('[data-testid="treadmill-totals"]');
      expect(words(totals?.querySelector('[data-testid="treadmill-total-time"]'))).toBe(
        'not known',
      );
      expect(words(totals?.querySelector('[data-testid="treadmill-total-energy"]'))).toBe(
        'not known',
      );

      answerQuery(treadmillDays, treadmillDayRange(), [
        { date: '2026-12-03', sessions: 0, seconds: 0, energyWh: 0 },
      ]);
      expect(words((await page()).querySelector('[data-testid="treadmill-total-time"]'))).toBe(
        'not used',
      );
    });
  });
});
