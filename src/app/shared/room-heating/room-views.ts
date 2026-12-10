import { isRecord } from '../../core/util/is-record';

/** A period of a heater's week, read out of the answer. Times are minutes since midnight. */
export interface SchedulePeriod {
  /** Days of the week it is on, Monday being 0, in order. */
  readonly days: readonly number[];
  readonly start: number;
  readonly end: number;
  readonly temperature: number;
}

/**
 * A stored period of a heater, as the editor lists it (HAS-357): with the id a change names and
 * whether it is switched on. One without an id (a service before 1.13.0) is shown and cannot be
 * changed.
 */
export interface ScheduleEntry extends SchedulePeriod {
  readonly id?: number;
  readonly enabled: boolean;
}

export type HeaterKind = 'radiator' | 'floor' | 'other';

/** A heater of a room as its card shows it. */
export interface HeaterView {
  readonly kind: HeaterKind;
  /** The relay is on; `undefined` when the service does not say - never read as "off". */
  readonly working: boolean | undefined;
  /** House wall-clock time of that report of the relay. */
  readonly reportedAt?: string;
  /**
   * The control loop wants this heater on: a period is on and the room is colder than it asks.
   * `undefined` until the service has decided it.
   */
  readonly callsForHeat: boolean | undefined;
  /**
   * The periods of its week that are on - what it heats by; `undefined` when the answer carries no
   * list - which is not the same as a heater without a schedule, an empty list. A period switched
   * off is not in it: it never heats.
   */
  readonly periods: readonly SchedulePeriod[] | undefined;
  /** Every period that could be read, switched off or not - the list of the editor (HAS-357). */
  readonly entries?: readonly ScheduleEntry[];
  /** Entries of the list that are not a period this application can draw. */
  readonly unreadablePeriods: number;
}

/**
 * The windows and doors of a room (HAS-232): `open` - one is open; `closed` - every one is;
 * `no sensor` - the room has none; `unknown` - a sensor has not been heard of. A state this
 * version does not know is `unknown` too: never read as closed.
 */
export type WindowStateView = 'open' | 'closed' | 'no sensor' | 'unknown';

export interface WindowView {
  readonly state: WindowStateView;
  /** House wall-clock time it opened at; only while open. */
  readonly openSince?: string;
  /** The heating of the room is held by it; `undefined` when the service does not say. */
  readonly hold: boolean | undefined;
}

/** A room as its card shows it. */
export interface RoomView {
  /** The identifier of the room in the backend, printed as it is. */
  readonly name: string;
  /** The last reading; `undefined` for a room that never reported. */
  readonly temperature?: number;
  /** House wall-clock time of that reading. */
  readonly measuredAt?: string;
  /** Relative humidity in per cent; `undefined` unless the service reports one. */
  readonly humidity?: number;
  /**
   * What the schedules ask for right now, by the clock of the service - the highest of its
   * heaters. `undefined` when no period is on.
   */
  readonly target?: number;
  /** `undefined` when the answer carries no list of heaters; empty for a room without one. */
  readonly heaters: readonly HeaterView[] | undefined;
  /** `undefined` when the answer says nothing about the windows (a service before 1.10.0). */
  readonly window?: WindowView;
}

const WINDOW_STATES: readonly WindowStateView[] = ['open', 'closed', 'no sensor', 'unknown'];

/** The window of an answer - of a room of the heating, of a blind - or `undefined` without one. */
export function toWindowView(entry: unknown): WindowView | undefined {
  if (!isRecord(entry) || typeof entry['state'] !== 'string') {
    return undefined;
  }
  const state = WINDOW_STATES.find((known) => known === entry['state']) ?? 'unknown';
  return {
    state,
    openSince: state === 'open' ? text(entry['openSince']) : undefined,
    hold: typeof entry['hold'] === 'boolean' ? entry['hold'] : undefined,
  };
}

const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

const finite = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

/** `07:00:00` as minutes since midnight. */
function minutes(value: unknown): number | undefined {
  const match =
    typeof value === 'string' ? /^(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(value) : null;
  if (!match) {
    return undefined;
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour < 24 && minute < 60 ? hour * 60 + minute : undefined;
}

function toPeriod(entry: unknown): ScheduleEntry | undefined {
  if (!isRecord(entry) || !Array.isArray(entry['days'])) {
    return undefined;
  }
  // The service knows cooling periods too, and nothing here could draw one as what it is: a
  // period of another type is not shown as heating.
  if (entry['type'] !== undefined && entry['type'] !== 'HEATING') {
    return undefined;
  }
  const days = [...new Set(entry['days'].map((day: unknown) => DAYS.indexOf(String(day))))];
  const start = minutes(entry['startTime']);
  const end = minutes(entry['endTime']);
  const temperature = finite(entry['temperature']);
  if (
    days.length === 0 ||
    days.includes(-1) ||
    start === undefined ||
    end === undefined ||
    end <= start ||
    temperature === undefined
  ) {
    return undefined;
  }
  const id = finite(entry['id']);
  return {
    ...(id !== undefined ? { id } : {}),
    days: days.sort((a, b) => a - b),
    start,
    end,
    temperature,
    // an older service could not switch a period off: every one was on
    enabled: entry['enabled'] !== false,
  };
}

function toHeater(entry: unknown): HeaterView {
  const heater = isRecord(entry) ? entry : {};
  const type = heater['type'];
  const list = heater['schedules'];
  const read = Array.isArray(list) ? list.map(toPeriod) : undefined;
  const entries = read?.filter((period) => period !== undefined);
  return {
    kind: type === 'radiator' || type === 'floor' ? type : 'other',
    working: typeof heater['working'] === 'boolean' ? heater['working'] : undefined,
    reportedAt: text(heater['updatedAt']),
    callsForHeat: typeof heater['inSchedule'] === 'boolean' ? heater['inSchedule'] : undefined,
    periods: entries
      ?.filter((period) => period.enabled)
      .map(({ days, start, end, temperature }) => ({ days, start, end, temperature })),
    entries,
    unreadablePeriods: read?.filter((period) => period === undefined).length ?? 0,
  };
}

/**
 * The rooms the views of the heating no longer show (HAS-599): the sauna has a page of its own and leaves
 * heating-service with HAS-601 - until then that service still answers it. The room stays for the lights, the devices
 * and the rooms of the house.
 */
export const ROOMS_OUTSIDE_HEATING: readonly string[] = ['sauna'];

/** Whether the heating views show a room - every room but those of `ROOMS_OUTSIDE_HEATING`. */
export function isHeatingRoom(name: string): boolean {
  return !ROOMS_OUTSIDE_HEATING.includes(name);
}

/**
 * Reads the rooms out of the answer, in the order of the service. Nothing checks an answer at
 * runtime: an entry without a name is left out, and whatever is not what the service is
 * documented to send reads as "does not say" - a temperature that is not a number is "nothing
 * measured", a heater without `working` has no status, never "off".
 */
export function toRoomViews(answer: unknown): RoomView[] {
  if (!Array.isArray(answer)) {
    return [];
  }
  return answer.flatMap((entry: unknown): RoomView[] => {
    if (!isRecord(entry) || text(entry['name']) === undefined) {
      return [];
    }
    const reading = isRecord(entry['temperature']) ? entry['temperature'] : {};
    const temperature = finite(reading['value']);
    const humidity = isRecord(entry['humidity']) ? finite(entry['humidity']['value']) : undefined;
    const list = entry['heaters'];
    const targets = Array.isArray(list)
      ? list.flatMap((heater: unknown) => {
          const scheduled = isRecord(heater) ? finite(heater['scheduledTemperature']) : undefined;
          return scheduled === undefined ? [] : [scheduled];
        })
      : [];
    return [
      {
        name: entry['name'] as string,
        temperature,
        // the time of a reading says nothing without the reading
        measuredAt: temperature === undefined ? undefined : text(reading['updatedAt']),
        humidity,
        // not Math.max(...targets): a list as long as the answer makes it must not be spread
        target: targets.reduce<number | undefined>(
          (highest, target) => (highest === undefined || target > highest ? target : highest),
          undefined,
        ),
        heaters: Array.isArray(list) ? list.map(toHeater) : undefined,
        window: toWindowView(entry['window']),
      },
    ];
  });
}

/** One period of one day, placed on the day: where it starts and how long it is, in per cent. */
export interface DaySegment {
  readonly start: number;
  readonly end: number;
  readonly offset: number;
  readonly width: number;
  readonly temperature: number;
}

/** The seven days of a heater's week, Monday first, each with its periods in order. */
export function toWeek(periods: readonly SchedulePeriod[]): DaySegment[][] {
  const day = 24 * 60;
  return DAYS.map((_, index) =>
    periods
      .filter((period) => period.days.includes(index))
      .sort((a, b) => a.start - b.start)
      .map((period) => ({
        start: period.start,
        end: period.end,
        offset: (period.start / day) * 100,
        width: ((period.end - period.start) / day) * 100,
        temperature: period.temperature,
      })),
  );
}

/** Minutes since midnight as `07:00` - the same in every language. */
export function clockTime(minutesOfDay: number): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return `${two(Math.floor(minutesOfDay / 60))}:${two(minutesOfDay % 60)}`;
}
