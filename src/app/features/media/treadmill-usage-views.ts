import { numberFormat } from '../../core/i18n/intl-formats';
import { houseInstant, parseHouseDateTime } from '../../core/time/house-date-time';
import { TreadmillDay, TreadmillSession, TreadmillStatus } from '../../data-access/media/media-api';
import { DisplayText } from '../../i18n/messages';

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

const amount = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;

const seconds = (value: unknown): number | undefined => {
  const known = amount(value);
  return known === undefined ? undefined : Math.round(known);
};

/**
 * Whether the treadmill works now (HAS-541), from the latest reading of its plug: `working` - the belt runs, `standing`
 * - the plug is on and the belt stands, `plugOff` - the relay is off, `unknown` - the reading did not answer or did not
 * say (media-service leaves `powered` and `working` out then): never read as off.
 */
export type TreadmillUseState = 'working' | 'standing' | 'plugOff' | 'unknown';

/** The treadmill now as the card shows it; a field the answer leaves out is `undefined`. */
export interface TreadmillUseView {
  readonly state: TreadmillUseState;
  /** The draw of the plug (W), only with a state the reading gave. */
  readonly power?: number;
  /** The start of the session in progress, only with a state the reading gave. */
  readonly since?: string;
  readonly todaySeconds?: number;
  /** When the latest reading that answered came. */
  readonly readAt?: string;
}

export function toTreadmillUseView(status: TreadmillStatus | null | undefined): TreadmillUseView {
  const answer: Partial<TreadmillStatus> =
    typeof status === 'object' && status !== null ? status : {};
  const state = stateOf(answer.powered, answer.working);
  return {
    state,
    power: state === 'unknown' ? undefined : amount(answer.power),
    since: state === 'working' || state === 'standing' ? text(answer.since) : undefined,
    todaySeconds: seconds(answer.todaySeconds),
    readAt: text(answer.readAt),
  };
}

function stateOf(powered: unknown, working: unknown): TreadmillUseState {
  if (powered === false) {
    return 'plugOff';
  }
  if (powered !== true) {
    return 'unknown';
  }
  if (working === true) {
    return 'working';
  }
  return working === false ? 'standing' : 'unknown';
}

/** A session as a row of the list: its start, its end - none while it lasts -, its length and its energy. */
export interface TreadmillSessionRow {
  readonly startedAt: string;
  readonly endedAt?: string;
  readonly seconds?: number;
  readonly energyWh?: number;
}

/**
 * The sessions of an answer as rows, the newest first; a session without a readable start is left out. `undefined`
 * for an answer without its list: which sessions there were is not known - not "none".
 */
export function toTreadmillSessionRows(
  sessions: readonly TreadmillSession[] | null | undefined,
  timeZone: string,
): readonly TreadmillSessionRow[] | undefined {
  if (!Array.isArray(sessions)) {
    return undefined;
  }
  const at = (value: string) => {
    const parsed = parseHouseDateTime(value);
    return parsed ? houseInstant(parsed, timeZone) : 0;
  };
  return sessions
    .filter((session) => typeof session === 'object' && session !== null)
    .flatMap((session): TreadmillSessionRow[] => {
      const startedAt = text(session.startedAt);
      if (startedAt === undefined || parseHouseDateTime(startedAt) === undefined) {
        return [];
      }
      return [
        {
          startedAt,
          endedAt: text(session.endedAt),
          seconds: seconds(session.seconds),
          energyWh: amount(session.energyWh),
        },
      ];
    })
    .sort((left, right) => at(right.startedAt) - at(left.startedAt));
}

/** The known days of an answer by their date. */
function daysByDate(
  answer: readonly TreadmillDay[] | null | undefined,
): ReadonlyMap<string, TreadmillDay> {
  const known = new Map<string, TreadmillDay>();
  for (const day of Array.isArray(answer) ? answer : []) {
    const date = text(day?.date);
    if (date !== undefined) {
      known.set(date, day);
    }
  }
  return known;
}

/**
 * The minutes of every day of the period, one bar each; a day the answer does not list - or lists without its
 * seconds - is `null`, no bar: not known, never 0.
 */
export function minutesPerDay(
  days: readonly string[],
  answer: readonly TreadmillDay[] | null | undefined,
): readonly (number | null)[] {
  const known = daysByDate(answer);
  return days.map((day) => {
    const value = seconds(known.get(day)?.seconds);
    return value === undefined ? null : Math.round((value / 60) * 10) / 10;
  });
}

/** The energy of every day of the period (Wh); `undefined` for a day not listed or listed without it. */
export function energyPerDay(
  days: readonly string[],
  answer: readonly TreadmillDay[] | null | undefined,
): readonly (number | undefined)[] {
  const known = daysByDate(answer);
  return days.map((day) => amount(known.get(day)?.energyWh));
}

/** The totals of the known days of a period; each `undefined` when no day says it. */
export interface TreadmillTotals {
  readonly seconds?: number;
  readonly energyWh?: number;
  readonly sessions?: number;
}

export function treadmillTotals(
  answer: readonly TreadmillDay[] | null | undefined,
): TreadmillTotals {
  const days = Array.isArray(answer) ? answer : [];
  const sum = (read: (day: TreadmillDay) => number | undefined) => {
    const values = days.map(read).filter((value): value is number => value !== undefined);
    return values.length === 0 ? undefined : values.reduce((total, value) => total + value, 0);
  };
  return {
    seconds: sum((day) => seconds(day?.seconds)),
    energyWh: sum((day) => amount(day?.energyWh)),
    sessions: sum((day) => seconds(day?.sessions)),
  };
}

/**
 * An energy in words: "85 Wh" below a kilowatt-hour, "1.24 kWh" from it - the number written as the language of the
 * interface writes it (`locale`).
 */
export function energyText(wh: number, locale: string): DisplayText {
  if (Math.round(wh) < 1_000) {
    return {
      key: 'treadmill.usage.wh',
      params: { value: numberFormat(locale, { maximumFractionDigits: 0 }).format(wh) },
    };
  }
  const kwh = numberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return { key: 'treadmill.usage.kwh', params: { value: kwh.format(wh / 1_000) } };
}
