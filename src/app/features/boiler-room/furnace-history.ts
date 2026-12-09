import { ApiError } from '../../core/api/api-error';
import { houseWallClock, parseHouseDateTime } from '../../core/time/house-date-time';
import { FurnaceDay, FurnacePeriod, FurnaceState } from '../../data-access/boiler/boiler-api';
import { DisplayText, MessageKey, TranslatableText } from '../../i18n/messages';
import { describeApiError } from '../../shared/api-error/describe-api-error';

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/**
 * The named refusals of the furnace history (`FurnaceError` of boiler-service, HAS-574, whose names are wire contract
 * there), each with a sentence of our own. A new code needs a text here - the test of this file lists them.
 */
export const FURNACE_ERROR_TEXTS: Readonly<Record<string, MessageKey>> = {
  INVALID_PERIOD: 'furnaceHistory.error.invalidPeriod',
};

/**
 * A failed read of the furnace history in words: a named refusal has its sentence, anything else what
 * `describeApiError` says - a boiler-service older than 1.10.0 answers the 404 of a path it does not have, told as it
 * is.
 */
export function describeFurnaceError(error: ApiError): DisplayText {
  const named = Object.entries(FURNACE_ERROR_TEXTS).find(([code]) => error.hasCode(code));
  return named ? { key: named[1] } : describeApiError(error);
}

/** A whole number of minutes the answer gives, or `undefined` for anything else - never read as 0. */
function minutes(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** A day of the answer with every figure it needs, or `undefined`: a day half answered is not drawn half. */
export interface KnownFurnaceDay {
  readonly date: string;
  readonly enabled: number;
  readonly burning: number;
  /** Enabled and not burning. */
  readonly idle: number;
  readonly unknown: number;
  readonly starts: number;
}

export function knownDay(day: FurnaceDay | null | undefined): KnownFurnaceDay | undefined {
  const enabled = minutes(day?.enabledMinutes);
  const burning = minutes(day?.burningMinutes);
  const unknown = minutes(day?.unknownMinutes);
  const starts = minutes(day?.burnerStarts);
  if (
    typeof day?.date !== 'string' ||
    enabled === undefined ||
    burning === undefined ||
    unknown === undefined ||
    starts === undefined
  ) {
    return undefined;
  }
  // rounded separately, burning may come out a minute above enabled
  return {
    date: day.date,
    enabled,
    burning,
    idle: Math.max(0, enabled - burning),
    unknown,
    starts,
  };
}

/** The days of the answer by their date; a day without every figure is left out - not known. */
export function knownDays(
  answer: readonly FurnaceDay[] | null | undefined,
): ReadonlyMap<string, KnownFurnaceDay> {
  const days = new Map<string, KnownFurnaceDay>();
  for (const day of answer ?? []) {
    const known = knownDay(day);
    if (known !== undefined) {
      days.set(known.date, known);
    }
  }
  return days;
}

/** The bars of the days of the period, in hours: `null` for a day not in the answer - no bar, never 0. */
export interface FurnaceBars {
  readonly burning: readonly (number | null)[];
  readonly idle: readonly (number | null)[];
  readonly unknown: readonly (number | null)[];
}

export function furnaceBars(
  dates: readonly string[],
  days: ReadonlyMap<string, KnownFurnaceDay>,
): FurnaceBars {
  const of = (pick: (day: KnownFurnaceDay) => number) =>
    dates.map((date) => {
      const day = days.get(date);
      return day === undefined ? null : pick(day) / 60;
    });
  return {
    burning: of((day) => day.burning),
    idle: of((day) => day.idle),
    unknown: of((day) => day.unknown),
  };
}

/** The share of burning in the enabled time, in whole percent; `undefined` with no enabled time to share. */
export function burningShare(burning: number, enabled: number): number | undefined {
  return enabled > 0 ? Math.round((Math.min(burning, enabled) / enabled) * 100) : undefined;
}

/** The days of a period added up - the known ones only, and how many they are. */
export interface FurnaceTotals {
  readonly known: number;
  readonly days: number;
  readonly enabled: number;
  readonly burning: number;
  readonly unknown: number;
  readonly starts: number;
  readonly share: number | undefined;
}

export function furnaceTotals(
  dates: readonly string[],
  days: ReadonlyMap<string, KnownFurnaceDay>,
): FurnaceTotals {
  const known = dates.flatMap((date) => {
    const day = days.get(date);
    return day === undefined ? [] : [day];
  });
  const sum = (pick: (day: KnownFurnaceDay) => number) =>
    known.reduce((total, day) => total + pick(day), 0);
  const enabled = sum((day) => day.enabled);
  const burning = sum((day) => day.burning);
  return {
    known: known.length,
    days: dates.length,
    enabled,
    burning,
    unknown: sum((day) => day.unknown),
    starts: sum((day) => day.starts),
    share: burningShare(burning, enabled),
  };
}

/** Minutes as words: `2 h 35 min`, `35 min`. */
export function minutesText(total: number): TranslatableText {
  const whole = Math.round(total);
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  return hours > 0
    ? { key: 'furnaceHistory.hoursMinutes', params: { hours, minutes: rest } }
    : { key: 'furnaceHistory.minutes', params: { minutes: rest } };
}

/** A word of the service as a state of the strip; one this version does not know is unknown. */
export function stateOf(text: string | undefined): FurnaceState {
  return text === 'off' || text === 'idle' || text === 'burning' ? text : 'unknown';
}

/**
 * A period of the strip of a day: where it lies, as a share of the 24 hours of the day, and when - minutes since the
 * midnight of the house, the wall clock (a day is 24 hours there, also on the nights the clocks change).
 */
export interface StripSegment {
  readonly state: FurnaceState;
  /** Minutes since the midnight of the day. */
  readonly from: number;
  readonly to: number;
}

/**
 * The periods of a day as segments of its strip, in order. A period without a readable start or end is left out - it
 * could not be placed; what lies outside the day is cut off. The parts of the day no period covers (before the first
 * stored row, the future of today) stay empty - not off, not known.
 */
export function stripSegments(
  date: string,
  periods: readonly FurnacePeriod[] | null | undefined,
): readonly StripSegment[] {
  const midnight = Date.parse(`${date}T00:00:00Z`);
  return (periods ?? [])
    .flatMap((period) => {
      const start = parseHouseDateTime(period?.start);
      const end = parseHouseDateTime(period?.end);
      if (start === undefined || end === undefined) {
        return [];
      }
      const from = Math.max(0, houseWallClock(start) - midnight) / MINUTE_MS;
      const to = Math.min(DAY_MS, houseWallClock(end) - midnight) / MINUTE_MS;
      return to > from ? [{ state: stateOf(period.state), from, to }] : [];
    })
    .sort((left, right) => left.from - right.from);
}

/** The segment at a minute of the day, if a period covers it. */
export function segmentAt(
  segments: readonly StripSegment[],
  minute: number,
): StripSegment | undefined {
  return segments.find((segment) => segment.from <= minute && minute < segment.to);
}

/** `06:05` - a minute of the day as the clock shows it; 1440 is the midnight after it, `24:00`. */
export function clockText(minute: number): string {
  const whole = Math.round(minute);
  const hours = Math.floor(whole / 60);
  return `${String(hours).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

/** The minutes of each state the strip of a day shows - what the segments cover. */
export function stateMinutes(
  segments: readonly StripSegment[],
): Readonly<Record<FurnaceState, number>> {
  const total: Record<FurnaceState, number> = { off: 0, idle: 0, burning: 0, unknown: 0 };
  for (const segment of segments) {
    total[segment.state] += segment.to - segment.from;
  }
  return total;
}

/** The day after (`days` 1) or before (-1) a date of the house. */
export function shiftDay(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}
