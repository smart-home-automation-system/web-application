import { readText } from '../app/core/storage/browser-storage';
import { FurnaceDay, FurnacePeriod, FurnaceState } from '../app/data-access/boiler/boiler-api';
import type { MockReply } from './handlers';
import { houseTime } from './house-time';

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** The history starts this many days before today, in the afternoon: a month shows the days before it as no data. */
const FIRST_DAY_AGO = 17;
const FIRST_ROW_MINUTE = 13 * 60 + 47;

/** A period of the mock furnace on the wall-clock timeline of the house (milliseconds, a day 24 h). */
interface MockPeriod {
  readonly start: number;
  readonly end: number;
  readonly state: FurnaceState;
}

/** A small generator of its own per day, so that a day looks the same at every call. */
function randomOf(seed: number): () => number {
  let state = seed % 2_147_483_647 || 1;
  return () => {
    state = (state * 48_271) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

/** The windows a day enables the furnace in, minutes of the day, with the idle minutes between the burns of each. */
const WINDOWS: readonly { from: number; to: number; idle: [number, number] }[] = [
  { from: 5 * 60, to: 8 * 60 + 30, idle: [2, 4] },
  { from: 11 * 60 + 20, to: 11 * 60 + 45, idle: [3, 6] },
  { from: 15 * 60, to: 21 * 60 + 30, idle: [3, 7] },
];

/**
 * One invented day of the furnace: off at night and between the windows, inside a window the burner cycling - about
 * 2 min burning and 3 idle while the house heats, as the real one does. Three days ago the Pro 4 did not answer for
 * 19 minutes in the morning: unknown.
 */
function dayOf(midnight: number, daysAgo: number): MockPeriod[] {
  const random = randomOf(midnight / DAY_MS);
  const periods: MockPeriod[] = [];
  let at = midnight;
  const push = (state: FurnaceState, until: number) => {
    if (until > at) {
      periods.push({ start: at, end: until, state });
      at = until;
    }
  };
  for (const window of WINDOWS) {
    push('off', midnight + window.from * MINUTE_MS);
    const end = midnight + window.to * MINUTE_MS;
    while (at < end) {
      const burn = Math.round((1.5 + random() * 1.5) * 60) * 1_000;
      const idle =
        Math.round((window.idle[0] + random() * (window.idle[1] - window.idle[0])) * 60) * 1_000;
      push('burning', Math.min(end, at + burn));
      push('idle', Math.min(end, at + idle));
    }
  }
  push('off', midnight + DAY_MS);
  if (daysAgo !== 3) {
    return periods;
  }
  const from = midnight + (7 * 60 + 12) * MINUTE_MS;
  const to = midnight + (7 * 60 + 31) * MINUTE_MS;
  return [
    ...periods.flatMap((period) =>
      [
        { ...period, end: Math.min(period.end, from) },
        { ...period, start: Math.max(period.start, to) },
      ].filter((part) => part.end > part.start),
    ),
    { start: from, end: to, state: 'unknown' as const },
  ].sort((left, right) => left.start - right.start);
}

/** The whole mock history up to now, its first row in the afternoon of its first day, the last period open. */
function timeline(nowWall: number): MockPeriod[] {
  const today = Math.floor(nowWall / DAY_MS) * DAY_MS;
  const first = today - FIRST_DAY_AGO * DAY_MS + FIRST_ROW_MINUTE * MINUTE_MS;
  const periods: MockPeriod[] = [];
  for (let daysAgo = FIRST_DAY_AGO; daysAgo >= 0; daysAgo--) {
    periods.push(...dayOf(today - daysAgo * DAY_MS, daysAgo));
  }
  return periods
    .map((period) => ({
      ...period,
      start: Math.max(period.start, first),
      end: Math.min(period.end, nowWall),
    }))
    .filter((period) => period.end > period.start);
}

const asText = (wall: number) => new Date(wall).toISOString().slice(0, 19);

function wallNow(now: Date): number {
  return Date.parse(`${houseTime(now, 0).slice(0, 19)}Z`);
}

function refusal(status: number, message: string, code?: string): MockReply {
  return { status, body: { errors: [{ message, ...(code ? { code } : {}) }] } };
}

/** The days asked for, refused as boiler-service refuses them; or a reply. */
function period(
  from: string | null,
  to: string | null,
  longest: number,
): { readonly from: number; readonly to: number } | MockReply {
  if (readText('mock-boiler-history') === 'old') {
    // a boiler-service before 1.10.0: the default 404 of Spring, no code
    return { status: 404, body: { status: 404, error: 'Not Found' } };
  }
  const date = /^\d{4}-\d{2}-\d{2}$/;
  if (from === null || to === null || !date.test(from) || !date.test(to)) {
    return refusal(400, 'from and to must be dates');
  }
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`) + DAY_MS;
  if (start >= end || (end - start) / DAY_MS > longest) {
    return refusal(400, `A period has at most ${longest} days`, 'INVALID_PERIOD');
  }
  return { from: start, to: end };
}

const isReply = (value: object): value is MockReply => 'status' in value;

/**
 * `GET /home/boiler/furnace/days?from=&to=` (HAS-574): a day before the first row or after today is left out, today
 * counts up to now. `localStorage['mock-boiler-history']` = `old` answers the 404 of a boiler-service before 1.10.0.
 */
export function furnaceDays(
  from: string | null,
  to: string | null,
  fresh: boolean,
  now = new Date(),
): MockReply {
  const asked = period(from, to, 92);
  if (isReply(asked)) {
    return asked;
  }
  const periods = fresh ? [] : timeline(wallNow(now));
  const body: FurnaceDay[] = [];
  for (let day = asked.from; day < asked.to; day += DAY_MS) {
    const of = periods.filter((period) => period.end > day && period.start < day + DAY_MS);
    if (of.length === 0) {
      continue;
    }
    const minutes = (states: readonly FurnaceState[]) =>
      Math.round(
        of
          .filter((period) => states.includes(period.state))
          .reduce(
            (sum, period) => sum + Math.min(period.end, day + DAY_MS) - Math.max(period.start, day),
            0,
          ) / MINUTE_MS,
      );
    body.push({
      date: asText(day).slice(0, 10),
      enabledMinutes: minutes(['idle', 'burning']),
      burningMinutes: minutes(['burning']),
      unknownMinutes: minutes(['unknown']),
      burnerStarts: of.filter((period) => period.state === 'burning' && period.start >= day).length,
    });
  }
  return { status: 200, body };
}

/** `GET /home/boiler/furnace/history?from=&to=` (HAS-574): the periods cut to the days, the open one ending now. */
export function furnaceHistory(
  from: string | null,
  to: string | null,
  fresh: boolean,
  now = new Date(),
): MockReply {
  const asked = period(from, to, 7);
  if (isReply(asked)) {
    return asked;
  }
  const body: FurnacePeriod[] = (fresh ? [] : timeline(wallNow(now)))
    .filter((period) => period.end > asked.from && period.start < asked.to)
    .map((period) => ({
      start: asText(Math.max(period.start, asked.from)),
      end: asText(Math.min(period.end, asked.to)),
      state: period.state,
    }));
  return { status: 200, body };
}
