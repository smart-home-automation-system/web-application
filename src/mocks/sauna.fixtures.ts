import { readText } from '../app/core/storage/browser-storage';
import {
  OpenSaunaSession,
  SaunaFigures,
  SaunaHistory,
  SaunaPreheat,
  SaunaSession,
  SaunaSessions,
  SaunaState,
  SaunaStatistics,
  SaunaVestibule,
} from '../app/data-access/sauna/sauna-api';
import type { MockReply } from './handlers';
import { householdProfiles } from './household.fixtures';
import { houseTime } from './house-time';

/**
 * The wood-fired sauna of `sauna-service` (HAS-592..594 for the page of HAS-599), invented: an evening session going on
 * now - lit 80 minutes ago, ready after 50 - and the sessions of the weeks before it, one of them never ready. The cabin
 * follows them - it warms towards the peak of a session and cools after its end, and between sessions it holds the cold
 * of an unheated building. All of it is worked out from the clock of the call: the open session moves on with it.
 *
 * `localStorage['mock-sauna']`: `idle` - no session open (the last one ended an hour ago), `heating` - lit 25 minutes
 * ago and not ready yet (with the forecast of its readiness, HAS-602), `old` - every read answers the 404 of a gateway
 * that does not route `/sauna` (HAS-597), `stale` - the probe silent for 6 minutes, `no-readings` - the service just
 * started: no reading, no session read back yet.
 * The scenario of services that just started (`fresh`) is `no-readings` too.
 *
 * `POST /home/sauna/session/end` ends the open session in the memory of the page (`dashboard`), as the service does;
 * `409 NO_SESSION` without one, `400 UNKNOWN_MEMBER` for a profile the registry does not know.
 *
 * The preheat plug of the vestibule (sauna-service >= 0.5.0, its automation >= 0.6.0): on with the open session and off
 * without one, as the automation does. `POST /home/sauna/preheat` switches it by hand and `PUT .../automation` stores the
 * switch, both in the memory of the page. `localStorage['mock-preheat']`: `dry-run` - the automation only logs (`automatic`
 * false, production until HAS-613: the plug stays off), `unreachable` - the plug does not answer,
 * `refused` - an on or an off answers `503 PREHEAT_UNREACHABLE`, `old` - a service before 0.6.0 (no automation, the
 * `PUT` a 404), `none` - a service before 0.5.0 (no preheat at all).
 *
 * The thermometer of the vestibule (sauna-service >= 0.10.0, HAS-603): heard 40 s ago, a cold vestibule warmed while the
 * preheat is on. `localStorage['mock-vestibule']`: `stale` - nothing heard for 8 minutes, `none` - not read yet (or a
 * service before 0.10.0: no `vestibule`).
 */

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** A session of the mock: minutes from now (negative: ago). */
interface Plan {
  readonly start: number;
  /** Minutes after the start the cabin got ready; `undefined` - never. */
  readonly ready?: number;
  readonly peak: number;
  /** Minutes after the start it ended; `undefined` - it lasts. */
  readonly end?: number;
  readonly endedBy?: string;
}

const AMBIENT = 4;

/** A session before the one of now: lit `daysAgo` days ago at `at` (HH:mm of the house), the rest as a plan. */
interface Earlier extends Omit<Plan, 'start'> {
  readonly daysAgo: number;
  readonly at: string;
}

/** The sessions before the one of now, in the evenings of the weeks before, the newest last. */
const EARLIER: readonly Earlier[] = [
  // evenings of the months before, so the statistics have more months than they show
  { daysAgo: 249, at: '18:25', ready: 53, peak: 90.4, end: 184, endedBy: 'cooled' },
  { daysAgo: 239, at: '17:45', ready: 61, peak: 86.4, end: 173, endedBy: 'cooled' },
  { daysAgo: 230, at: '19:00', ready: 54, peak: 91.4, end: 212, endedBy: 'cooled' },
  { daysAgo: 222, at: '18:10', ready: 62, peak: 87.4, end: 201, endedBy: 'cooled' },
  { daysAgo: 212, at: '17:30', ready: 55, peak: 92.4, end: 190, endedBy: 'cooled' },
  { daysAgo: 203, at: '18:25', ready: 63, peak: 88.4, end: 179, endedBy: 'cooled' },
  { daysAgo: 195, at: '17:45', ready: 56, peak: 84.4, end: 218, endedBy: 'cooled' },
  { daysAgo: 185, at: '19:00', ready: 64, peak: 89.4, end: 207, endedBy: 'cooled' },
  { daysAgo: 176, at: '18:10', ready: 57, peak: 85.4, end: 196, endedBy: 'cooled' },
  { daysAgo: 168, at: '17:30', ready: 50, peak: 90.4, end: 185, endedBy: 'cooled' },
  { daysAgo: 158, at: '18:25', ready: 58, peak: 86.4, end: 174, endedBy: 'cooled' },
  { daysAgo: 149, at: '17:45', ready: 51, peak: 91.4, end: 213, endedBy: 'cooled' },
  { daysAgo: 141, at: '19:00', ready: 59, peak: 87.4, end: 202, endedBy: 'cooled' },
  { daysAgo: 131, at: '18:10', ready: 52, peak: 92.4, end: 191, endedBy: 'cooled' },
  { daysAgo: 122, at: '17:30', ready: 60, peak: 88.4, end: 180, endedBy: 'cooled' },
  { daysAgo: 114, at: '18:25', ready: 53, peak: 84.4, end: 219, endedBy: 'cooled' },
  { daysAgo: 104, at: '17:45', ready: 61, peak: 89.4, end: 208, endedBy: 'cooled' },
  { daysAgo: 95, at: '19:00', ready: 54, peak: 85.4, end: 197, endedBy: 'cooled' },
  { daysAgo: 87, at: '18:10', ready: 62, peak: 90.4, end: 186, endedBy: 'cooled' },
  { daysAgo: 77, at: '17:30', ready: 55, peak: 86.4, end: 175, endedBy: 'cooled' },
  { daysAgo: 68, at: '18:25', ready: 63, peak: 91.4, end: 214, endedBy: 'cooled' },
  { daysAgo: 60, at: '17:45', ready: 56, peak: 87.4, end: 203, endedBy: 'cooled' },
  { daysAgo: 50, at: '19:00', ready: 64, peak: 92.4, end: 192, endedBy: 'cooled' },
  { daysAgo: 41, at: '18:10', ready: 57, peak: 88.4, end: 181, endedBy: 'cooled' },
  { daysAgo: 33, at: '17:30', ready: 50, peak: 84.4, end: 170, endedBy: 'cooled' },
  { daysAgo: 26, at: '17:40', ready: 58, peak: 86.4, end: 205, endedBy: 'cooled' },
  { daysAgo: 19, at: '18:15', ready: 64, peak: 82.9, end: 190, endedBy: 'cooled' },
  { daysAgo: 12, at: '19:05', peak: 48.6, end: 110, endedBy: 'abandoned' },
  { daysAgo: 11, at: '17:20', ready: 52, peak: 91.2, end: 215, endedBy: 'cooled' },
  { daysAgo: 5, at: '18:30', ready: 49, peak: 88.7, end: 160, endedBy: 'dashboard' },
  { daysAgo: 2, at: '17:50', ready: 55, peak: 87.3, end: 200, endedBy: 'cooled' },
];

/** The earlier sessions as plans: minutes from now. */
function earlier(nowWall: number): readonly Plan[] {
  const midnight = Math.floor(nowWall / DAY_MS) * DAY_MS;
  return EARLIER.map(({ daysAgo, at, ...plan }) => {
    const [hours, minutes] = at.split(':').map(Number);
    const start = midnight - daysAgo * DAY_MS + (hours * 60 + minutes) * MINUTE_MS;
    return { ...plan, start: Math.round((start - nowWall) / MINUTE_MS) };
  });
}

/** The session of now in each scenario. */
function current(scenario: string | undefined): Plan | undefined {
  switch (scenario) {
    case 'idle':
      return { start: -260, ready: 51, peak: 89.1, end: 200, endedBy: 'cooled' };
    case 'heating':
      return { start: -25, peak: 41.8 };
    default:
      return { start: -80, ready: 50, peak: 86.2 };
  }
}

/** The end by hand of the page, kept for as long as the page lives: minutes from now, and when it was pressed. */
let endedByHand: { readonly at: number } | undefined;

function plans(chosen: string | undefined, now: number): readonly Plan[] {
  const before = earlier(now);
  const open = current(chosen);
  if (open === undefined) {
    return before;
  }
  if (open.end === undefined && endedByHand !== undefined) {
    const lasted = Math.max(1, Math.round((endedByHand.at - now) / MINUTE_MS) - open.start);
    return [...before, { ...open, end: lasted, endedBy: 'dashboard' }];
  }
  return [...before, open];
}

/** The bucket the service chooses for a range of this length, in seconds. */
function bucketSecondsOf(length: number): number {
  if (length <= 12 * HOUR_MS) {
    return 60;
  }
  if (length <= 2 * DAY_MS) {
    return 300;
  }
  return length <= 8 * DAY_MS ? 1800 : 7200;
}

/** The wall clock of the house now, in milliseconds - every day 24 hours. */
function wallNow(now: Date): number {
  return Date.parse(`${houseTime(now, 0).slice(0, 19)}Z`);
}

const local = (wall: number): string => new Date(wall).toISOString().slice(0, 19);
const round1 = (value: number): number => Math.round(value * 10) / 10;

/** The cabin at a moment of the wall clock: warming to the peak of a session, cooling after its end. */
function cabinAt(wall: number, sessions: readonly Plan[], nowWall: number): number {
  const night = AMBIENT + 1.5 * Math.sin((wall / DAY_MS) * 2 * Math.PI);
  let value = night;
  for (const plan of sessions) {
    const start = nowWall + plan.start * MINUTE_MS;
    if (wall < start) {
      continue;
    }
    const rise = 1 - Math.exp(-(wall - start) / (28 * MINUTE_MS));
    const end = plan.end === undefined ? Infinity : start + plan.end * MINUTE_MS;
    const peakAt = Math.min(end, wall);
    const reached =
      night + (plan.peak - night) * (1 - Math.exp(-(peakAt - start) / (28 * MINUTE_MS)));
    const warm = wall <= end ? night + (plan.peak - night) * rise : reached;
    const cooled =
      wall <= end ? warm : night + (warm - night) * Math.exp(-(wall - end) / (70 * MINUTE_MS));
    value = Math.max(value, cooled);
  }
  return value;
}

/** A preheat switched on or off by hand, in the memory of the page. */
let preheatByHand: { readonly on: boolean; readonly at: number } | undefined;
let automationEnabled = true;

const PREHEAT_WATTS = 2012.4;
const SAFETY_MS = 2 * HOUR_MS + 15 * MINUTE_MS;

/** The plug as the service reads it; `start` - the start of the open session, if one is open. */
function preheatOf(nowWall: number, start: number | undefined): SaunaPreheat | undefined {
  const scenario = readText('mock-preheat');
  if (scenario === 'none') {
    return undefined;
  }
  const automatic = scenario !== 'dry-run';
  const automation = scenario === 'old' ? undefined : { enabled: automationEnabled, automatic };
  if (scenario === 'unreachable') {
    return { reachable: false, automation };
  }
  const byHand = preheatByHand;
  if (byHand !== undefined) {
    return byHand.on
      ? {
          reachable: true,
          on: true,
          power: PREHEAT_WATTS,
          safetyOffAt: local(byHand.at + SAFETY_MS),
          since: local(byHand.at),
          reason: 'manual',
          ...(start === undefined ? { endsAt: local(byHand.at + 2 * HOUR_MS) } : {}),
          automation,
        }
      : { reachable: true, on: false, power: 0, automation };
  }
  if (start !== undefined && automationEnabled && automatic && automation !== undefined) {
    // the timer renewed every hour while the session lasts
    const renewed = start + Math.floor((nowWall - start) / HOUR_MS) * HOUR_MS;
    return {
      reachable: true,
      on: true,
      power: PREHEAT_WATTS,
      safetyOffAt: local(renewed + SAFETY_MS),
      since: local(start),
      reason: 'session',
      automation,
    };
  }
  return { reachable: true, on: false, power: 0, automation };
}

/** `GET /home/sauna`. */
export function saunaState(fresh: boolean, now: Date = new Date()): MockReply {
  const chosen = fresh ? 'no-readings' : readText('mock-sauna');
  if (chosen === 'old') {
    return notRouted('/home/sauna');
  }
  if (chosen === 'no-readings') {
    return {
      status: 200,
      body: {
        stale: true,
        preheat: { reachable: false, automation: { automatic: false } },
      } satisfies SaunaState,
    };
  }
  const nowWall = wallNow(now);
  const all = plans(chosen, nowWall);
  const silent = chosen === 'stale' ? 6 * MINUTE_MS : 12_000;
  const body: SaunaState = {
    temperature: round1(cabinAt(nowWall - silent, all, nowWall)),
    measuredAt: local(nowWall - silent),
    stale: chosen === 'stale',
  };
  const open = all.at(-1);
  const start =
    open !== undefined && open.end === undefined ? nowWall + open.start * MINUTE_MS : undefined;
  const session =
    open !== undefined && start !== undefined
      ? openSession(open, start, round1(cabinAt(nowWall - silent, all, nowWall)), nowWall)
      : undefined;
  const preheat = preheatOf(nowWall, start);
  const vestibule = vestibuleOf(nowWall, preheat?.on === true);
  return {
    status: 200,
    body: {
      ...body,
      ...(session === undefined ? {} : { session }),
      ...(preheat === undefined ? {} : { preheat }),
      ...(vestibule === undefined ? {} : { vestibule }),
    } satisfies SaunaState,
  };
}

/** The thermometer of the vestibule: 9.9 °C cold, 17.6 °C while the heater runs; heard 40 s ago or 8 minutes ago. */
function vestibuleOf(nowWall: number, heated: boolean): SaunaVestibule | undefined {
  const scenario = readText('mock-vestibule');
  if (scenario === 'none') {
    return undefined;
  }
  const silent = scenario === 'stale' ? 8 * MINUTE_MS : 40_000;
  return {
    temperature: heated ? 17.6 : 9.9,
    measuredAt: local(nowWall - silent),
    stale: scenario === 'stale',
  };
}

/** The open session as the service answers it: heating, or ready once its ready time has passed. */
function openSession(
  open: { readonly ready?: number },
  start: number,
  peak: number,
  nowWall: number,
): OpenSaunaSession {
  const ready = open.ready === undefined ? undefined : start + open.ready * MINUTE_MS;
  const isReady = ready !== undefined && ready <= nowWall;
  // HAS-602: heating from 20 °C on, the rise of the mock cabin (2 °C a minute) carried on to 65 °C
  const forecast =
    !isReady && peak >= 20 ? nowWall + Math.round(((65 - peak) / 2) * MINUTE_MS) : undefined;
  return {
    state: isReady ? 'ready' : 'heating',
    startedAt: local(start),
    ...(isReady ? { readyAt: local(ready) } : {}),
    peak,
    ...(forecast === undefined ? {} : { readyForecastAt: local(forecast) }),
  };
}

/** `GET /home/sauna/temperature/history?from=&to=`: buckets of the width the service picks, up to now. */
export function saunaHistory(
  from: string | null,
  to: string | null,
  fresh: boolean,
  now: Date = new Date(),
): MockReply {
  const chosen = fresh ? 'no-readings' : readText('mock-sauna');
  if (chosen === 'old') {
    return notRouted('/home/sauna/temperature/history');
  }
  const start = from === null ? Number.NaN : Date.parse(`${from}Z`);
  const end = to === null ? Number.NaN : Date.parse(`${to}Z`);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start || end - start > 31 * DAY_MS) {
    return refusal(400, 'Invalid range', 'INVALID_RANGE');
  }
  const length = end - start;
  const bucket = bucketSecondsOf(length);
  const nowWall = wallNow(now);
  const all = plans(chosen, nowWall);
  const points: NonNullable<SaunaHistory['points']>[number][] = [];
  if (chosen !== 'no-readings') {
    const step = bucket * 1_000;
    for (let at = Math.ceil(start / step) * step; at < end && at <= nowWall; at += step) {
      const value = cabinAt(at, all, nowWall);
      points.push({
        at: local(at),
        avg: round1(value),
        min: round1(value - 0.2),
        max: round1(value + 0.2),
      });
    }
  }
  return {
    status: 200,
    body: { from: from!, to: to!, bucketSeconds: bucket, points } satisfies SaunaHistory,
  };
}

function toSession(plan: Plan, nowWall: number, all: readonly Plan[]): SaunaSession {
  const start = nowWall + plan.start * MINUTE_MS;
  const ready = plan.ready === undefined ? undefined : start + plan.ready * MINUTE_MS;
  const end = plan.end === undefined ? undefined : start + plan.end * MINUTE_MS;
  const readyNow = ready !== undefined && ready <= nowWall;
  return {
    startedAt: local(start),
    startTemperature: round1(AMBIENT + 1),
    ...(readyNow ? { readyAt: local(ready) } : {}),
    // the open session has reached what the cabin shows now; an ended one its planned peak
    peak: end === undefined ? round1(cabinAt(nowWall - 12_000, all, nowWall)) : plan.peak,
    peakAt: local(Math.min(end ?? nowWall, nowWall)),
    ...(end === undefined ? {} : { endedAt: local(end), endedBy: plan.endedBy }),
  };
}

/** `GET /home/sauna/sessions?from=&to=`: the sessions started in the range, the oldest first. */
export function saunaSessions(
  from: string | null,
  to: string | null,
  fresh: boolean,
  now: Date = new Date(),
): MockReply {
  const chosen = fresh ? 'no-readings' : readText('mock-sauna');
  if (chosen === 'old') {
    return notRouted('/home/sauna/sessions');
  }
  const start = from === null ? Number.NaN : Date.parse(`${from}Z`);
  const end = to === null ? Number.NaN : Date.parse(`${to}Z`);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start || end - start > 366 * DAY_MS) {
    return refusal(400, 'Invalid range', 'INVALID_RANGE');
  }
  const nowWall = wallNow(now);
  const sessions =
    chosen === 'no-readings'
      ? []
      : plans(chosen, nowWall)
          .map((plan, _index, all) => toSession(plan, nowWall, all))
          .filter((session) => {
            const at = Date.parse(`${session.startedAt}Z`);
            return at >= start && at < end;
          });
  return { status: 200, body: { from: from!, to: to!, sessions } satisfies SaunaSessions };
}

function figures(sessions: readonly SaunaSession[], month?: string): SaunaFigures {
  const seconds = (a?: string, b?: string) =>
    a === undefined || b === undefined
      ? undefined
      : (Date.parse(`${b}Z`) - Date.parse(`${a}Z`)) / 1_000;
  const average = (values: readonly (number | undefined)[]) => {
    const known = values.filter((value): value is number => value !== undefined);
    return known.length === 0
      ? undefined
      : known.reduce((sum, value) => sum + value, 0) / known.length;
  };
  const toReady = average(sessions.map((session) => seconds(session.startedAt, session.readyAt)));
  const length = average(sessions.map((session) => seconds(session.startedAt, session.endedAt)));
  const peaks = sessions.map((session) => session.peak);
  const averagePeak = average(peaks);
  const known = peaks.filter((peak): peak is number => peak !== undefined);
  return {
    ...(month === undefined ? {} : { month }),
    sessions: sessions.length,
    ...(toReady === undefined ? {} : { averageSecondsToReady: Math.round(toReady) }),
    ...(length === undefined ? {} : { averageSeconds: Math.round(length) }),
    ...(averagePeak === undefined ? {} : { averagePeak: Math.round(averagePeak * 100) / 100 }),
    ...(known.length === 0 ? {} : { highestPeak: Math.max(...known) }),
  };
}

/** `GET /home/sauna/statistics`: per month of the start, the oldest first, and in total. */
export function saunaStatistics(fresh: boolean, now: Date = new Date()): MockReply {
  const chosen = fresh ? 'no-readings' : readText('mock-sauna');
  if (chosen === 'old') {
    return notRouted('/home/sauna/statistics');
  }
  const nowWall = wallNow(now);
  const sessions =
    chosen === 'no-readings'
      ? []
      : plans(chosen, nowWall).map((plan, _index, all) => toSession(plan, nowWall, all));
  const months = [...new Set(sessions.map((session) => session.startedAt!.slice(0, 7)))].sort(
    (a, b) => a.localeCompare(b),
  );
  return {
    status: 200,
    body: {
      months: months.map((month) =>
        figures(
          sessions.filter((session) => session.startedAt!.startsWith(month)),
          month,
        ),
      ),
      total: figures(sessions),
    } satisfies SaunaStatistics,
  };
}

/** `POST /home/sauna/session/end?source=dashboard&member=`. */
export function endSaunaSession(
  source: string | null,
  member: string | null,
  now: Date = new Date(),
): MockReply {
  if (source !== 'dashboard') {
    return { status: 400, body: { errors: [{ message: 'source must be dashboard' }] } };
  }
  if (member === null || member.trim() === '') {
    return { status: 400, body: { errors: [{ message: 'member must not be blank' }] } };
  }
  const known = householdProfiles().some(
    (profile) => profile.name.toLowerCase() === member.toLowerCase(),
  );
  if (!known) {
    return refusal(400, 'Unknown household member', 'UNKNOWN_MEMBER');
  }
  const nowWall = wallNow(now);
  const open = plans(readText('mock-sauna'), nowWall).at(-1);
  if (open === undefined || open.end !== undefined) {
    return refusal(409, 'No session', 'NO_SESSION');
  }
  endedByHand = { at: nowWall };
  return { status: 202, body: null };
}

/** `POST /home/sauna/preheat?state=on|off&source=dashboard&member=`. */
export function switchSaunaPreheat(
  state: string | null,
  source: string | null,
  member: string | null,
  now: Date = new Date(),
): MockReply {
  if (readText('mock-preheat') === 'none') {
    return notRouted('/home/sauna/preheat');
  }
  if (source !== 'dashboard') {
    return { status: 400, body: { errors: [{ message: 'source must be dashboard' }] } };
  }
  if (state !== 'on' && state !== 'off') {
    return refusal(400, 'Invalid state', 'INVALID_STATE');
  }
  const known =
    member !== null &&
    householdProfiles().some((profile) => profile.name.toLowerCase() === member.toLowerCase());
  if (!known) {
    return refusal(400, 'Unknown household member', 'UNKNOWN_MEMBER');
  }
  const scenario = readText('mock-preheat');
  if (scenario === 'refused' || scenario === 'unreachable') {
    return refusal(503, 'The preheat plug did not take the command', 'PREHEAT_UNREACHABLE');
  }
  preheatByHand = { on: state === 'on', at: wallNow(now) };
  return { status: 202, body: null };
}

/** `PUT /home/sauna/preheat/automation` `{"enabled": bool}`. */
export function saveSaunaAutomation(body: unknown): MockReply {
  const scenario = readText('mock-preheat');
  if (scenario === 'old' || scenario === 'none') {
    return notRouted('/home/sauna/preheat/automation');
  }
  const enabled =
    typeof body === 'object' && body !== null ? (body as { enabled?: unknown }).enabled : undefined;
  if (typeof enabled !== 'boolean') {
    return refusal(400, 'enabled must not be null', 'INVALID_AUTOMATION');
  }
  automationEnabled = enabled;
  return { status: 200, body: { enabled, automatic: scenario !== 'dry-run' } };
}

function refusal(status: number, message: string, code: string): MockReply {
  return { status, body: { errors: [{ message, code }] } };
}

/** The 404 of the gateway for a path it does not route: the body of Spring, no code. */
function notRouted(path: string): MockReply {
  return {
    status: 404,
    body: { timestamp: '2026-12-10T10:00:00.000+00:00', path, status: 404, error: 'Not Found' },
  };
}
