import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import {
  FakeQueryResource,
  FakeResource,
  answer,
  answerQuery,
  fail,
  failQuery,
  fakeQueryResource,
  fakeResource,
} from '../../../testing/fake-resource';
import { provideI18nTesting, useLanguage } from '../../../testing/i18n';
import { ApiError } from '../../core/api/api-error';
import { Appliance } from '../../data-access/appliance/appliance-api';
import { ApplianceStore } from '../../data-access/appliance/appliance-store';
import { Detector, SafetyRead } from '../../data-access/safety/safety-api';
import { SafetyStore } from '../../data-access/safety/safety-store';
import { SaunaApi, SaunaState } from '../../data-access/sauna/sauna-api';
import { WasteCollection } from '../../data-access/waste/waste-api';
import { WasteStore } from '../../data-access/waste/waste-store';
import { BlindsApi, RoomBlinds } from '../../data-access/blinds/blinds-api';
import {
  Battery,
  BatteryReserve,
  ChargeState,
  EnergyApi,
  EnergyFlows,
  EnergyForecast,
  EnergyStatus,
} from '../../data-access/energy/energy-api';
import { EmptyHouse, LightApi, RoomLights } from '../../data-access/light/light-api';
import { BoilerApi, BoilerStatus } from '../../data-access/boiler/boiler-api';
import {
  HeatingApi,
  HeatingStatus,
  Room,
  TemperatureSensor,
} from '../../data-access/heating/heating-api';
import { PresenceApi, ResidentPresence } from '../../data-access/presence/presence-api';
import {
  ConsumptionQuery,
  WaterApi,
  WaterConsumption,
  WaterTemperatures,
  WaterValve,
} from '../../data-access/water/water-api';
import { CurrentWeather, Rain, WeatherApi } from '../../data-access/weather/weather-api';
import { GarageGate, GateApi, GateRead } from '../../data-access/gate/gate-api';
import { Overview } from './overview';
import { ProfileStore } from '../../core/profile/profile-store';
import { MemberRequest, MemberRequestsApi } from '../../data-access/household/member-requests-api';

// 18:30 in the house (summer time, UTC+2)
const NOW = new Date('2026-10-10T16:30:00Z');

const ROOMS: readonly Room[] = [
  {
    name: 'living room',
    temperature: { value: 21.44, updatedAt: '2026-10-10T18:28:00' },
    heaters: [{ type: 'radiator', working: true }],
  },
  {
    name: 'bedroom',
    temperature: { value: 18.9, updatedAt: '2026-10-10T18:27:00' },
    heaters: [{ type: 'radiator', working: false }],
  },
  { name: 'garage', heaters: [] },
  // outside the house: counted, and never its coldest room
  { name: 'garden', temperature: { value: 4, updatedAt: '2026-10-10T18:20:00' }, heaters: [] },
];

const SENSORS: readonly TemperatureSensor[] = [
  { room: 'living room', lastReadingAt: '2026-10-10T18:28:00', stale: false, muted: false },
  { room: 'bathroom down', lastReadingAt: '2026-10-07T09:00:00', stale: true, muted: false },
  { room: 'office', lastReadingAt: '2026-08-21T09:00:00', stale: true, muted: true },
  // HAS-599: the sensor of the sauna is sauna-service's - never counted among the silent sensors of the heating
  { room: 'sauna', lastReadingAt: '2026-08-21T09:00:00', stale: true, muted: false },
];

const BOILER: BoilerStatus = {
  furnace: { working: true },
  pumps: { hot_water: { working: false }, heating: {} },
};

const PEOPLE: readonly ResidentPresence[] = [
  { name: 'Aurelia', present: true, lastCheckedAt: '2026-10-10T18:29:00' },
  { name: 'Borys', present: false, lastCheckedAt: '2026-10-10T18:29:00' },
  { name: 'Cecylia', present: false, lastCheckedAt: null },
];

const WEATHER: CurrentWeather = {
  temperature: { value: 12.34, measuredAt: '2026-10-10T18:29:10', stale: false },
  dewPoint: { value: 6.07, measuredAt: '2026-10-10T18:29:10', stale: false },
  wind: { value: 3.2, measuredAt: '2026-10-10T18:29:20', stale: false },
  gust: { value: 5.71, measuredAt: '2026-10-10T18:29:20', stale: false },
  raining: { value: false, measuredAt: '2026-10-10T18:28:40', stale: false },
  illuminance: { value: 21310, measuredAt: '2026-10-10T18:29:00', stale: false },
  humidity: { value: 58, measuredAt: '2026-10-10T18:29:10', stale: false },
};

type Tile =
  | 'heating'
  | 'water'
  | 'boiler'
  | 'presence'
  | 'weather'
  | 'blinds'
  | 'light'
  | 'appliance'
  | 'energy'
  | 'valve'
  | 'aircon'
  | 'requests'
  | 'safety'
  | 'gate'
  | 'sauna'
  | 'waste';

describe('Overview', () => {
  let heating: FakeResource<HeatingStatus>;
  let rooms: FakeResource<readonly Room[] | null>;
  let sensors: FakeResource<readonly TemperatureSensor[] | null>;
  let water: FakeResource<WaterTemperatures | null>;
  let valve: FakeResource<WaterValve>;
  let consumption: FakeQueryResource<ConsumptionQuery, WaterConsumption | null>;
  let boiler: FakeResource<BoilerStatus>;
  let presence: FakeResource<readonly ResidentPresence[] | null>;
  let weather: FakeResource<CurrentWeather | null>;
  let rain: FakeResource<Rain | null>;
  let blinds: FakeResource<readonly RoomBlinds[] | null>;
  let lights: FakeResource<readonly RoomLights[] | null>;
  let emptyHouse: FakeResource<EmptyHouse | null>;
  let appliances: FakeResource<readonly Appliance[] | null>;
  let energyFlows: FakeResource<EnergyFlows | null>;
  let energyBattery: FakeResource<Battery | null>;
  let energyStatus: FakeResource<EnergyStatus | null>;
  let energyForecast: FakeResource<EnergyForecast | null>;
  let energyReserve: FakeResource<BatteryReserve | null>;
  let energyCharge: FakeResource<ChargeState | null>;
  let fixture: ComponentFixture<Overview>;
  let requests: FakeQueryResource<string | undefined, readonly MemberRequest[] | null>;
  let requestsAsked: () => string | undefined;
  let safety: FakeResource<SafetyRead | null>;
  let garages: FakeResource<readonly GarageGate[] | null>;
  let gateRead: FakeResource<GateRead | null>;
  let sauna: FakeResource<SaunaState | null>;
  let waste: FakeResource<readonly WasteCollection[] | null>;

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setInterval', 'clearInterval'] });
    heating = fakeResource();
    rooms = fakeResource();
    sensors = fakeResource();
    water = fakeResource();
    valve = fakeResource();
    consumption = fakeQueryResource();
    boiler = fakeResource();
    presence = fakeResource();
    weather = fakeResource();
    rain = fakeResource();
    blinds = fakeResource();
    lights = fakeResource();
    emptyHouse = fakeResource();
    appliances = fakeResource();
    energyFlows = fakeResource();
    energyBattery = fakeResource();
    energyStatus = fakeResource();
    energyForecast = fakeResource();
    energyReserve = fakeResource();
    energyCharge = fakeResource();
    requests = fakeQueryResource();
    safety = fakeResource();
    garages = fakeResource();
    gateRead = fakeResource();
    sauna = fakeResource();
    waste = fakeResource();
    TestBed.configureTestingModule({
      providers: [
        provideI18nTesting(),
        provideRouter([]),
        {
          provide: HeatingApi,
          useValue: {
            watchStatus: () => heating,
            watchRooms: () => rooms,
            watchSensors: () => sensors,
          },
        },
        {
          provide: WaterApi,
          useValue: {
            watchTemperatures: () => water,
            watchValve: () => valve,
            watchConsumption: () => consumption,
          },
        },
        { provide: BoilerApi, useValue: { watchStatus: () => boiler } },
        { provide: PresenceApi, useValue: { watchNow: () => presence } },
        { provide: WeatherApi, useValue: { watchCurrent: () => weather, watchRain: () => rain } },
        { provide: BlindsApi, useValue: { watchBlinds: () => blinds } },
        {
          provide: LightApi,
          useValue: { watchLights: () => lights, watchEmptyHouse: () => emptyHouse },
        },
        {
          provide: EnergyApi,
          useValue: {
            watchFlows: () => energyFlows,
            watchBattery: () => energyBattery,
            watchStatus: () => energyStatus,
            watchForecast: () => energyForecast,
            watchReserve: () => energyReserve,
            watchCharge: () => energyCharge,
          },
        },
        {
          provide: ProfileStore,
          useValue: {
            profile: signal({ name: 'Ola', role: 'admin', rooms: [] }),
            members: signal([{ name: 'Ola' }, { name: 'Borys' }]),
          },
        },
        {
          provide: MemberRequestsApi,
          useValue: {
            watch: (member: () => string | undefined) => {
              requestsAsked = member;
              return requests;
            },
          },
        },
        {
          provide: ApplianceStore,
          useFactory: () => ({ appliances: appliances }),
        },
        { provide: SafetyStore, useFactory: () => ({ safety }) },
        {
          provide: GateApi,
          useValue: { watchGaragesForTile: () => garages, watchGate: () => gateRead },
        },
        { provide: SaunaApi, useValue: { watchState: () => sauna } },
        { provide: WasteStore, useFactory: () => ({ collections: waste }) },
      ],
    });
    fixture = TestBed.createComponent(Overview);
  });

  afterEach(() => vi.useRealTimers());

  const page = () => fixture.nativeElement as HTMLElement;
  const words = (element: Element | null | undefined) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

  async function tile(name: Tile): Promise<HTMLElement> {
    await fixture.whenStable();
    return page().querySelector(`[data-testid="tile-${name}"]`) as HTMLElement;
  }

  function answerAll(): void {
    answer(heating, { isHeatingEnabled: true, updatedAt: '2026-09-28T06:45:12.840868' });
    answer(rooms, ROOMS);
    answer(sensors, SENSORS);
    answer(water, {
      measuredAt: '2026-10-10T18:28:50',
      water: { temperature: 46.81 },
      circulation: { temperature: 26.44 },
    });
    answer(boiler, BOILER);
    answer(presence, PEOPLE);
    answer(weather, WEATHER);
    answer(rain, { raining: false });
    answer(blinds, []);
    answer(lights, []);
    answer(emptyHouse, { house: 'occupied', enabled: true, active: false });
  }

  it('shows a progress bar in every tile until its call has answered', async () => {
    for (const name of ['heating', 'water', 'boiler', 'presence', 'weather', 'blinds'] as const) {
      expect((await tile(name)).querySelector('mat-progress-bar'), name).toBeTruthy();
    }

    answer(boiler, BOILER);

    expect((await tile('boiler')).querySelector('mat-progress-bar')).toBeNull();
    expect((await tile('water')).querySelector('mat-progress-bar')).toBeTruthy();
  });

  // HAS-322: the valve of the garage and the water of today, the administrator's like the whole page
  describe('the water valve', () => {
    // 18:30 in the house, on 10 October
    const TODAY: ConsumptionQuery = { range: 'day', at: '2026-10-10' };

    it('tells the state, the flow and the water of today, and leads to the water page', async () => {
      answer(valve, {
        state: 'open',
        flowRate: 6.5,
        pressure: 4.92,
        measuredAt: '2026-10-10T18:29:50',
      });
      answerQuery(consumption, TODAY, { total: 0.231, buckets: [] });

      const text = words(await tile('valve'));
      expect(text).toContain('Water valve Open');
      expect(text).toContain('Flow 6.5 l/min');
      expect(text).toContain('Used today 231 L');
      expect(text).toContain('Reported');
      expect((await tile('valve')).querySelector('a.tile__link')?.getAttribute('href')).toBe(
        '/water',
      );
    });

    // missing is never off: a state or a flow the answer leaves out is not known, the water of today too
    it('says not known for what the answer leaves out, never closed or zero', async () => {
      answer(valve, { pressure: 4.92 });
      answerQuery(consumption, TODAY, { buckets: [] });

      const text = words(await tile('valve'));
      expect(text).toContain('Water valve not known');
      expect(text).toContain('Flow not known');
      expect(text).toContain('Used today not known');
      expect(text).not.toContain('Closed');
    });

    it('says a closed valve and a day without water as they are', async () => {
      answer(valve, { state: 'closed', flowRate: 0, measuredAt: '2026-10-10T18:29:50' });
      answerQuery(consumption, TODAY, { total: 0, buckets: [] });

      const text = words(await tile('valve'));
      expect(text).toContain('Water valve Closed');
      expect(text).toContain('Flow 0.0 l/min');
      expect(text).toContain('Used today 0 L');
    });

    it('calls the valve out of date once it was not heard for more than 3 minutes', async () => {
      answer(valve, { state: 'open', measuredAt: '2026-10-10T18:26:50' });

      const measured = (await tile('valve')).querySelector('[data-testid="valve-measured"]');
      expect(measured?.classList).toContain('tile__detail--alert');
      expect(words(measured)).toContain('the valve has not been heard since');
    });

    it('says when the valve has reported nothing yet', async () => {
      answer(valve, {});

      expect(words(await tile('valve'))).toContain('The valve has reported nothing yet.');
    });

    // the water of today is a call of its own: its failure is told in the tile, the valve still shown
    it('tells a failure of the water of today apart from the valve', async () => {
      answer(valve, { state: 'open', measuredAt: '2026-10-10T18:29:50' });
      failQuery(consumption, TODAY, new ApiError('server', 502));

      const text = words(await tile('valve'));
      expect(text).toContain('Water valve Open');
      expect(text).toContain('Used today not known');
      expect((await tile('valve')).querySelectorAll('[role="alert"]')).toHaveLength(1);
    });

    it('words the refusal of a service without a valve', async () => {
      fail(
        valve,
        new ApiError('client', 404, [
          { message: 'No water valve is registered', code: 'NOT_FOUND_VALVE' },
        ]),
      );

      expect(words(await tile('valve'))).toContain('No water valve is registered.');
    });
  });

  it('leads from every tile to the dashboard that has the rest', async () => {
    const link = async (name: Tile) =>
      (await tile(name)).querySelector('a.tile__link')?.getAttribute('href');

    expect(await link('heating')).toBe('/heating');
    expect(await link('water')).toBe('/water');
    expect(await link('boiler')).toBe('/boiler');
    expect(await link('presence')).toBe('/presence');
    expect(await link('weather')).toBe('/weather');
    expect(await link('blinds')).toBe('/blinds');
    // the page of the units (HAS-395); the tile came first and led nowhere (the owner on HAS-431)
    expect(await link('aircon')).toBe('/aircon');
    // HAS-604: the Sauna page
    expect(await link('sauna')).toBe('/sauna');
    // HAS-627
    expect(await link('waste')).toBe('/waste');
  });

  // one tile for the heating (owner, 2026-10-21, HAS-266): the state, the rooms, the silent
  // sensors - and no switch, which is on the heating page only
  describe('the heating', () => {
    it('tells the state of the system and since when, and offers no switch', async () => {
      answerAll();

      const heatingTile = await tile('heating');

      expect(words(heatingTile.querySelector('[data-testid="heating-state"]'))).toBe(
        'check_circle Enabled',
      );
      expect(words(heatingTile)).toContain('Switched on: 28 Sept 2026, 06:45');
      expect(heatingTile.querySelector('button')).toBeNull();
      expect(page().querySelector('[data-testid="heating-switch"]')).toBeNull();
    });

    it('says how many rooms there are, how many are heated, and the two extremes', async () => {
      answerAll();

      const text = words(await tile('heating'));

      expect(text).toContain('Rooms: 4');
      expect(text).toContain('Being heated now: 1');
      // each with the age of its reading: the service keeps the last one of a silent sensor
      expect(text).toMatch(/Coldest bedroom 18\.9 °C 3 min\.? ago/);
      expect(text).toMatch(/Warmest living room 21\.4 °C 2 min\.? ago/);
      expect(text).not.toContain('garden');
    });

    // right after a start of the service no relay has answered: "0 heated" would be a claim
    it('claims nothing about heating while no relay has answered', async () => {
      answerAll();
      answer(rooms, [{ name: 'living room', temperature: { value: 21 }, heaters: [{}] }]);

      expect((await tile('heating')).querySelector('[data-testid="rooms-heating"]')).toBeNull();
    });

    // a red light blinking next to the title (owner, 2026-10-21): its words for a screen reader
    it('lights a signal by the title when sensors fell silent, and names none of them', async () => {
      answerAll();

      const signal = (await tile('heating')).querySelector(
        'mat-card-title [data-testid="tile-signal"]',
      );

      expect(signal?.getAttribute('aria-label')).toBe('Silent sensors: 2 of 3.');
      expect(signal?.getAttribute('role')).toBe('img');
      expect(words(await tile('heating'))).not.toContain('muted');
    });

    it('lights no signal while every sensor reports', async () => {
      answerAll();
      answer(sensors, [SENSORS[0]]);

      expect((await tile('heating')).querySelector('[data-testid="tile-signal"]')).toBeNull();
    });

    it('says the signal in the language on screen', async () => {
      await useLanguage('pl');
      answerAll();

      expect(
        (await tile('heating'))
          .querySelector('[data-testid="tile-signal"]')
          ?.getAttribute('aria-label'),
      ).toBe('Milczące czujniki: 2 z 3.');
    });

    // the failures of the other calls are not held back by the call of the state (review of HAS-266)
    it('tells a failure of the rooms while the state of the system still loads', async () => {
      fail(rooms, new ApiError('server', 502));

      const heatingTile = await tile('heating');

      expect(heatingTile.querySelector('mat-progress-bar')).toBeTruthy();
      expect(words(heatingTile.querySelector('[role="alert"]'))).toContain('(error 502)');
    });

    it('tells a failure of the rooms or the sensors in the tile, apart from the state', async () => {
      answerAll();
      fail(sensors, new ApiError('server', 502));

      const heatingTile = await tile('heating');

      expect(heatingTile.querySelector('[role="alert"]')).toBeTruthy();
      expect(words(heatingTile.querySelector('[data-testid="heating-state"]'))).toContain(
        'Enabled',
      );
    });
  });

  describe('the hot water', () => {
    it('shows both temperatures and when the sensors were read', async () => {
      answerAll();

      const text = words(await tile('water'));

      expect(text).toContain('Tank 46.8 °C');
      expect(text).toContain('Circulation 26.4 °C');
      expect(text).toMatch(/Measured 1 min\.? ago/);
    });

    // the service repeats its last row while the sensor is silent: after two missed polls the
    // tile says so, whatever the freshness of the call
    it('calls a reading out of date once the sensor was not read for more than 6 minutes', async () => {
      answer(water, { measuredAt: '2026-10-10T18:20:00', water: { temperature: 46.81 } });

      const measured = (await tile('water')).querySelector('[data-testid="water-measured"]');

      expect(words(measured)).toMatch(
        /Measured 10 min\.? ago - the sensor has not been read since\./,
      );
      expect(measured?.classList).toContain('tile__detail--alert');
    });

    it('says nothing about the age of a reading the answer does not date', async () => {
      answer(water, { water: { temperature: 46.81 } });

      expect((await tile('water')).querySelector('[data-testid="water-measured"]')).toBeNull();
    });

    it('says that nothing was measured for a 200 without a body', async () => {
      answer(water, null);

      expect(words(await tile('water'))).toContain('No temperature has been measured yet.');
    });
  });

  describe('the boiler room', () => {
    it('says of each device what its relay reports - and nothing when it does not', async () => {
      answer(boiler, BOILER);

      const text = words(await tile('boiler'));

      expect(text).toContain('Furnace On');
      expect(text).toContain('Hot-water pump Stopped');
      // a device without `working` is not "stopped"
      expect(text).toContain('Heating pump No status yet');
    });

    // HAS-572: furnace.burning of boiler-service >= 1.8.0, judged with the age of its read
    describe('whether the furnace burns', () => {
      // 18:29:40 on the clocks of the house, 20 s before NOW
      const READ = { message: 'Furnace status updated', timestamp: '2026-10-10T18:29:40' };
      const furnaceRow = async () =>
        (await tile('boiler')).querySelector<HTMLElement>('.tile__row')!;

      it.each([
        ['burning', { working: true, burning: true }, 'Furnace Burning', 'burning', false],
        [
          'enabled, not burning',
          { working: true, burning: false },
          'Furnace On, not burning',
          'idle',
          true,
        ],
        ['off', { working: false, burning: false }, 'Furnace Off', null, true],
        ['enabled, burning left out', { working: true }, 'Furnace On', null, false],
      ] as const)('says %s', async (_, furnace, expected, phase, quiet) => {
        answer(boiler, { ...BOILER, furnace: { ...furnace, lastMessageReply: READ } });

        expect(words(await tile('boiler'))).toContain(expected);
        const row = await furnaceRow();
        expect(row.getAttribute('data-phase')).toBe(phase);
        expect(row.querySelector('strong')!.classList.contains('tile__quiet')).toBe(quiet);
      });

      it('keeps the words of before for a burning read too long ago', async () => {
        answer(boiler, {
          ...BOILER,
          furnace: {
            working: true,
            burning: true,
            lastMessageReply: { ...READ, timestamp: '2026-10-10T18:20:00' },
          },
        });

        expect(words(await tile('boiler'))).toContain('Furnace On');
        expect((await furnaceRow()).hasAttribute('data-phase')).toBe(false);
      });
    });
  });

  describe('who is at home', () => {
    it('lists every member with where the presence service last found them', async () => {
      answer(presence, PEOPLE);

      const text = words(await tile('presence'));

      expect(text).toContain('Aurelia At home');
      expect(text).toContain('Borys Away');
      // listed as not present with no check at all: never observed, which is not "away"
      expect(text).toContain('Cecylia Not observed yet');
    });

    // presence-service answers 200 with its last pass for as long as it cannot look: the
    // presence page flags a check older than five minutes, and so does the tile
    it('warns when the detection last checked more than five minutes ago', async () => {
      answer(presence, [{ name: 'Aurelia', present: true, lastCheckedAt: '2026-10-10T16:30:00' }]);

      const late = (await tile('presence')).querySelector('[data-testid="presence-late"]');

      expect(words(late)).toMatch(/Last checked 2 hr\.? ago - the detection may be down\./);
    });

    it('says nothing about the detection while its last check is fresh', async () => {
      answer(presence, PEOPLE);

      expect((await tile('presence')).querySelector('[data-testid="presence-late"]')).toBeNull();
    });

    it('says that the registry has no active member', async () => {
      answer(presence, []);

      expect(words(await tile('presence'))).toContain('No active member');
    });
  });

  // HAS-254: the blinds counted by what they report
  describe('the blinds', () => {
    const rows = async () =>
      [...(await tile('blinds')).querySelectorAll('.tile__row')].map((row) => words(row));

    it('counts the open, the closed, the moving and the not known', async () => {
      answer(blinds, [
        {
          room: 'office',
          blinds: [
            { id: 1, position: 40 },
            { id: 2, position: 0 },
            { id: 3, state: 'opening', position: 20 },
          ],
        },
        // an Eaton blind without a position: its state, and one nothing was heard of
        { room: 'living room', blinds: [{ id: 7, state: 'closed' }, { id: 8 }] },
      ]);

      expect(await rows()).toEqual(['Open 1', 'Closed 2', 'Moving 1', 'Not known 1']);
    });

    it('leaves out the moving and the not known when there are none', async () => {
      answer(blinds, [{ room: 'office', blinds: [{ id: 1, state: 'open' }] }]);

      expect(await rows()).toEqual(['Open 1', 'Closed 0']);
    });

    it('says when the service knows no blind', async () => {
      answer(blinds, []);

      expect(words(await tile('blinds'))).toContain('The blinds service knows no blind yet.');
    });
  });

  // HAS-268: the lights counted, where one is on, and the empty house - two calls in one tile
  describe('the lights', () => {
    const rows = async () =>
      [...(await tile('light')).querySelectorAll('.tile__row')].map((row) => words(row));

    it('counts the on, the off and the not known, and names the rooms with a light on', async () => {
      answer(lights, [
        {
          room: 'office',
          lights: [
            { id: 1, on: true },
            { id: 2, on: false },
          ],
        },
        { room: 'kitchen', lights: [{ id: 3, on: false }] },
        // a light nothing was heard of yet, and one on in a third room
        { room: 'hall up', lights: [{ id: 4 }, { id: 5, on: true }] },
      ]);

      expect(await rows()).toEqual(['On 2', 'Off 2', 'Not known 1']);
      expect(words((await tile('light')).querySelector('[data-testid="lit-rooms"]'))).toBe(
        'Lit in: office, hall up',
      );
    });

    it('leaves out the not known and the rooms when nothing is on', async () => {
      answer(lights, [{ room: 'office', lights: [{ id: 1, on: false }] }]);

      expect(await rows()).toEqual(['On 0', 'Off 1']);
      expect((await tile('light')).querySelector('[data-testid="lit-rooms"]')).toBeNull();
    });

    it('says when the service knows no light', async () => {
      answer(lights, []);

      expect(words(await tile('light'))).toContain('The light service knows no light.');
    });

    it('says whether the house is empty, and whether the empty house is acted on', async () => {
      answer(lights, []);
      answer(emptyHouse, { house: 'empty', enabled: true, active: true });

      const line = (await tile('light')).querySelector('[data-testid="empty-house"]')!;
      expect(words(line)).toBe('The house is empty · the empty house is acted on');
      expect(line.getAttribute('data-house')).toBe('empty');

      answer(emptyHouse, { house: 'occupied', enabled: false });
      expect(words((await tile('light')).querySelector('[data-testid="empty-house"]'))).toBe(
        'Somebody is at home · the empty house is watched only',
      );
    });

    it('does not guess the house from a word it does not know', async () => {
      answer(lights, []);
      answer(emptyHouse, { house: 'maybe' });

      expect(words((await tile('light')).querySelector('[data-testid="empty-house"]'))).toBe(
        'Whether anybody is at home is not known',
      );
    });

    it('tells a failure of the empty house in the tile, apart from the lights', async () => {
      answer(lights, [{ room: 'office', lights: [{ id: 1, on: true }] }]);
      fail(emptyHouse, new ApiError('server', 502));

      const shown = await tile('light');
      expect(words(shown.querySelector('[role="alert"]'))).toContain('(error 502)');
      expect(await rows()).toEqual(['On 1', 'Off 0']);
    });

    it('leads to the lights page', async () => {
      answerAll();

      expect((await tile('light')).querySelector('a')?.getAttribute('href')).toBe('/lights');
    });
  });

  // HAS-282: what the appliances do - no page of their own yet, and nothing here acknowledges
  describe('the appliances', () => {
    const rows = async () =>
      [...(await tile('appliance')).querySelectorAll('.tile__row')].map((row) => words(row));

    it('names what runs - a pause of a cycle included - and what waits to be emptied', async () => {
      answer(appliances, [
        { id: 61, name: 'Washing machine', state: 'running' },
        { id: 62, name: 'Dryer', state: 'finished' },
        { id: 63, name: 'Dishwasher', state: 'finishing' },
        { id: 64, name: 'Spare', state: 'idle' },
      ]);

      expect(await rows()).toEqual([
        'Running Washing machine, Dishwasher',
        'Waits to be emptied Dryer',
      ]);
    });

    it('says none for what does not run or wait, and counts the not known', async () => {
      answer(appliances, [
        { id: 61, name: 'Washing machine', state: 'idle' },
        { id: 62, name: 'Dryer' },
      ]);

      expect(await rows()).toEqual(['Running None', 'Waits to be emptied None', 'Not known 1']);
    });

    // HAS-283: the title leads to the appliances page; nothing on the tile acknowledges
    it('offers nothing to press and leads to the appliances page', async () => {
      answer(appliances, [{ id: 62, name: 'Dryer', state: 'finished' }]);

      const shown = await tile('appliance');
      expect(shown.querySelectorAll('button')).toHaveLength(0);
      expect([...shown.querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual([
        '/appliances',
      ]);
    });

    it('says when the household has no appliance', async () => {
      answer(appliances, []);

      expect(words(await tile('appliance'))).toContain('The household has no appliance yet.');
    });
  });

  // HAS-438: the requests of the member of the profile and what the member wrote for the others - two calls
  // HAS-438: the requests for the member of the profile - one call; what the member wrote for the others is the
  // requests page's (it reads every other member's list)
  describe('the requests', () => {
    it('counts the requests for the member, the first of them named, and leads to the requests page', async () => {
      await fixture.whenStable();
      answerQuery(requests, requestsAsked(), [
        { id: 1, text: 'Bread and milk', author: 'Borys' },
        { id: 2, text: 'Parcel', author: 'Borys', doneAt: '2026-10-01T10:00:00' },
      ]);

      const shown = await tile('requests');
      expect(words(shown)).toContain('Requests for you 1');
      expect(words(shown)).not.toContain('for the others');
      expect([...shown.querySelectorAll('[data-testid="tile-request"]')].map(words)).toEqual([
        'Bread and milk',
      ]);
      expect(shown.querySelectorAll('button')).toHaveLength(0);
      expect(shown.querySelector('a.tile__link')?.getAttribute('href')).toBe('/requests');
    });

    it('says when nothing waits, and tells a failed read', async () => {
      await fixture.whenStable();
      answerQuery(requests, requestsAsked(), []);
      expect(words(await tile('requests'))).toContain('Requests for you None');

      failQuery(requests, requestsAsked(), new ApiError('server', 500));
      expect((await tile('requests')).querySelector('app-api-error-strip .strip')).not.toBeNull();
    });
  });

  // HAS-341: the energy now - three calls of one tile, the flows its own; the grid lost in red
  describe('the energy', () => {
    const row = async (of: string) =>
      words((await tile('energy')).querySelector(`[data-energy="${of}"]`));

    it('tells the panels, the house, the grid and the battery now, and leads to the energy page', async () => {
      answer(energyFlows, { production: 5320, houseLoad: 1690, gridPower: -1480 });
      answer(energyBattery, { soc: 68, direction: 'charging', stale: false });
      answer(energyStatus, { sources: [], grid: { state: 'present' } });

      expect(await row('production')).toBe('Panels now 5.32 kW');
      expect(await row('house')).toBe('House now 1.69 kW');
      expect(await row('grid')).toBe('Returning to the grid 1.48 kW');
      expect(await row('battery')).toBe('Charging 68 %');
      expect((await tile('energy')).querySelector('[data-testid="energy-grid-lost"]')).toBeNull();
      expect((await tile('energy')).querySelector('a.tile__link')?.getAttribute('href')).toBe(
        '/energy',
      );
    });

    // HAS-504 (owner, 2026-11-24): a problem of a tile is the blinking light by its title, its words in the tooltip
    it('lights the signal for a lost grid, and says what is not known as not known', async () => {
      answer(energyFlows, { production: 0 });
      answer(energyBattery, { stale: true });
      answer(energyStatus, { grid: { state: 'lost', frequency: 51.02, frequencyOff: true } });

      expect(
        (await tile('energy'))
          .querySelector('mat-card-title [data-testid="tile-signal"]')
          ?.getAttribute('aria-label'),
      ).toBe('The grid is lost - the house runs on the battery');
      expect(await row('grid')).toBe('Grid not known');
      expect(await row('battery')).toBe('Battery not known');
    });

    // HAS-504: the grid present at 51 Hz - a generator, likely; red only when the service says so
    it('lights the signal for a grid frequency off the band, and none for one inside it', async () => {
      answer(energyFlows, { production: 0 });
      answer(energyStatus, { grid: { state: 'present', frequency: 51.02, frequencyOff: true } });
      expect(
        (await tile('energy'))
          .querySelector('mat-card-title [data-testid="tile-signal"]')
          ?.getAttribute('aria-label'),
      ).toContain('The grid frequency is off the band (51.02 Hz)');

      answer(energyStatus, { grid: { state: 'present', frequency: 50.01, frequencyOff: false } });
      expect(
        (await tile('energy'))
          .querySelector('mat-card-title [data-testid="tile-signal"]')
          ?.getAttribute('aria-label'),
      ).toBeUndefined();
    });

    // HAS-527: the load shedding - a row while it lasts and the blinking light after the lost grid, never off when left out
    it('tells the load shedding while it lasts and lights the signal after the lost grid', async () => {
      answer(energyFlows, { production: 0 });
      answer(energyStatus, {
        grid: { state: 'present' },
        shedding: { active: true, since: '2026-11-29T17:50:00' },
      });
      const signal = async () =>
        (await tile('energy'))
          .querySelector('mat-card-title [data-testid="tile-signal"]')
          ?.getAttribute('aria-label');

      expect(await row('shedding')).toBe('Load shedding since 29 Nov 2026, 17:50');
      expect(await signal()).toBe('Load shedding is on');

      answer(energyStatus, {
        grid: { state: 'present' },
        shedding: { active: true, since: '2026-11-29T17:50:00', endsAt: '2026-11-29T19:31:00' },
      });
      expect(await row('shedding')).toBe('Load shedding until 29 Nov 2026, 19:31');
      expect(await signal()).toBe('Load shedding is on until 29 Nov 2026, 19:31');

      // the lost grid first
      answer(energyStatus, {
        grid: { state: 'lost' },
        shedding: { active: true, since: '2026-11-29T17:50:00' },
      });
      expect(await signal()).toBe('The grid is lost - the house runs on the battery');

      answer(energyStatus, { grid: { state: 'present' }, shedding: { active: false } });
      expect(await row('shedding')).toBe('');
      expect(await signal()).toBeUndefined();

      answer(energyStatus, { grid: { state: 'present' } });
      expect((await tile('energy')).querySelector('[data-testid="energy-shedding"]')).toBeNull();
    });

    // HAS-496 (owner 2026-11-25): the work mode the energy service set - a charge, the reserve in Back Up, Self Use;
    // since HAS-519 only while the inverter is not read, labelled as such
    it('tells the work mode the service wrote while the inverter is not read, and not known before the reserve is', async () => {
      answer(energyFlows, { production: 0 });
      expect(await row('workMode')).toBe('Inverter not known');

      answer(energyReserve, { enabled: false, level: 80, writeState: 'none' });
      expect(await row('workMode')).toBe('Inverter set: Self Use');

      answer(energyReserve, { enabled: true, level: 80, writeState: 'sent' });
      expect(await row('workMode')).toBe('Inverter set: Back Up - reserve 80 %');

      answer(energyCharge, { active: true, run: { state: 'charging', targetSoc: 90 } });
      expect(await row('workMode')).toBe('Inverter set: Charging from the grid to 90 %');
    });

    // HAS-519: what the SOLAX runs, read from its dongle; a reserve it does not hold lights the signal
    it('tells the mode the inverter reads and lights the signal for a reserve it does not hold', async () => {
      answer(energyFlows, { production: 0 });
      answer(energyReserve, {
        enabled: true,
        level: 80,
        inverter: { workMode: 'back up', minSoc: 75, chargeTo: 80 },
        floorBelowLevel: true,
      });
      expect(await row('workMode')).toBe('Inverter Back Up - Min SoC 75 %');
      const signal = async () =>
        (await tile('energy'))
          .querySelector('mat-card-title [data-testid="tile-signal"]')
          ?.getAttribute('aria-label')
          // the per cent sign follows a no-break space
          ?.replaceAll(' ', ' ');
      expect(await signal()).toBe('The inverter holds only 75 %, the reserve is 80 %.');

      answer(energyReserve, {
        enabled: true,
        level: 80,
        inverter: { workMode: 'back up', minSoc: 80, chargeTo: 80 },
        floorBelowLevel: false,
      });
      expect(await signal()).toBeUndefined();

      // the settings of /status while the reserve carries none
      answer(energyReserve, { enabled: false, level: 80 });
      answer(energyStatus, { grid: { state: 'present' }, inverter: { workMode: 'self use' } });
      expect(await row('workMode')).toBe('Inverter Self Use');

      // a charge from the grid going on is told first, whatever mode the inverter reads
      answer(energyCharge, { active: true, run: { state: 'charging', targetSoc: 90 } });
      expect(await row('workMode')).toBe('Inverter Charging from the grid to 90 %');
    });

    // HAS-373: tomorrow of the forecast, as much as the answer says
    it('tells tomorrow of the forecast in a line', async () => {
      answer(energyFlows, { production: 0 });
      const tomorrow = async () =>
        words((await tile('energy')).querySelector('[data-testid="energy-tomorrow"]'));

      answer(energyForecast, {
        stale: false,
        days: [
          { day: '2026-11-04', totalKwh: 4.1, category: 'poor' },
          { day: '2026-11-05', totalKwh: 6.4, category: 'poor' },
        ],
      });
      expect(await tomorrow()).toBe('Tomorrow: poor, about 6 kWh');

      answer(energyForecast, {
        stale: false,
        days: [{ day: '2026-11-04' }, { day: '2026-11-05', totalKwh: 6.4 }],
      });
      expect(await tomorrow()).toBe('Tomorrow: about 6 kWh');

      answer(energyForecast, { stale: true, days: [] });
      expect(await tomorrow()).toBe('Tomorrow: forecast not known');

      await useLanguage('pl');
      answer(energyForecast, {
        stale: false,
        days: [{ day: '2026-11-04' }, { day: '2026-11-05', totalKwh: 1.8, category: 'none' }],
      });
      expect(await tomorrow()).toBe('Jutro: praktycznie brak, ok. 2 kWh');
    });

    it('tells a failure of the battery or the grid in the tile, apart from the flows', async () => {
      answer(energyFlows, { production: 0 });
      fail(energyStatus, new ApiError('server', 502));

      expect(
        (await tile('energy')).querySelector('app-api-error-strip:not(:empty)'),
      ).not.toBeNull();
      expect(await row('production')).toBe('Panels now 0 W');
    });
  });

  describe('the weather', () => {
    const row = async (metric: string) =>
      words((await tile('weather')).querySelector(`[data-metric="${metric}"]`));

    it('shows the temperature, the dew point, the wind, the rain and the daylight', async () => {
      answer(weather, WEATHER);
      answer(rain, { raining: false, intensity: 'none' });

      expect(await row('temperature')).toBe('Temperature 12.3 °C');
      expect(await row('dewPoint')).toBe('Dew point 6.1 °C');
      expect(await row('wind')).toBe('Wind 3.2 m/s gusts 5.7 m/s');
      expect(await row('raining')).toBe('Rain None');
      expect(await row('illuminance')).toBe('Daylight 21,310 lx');
      // the newest of the readings the tile shows: the wind, 40 s before now
      expect(words((await tile('weather')).querySelector('[data-testid="weather-measured"]'))).toBe(
        'Measured 40 sec ago',
      );
    });

    // HAS-431: the reading of the strip, no second call - the word of the level beside its colour, no values (the owner)
    it('tells the air quality in a word and its colour, no values', async () => {
      answer(weather, {
        ...WEATHER,
        pm10: { value: 58, measuredAt: '2026-10-10T18:26:00', stale: false },
        airQualityLevel: { value: 3, measuredAt: '2026-10-10T18:26:00', stale: false },
      });

      expect(await row('airQualityLevel')).toBe('Air quality Moderate');
      const air = (await tile('weather')).querySelector('[data-metric="airQualityLevel"]');
      expect(air?.querySelector('app-air-level-dot')?.getAttribute('data-level')).toBe('3');
    });

    it('marks the air quality out of date while the rest is fresh, and draws no row without a level', async () => {
      answer(weather, {
        ...WEATHER,
        airQualityLevel: { value: 5, measuredAt: '2026-10-10T17:40:00', stale: true },
      });

      expect(await row('airQualityLevel')).toBe('Air quality out of date Bad');

      answer(weather, {
        ...WEATHER,
        pm10: { value: 58, measuredAt: '2026-10-10T18:26:00', stale: false },
      });
      expect((await tile('weather')).querySelector('[data-metric="airQualityLevel"]')).toBeNull();
    });

    // the air quality sensor is another device: its fresh reading does not hide a silent station
    it('keeps the silence of the station when only the air quality sensor is heard', async () => {
      const old = { measuredAt: '2026-10-10T17:40:00', stale: true };
      answer(weather, {
        temperature: { ...old, value: 9.5 },
        airQualityLevel: { value: 2, measuredAt: '2026-10-10T18:29:00', stale: false },
      });

      expect(words((await tile('weather')).querySelector('[data-testid="weather-measured"]'))).toBe(
        'Measured 50 min ago - the station has not been heard since.',
      );
      expect(await row('airQualityLevel')).toBe('Air quality Good');
    });

    // HAS-634: from the rain of the service, never from the flag of the wet sensor
    it('says when it rains, and how much', async () => {
      answer(weather, WEATHER);
      answer(rain, { raining: true, intensity: 'heavy' });
      expect(await row('raining')).toBe('Rain Raining heavy');

      answer(rain, { raining: true, intensity: 'drizzle' });
      expect(await row('raining')).toBe('Rain Raining drizzle');

      // the gauge not heard: how much is not known, no word of it
      answer(rain, { raining: true });
      expect(await row('raining')).toBe('Rain Raining');
    });

    it('says the rain is not known when the service does not say or the call fails, never none', async () => {
      answer(weather, {
        ...WEATHER,
        raining: { value: true, measuredAt: '2026-10-10T18:29:00', stale: false },
      });
      expect((await tile('weather')).querySelector('[data-metric="raining"]')).toBeNull();

      answer(rain, { stale: true, sensorWet: true });
      expect(await row('raining')).toBe('Rain Not known');

      rain.lastUpdated.set(undefined);
      fail(rain, new ApiError('client', 404));
      expect(await row('raining')).toBe('Rain Not known');
      expect((await tile('weather')).querySelector('[role="alert"]')).toBeNull();
    });

    // a metric the station was never heard of is not in the answer: nothing is drawn for it,
    // never a zero, and an unknown rain is not "no rain"
    it('draws nothing for a metric the answer leaves out', async () => {
      answer(weather, { temperature: WEATHER.temperature, gust: WEATHER.gust });

      expect(await row('temperature')).toBe('Temperature 12.3 °C');
      expect(await row('wind')).toBe('Wind gusts 5.7 m/s');
      for (const metric of ['dewPoint', 'raining', 'illuminance']) {
        expect(
          (await tile('weather')).querySelector(`[data-metric="${metric}"]`),
          metric,
        ).toBeNull();
      }
    });

    it('marks a metric the service calls stale, while the others are fresh', async () => {
      answer(weather, {
        ...WEATHER,
        illuminance: { value: 120, measuredAt: '2026-10-10T17:40:00', stale: true },
      });

      expect(await row('illuminance')).toBe('Daylight out of date 120 lx');
      expect(await row('temperature')).toBe('Temperature 12.3 °C');
    });

    it('says so once the station has not been heard of anything for a while', async () => {
      const old = { measuredAt: '2026-10-10T17:40:00', stale: true };
      answer(weather, {
        temperature: { ...old, value: 9.5 },
        raining: { ...old, value: false },
      });

      const measured = (await tile('weather')).querySelector('[data-testid="weather-measured"]');
      expect(words(measured)).toBe('Measured 50 min ago - the station has not been heard since.');
      expect(measured?.classList).toContain('tile__detail--alert');
      // told once for the whole tile, not on every row
      expect(await row('temperature')).toBe('Temperature 9.5 °C');
    });

    it('says that the station was not heard yet for an empty answer', async () => {
      answer(weather, {});

      expect(words(await tile('weather'))).toContain('No reading from the weather station yet.');
    });

    it('reads nothing into an answer that is no object, or values of another kind', async () => {
      answer(weather, {
        temperature: { value: 'warm' as unknown as number, measuredAt: 'yesterday' },
        raining: { value: 1 as unknown as boolean },
      });

      expect(words(await tile('weather'))).toContain('No reading from the weather station yet.');
      answer(weather, null);
      expect(words(await tile('weather'))).toContain('No reading from the weather station yet.');
    });
  });

  describe('when one service is down', () => {
    it('tells the failure in its tile and leaves the others as they are', async () => {
      answerAll();
      fail(boiler, new ApiError('server', 502));
      await fixture.whenStable();

      expect((await tile('boiler')).querySelector('[role="alert"]')).toBeTruthy();
      expect(words(await tile('boiler'))).toContain('Furnace On');
      for (const name of ['heating', 'water', 'presence'] as const) {
        expect((await tile(name)).querySelector('[role="alert"]'), name).toBeNull();
      }
      expect(words(await tile('water'))).toContain('46.8 °C');
    });

    it('says why a tile is empty when its service never answered', async () => {
      answerAll();
      presence.value.set(undefined);
      fail(presence, new ApiError('network', 0));

      const text = words(await tile('presence'));

      expect(text).toContain('cannot be reached');
      // a failure is not an empty household
      expect(text).not.toContain('No active member');
    });
  });

  // HAS-469: the fire detectors - the resource of the banner of the shell
  // HAS-555: the driveway gate the first row of the gate tile while it sends a state - none, no row, never closed
  describe('the gate tile', () => {
    const LEFT: GarageGate = {
      id: 31,
      name: 'Left',
      state: 'closed',
      since: '2026-10-10T17:00:00',
    };
    // the words seen: the unseen sizer of the state column is left out
    const rows = async () =>
      [...(await tile('gate')).querySelectorAll('.gate-tile__row')].map((row) =>
        [...row.querySelectorAll('dt, .gate-tile__time, .gate-tile__state > strong')]
          .map((cell) => words(cell))
          .filter((text) => text !== '')
          .join(' '),
      );

    it('puts the driveway gate first, with how long it stands open, in the columns of the garage gates', async () => {
      answer(garages, [LEFT]);
      answer(gateRead, { gate: { id: 30, state: 'open', since: '2026-10-10T18:18:00' } });

      expect(await rows()).toEqual(['Driveway gate 12 min Open', 'Left Closed']);
      expect((await tile('gate')).querySelector('[data-testid="gate-driveway"]')).not.toBeNull();
    });

    it('says not known for a state it does not know, and shows no row for a gate that sends none', async () => {
      answer(garages, [LEFT]);
      answer(gateRead, { gate: { id: 30, state: 'half-way' } });
      expect(await rows()).toEqual(['Driveway gate Not known', 'Left Closed']);

      answer(gateRead, { gate: { id: 30, reachable: true } });
      expect(await rows()).toEqual(['Left Closed']);
    });

    it('shows the driveway gate as the one row when the registry has no garage gate', async () => {
      answer(garages, []);
      answer(gateRead, { gate: { id: 30, state: 'closed', since: '2026-10-10T17:30:00' } });

      expect(await rows()).toEqual(['Driveway gate Closed']);
      expect(words(await tile('gate'))).not.toContain('No garage gate in the registry.');
    });
  });

  describe('the safety tile', () => {
    const SINCE = '2026-10-10T18:00:00';
    const on = { value: true, since: SINCE };
    const off = { value: false, since: SINCE };
    const fine = (id: number, name: string): Detector => ({
      id,
      name,
      room: 'kitchen',
      alarm: off,
      online: on,
      muted: off,
      batteryLow: off,
      endOfLife: off,
      fault: off,
    });

    it('says all right, counts the detectors and leads to the safety page', async () => {
      answer(safety, { detectors: [fine(1, 'Kitchen'), fine(2, 'Office')] });
      const shown = await tile('safety');

      expect(shown.querySelector('[data-testid="tile-signal"]')).toBeNull();
      expect(words(shown.querySelector('[data-testid="safety-count"]'))).toBe('2');
      expect(shown.querySelector('a')?.getAttribute('href')).toBe('/safety');
    });

    // HAS-504 (owner, 2026-11-24): the overview tells the state by the light, the safety page the details
    it('lights the signal for an alarm first with its names, then for a detector in trouble', async () => {
      answer(safety, {
        detectors: [
          { ...fine(1, 'Kitchen'), alarm: on },
          { ...fine(2, 'Loft'), batteryLow: on },
        ],
      });
      expect(
        (await tile('safety'))
          .querySelector('mat-card-title [data-testid="tile-signal"]')
          ?.getAttribute('aria-label'),
      ).toBe('Fire alarm: Kitchen');

      answer(safety, { detectors: [fine(1, 'Kitchen'), { ...fine(2, 'Loft'), batteryLow: on }] });
      expect(
        (await tile('safety'))
          .querySelector('mat-card-title [data-testid="tile-signal"]')
          ?.getAttribute('aria-label'),
      ).toBe('A detector needs a look: Loft');
      expect(words(await tile('safety'))).not.toContain('Loft');
    });

    // missing is never all right
    it('says not known for a detector the answer says too little of', async () => {
      answer(safety, { detectors: [fine(1, 'Kitchen'), { id: 2, name: 'Hall' }] });
      const shown = await tile('safety');

      expect(shown.querySelector('[data-testid="tile-signal"]')).toBeNull();
      expect(words(shown)).toContain('Not fully known 1');
    });
  });

  // HAS-604: the sauna - the state with since when, the cabin and the preheat of one call; missing is never zero or off
  describe('the sauna', () => {
    it('tells a session with since when, the cabin, the preheat and the age of the reading', async () => {
      answer(sauna, {
        temperature: 81.43,
        measuredAt: '2026-10-10T18:29:50',
        stale: false,
        session: {
          state: 'ready',
          startedAt: '2026-10-10T17:40:00',
          readyAt: '2026-10-10T18:20:00',
          peak: 82,
        },
        preheat: { reachable: true, on: true, power: 2000 },
      });

      const text = words(await tile('sauna'));

      expect(text).toContain('State Ready since 18:20');
      expect(text).toContain('Cabin 81.4 °C');
      expect(text).toContain('Vestibule preheat On');
      expect(text).toContain('Read');
      expect(
        (await tile('sauna')).querySelector('[data-testid="sauna-measured"]')?.className,
      ).not.toContain('tile__detail--alert');
    });

    it('says not lit with no session, and not known for a plug that does not answer - never off', async () => {
      answer(sauna, {
        temperature: 12.5,
        measuredAt: '2026-10-10T18:29:50',
        stale: false,
        preheat: { reachable: false },
      });

      const text = words(await tile('sauna'));

      expect(text).toContain('State Not lit');
      expect(text).not.toContain('since');
      expect(text).toContain('Vestibule preheat Not known');
    });

    it('says no reading rather than zero, and no preheat row against a service without the plug', async () => {
      answer(sauna, { stale: true });

      const tileOf = await tile('sauna');

      expect(words(tileOf)).toContain('Cabin No reading yet');
      expect(tileOf.querySelector('[data-testid="sauna-preheat"]')).toBeNull();
      expect(tileOf.querySelector('[data-testid="sauna-measured"]')).toBeNull();
    });

    it('marks an out-of-date reading and offers nothing to press', async () => {
      answer(sauna, { temperature: 40, measuredAt: '2026-10-10T18:00:00', stale: true });

      const tileOf = await tile('sauna');

      expect(tileOf.querySelector('[data-testid="sauna-measured"]')?.className).toContain(
        'tile__detail--alert',
      );
      expect(tileOf.querySelectorAll('button')).toHaveLength(0);
    });

    it('tells a failed read in the tile, and claims no state for it', async () => {
      fail(sauna, new ApiError('server', 502));

      const shown = await tile('sauna');

      expect(words(shown.querySelector('[role="alert"]'))).toContain('(error 502)');
      expect(words(shown)).toContain('State State not known');
      expect(words(shown)).toContain('Cabin No reading yet');
    });
  });

  it('speaks Polish, with a decimal comma', async () => {
    await useLanguage('pl');
    answerAll();

    expect(words(await tile('water'))).toContain('Zasobnik 46,8 °C');
    expect(words(page().querySelector('h1'))).toBe('Przegląd');
    expect(words(await tile('heating'))).toContain('Najchłodniejszy bedroom 18,9 °C');
    expect(words(await tile('presence'))).toContain('Aurelia W domu');
    expect(words(await tile('weather'))).toContain('Wiatr 3,2 m/s porywy 5,7 m/s');
  });

  // HAS-627: the next waste collection with the days left, and the last one gone by - nothing to press
  describe('the waste', () => {
    const part = async (testId: string) =>
      (await tile('waste')).querySelector('[data-testid="' + testId + '"]');

    it('tells the next collection and the last one, from days in any order', async () => {
      answer(waste, [
        { date: '2026-10-28', fractions: ['mixed'] },
        { date: '2026-10-14', fractions: ['bio'] },
        { date: '2026-09-16', fractions: ['mixed'] },
        { date: '2026-09-30', fractions: ['textiles'] },
      ]);

      expect(words(await part('waste-next'))).toBe('Wednesday 14 October in 4 days');
      expect(words(await part('waste-last'))).toContain('Wednesday 30 September');
      expect(words(await part('waste-last'))).toContain('textiles');
      expect((await tile('waste')).querySelector('button')).toBeNull();
    });

    it('tells an empty schedule from one with nothing to come, and from an answer that is no list', async () => {
      answer(waste, []);
      expect(words(await tile('waste'))).toContain('The schedule holds no collections yet.');

      answer(waste, [{ date: '2026-09-30' }]);
      expect(words(await tile('waste'))).toContain('No upcoming collection in the schedule.');
      expect(words(await part('waste-last'))).toContain('fractions not known');

      answer(waste, null);
      expect(words(await tile('waste'))).toContain('The schedule could not be read.');
    });

    // a database-service older than 0.31.0 answers the bare 404 of a path nobody serves
    it('tells the 404 of an older service in its tile alone', async () => {
      answerAll();
      fail(waste, new ApiError('client', 404));

      expect((await tile('waste')).querySelectorAll('[role="alert"]')).toHaveLength(1);
      expect((await tile('boiler')).querySelector('[role="alert"]')).toBeNull();
    });
  });
});
