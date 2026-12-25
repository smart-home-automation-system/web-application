import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';

import {
  FakeResource,
  answer,
  fail,
  fakeQueryResource,
  fakeResource,
} from '../../../testing/fake-resource';
import { provideI18nTesting, useLanguage } from '../../../testing/i18n';
import { ApiError } from '../../core/api/api-error';
import { HistoryRange } from '../../core/time/history-range';
import { HeatingApi, Room } from '../../data-access/heating/heating-api';
import { Rooms } from './rooms';

/** Thursday 8 October 2026, 14:30:00 on the clocks of the house (Europe/Warsaw, summer time). */
const NOW = Date.parse('2026-10-08T12:30:00Z');

const WEEKDAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'];

const LIVING_ROOM: Room = {
  name: 'living room',
  heatingEnabled: true,
  temperature: { value: 19.4, updatedAt: '2026-10-08T14:27:00.817456' },
  heaters: [
    {
      type: 'radiator',
      working: true,
      updatedAt: '2026-10-08T14:28:00.926456',
      inSchedule: true,
      targetTemperature: 21.5,
      scheduledTemperature: 21.5,
      schedules: [
        {
          type: 'HEATING',
          days: WEEKDAYS,
          startTime: '06:00:00',
          endTime: '08:00:00',
          temperature: 21,
        },
        {
          type: 'HEATING',
          days: WEEKDAYS,
          startTime: '13:00:00',
          endTime: '22:00:00',
          temperature: 21.5,
        },
        {
          type: 'HEATING',
          days: ['SATURDAY', 'SUNDAY'],
          startTime: '08:00:00',
          endTime: '22:30:00',
          temperature: 21.5,
        },
      ],
    },
    { type: 'floor', working: false, inSchedule: false, schedules: [] },
  ],
};

/** As the service answers right after a start: a restored temperature and nothing decided. */
const OFFICE: Room = {
  name: 'office',
  temperature: { value: 23.8, updatedAt: '2026-10-08T14:10:00.935275' },
  heaters: [{ type: 'radiator', scheduledTemperature: 20.5, schedules: [] }],
};

const GARDEN: Room = { name: 'garden', heaters: [] };

describe('Rooms', () => {
  let rooms: FakeResource<readonly Room[] | null>;
  let fixture: ComponentFixture<Rooms>;
  let watched: { room: () => string; range: () => HistoryRange }[];

  beforeEach(() => {
    watched = [];
    vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setInterval', 'clearInterval'] });
    rooms = fakeResource();
    TestBed.configureTestingModule({
      providers: [
        provideI18nTesting(),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        // the history in the window of a room has tests of its own (room-history.spec): here it waits
        {
          provide: HeatingApi,
          useValue: {
            watchRooms: () => rooms,
            watchRoomHistory: (room: () => string, range: () => HistoryRange) => {
              watched.push({ room, range });
              return fakeQueryResource();
            },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(Rooms);
  });

  afterEach(() => {
    TestBed.inject(MatDialog).closeAll();
    vi.useRealTimers();
  });

  const words = (element: Element | null | undefined) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

  async function card(): Promise<HTMLElement> {
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).querySelector('[data-testid="rooms"]')!;
  }

  async function room(name: string): Promise<HTMLElement> {
    return (await card()).querySelector(`[data-room="${name}"]`)!;
  }

  /** The window of the schedule of a room, opened with the button of its tile. */
  async function open(name: string): Promise<HTMLElement> {
    (await room(name)).querySelector<HTMLButtonElement>('[data-testid="room-schedule"]')!.click();
    await fixture.whenStable();
    return document.querySelector<HTMLElement>('app-room-schedule-dialog')!;
  }

  it('shows a progress bar until the call has answered', async () => {
    const bar = async () =>
      (await card()).querySelector('[data-testid="rooms-strip"] mat-progress-bar');
    expect(await bar()).toBeTruthy();
    // no period to choose for charts that are not there yet
    expect((await card()).querySelector('[data-testid="rooms-period"]')).toBeNull();

    answer(rooms, [LIVING_ROOM]);

    expect(await bar()).toBeNull();
    expect((await card()).querySelector('[data-testid="rooms-period"]')).toBeTruthy();
  });

  it('shows a room: its temperature, the target and its heaters', async () => {
    answer(rooms, [LIVING_ROOM]);

    const summary = words(await room('living room'));

    expect(summary).toContain('living room');
    expect(summary).toContain('19.4 °C');
    expect(summary).toContain('Target 21.5 °C');
    expect(summary).toContain('local_fire_department Radiator: heating');
    expect(summary).toContain('Floor heating: off');
    // how old the reading is, and when a heater last reported, is told in the window (HAS-642)
    expect(summary).not.toContain('Measured');
    expect(summary).not.toContain('reported');
  });

  it('marks a heater by what its relay reported, and one that never answered as unknown', async () => {
    answer(rooms, [LIVING_ROOM, OFFICE]);

    const states = async (name: string) =>
      [...(await room(name)).querySelectorAll('.heater')].map((heater) =>
        heater.getAttribute('data-state'),
      );

    expect(await states('living room')).toEqual(['on', 'off']);
    expect(await states('office')).toEqual(['unknown']);
  });

  // right after a start of the service: nothing was decided, so nothing is claimed
  it('says "no status yet" for a heater the service has not heard from, never "off"', async () => {
    answer(rooms, [OFFICE]);

    const summary = words(await room('office'));

    expect(summary).toContain('23.8 °C');
    expect(summary).toContain('Target 20.5 °C');
    expect(summary).toContain('Radiator: no status yet');
    expect(summary).not.toContain(': off');
  });

  it('says that a room has not reported, and that it has no heater', async () => {
    answer(rooms, [GARDEN]);

    const summary = words(await room('garden'));

    expect(summary).toContain('No reading yet');
    expect(summary).toContain('No heater');
    expect(summary).not.toContain('°C');
    // without a heater there is no schedule to be outside of
    expect(summary).not.toContain('No schedule right now');
  });

  it('says that a room with heaters is outside its schedule when none is on', async () => {
    answer(rooms, [{ ...OFFICE, heaters: [{ type: 'radiator', working: false, schedules: [] }] }]);

    expect(words(await room('office'))).toContain('No schedule right now');
  });

  it('says that the service lists no heaters when the answer carries no list', async () => {
    answer(rooms, [{ name: 'office' }]);

    expect(words(await room('office'))).toContain('Heaters not listed');
  });

  // HAS-599: the sauna is a wood fire of sauna-service, not a room of the heating
  it('leaves the sauna out, the rooms of its floor still shown', async () => {
    answer(rooms, [{ name: 'sauna', heaters: [] }, GARDEN]);

    expect(
      [...(await card()).querySelectorAll('[data-room], [data-strip-room]')].map(
        (entry) => entry.getAttribute('data-room') ?? entry.getAttribute('data-strip-room'),
      ),
    ).toEqual(['garden', 'garden']);
  });

  // owner, 2026-12-25: a floor that ends in the middle of a row left a gap
  it('lists the cards of the whole house in one grid, in the order of the floors', async () => {
    answer(rooms, [GARDEN, OFFICE, LIVING_ROOM, { name: 'winter garden', heaters: [] }]);

    const grids = (await card()).querySelectorAll('.rooms__cards');

    expect(grids).toHaveLength(1);
    expect(
      [...grids[0].querySelectorAll('[data-room]')].map((entry) => entry.getAttribute('data-room')),
    ).toEqual(['living room', 'office', 'garden', 'winter garden']);
  });

  it('leads from the tile of a room to its card, the focus on its name', async () => {
    answer(rooms, [LIVING_ROOM, OFFICE]);

    (await card()).querySelector<HTMLButtonElement>('[data-strip-room="office"]')!.click();

    expect(document.activeElement).toBe((await room('office')).querySelector('.room__name'));
  });

  it('asks for the history of every room over the one period of the page', async () => {
    answer(rooms, [LIVING_ROOM, OFFICE]);
    await card();
    const ranges = () => watched.map(({ range }) => range());
    expect(watched.map(({ room }) => room())).toEqual(['living room', 'office']);
    expect(ranges()[0]).toEqual({ from: '2026-10-07T15:00:00', to: '2026-10-08T15:00:00' });

    const week = [...(await card()).querySelectorAll('[data-testid="rooms-period"] button')][1];
    (week as HTMLButtonElement).click();
    await card();

    expect(ranges()[0].from).toBe('2026-10-02T00:00:00');
    // the same object: one question for every card
    expect(ranges()[1]).toBe(ranges()[0]);
  });

  it('keeps the same lines in every tile, so that every tile has one size', async () => {
    answer(rooms, [LIVING_ROOM, OFFICE, GARDEN, { name: 'kitchen' }]);

    const lines = async (name: string) =>
      (await room(name)).querySelectorAll(
        '.room__name, .room__state, .room__figures, .room__history, .room__heaters, .room__window-line, .room__schedule',
      ).length;

    expect(await lines('kitchen')).toBe(7);

    expect(
      new Set([
        await lines('living room'),
        await lines('office'),
        await lines('garden'),
        await lines('kitchen'),
      ]).size,
    ).toBe(1);
  });

  // the words of My room and the rooms view (review of HAS-266)
  it('says since when a window is open, and that it holds the heating', async () => {
    answer(rooms, [
      { ...OFFICE, window: { state: 'open', openSince: '2026-10-08T14:18:00', hold: true } },
    ]);

    const line = (await room('office')).querySelector('.room__window-line');

    expect(words(line?.querySelector('[data-testid="room-window"]'))).toContain(
      'Window open · 12 min ago',
    );
    expect(line?.querySelector('[data-testid="room-held"]')).toBeTruthy();
  });

  // as many lines for heaters in every tile as the room with the most has (review of HAS-266)
  it('keeps room in every tile for the heaters of the room with the most', async () => {
    const radiator = { type: 'radiator', schedules: [] };
    answer(rooms, [GARDEN, { name: 'office', heaters: [radiator, radiator, radiator] }]);

    for (const name of ['garden', 'office']) {
      expect((await room(name)).style.getPropertyValue('--heater-lines')).toBe('3');
    }
  });

  describe('the schedule of a room, in a window', () => {
    it('opens from the button of the tile, named by the room', async () => {
      answer(rooms, [LIVING_ROOM]);
      const button = (await room('living room')).querySelector('[data-testid="room-schedule"]')!;

      expect(words(button)).toBe('calendar_month Schedule living room');
      expect(document.querySelector('app-room-schedule-dialog')).toBeNull();

      const shown = await open('living room');

      expect(words(shown)).toContain('living room Ground floor · Schedule');
      // heating-service 1.14.0 takes changes to the schedules (HAS-357)
      expect(words(shown.querySelector('[data-testid="schedule-editable"]'))).toContain(
        'A change takes effect within a minute',
      );
    });

    // a room with several periods: every day of the week with its own
    it('shows every day with its periods in words, the times and the temperature', async () => {
      answer(rooms, [LIVING_ROOM]);

      const days = [
        ...(await open('living room'))
          .querySelectorAll('.schedule')[0]
          .querySelectorAll('.week__day'),
      ].map(
        (day) =>
          `${words(day.querySelector('.week__name'))} ${words(day.querySelector('.week__periods'))}`,
      );

      expect(days).toEqual([
        'Mon 06:00–08:00 · 21 °C 13:00–22:00 · 21.5 °C',
        'Tue 06:00–08:00 · 21 °C 13:00–22:00 · 21.5 °C',
        'Wed 06:00–08:00 · 21 °C 13:00–22:00 · 21.5 °C',
        'Thu (today) 06:00–08:00 · 21 °C 13:00–22:00 · 21.5 °C',
        'Fri 06:00–08:00 · 21 °C 13:00–22:00 · 21.5 °C',
        'Sat 08:00–22:30 · 21.5 °C',
        'Sun 08:00–22:30 · 21.5 °C',
      ]);
    });

    it('draws a bar per period and marks now on the row of today, by the clock of the house', async () => {
      answer(rooms, [LIVING_ROOM]);

      const days = [
        ...(await open('living room'))
          .querySelectorAll('.schedule')[0]
          .querySelectorAll('.week__day'),
      ];
      const thursday = days[3];
      const marker = thursday.querySelector<HTMLElement>('.week__now')!;

      expect(days.map((day) => day.querySelectorAll('.week__period').length)).toEqual([
        2, 2, 2, 2, 2, 1, 1,
      ]);
      expect(days.filter((day) => day.querySelector('.week__now'))).toEqual([thursday]);
      // 14:30 of 24 hours
      expect(parseFloat(marker.style.left)).toBeCloseTo((870 / 1440) * 100, 3);
      expect(thursday.querySelector<HTMLElement>('.week__period')!.style.left).toBe('25%');
    });

    it('says what the relay of each heater last reported, and when', async () => {
      answer(rooms, [LIVING_ROOM]);

      const [radiator, floor] = [...(await open('living room')).querySelectorAll('.schedule')].map(
        words,
      );

      expect(radiator).toContain('Radiator heating · reported 2 min ago');
      // HAS-642: with the age of the reading, which the card no longer tells
      expect(words(document.querySelector('[data-testid="room-reading"]'))).toBe(
        'Temperature 19.4 °C · Measured 3 min ago',
      );
      // no time of a report: nothing is said about when
      expect(floor).not.toContain('reported');
    });

    // a heater with no period at all
    it('says that a heater has no schedule', async () => {
      answer(rooms, [LIVING_ROOM]);

      const floor = (await open('living room')).querySelectorAll('.schedule')[1];

      expect(words(floor)).toContain('No schedule.');
      expect(floor.querySelector('app-heater-week')).toBeNull();
    });

    it('says that the service lists no schedule when the heater carries no list', async () => {
      answer(rooms, [{ name: 'office', heaters: [{ type: 'radiator' }] }]);

      expect(words(await open('office'))).toContain('The service does not list the schedule.');
    });

    it('says how many periods it could not read, next to those it could', async () => {
      const period = {
        days: ['MONDAY'],
        startTime: '07:00:00',
        endTime: '09:00:00',
        temperature: 20,
      };
      answer(rooms, [
        {
          name: 'office',
          heaters: [{ type: 'radiator', schedules: [period, { ...period, startTime: 'early' }] }],
        },
      ]);

      const panel = await open('office');

      expect(words(panel)).toContain('07:00–09:00 · 20 °C');
      expect(words(panel)).toContain('Periods that could not be read: 1.');
      expect(words(panel)).not.toContain('No schedule.');
    });

    it('says that a room without a heater has none', async () => {
      answer(rooms, [GARDEN]);

      // the window also holds the history of the room: what it says about the heaters is its note
      const notes = [...(await open('garden')).querySelectorAll('.dialog__body > .dialog__note')];

      expect(notes.map(words)).toEqual(['No heater']);
    });

    it('says that the service no longer lists the room, not that its heaters are unknown', async () => {
      answer(rooms, [LIVING_ROOM, OFFICE]);
      const shown = await open('office');

      answer(rooms, [LIVING_ROOM]);
      await fixture.whenStable();

      expect(words(shown.querySelector('[data-testid="room-gone"]'))).toBe(
        'The heating service no longer lists this room.',
      );
      expect(words(shown)).not.toContain('does not list the heaters');
    });

    // the place the shorter list leaves is the history's (owner, 2026-12-25)
    it.each([
      ['across the window without a heater', [], 'across'],
      ['beside the one heater', [2], 'beside'],
      ['under the first of two with the shorter list', [1, 3], 'under-first'],
      ['under the second of two with the shorter list', [3, 1], 'under-second'],
    ])('puts the history %s', async (_, counts, place) => {
      const period = {
        days: ['MONDAY'],
        startTime: '07:00:00',
        endTime: '09:00:00',
        temperature: 20,
      };
      answer(rooms, [
        {
          name: 'office',
          heaters: counts.map((count) => ({
            type: 'radiator',
            schedules: Array.from({ length: count }, () => period),
          })),
        },
      ]);

      expect(
        (await open('office')).querySelector('.dialog__body')?.getAttribute('data-history'),
      ).toBe(place);
    });

    it('follows the next answers of the service', async () => {
      answer(rooms, [LIVING_ROOM]);
      const shown = await open('living room');
      expect(shown.querySelectorAll('.schedule')).toHaveLength(2);

      answer(rooms, [{ ...LIVING_ROOM, heaters: [LIVING_ROOM.heaters![0]] }]);
      await fixture.whenStable();

      expect(shown.querySelectorAll('.schedule')).toHaveLength(1);
    });
  });

  // a 200 without a body, or anything that is no list, is not a house without rooms
  it.each([
    ['no body', null],
    ['an object', {} as unknown as Room[]],
  ])('says that the service did not answer with a list for %s', async (_, value) => {
    answer(rooms, value);

    const shown = words(await card());

    expect(shown).toContain('The service did not answer with a list of rooms.');
    expect(shown).not.toContain('The service lists no room.');
  });

  it('says that the service lists no room when it answers with none', async () => {
    answer(rooms, []);

    expect(words(await card())).toContain('The service lists no room.');
  });

  it('keeps the last rooms on screen next to the failure of the next call', async () => {
    answer(rooms, [LIVING_ROOM]);
    fail(rooms, new ApiError('server', 502));

    const shown = await card();

    expect(words(shown)).toContain('19.4 °C');
    expect(words(shown.querySelector('[role="alert"]'))).toContain(
      'The service is not available right now (error 502).',
    );
  });

  it('shows only the failure when nothing was ever answered', async () => {
    fail(rooms, new ApiError('network', 0));

    const shown = await card();

    expect(shown.querySelector('[role="alert"]')).toBeTruthy();
    expect(words(shown)).not.toContain('The service lists no room.');
    expect(shown.querySelector('[data-room]')).toBeNull();
  });

  it('speaks Polish, except for the identifiers of the rooms', async () => {
    answer(rooms, [LIVING_ROOM, OFFICE, GARDEN]);
    await useLanguage('pl');

    const shown = words(await card());

    expect(shown).toContain('Parter');
    expect(shown).toContain('living room');
    expect(shown).toContain('19,4 °C');
    expect(shown).toContain('Cel 21,5 °C');
    expect(shown).toContain('local_fire_department Grzejnik: grzeje');
    expect(shown).toContain('Podłoga: nie grzeje');
    expect(shown).toContain('Grzejnik: brak stanu');
    expect(shown).toContain('Brak odczytu');
    expect(words(await open('living room'))).toContain('czw. (dzisiaj)');
    expect(words(document.querySelector('[data-testid="room-reading"]'))).toContain(
      'Pomiar 3 min temu',
    );
  });
});
