import { HistoryRange } from '../../core/time/history-range';
import { parseHouseDateTime } from '../../core/time/house-date-time';
import { isRecord } from '../../core/util/is-record';
import {
  OpenSaunaSession,
  SaunaFigures,
  SaunaSession,
  SaunaState,
  SaunaStatistics,
  SaunaVestibule,
} from '../../data-access/sauna/sauna-api';

/** What the sauna is doing: no open session, heating, ready - or not known (no answer, or a word of a newer service). */
export type SaunaPhase = 'idle' | 'heating' | 'ready' | 'unknown';

/** The state card: the phase, since when, the cabin and the peak of the open session. */
export interface SaunaStateView {
  readonly phase: SaunaPhase;
  /** The word of the service when it is one this version does not know. */
  readonly word?: string;
  /** Heating: the start of the session; ready: when it got ready. */
  readonly since?: string;
  readonly startedAt?: string;
  readonly temperature?: number;
  readonly measuredAt?: string;
  /** The reading is older than 3 minutes, or there is none: not the cabin of now. */
  readonly stale: boolean;
  readonly peak?: number;
  /** Heating: when the session is expected to be ready (HAS-602); left out when the service says nothing. */
  readonly readyForecastAt?: string;
  /** A session is open - the end by hand is offered. */
  readonly open: boolean;
}

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const dateTime = (value: unknown): string | undefined =>
  typeof value === 'string' && parseHouseDateTime(value) !== undefined ? value : undefined;

/** The vestibule half of the state card (HAS-603): the thermometer of the vestibule. */
export interface VestibuleView {
  /** In °C; `undefined` - no reading, never zero. */
  readonly temperature?: number;
  /** When the gateway heard the sensor. */
  readonly measuredAt?: string;
  /** Nothing heard for 5 minutes, or no reading: not the vestibule of now. */
  readonly stale: boolean;
}

/**
 * `vestibule` of `GET /sauna` (sauna-service >= 0.10.0). An answer without it - the service has not read the
 * thermometer since its start, or is older - is "no reading yet", never a made-up value; a temperature that is not a
 * finite number is no reading, a time that is no date-time of the house is left out, only `stale: false` is fresh.
 */
export function toVestibuleView(answer: SaunaState | null | undefined): VestibuleView {
  const read: unknown = isRecord(answer) ? (answer as SaunaState).vestibule : undefined;
  const vestibule: SaunaVestibule = isRecord(read) ? (read as SaunaVestibule) : {};
  const temperature = finite(vestibule.temperature) ? vestibule.temperature : undefined;
  return {
    temperature,
    measuredAt: dateTime(vestibule.measuredAt),
    stale: vestibule.stale !== false || temperature === undefined,
  };
}

/**
 * The answer of `GET /sauna` as the state card shows it. Nothing checks an answer at runtime: no answer is "not known",
 * an answer without `session` is idle, a temperature that is not a number is "no reading" - never zero.
 */
export function toSaunaStateView(answer: SaunaState | null | undefined): SaunaStateView {
  if (!isRecord(answer)) {
    return { phase: 'unknown', stale: true, open: false };
  }
  const read = answer as SaunaState;
  const temperature = finite(read.temperature) ? read.temperature : undefined;
  const measuredAt = dateTime(read.measuredAt);
  const reading = {
    temperature,
    measuredAt,
    stale: read.stale !== false || temperature === undefined,
  };
  const session: OpenSaunaSession | undefined = isRecord(read.session) ? read.session : undefined;
  if (session === undefined) {
    return { phase: 'idle', open: false, ...reading };
  }
  const startedAt = dateTime(session.startedAt);
  const readyAt = dateTime(session.readyAt);
  const peak = finite(session.peak) ? session.peak : undefined;
  const common = { open: true, startedAt, peak, ...reading };
  switch (session.state) {
    case 'heating':
      return {
        phase: 'heating',
        since: startedAt,
        readyForecastAt: dateTime(session.readyForecastAt),
        ...common,
      };
    case 'ready':
      return { phase: 'ready', since: readyAt, ...common };
    default:
      return {
        phase: 'unknown',
        word: typeof session.state === 'string' ? session.state : undefined,
        since: startedAt,
        ...common,
      };
  }
}

/** A session as a row of the list. */
export interface SaunaSessionRow {
  readonly startedAt: string;
  readonly startTemperature?: number;
  readonly readyAt?: string;
  /** From the start to ready; `undefined` for a session never ready. */
  readonly secondsToReady?: number;
  readonly peak?: number;
  readonly endedAt?: string;
  readonly endedBy?: string;
  /** From the start to the end; `undefined` while it lasts. */
  readonly seconds?: number;
  readonly ongoing: boolean;
}

/** Seconds between two local date-times of the house; `undefined` when either is unreadable or they go backwards. */
export function secondsBetween(
  from: string | undefined,
  to: string | undefined,
): number | undefined {
  if (from === undefined || to === undefined) {
    return undefined;
  }
  const start = Date.parse(`${from.slice(0, 19)}Z`);
  const end = Date.parse(`${to.slice(0, 19)}Z`);
  return Number.isNaN(start) || Number.isNaN(end) || end < start
    ? undefined
    : Math.round((end - start) / 1_000);
}

/**
 * The sessions of an answer as rows, the newest first; a session without its start is left out - it could not be
 * placed. `undefined` for an answer without its list: which sessions there were is not known - not "none".
 */
export function toSaunaSessionRows(
  answer: { readonly sessions?: readonly SaunaSession[] } | null | undefined,
): readonly SaunaSessionRow[] | undefined {
  if (!isRecord(answer) || !Array.isArray(answer.sessions)) {
    return undefined;
  }
  return (answer.sessions as readonly unknown[])
    .flatMap((entry): SaunaSessionRow[] => {
      if (!isRecord(entry)) {
        return [];
      }
      const session = entry as SaunaSession;
      const startedAt = dateTime(session.startedAt);
      if (startedAt === undefined) {
        return [];
      }
      const readyAt = dateTime(session.readyAt);
      const endedAt = dateTime(session.endedAt);
      return [
        {
          startedAt,
          startTemperature: finite(session.startTemperature) ? session.startTemperature : undefined,
          readyAt,
          secondsToReady: secondsBetween(startedAt, readyAt),
          peak: finite(session.peak) ? session.peak : undefined,
          endedAt,
          endedBy: typeof session.endedBy === 'string' ? session.endedBy : undefined,
          seconds: secondsBetween(startedAt, endedAt),
          ongoing: endedAt === undefined,
        },
      ];
    })
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/** The figures of a month, or of all of them, as the statistics card shows them. */
export interface SaunaFiguresView {
  readonly month?: string;
  readonly sessions?: number;
  readonly averageSecondsToReady?: number;
  readonly averageSeconds?: number;
  readonly averagePeak?: number;
  readonly highestPeak?: number;
}

function toFigures(entry: unknown): SaunaFiguresView | undefined {
  if (!isRecord(entry)) {
    return undefined;
  }
  const figures = entry as SaunaFigures;
  return {
    month:
      typeof figures.month === 'string' && /^\d{4}-\d{2}$/.test(figures.month)
        ? figures.month
        : undefined,
    sessions: finite(figures.sessions) ? figures.sessions : undefined,
    averageSecondsToReady: finite(figures.averageSecondsToReady)
      ? figures.averageSecondsToReady
      : undefined,
    averageSeconds: finite(figures.averageSeconds) ? figures.averageSeconds : undefined,
    averagePeak: finite(figures.averagePeak) ? figures.averagePeak : undefined,
    highestPeak: finite(figures.highestPeak) ? figures.highestPeak : undefined,
  };
}

/** The statistics card: the total, and the months the newest first; `undefined` for an answer that is not one. */
export interface SaunaStatisticsView {
  readonly total?: SaunaFiguresView;
  /** `undefined` for an answer without its list - not known, not "none". */
  readonly months?: readonly SaunaFiguresView[];
}

export function toSaunaStatisticsView(
  answer: SaunaStatistics | null | undefined,
): SaunaStatisticsView | undefined {
  if (!isRecord(answer)) {
    return undefined;
  }
  const read = answer as SaunaStatistics;
  const months = Array.isArray(read.months)
    ? (read.months as readonly unknown[])
        .map(toFigures)
        .filter((month): month is SaunaFiguresView => month?.month !== undefined)
        .sort((a, b) => b.month!.localeCompare(a.month!))
    : undefined;
  return { total: toFigures(read.total), months };
}

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** How much of the cabin before the start and after the end the chart of a session shows. */
const SESSION_MARGIN_MS = 15 * MINUTE_MS;

/** The end of the chart of an open session moves on in steps, not with every tick: one question for 10 minutes. */
const OPEN_END_STEP_MS = 10 * MINUTE_MS;

const wallClock = (text: string): number => Date.parse(`${text.slice(0, 19)}Z`);
const local = (wall: number): string => new Date(wall).toISOString().slice(0, 19);
const floorTo = (wall: number, step: number): number => Math.floor(wall / step) * step;
const ceilTo = (wall: number, step: number): number => Math.ceil(wall / step) * step;

/**
 * The range of the chart of a session: from a quarter of an hour before its start - on a full minute, where the buckets
 * of a minute start - to a quarter of an hour after its end; an open session up to the next 10 minutes of the clock,
 * `now` being the wall clock of the house. `undefined` when the start cannot be read.
 */
export function sessionRange(
  session: { readonly startedAt?: string; readonly endedAt?: string } | undefined,
  now: string,
): HistoryRange | undefined {
  const startedAt = dateTime(session?.startedAt);
  if (startedAt === undefined) {
    return undefined;
  }
  const from = floorTo(wallClock(startedAt) - SESSION_MARGIN_MS, MINUTE_MS);
  const endedAt = dateTime(session?.endedAt);
  const to =
    endedAt === undefined
      ? ceilTo(wallClock(now) + 1, OPEN_END_STEP_MS)
      : ceilTo(wallClock(endedAt) + SESSION_MARGIN_MS, MINUTE_MS);
  return to > from ? { from: local(from), to: local(to) } : undefined;
}

/**
 * The range the sessions are asked for: the last 365 days up to the midnight after `today` - the service takes at most
 * 366. Enough for "the last session" and for the list; the statistics count every session.
 */
export function sessionsRange(today: string): HistoryRange {
  const end = Date.parse(`${today}T00:00:00Z`) + DAY_MS;
  return { from: local(end - 365 * DAY_MS), to: local(end) };
}
