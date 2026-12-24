import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoDirective } from '@jsverse/transloco';

import { APP_CONFIG } from '../../core/config/app-config';
import { dayAwareFormat, houseDay } from '../../core/time/house-date-time';
import { Ticker } from '../../core/time/ticker';
import { ApplianceStore } from '../../data-access/appliance/appliance-store';
import { MemberRequestsApi } from '../../data-access/household/member-requests-api';
import { ProfileStore } from '../../core/profile/profile-store';
import { describeRequestError, toRequestLists } from '../requests/my-requests-views';
import { BlindsApi } from '../../data-access/blinds/blinds-api';
import { BoilerApi } from '../../data-access/boiler/boiler-api';
import { EnergyApi } from '../../data-access/energy/energy-api';
import { HeatingApi } from '../../data-access/heating/heating-api';
import {
  PRESENCE_CHECK_IS_LATE_AFTER_MS,
  PresenceApi,
} from '../../data-access/presence/presence-api';
import { SoftenerApi } from '../../data-access/water/softener-api';
import { ConsumptionQuery, WaterApi } from '../../data-access/water/water-api';
import { toSoftenerView } from '../hot-water/softener-views';
import { isOutOfDate, toWaterReading } from '../../data-access/water/water-reading';
import { AIR_LEVEL_LABELS } from '../../data-access/weather/air-quality';
import { CurrentWeatherStore } from '../../data-access/weather/current-weather-store';
import { rainIntensityText } from '../../data-access/weather/rain-reading';
import { RainStore } from '../../data-access/weather/rain-store';
import { newestOf, toWeatherReading } from '../../data-access/weather/weather-reading';
import { DisplayText, MessageKey } from '../../i18n/messages';
import { AirLevelDot } from '../../shared/air-quality/air-level-dot';
import { ApiErrorStrip } from '../../shared/api-error/api-error-strip';
import { HouseDateTimePipe } from '../../shared/house-date-time/house-date-time.pipe';
import { HouseAgePipe } from '../../shared/house-age/house-age.pipe';
import { DisplayTextPipe } from '../../shared/display-text/display-text.pipe';
import { LocalNumberPipe } from '../../shared/local-number/local-number.pipe';
import { isHeatingRoom, toRoomViews } from '../../shared/room-heating/room-views';
import { FurnacePhase, furnacePhase, toDeviceView } from '../boiler-room/boiler-device';
import { FLOORS } from '../../shared/floors/floors';
import { summarise, toSensorRows } from '../heating/sensor-rows';
import { DomainTile } from '../../shared/domain-tile/domain-tile';
import { blindsOf } from '../../shared/blinds/addressed-blind';
import { summariseAppliances, toApplianceViews } from '../../shared/appliances/appliance-views';
import { LightApi } from '../../data-access/light/light-api';
import { AirconApi } from '../../data-access/aircon/aircon-api';
import { modeText } from '../../shared/aircon/aircon-labels';
import { summariseAircon } from '../../shared/aircon/aircon-summary';
import { GateApi, GarageState } from '../../data-access/gate/gate-api';
import { drivewayStateOf, garageStateOf, openedFor } from '../../shared/gate/gate-labels';
import { SafetyStore } from '../../data-access/safety/safety-store';
import { describeSafetyError, summariseSafety } from '../../shared/safety/safety-labels';
import { SaunaApi } from '../../data-access/sauna/sauna-api';
import { WasteStore } from '../../data-access/waste/waste-store';
import { WasteFractions } from '../../shared/waste/waste-fractions';
import { describeWasteError } from '../../shared/waste/waste-labels';
import { daysLeftText, pastDays, toWasteDays, upcomingDays } from '../../shared/waste/waste-views';
import { toSaunaStateView } from '../sauna/sauna-views';
import { toPreheatView } from '../sauna/sauna-preheat-views';
import {
  PREHEAT_POWER_LABELS,
  SAUNA_PHASE_LABELS,
  describeSaunaError,
} from '../sauna/sauna-labels';
import {
  batteryDirectionLabel,
  gridDirectionLabel,
  gridFrequencyOf,
  gridStateOf,
  numberOf,
  toFlowView,
} from '../energy/energy-views';
import { tomorrowOf } from '../energy/energy-forecast-views';
import { floorBelow, shownModeOf } from '../energy/energy-reserve';
import { sheddingOf } from '../energy/energy-shedding';
import { PowerValue } from '../energy/power-value';
import { stateOf } from '../../shared/lights/light-labels';
import { describeWaterError } from '../hot-water/water-errors';
import { hasValveReading, isValveOutOfDate, toValveView, volumeIn } from '../hot-water/water-views';
import { countStates, lightRoomsOf } from '../lights/light-rooms';
import {
  PERSON_STATE_LABELS,
  lastCheck,
  summariseBlinds,
  summariseRooms,
  toPeople,
} from './overview-views';

/** The rooms that are no part of the house: a garden and a sauna are not its coldest and warmest. */
const OUTSIDE_ROOMS = FLOORS.find((floor) => floor.id === 'outside')?.rooms ?? [];

/** A device of the boiler room on its tile: its name and the word for its state. */
interface DeviceLine {
  readonly name: MessageKey;
  readonly state: MessageKey;
  readonly working: boolean | undefined;
  /** The furnace alone (HAS-572): burning, or enabled and waiting; `undefined` - the words of before. */
  readonly phase?: FurnacePhase;
}

/** A row of the gate tile (HAS-555): the driveway gate or a garage gate, its name, state and since when. */
interface GateTileRow {
  readonly key: string;
  readonly name: DisplayText;
  readonly state: GarageState;
  readonly since: string | undefined;
}

/** The way the grid flows in the words of `GridDirection` of energy-service. */
const GRID_WORDS = { in: 'import', out: 'export', idle: 'idle' } as const;

/**
 * The landing page of the administrator: the house at a glance - a tile per dashboard with the few
 * facts somebody looks for first, each leading to the page that has the rest. Nothing here changes
 * the house: the switch of the heating is on the heating page only (owner, 2026-10-21, HAS-266).
 *
 * Nineteen calls feed the page (the appliances since HAS-282, the energy since HAS-341, its forecast since HAS-373, the
 * reserve and the charge of the work mode of the inverter since HAS-496, the water
 * valve and the water of today since HAS-322), each with its own failure: the page
 * is whole when one service is down, and says which. Every tile is one call - but the heating tile, which tells the state of
 * the system, its rooms and its silent sensors (three calls, owner's choice of HAS-266): it tells
 * the freshness of the state and the failure of each of the three. The tiles claim what their
 * dashboards claim and nothing more - what an answer leaves out is "not known" here too.
 */
@Component({
  selector: 'app-overview',
  imports: [
    MatIconModule,
    TranslocoDirective,
    ApiErrorStrip,
    HouseDateTimePipe,
    HouseAgePipe,
    LocalNumberPipe,
    DomainTile,
    DisplayTextPipe,
    PowerValue,
    AirLevelDot,
    WasteFractions,
  ],
  templateUrl: './overview.html',
  styleUrl: './overview.scss',
  // a row is a name and a value side by side: without the white space between them a screen
  // reader gets one word
  preserveWhitespaces: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Overview {
  private readonly zone = inject(APP_CONFIG).houseTimeZone;
  private readonly ticker = inject(Ticker);
  private readonly heatingApi = inject(HeatingApi);

  // the state of the system only: the switch is on the heating page (owner, 2026-10-21, HAS-266)
  protected readonly heating = this.heatingApi.watchStatus();
  protected readonly rooms = this.heatingApi.watchRooms();
  protected readonly sensors = this.heatingApi.watchSensors();
  private readonly waterApi = inject(WaterApi);
  protected readonly water = this.waterApi.watchTemperatures();
  // HAS-322: the valve of the garage and the water of today - the consumption a call of its own, its failure told
  // in the tile apart from that of the valve
  protected readonly valve = this.waterApi.watchValve();
  private readonly todayQuery = computed(
    (): ConsumptionQuery => ({ range: 'day', at: houseDay(this.ticker.now(), this.zone) }),
    { equal: (a, b) => a.at === b.at },
  );
  protected readonly todayConsumption = this.waterApi.watchConsumption(this.todayQuery);
  // HAS-402: the salt of the softener and the days it lasts - a third call of the water tile, its failure in the
  // failures of the tile
  protected readonly softener = inject(SoftenerApi).watchSoftener();
  protected readonly softenerView = computed(() =>
    toSoftenerView(this.softener.value(), this.zone),
  );
  /** The softener not read yet (503 SOFTENER_UNAVAILABLE) is no failure of the tile: nothing is said of the salt. */
  protected readonly softenerFailure = computed(() => {
    const error = this.softener.error();
    return error?.hasCode('SOFTENER_UNAVAILABLE') ? undefined : error;
  });
  protected readonly describeWater = describeWaterError;
  protected readonly boiler = inject(BoilerApi).watchStatus();
  protected readonly presence = inject(PresenceApi).watchNow();
  // the resource of the strip in the panel: one poller, so the two never tell different answers
  protected readonly weather = inject(CurrentWeatherStore).current;
  private readonly rain = inject(RainStore);
  // counts only: once a minute, not at the pace of the blinds page
  protected readonly blinds = inject(BlindsApi).watchBlinds(60_000);
  // HAS-268: the lights of the house counted, and the empty house - two calls, each told
  private readonly lightApi = inject(LightApi);
  protected readonly lights = this.lightApi.watchLights(60_000);
  protected readonly emptyHouse = this.lightApi.watchEmptyHouse();
  // HAS-394: the air conditioners of the house, and what the automation switched off - two calls
  private readonly airconApi = inject(AirconApi);
  protected readonly aircon = this.airconApi.watchUnits();
  protected readonly airconAutomation = this.airconApi.watchAutomation();
  protected readonly airconSummary = computed(() => summariseAircon(this.aircon.value()));
  protected readonly modeText = modeText;
  // HAS-454: the gates - the garage gates, which stand open and for how long, and the last opening of the driveway
  // gate, two calls; the overview changes nothing, the buttons are on the gate page
  private readonly gateApi = inject(GateApi);
  protected readonly garages = this.gateApi.watchGaragesForTile();
  protected readonly gateRead = this.gateApi.watchGate(30_000);
  /** The garage gates with an id, by id; `undefined` until the first answer. */
  protected readonly garageGates = computed(() => {
    const answer = this.garages.value();
    if (answer === undefined) {
      return undefined;
    }
    return Array.isArray(answer)
      ? answer.filter((gate) => gate.id !== undefined).sort((a, b) => (a.id ?? 0) - (b.id ?? 0))
      : [];
  });
  /**
   * The rows of the tile (HAS-555): the driveway gate first while `GET /gate` gives it a state (gate-service >= 0.14.0;
   * none, no row - never closed), then the garage gates by id; `undefined` until the garage gates, the call of the
   * tile, answered.
   */
  protected readonly gateRows = computed((): readonly GateTileRow[] | undefined => {
    const garages = this.garageGates();
    if (garages === undefined) {
      return undefined;
    }
    const driveway = this.gateRead.value()?.gate;
    const drivewayState = drivewayStateOf(driveway);
    const drivewayRow: readonly GateTileRow[] =
      drivewayState === undefined
        ? []
        : [
            {
              key: 'driveway',
              name: { key: 'overview.gate.driveway' },
              state: drivewayState,
              since: driveway?.since,
            },
          ];
    return [
      ...drivewayRow,
      ...garages.map((gate): GateTileRow => ({
        key: `garage-${gate.id}`,
        name: { literal: gate.name ?? `#${gate.id}` },
        state: garageStateOf(gate),
        since: gate.since,
      })),
    ];
  });

  /** How long a gate has stood open, by the clock of the page; `undefined` without a time. */
  protected openFor(gate: GateTileRow): DisplayText | undefined {
    return openedFor(gate.since, this.ticker.now(), this.zone);
  }
  // HAS-469: the fire detectors - the resource of the banner of the shell, one poller
  protected readonly safety = inject(SafetyStore).safety;
  protected readonly safetySummary = computed(() => summariseSafety(this.safety.value()));
  protected readonly describeSafetyError = describeSafetyError;
  // HAS-604: the sauna tile - the state, the cabin and the preheat of the vestibule, one call every 30 s; it presses nothing
  protected readonly sauna = inject(SaunaApi).watchState(30_000);
  protected readonly saunaState = computed(() => toSaunaStateView(this.sauna.value()));
  protected readonly saunaPreheat = computed(() => toPreheatView(this.sauna.value()));
  protected readonly SAUNA_PHASE_LABELS = SAUNA_PHASE_LABELS;
  protected readonly PREHEAT_POWER_LABELS = PREHEAT_POWER_LABELS;
  protected readonly describeSaunaError = describeSaunaError;

  /** The time alone today, with the date on another day. */
  protected saunaTimeFormat(text: string): Intl.DateTimeFormatOptions {
    return dayAwareFormat(text, houseDay(this.ticker.now(), this.zone));
  }
  // HAS-282: the resource of the notice of the shell - one poller, so the two never disagree
  protected readonly appliances = inject(ApplianceStore).appliances;
  // HAS-341: the energy at a glance, once a minute - the flows, the battery and the grid as the
  // SOLAX sees it, three calls of one tile like the heating; the flows are its own
  private readonly energyApi = inject(EnergyApi);
  protected readonly energyFlows = this.energyApi.watchFlows(60_000);
  protected readonly energyBattery = this.energyApi.watchBattery(60_000);
  protected readonly energyStatus = this.energyApi.watchStatus(60_000);
  // HAS-373: tomorrow of the production forecast, a fourth call told in the failures of the tile
  protected readonly energyForecast = this.energyApi.watchForecast();
  // HAS-496: the work mode of the inverter as the energy service set it - the reserve and the charge, a row of the tile
  protected readonly energyReserve = this.energyApi.watchReserve(60_000);
  protected readonly energyCharge = this.energyApi.watchCharge(60_000);

  protected readonly ONE_DECIMAL: Intl.NumberFormatOptions = {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  };
  protected readonly WHOLE: Intl.NumberFormatOptions = { maximumFractionDigits: 0 };
  protected readonly personState = PERSON_STATE_LABELS;

  // ---- heating ----

  /** True, false, or `undefined` while the answer does not say. */
  protected readonly heatingEnabled = computed(() => {
    const enabled: unknown = this.heating.value()?.isHeatingEnabled;
    return typeof enabled === 'boolean' ? enabled : undefined;
  });

  /** When the system was last switched, house wall-clock time. */
  protected readonly heatingSince = computed(() => {
    const updatedAt: unknown = this.heating.value()?.updatedAt;
    return typeof updatedAt === 'string' ? updatedAt : undefined;
  });

  // ---- rooms ----

  /** Whether the answer is a list at all: a 200 without a body is not "no rooms". */
  protected readonly roomsListed = computed(() => Array.isArray(this.rooms.value()));
  protected readonly roomsSummary = computed(() =>
    summariseRooms(
      // the sauna has a page of its own (HAS-599)
      toRoomViews(this.rooms.value()).filter((room) => isHeatingRoom(room.name)),
      OUTSIDE_ROOMS,
    ),
  );

  // ---- the water valve (HAS-322) ----

  protected readonly valveView = computed(() => toValveView(this.valve.value(), this.zone));
  protected readonly valveKnown = computed(() => hasValveReading(this.valveView()));
  protected readonly valveOutOfDate = computed(() =>
    isValveOutOfDate(this.valveView(), this.ticker.now()),
  );
  /** Litres of today; `undefined` until the answer of today is in, or when it leaves the total out. */
  protected readonly usedToday = computed(() => {
    const answered = this.todayConsumption.value();
    return answered?.query.at === this.todayQuery().at
      ? volumeIn('day', answered.answer?.total)
      : undefined;
  });

  // ---- hot water ----

  private readonly waterReading = computed(() => toWaterReading(this.water.value(), this.zone));
  protected readonly tank = computed(() => this.waterReading().tank);
  protected readonly circulation = computed(() => this.waterReading().circulation);
  protected readonly measuredAt = computed(() => this.waterReading().measuredAt);
  /** The service missed two of its polls: the tile shows its last row, not the water as it is. */
  protected readonly waterOutOfDate = computed(() =>
    isOutOfDate(this.waterReading(), this.ticker.now()),
  );

  // ---- boiler room ----

  protected readonly devices = computed((): DeviceLine[] => {
    const status = this.boiler.value();
    const line = (
      name: MessageKey,
      device: ReturnType<typeof toDeviceView>,
      on: MessageKey,
      off: MessageKey,
    ): DeviceLine => ({
      name,
      working: device.working,
      state: device.working === undefined ? 'boilerRoom.noStatus' : device.working ? on : off,
    });
    return [
      this.furnaceLine(toDeviceView(status?.furnace)),
      line(
        'boilerRoom.hotWaterPump',
        toDeviceView(status?.pumps?.hot_water),
        'boilerRoom.running',
        'boilerRoom.stopped',
      ),
      line(
        'boilerRoom.heatingPump',
        toDeviceView(status?.pumps?.heating),
        'boilerRoom.running',
        'boilerRoom.stopped',
      ),
    ];
  });

  /** The furnace line: burning, enabled and waiting, or - when that cannot be told - on / off as before. */
  private furnaceLine(furnace: ReturnType<typeof toDeviceView>): DeviceLine {
    const phase = furnacePhase(furnace, this.ticker.now(), this.zone);
    let state: MessageKey = 'boilerRoom.noStatus';
    if (phase !== undefined) {
      state = phase === 'burning' ? 'boilerRoom.burning' : 'boilerRoom.idle';
    } else if (furnace.working !== undefined) {
      state = furnace.working ? 'boilerRoom.on' : 'boilerRoom.off';
    }
    return { name: 'boilerRoom.furnace', working: furnace.working, state, phase };
  }

  // ---- blinds (HAS-254) ----

  protected readonly blindsSummary = computed(() => summariseBlinds(blindsOf(this.blinds.value())));

  // ---- lights ----

  /** The lights counted by state and the rooms with one on; `undefined` while not answered. */
  protected readonly lightsSummary = computed(() => {
    const rooms = lightRoomsOf(this.lights.value());
    if (rooms === undefined) {
      return undefined;
    }
    const counts = countStates(rooms);
    return {
      ...counts,
      total: counts.on + counts.off + counts.unknown,
      // the rooms with a light on, by their identifiers as the service orders them - joined here,
      // so the template prints no space before a comma
      litRooms: rooms
        .filter((room) => room.lights.some((light) => stateOf(light) === 'on'))
        .map((room) => room.room)
        .join(', '),
    };
  });

  // ---- requests (HAS-438) ----

  private readonly profiles = inject(ProfileStore);
  private readonly me = computed(() => this.profiles.profile()?.name);
  /**
   * The requests for the member of the profile - one call, every minute. What the member wrote for the others is
   * the requests page's: it reads the list of every other member, too many calls for one count on a tile.
   */
  protected readonly requests = inject(MemberRequestsApi).watch(this.me);
  protected readonly describeRequestError = describeRequestError;

  /** The open requests for the member and the first of them; `undefined` while not answered for this member. */
  protected readonly requestsSummary = computed(() => {
    const answered = this.requests.value();
    if (answered === undefined || answered.query !== this.me()) {
      return undefined;
    }
    const open = toRequestLists(answered.answer, this.me()).open;
    return { open: open.length, first: open.slice(0, 3).map((request) => request.text) };
  });

  // ---- waste (HAS-627) ----

  /** The resource of the strip of the shell - one poller, so the two never disagree. */
  protected readonly waste = inject(WasteStore).collections;
  protected readonly describeWasteError = describeWasteError;
  protected readonly WASTE_DAY: Intl.DateTimeFormatOptions = {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  };

  /** The next collection and the last one gone by; `undefined` while the answer is no list. */
  protected readonly wasteDays = computed(() => {
    const days = toWasteDays(this.waste.value());
    if (days === undefined) {
      return undefined;
    }
    const today = houseDay(this.ticker.now(), this.zone);
    const next = upcomingDays(days, today).at(0);
    return {
      empty: days.length === 0,
      next: next && { ...next, left: daysLeftText(next.date, today) },
      last: pastDays(days, today).at(0),
    };
  });

  // ---- appliances (HAS-282) ----

  /** What runs and what waits, the names joined here; `undefined` while the answer is no list. */
  protected readonly appliancesSummary = computed(() => {
    const answer = this.appliances.value();
    if (!Array.isArray(answer)) {
      return undefined;
    }
    const views = toApplianceViews(answer);
    const summary = summariseAppliances(views);
    return {
      total: views.length,
      running: summary.running.join(', '),
      waiting: summary.waiting.join(', '),
      unknown: summary.unknown,
    };
  });

  /** `empty`, `occupied` or `unknown` - what the service says; anything else is unknown. */
  protected readonly houseState = computed((): 'empty' | 'occupied' | 'unknown' => {
    const house = this.emptyHouse.value()?.house;
    return house === 'empty' || house === 'occupied' ? house : 'unknown';
  });
  protected readonly HOUSE_LABELS: Readonly<Record<'empty' | 'occupied' | 'unknown', MessageKey>> =
    {
      empty: 'overview.lights.houseEmpty',
      occupied: 'overview.lights.houseOccupied',
      unknown: 'overview.lights.houseUnknown',
    };

  // ---- presence ----

  protected readonly people = computed(() => toPeople(this.presence.value(), this.zone));
  /**
   * The last check of the detection, when it is older than a detection that runs every minute
   * would leave it - the warning of the presence page: what the tile says may be hours old.
   */
  protected readonly lateCheck = computed(() => {
    const last = lastCheck(this.people());
    return last !== undefined &&
      this.ticker.now() - last.checkedAt > PRESENCE_CHECK_IS_LATE_AFTER_MS
      ? last.lastCheckedAt
      : undefined;
  });

  // ---- weather ----

  /** The reading the strip of the panel shows too, read with the same function. */
  protected readonly weatherReading = computed(() =>
    toWeatherReading(this.weather.value(), this.zone),
  );
  /** The metrics of the station the tile shows: whatever of them the answer has. */
  private readonly weatherMetrics = computed(() => {
    const { temperature, dewPoint, wind, gust, illuminance } = this.weatherReading();
    return [temperature, dewPoint, wind, gust, illuminance];
  });
  /**
   * The rain, a second call of the tile (HAS-634): whether it rains, "not known" when the service
   * does not know or the call fails - never "none". `undefined` until its first answer.
   */
  protected readonly weatherRain = computed(() => {
    if (this.rain.current.loading()) {
      return undefined;
    }
    const now = this.rain.now();
    return {
      raining: now?.raining,
      intensity:
        now?.raining === true && now.intensity !== undefined
          ? rainIntensityText(now.intensity)
          : undefined,
    };
  });
  /** The words of the levels of the air quality (HAS-431), the same as the strip and the weather page. */
  protected readonly airLabels = AIR_LEVEL_LABELS;
  protected readonly weatherShown = computed(
    () =>
      this.weatherMetrics().some((metric) => metric !== undefined) ||
      this.weatherReading().airQualityLevel !== undefined,
  );
  /**
   * The last the station was heard of what the tile shows, and whether all of it is stale - the station's alone: the
   * air quality sensor is another device, and its own row says when it is out of date (HAS-431).
   */
  protected readonly weatherNewest = computed(() => newestOf(this.weatherMetrics()));

  // ---- sensors ----

  private readonly sensorRows = computed(() => toSensorRows(this.sensors.value()));
  /** For the red light of the heating tile; its words are put in the template, which follows a
   * language whose texts arrive later (review of HAS-266). */
  protected readonly sensorSummary = computed(() => summarise(this.sensorRows()));

  // ---- energy (HAS-341) ----

  protected readonly energyFlow = computed(() => toFlowView(this.energyFlows.value()));
  protected readonly energySoc = computed(() => numberOf(this.energyBattery.value()?.soc));
  protected readonly energyBatteryDirection = computed(() =>
    batteryDirectionLabel(this.energyBattery.value()?.direction),
  );
  /** The grid lost is the one thing of the tile in red; not known is never lost. */
  protected readonly gridLost = computed(() => gridStateOf(this.energyStatus.value()) === 'lost');
  /** HAS-504: the grid frequency off its band - a generator, likely; red too, only when the service says so. */
  protected readonly gridFrequency = computed(() => gridFrequencyOf(this.energyStatus.value()));
  protected readonly TWO: Intl.NumberFormatOptions = {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  };
  /** Tomorrow of the forecast: its word and kWh, as much as the answer says. */
  protected readonly energyTomorrow = computed(() => tomorrowOf(this.energyForecast.value()));
  /** HAS-519: what the SOLAX runs, read from its dongle - the mode the service wrote only while it is not read. */
  protected readonly energyWorkMode = computed(() =>
    shownModeOf(
      this.energyCharge.value(),
      this.energyReserve.value(),
      this.energyStatus.value()?.inverter,
    ),
  );
  /** HAS-519: the reserve the inverter holds only down to a lower Min SoC - the blinking light of the tile too. */
  protected readonly energyFloorBelow = computed(() => floorBelow(this.energyReserve.value()));
  /**
   * HAS-527: the load shedding of `/status` - a row of the tile while it lasts and its blinking light after the lost
   * grid (it outlasts the outage by the 10 minutes of a grid back); left out by a service before it, never off.
   */
  protected readonly energyShedding = computed(() =>
    sheddingOf(this.energyStatus.value()?.shedding),
  );
  /** The way the grid flows, by the dead band of the service the diagram uses too; none while not known. */
  protected readonly energyGridLabel = computed(() => {
    const flow = this.energyFlow().gridFlow;
    return flow === 'unknown' ? undefined : gridDirectionLabel(GRID_WORDS[flow]);
  });
}
