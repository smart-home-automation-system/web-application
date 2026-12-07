import { readText } from '../app/core/storage/browser-storage';
import { MockReply } from './handlers';
import { householdProfiles } from './household.fixtures';
import { houseTime } from './house-time';

/**
 * The unlock of the amplifier of `media-service` (HAS-517): answered as the service answers - `source` must be
 * `dashboard`, the member a switched-on member of the household (`400 UNKNOWN_MEMBER`) - no role and no permission is
 * checked (media-service >= 0.3.0) -, then 202 with no body. Nothing is kept: the amplifier has no state to read.
 *
 * `localStorage['mock-amplifier']` puts the amplifier in trouble: `off` - it cannot be reached (`503
 * AMPLIFIER_UNAVAILABLE`), `refused` - it did not take the file (`502 AMPLIFIER_REFUSED`), `slow` - no answer in time
 * (`504 AMPLIFIER_TIMEOUT`), `busy` - another unlock on its way (`409 UNLOCK_IN_PROGRESS`).
 */
const TROUBLE: Readonly<Record<string, MockReply>> = {
  off: refusal(503, 'The amplifier cannot be reached', 'AMPLIFIER_UNAVAILABLE'),
  refused: refusal(502, 'The amplifier refused the unlock', 'AMPLIFIER_REFUSED'),
  slow: refusal(504, 'The amplifier did not answer in time', 'AMPLIFIER_TIMEOUT'),
  busy: refusal(409, 'Another unlock of the amplifier is on its way', 'UNLOCK_IN_PROGRESS'),
};

function refusal(status: number, message: string, code: string): MockReply {
  return { status, body: { errors: [{ message, code }] } };
}

/** The checks of the source and the member every write of media-service makes; `undefined` when they pass. */
function memberRefusal(source: string | null, member: string | null): MockReply | undefined {
  if (source !== 'dashboard') {
    return { status: 400, body: { errors: [{ message: 'source must be dashboard' }] } };
  }
  if (member === null || member.trim() === '') {
    return { status: 400, body: { errors: [{ message: 'member must not be blank' }] } };
  }
  const profile = householdProfiles().find(
    (candidate) => candidate.name.toLowerCase() === member.toLowerCase(),
  );
  return profile === undefined
    ? refusal(400, 'Unknown household member', 'UNKNOWN_MEMBER')
    : undefined;
}

/** `POST /home/media/amplifier/unlock?source=dashboard&member=`. */
export function unlockAmplifier(source: string | null, member: string | null): MockReply {
  const refused = memberRefusal(source, member);
  if (refused !== undefined) {
    return refused;
  }
  const trouble = readText('mock-amplifier');
  if (trouble !== undefined && Object.hasOwn(TROUBLE, trouble)) {
    return TROUBLE[trouble];
  }
  return { status: 202, body: null };
}

/**
 * The televisions of `media-service` (HAS-535 for the cards of HAS-536), invented: the LG of the bedroom is on, on
 * HDMI 2 since a little over an hour, the Samsung of sanctum off since the afternoon; their sessions follow a routine
 * a day of the week varies - evenings in the bedroom, the treadmill in the morning, the afternoons of sanctum, now and
 * then past midnight - so the days are split at midnight as the service splits them. All of it is worked out from the
 * clock of the call: the last answer is always a moment ago.
 *
 * `localStorage['mock-televisions']`: `old` answers every read with the 404 of a media-service older than 0.10.0
 * (the path is not there - the body of Spring, no code); `unknown` leaves out the state of both, as the service does
 * when its latest reading is older than 5 minutes. `no-readings` is the service just started: no state, nothing today,
 * no session.
 */
const TELEVISIONS = [
  { id: 1, vendor: 'lg', room: 'bedroom' },
  { id: 2, vendor: 'samsung', room: 'sanctum' },
] as const;

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** The routine of a television: on at `at` (HH:mm) for `minutes`, on the days `on` says. */
interface Routine {
  readonly at: string;
  readonly minutes: number;
  readonly on: (daysAgo: number) => boolean;
}

const ROUTINES: Readonly<Record<number, readonly Routine[]>> = {
  1: [
    { at: '06:40', minutes: 38, on: (daysAgo) => daysAgo % 2 === 1 },
    { at: '20:35', minutes: 105, on: (daysAgo) => daysAgo % 7 !== 3 },
    { at: '22:50', minutes: 70, on: (daysAgo) => daysAgo % 5 === 2 },
  ],
  2: [
    { at: '15:10', minutes: 55, on: (daysAgo) => daysAgo % 3 !== 0 || daysAgo === 0 },
    { at: '23:30', minutes: 95, on: (daysAgo) => daysAgo % 6 === 4 },
  ],
};

/** The ongoing session of the LG: on since a little over an hour - a minute more than a round age. */
const LG_ON_FOR_S = 65 * 60 + 5;
/** The Samsung went off a little over two hours ago. */
const SAMSUNG_OFF_FOR_S = 2 * 60 * 60 + 5;

interface MockSession {
  readonly id: number;
  /** Milliseconds on the wall clock of the house (a timeline whose every day is 24 hours). */
  readonly start: number;
  readonly end?: number;
}

const wallClock = (text: string) => Date.parse(`${text.slice(0, 19)}Z`);
const asText = (wall: number) => new Date(wall).toISOString().slice(0, 19);

/** The sessions of a television, oldest first, up to the moment of the call - 40 days of them. */
function sessionsOf(id: number, now: Date): readonly MockSession[] {
  const nowWall = wallClock(houseTime(now, 0));
  const today = Date.parse(`${houseTime(now, 0).slice(0, 10)}T00:00:00Z`);
  const ongoingStart = id === 1 ? wallClock(houseTime(now, LG_ON_FOR_S)) : undefined;
  const lastEnd = id === 2 ? wallClock(houseTime(now, SAMSUNG_OFF_FOR_S)) : nowWall;
  // the Samsung's last session, the 35 minutes before it went off - no routine session may overlap it
  const lastStart = id === 2 ? lastEnd - 35 * MINUTE_MS : nowWall;
  const sessions: MockSession[] = [];
  for (let daysAgo = 40; daysAgo >= 0; daysAgo--) {
    for (const routine of ROUTINES[id] ?? []) {
      if (!routine.on(daysAgo)) {
        continue;
      }
      const [hours, minutes] = routine.at.split(':').map(Number);
      const start = today - daysAgo * DAY_MS + (hours * 60 + minutes) * MINUTE_MS;
      const end = start + routine.minutes * MINUTE_MS;
      // nothing after the ongoing one or after the last switch-off: what the routine would still do is the future
      if (end <= (ongoingStart ?? lastStart)) {
        sessions.push({ id: id * 1_000 + sessions.length + 1, start, end });
      }
    }
  }
  if (id === 2) {
    sessions.push({ id: 2_999, start: lastStart, end: lastEnd });
  }
  if (ongoingStart !== undefined) {
    sessions.push({ id: id * 1_000 + 999, start: ongoingStart });
  }
  return sessions.sort((a, b) => a.start - b.start);
}

/** How long a session was on within a span of the wall clock. */
function overlap(session: MockSession, from: number, to: number, nowWall: number): number {
  const end = session.end ?? nowWall;
  return Math.max(0, Math.min(end, to) - Math.max(session.start, from));
}

function knownTelevision(id: string): boolean {
  return TELEVISIONS.some((television) => String(television.id) === id);
}

function trouble(): string | undefined {
  return readText('mock-televisions');
}

/** The 404 of a media-service that does not have the path yet - the default body of Spring, no `errors`, no code. */
function olderService(path: string): MockReply {
  return { status: 404, body: { path, status: 404, error: 'Not Found' } };
}

/** The state the mock gives a television: the LG on HDMI 2, the Samsung off - or what a power command set. */
function stateOf(id: number, now: Date): Record<string, string> {
  const commanded = poweredTelevisions.get(id);
  if (commanded !== undefined) {
    return commanded.on
      ? { state: 'on', since: commanded.since, ...(id === 1 ? { input: 'HDMI_2' } : {}) }
      : { state: 'off', since: commanded.since };
  }
  return id === 1
    ? { state: 'on', since: houseTime(now, LG_ON_FOR_S), input: 'HDMI_2' }
    : { state: 'off', since: houseTime(now, SAMSUNG_OFF_FOR_S) };
}

/**
 * The power commands of the televisions (HAS-580), kept until a reload: the next read answers the state asked for at
 * once (the service shows it with its next reading, up to 30 s later). The sessions do not follow them.
 */
const poweredTelevisions = new Map<number, { readonly on: boolean; readonly since: string }>();

/**
 * `localStorage['mock-television-power']` refuses a power command of a television as the service does: `off` - not
 * reached (`503 TELEVISION_UNAVAILABLE`), `refused` (`502 TELEVISION_REFUSED`), `pairing` - the Samsung refused its
 * token (`502 TELEVISION_PAIRING_LOST`), `slow` (`504 TELEVISION_TIMEOUT`), `wake` - the wake of the LG did not go out
 * (`502 WAKE_FAILED`).
 */
const TELEVISION_POWER_TROUBLE: Readonly<Record<string, MockReply>> = {
  off: refusal(503, 'Television unavailable', 'TELEVISION_UNAVAILABLE'),
  refused: refusal(502, 'Television refused', 'TELEVISION_REFUSED'),
  pairing: refusal(502, 'Television pairing lost', 'TELEVISION_PAIRING_LOST'),
  slow: refusal(504, 'Television timeout', 'TELEVISION_TIMEOUT'),
  wake: refusal(502, 'Wake failed', 'WAKE_FAILED'),
};

/** `POST /home/media/televisions/{id}/power?state=on|off&source=dashboard&member=` - the checks in the service's order. */
export function televisionPower(
  id: string,
  state: string | null,
  source: string | null,
  member: string | null,
  now = new Date(),
): MockReply {
  if (state !== 'on' && state !== 'off') {
    return { status: 400, body: { errors: [{ message: 'state must be on or off' }] } };
  }
  if (!knownTelevision(id)) {
    return refusal(404, 'Unknown television', 'UNKNOWN_TELEVISION');
  }
  const refused = memberRefusal(source, member);
  if (refused !== undefined) {
    return refused;
  }
  const trouble = readText('mock-television-power');
  if (trouble !== undefined && Object.hasOwn(TELEVISION_POWER_TROUBLE, trouble)) {
    return TELEVISION_POWER_TROUBLE[trouble];
  }
  poweredTelevisions.set(Number(id), { on: state === 'on', since: houseTime(now, 0) });
  return { status: 202, body: null };
}

/**
 * The amplifiers with power (HAS-579): the Denon, off until switched on - kept until a reload.
 * `localStorage['mock-amplifiers']`: `old` - the 404 of a media-service older than 0.13.0, `unknown` - the state left
 * out (the receiver not reached). `localStorage['mock-amplifier-power']` refuses a command: `off` (`503
 * AMPLIFIER_UNAVAILABLE`), `refused` (`502 AMPLIFIER_REFUSED`), `slow` (`504 AMPLIFIER_TIMEOUT`).
 */
let denonOn = false;

/** The power of the televisions and of the Denon anew, for a unit test that switched them. */
export function resetPower(): void {
  poweredTelevisions.clear();
  denonOn = false;
}

const AMPLIFIER_POWER_TROUBLE: Readonly<Record<string, MockReply>> = {
  off: refusal(503, 'Amplifier unavailable', 'AMPLIFIER_UNAVAILABLE'),
  refused: refusal(502, 'Amplifier refused', 'AMPLIFIER_REFUSED'),
  slow: refusal(504, 'Amplifier timeout', 'AMPLIFIER_TIMEOUT'),
};

/** `GET /home/media/amplifiers`. */
export function amplifiers(): MockReply {
  const trouble = readText('mock-amplifiers');
  if (trouble === 'old') {
    return olderService('/amplifiers');
  }
  const state = trouble === 'unknown' ? {} : { state: denonOn ? 'on' : 'off' };
  return { status: 200, body: [{ id: 1, vendor: 'denon', ...state }] };
}

/** `POST /home/media/amplifiers/{id}/power?state=on|off&source=dashboard&member=` - the amplifier first, then the member. */
export function amplifierPower(
  id: string,
  state: string | null,
  source: string | null,
  member: string | null,
): MockReply {
  if (state !== 'on' && state !== 'off') {
    return { status: 400, body: { errors: [{ message: 'state must be on or off' }] } };
  }
  if (id !== '1') {
    return refusal(404, 'Unknown amplifier', 'UNKNOWN_AMPLIFIER');
  }
  const refused = memberRefusal(source, member);
  if (refused !== undefined) {
    return refused;
  }
  const trouble = readText('mock-amplifier-power');
  if (trouble !== undefined && Object.hasOwn(AMPLIFIER_POWER_TROUBLE, trouble)) {
    return AMPLIFIER_POWER_TROUBLE[trouble];
  }
  denonOn = state === 'on';
  return { status: 202, body: null };
}

/** `GET /home/media/televisions`. */
export function televisions(fresh: boolean, now = new Date()): MockReply {
  if (trouble() === 'old') {
    return olderService('/televisions');
  }
  const nowWall = wallClock(houseTime(now, 0));
  const midnight = Date.parse(`${houseTime(now, 0).slice(0, 10)}T00:00:00Z`);
  const body = TELEVISIONS.map((television) => {
    if (fresh) {
      return { ...television, todaySeconds: 0 };
    }
    const today = sessionsOf(television.id, now).reduce(
      (sum, session) => sum + overlap(session, midnight, nowWall, nowWall),
      0,
    );
    const known = trouble() === 'unknown' ? {} : stateOf(television.id, now);
    const checkedAt = houseTime(now, trouble() === 'unknown' ? 12 * 60 + 5 : 14);
    return { ...television, ...known, checkedAt, todaySeconds: Math.round(today / 1_000) };
  });
  return { status: 200, body };
}

/**
 * The checks of the service, in its order: the television first (`404 UNKNOWN_TELEVISION`), then the dates (a 400
 * without a code for one that is not a date), then the period (`400 INVALID_PERIOD`: from after to, or more than 92
 * days). Answers the period on the wall clock, `to` included.
 */
function period(
  id: string,
  from: string | null,
  to: string | null,
): { readonly from: number; readonly to: number } | MockReply {
  if (!knownTelevision(id)) {
    return refusal(404, 'Unknown television', 'UNKNOWN_TELEVISION');
  }
  const date = /^\d{4}-\d{2}-\d{2}$/;
  if (from === null || to === null || !date.test(from) || !date.test(to)) {
    return { status: 400, body: { errors: [{ message: 'from and to must be dates' }] } };
  }
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`) + DAY_MS;
  if (start >= end || (end - start) / DAY_MS > 92) {
    return refusal(400, 'The period must be at most 92 days, from not after to', 'INVALID_PERIOD');
  }
  return { from: start, to: end };
}

const isReply = (value: object): value is MockReply => 'status' in value;

/** `GET /home/media/televisions/{id}/sessions?from=&to=` - the sessions with time in the period, earliest first. */
export function televisionSessions(
  id: string,
  from: string | null,
  to: string | null,
  fresh: boolean,
  now = new Date(),
): MockReply {
  if (trouble() === 'old') {
    return olderService(`/televisions/${id}/sessions`);
  }
  const asked = period(id, from, to);
  if (isReply(asked)) {
    return asked;
  }
  if (fresh) {
    return { status: 200, body: [] };
  }
  const nowWall = wallClock(houseTime(now, 0));
  const body = sessionsOf(Number(id), now)
    .filter((session) => overlap(session, asked.from, asked.to, nowWall) > 0)
    .map((session) => ({
      id: session.id,
      startedAt: asText(session.start),
      ...(session.end === undefined ? {} : { endedAt: asText(session.end) }),
      seconds: Math.round(((session.end ?? nowWall) - session.start) / 1_000),
    }));
  return { status: 200, body };
}

/** `GET /home/media/televisions/{id}/days?from=&to=` - every day of the period, a session split at midnight. */
export function televisionDays(
  id: string,
  from: string | null,
  to: string | null,
  fresh: boolean,
  now = new Date(),
): MockReply {
  if (trouble() === 'old') {
    return olderService(`/televisions/${id}/days`);
  }
  const asked = period(id, from, to);
  if (isReply(asked)) {
    return asked;
  }
  const nowWall = wallClock(houseTime(now, 0));
  const sessions = fresh ? [] : sessionsOf(Number(id), now);
  const body = [];
  for (let day = asked.from; day < asked.to; day += DAY_MS) {
    const of = sessions
      .map((session) => overlap(session, day, day + DAY_MS, nowWall))
      .filter((part) => part > 0);
    body.push({
      date: asText(day).slice(0, 10),
      sessions: of.length,
      seconds: Math.round(of.reduce((sum, part) => sum + part, 0) / 1_000),
    });
  }
  return { status: 200, body };
}

/**
 * The treadmill of `media-service` (HAS-540) with its television rule (HAS-538), for the card of the LG of HAS-539,
 * invented: the treadmill was switched on as the LG went on (65 min ago), the belt stopped 4 minutes ago, so the rule
 * follows it and the television goes off in a minute (5 minutes without the belt, media-service 0.11.0). The switch
 * of the rule is kept for the load of the page - on, as the service starts; switched off, the rule ends at once (the
 * service leaves the television as it is).
 *
 * `localStorage['mock-treadmill']` puts the rule elsewhere: `idle` - the plug off, nothing followed; `waking` - just
 * switched on, the wake on its way; `input-failed` - the television did not take the input; `old` - the answer of a
 * media-service before 0.9.0, without `rule`; `unknown` - the plug not answering (its fields left out; the rule is the
 * stored one); `plug-off` - the television was switched off and the plug of the treadmill is next (HAS-585,
 * media-service >= 0.11.0).
 */
let treadmillAutomation = true;

/** The mock rule anew, for a unit test that switched it. */
export function resetTreadmill(): void {
  treadmillAutomation = true;
}

const TREADMILL_STOPPED_FOR_S = 4 * 60;
const TREADMILL_OFF_AFTER_S = 5 * 60;

function treadmillRule(now: Date): Record<string, unknown> {
  const mode = readText('mock-treadmill');
  if (!treadmillAutomation || mode === 'idle') {
    return { automation: treadmillAutomation, phase: 'idle' };
  }
  if (mode === 'waking') {
    return {
      automation: true,
      phase: 'waking',
      since: houseTime(now, 5),
      offAt: houseTime(now, 5 - TREADMILL_OFF_AFTER_S),
    };
  }
  if (mode === 'plug-off') {
    return {
      automation: true,
      phase: 'switching plug off',
      since: houseTime(now, LG_ON_FOR_S + 20),
    };
  }
  return {
    automation: true,
    phase: mode === 'input-failed' ? 'input failed' : 'following',
    since: houseTime(now, LG_ON_FOR_S + 20),
    offAt: houseTime(now, TREADMILL_STOPPED_FOR_S - TREADMILL_OFF_AFTER_S),
  };
}

/** The fields of the plug: none while it does not answer, off while idle, on otherwise. */
function treadmillPlug(mode: string | undefined, now: Date): Record<string, unknown> {
  if (mode === 'unknown') {
    return {};
  }
  if (mode === 'idle') {
    return { powered: false, working: false, power: 0, readAt: houseTime(now, 6) };
  }
  const waking = mode === 'waking';
  return { powered: true, working: waking, power: waking ? 412.6 : 3.1, readAt: houseTime(now, 6) };
}

/** `GET /home/media/treadmill`. */
export function treadmill(fresh: boolean, now = new Date()): MockReply {
  const mode = readText('mock-treadmill');
  if (fresh) {
    return {
      status: 200,
      body: { todaySeconds: 0, rule: { automation: treadmillAutomation, phase: 'idle' } },
    };
  }
  const plug = treadmillPlug(mode, now);
  const rule = treadmillRule(now);
  const nowWall = wallClock(houseTime(now, 0));
  const midnight = Date.parse(`${houseTime(now, 0).slice(0, 10)}T00:00:00Z`);
  const today = treadmillSessionsOf(now).filter((session) => session.start >= midnight);
  const ongoing = today.find((session) => session.end === undefined);
  return {
    status: 200,
    body: {
      ...plug,
      ...(ongoing === undefined ? {} : { since: asText(ongoing.start) }),
      todaySeconds: Math.round(
        today.reduce((sum, session) => sum + (session.end ?? nowWall) - session.start, 0) / 1_000,
      ),
      ...(mode === 'old' ? {} : { rule }),
    },
  };
}

/**
 * The sessions of the treadmill (HAS-541), invented: a morning run on two days of three, now and then a short evening
 * walk, 40 days of them; today the run that ended as the belt stopped 4 minutes ago (61 min, the switch-on of the plug
 * 65 min ago) and with `mock-treadmill` = `waking` one going on since a moment. About 380 W while the belt runs, a
 * little more on a steeper day. `mock-treadmill-usage` = `no-energy` leaves the energy out of every session and day,
 * `empty` answers no session at all.
 */
interface MockRun extends MockSession {
  readonly whPerSecond: number;
}

const TREADMILL_RUNS: readonly Routine[] = [
  { at: '06:40', minutes: 42, on: (daysAgo) => daysAgo % 3 !== 2 },
  { at: '18:10', minutes: 18, on: (daysAgo) => daysAgo % 5 === 1 },
];

function treadmillSessionsOf(now: Date): readonly MockRun[] {
  if (readText('mock-treadmill-usage') === 'empty') {
    return [];
  }
  const today = Date.parse(`${houseTime(now, 0).slice(0, 10)}T00:00:00Z`);
  const runs: MockRun[] = [];
  for (let daysAgo = 40; daysAgo >= 1; daysAgo--) {
    for (const routine of TREADMILL_RUNS) {
      if (!routine.on(daysAgo)) {
        continue;
      }
      const [hours, minutes] = routine.at.split(':').map(Number);
      const start = today - daysAgo * DAY_MS + (hours * 60 + minutes) * MINUTE_MS;
      const length = (routine.minutes + (daysAgo % 7) * 2) * MINUTE_MS;
      runs.push({
        id: runs.length + 1,
        start,
        end: start + length,
        whPerSecond: 0.1 + (daysAgo % 4) * 0.008,
      });
    }
  }
  const stopped = wallClock(houseTime(now, TREADMILL_STOPPED_FOR_S));
  runs.push({ id: 900, start: stopped - 61 * MINUTE_MS, end: stopped, whPerSecond: 0.106 });
  if (readText('mock-treadmill') === 'waking') {
    runs.push({ id: 901, start: wallClock(houseTime(now, 5)), whPerSecond: 0.11 });
  }
  return runs;
}

/** The dates of a period of the treadmill, as the service checks them (`400 INVALID_PERIOD`). */
function treadmillPeriod(
  from: string | null,
  to: string | null,
): { readonly from: number; readonly to: number } | MockReply {
  const date = /^\d{4}-\d{2}-\d{2}$/;
  if (from === null || to === null || !date.test(from) || !date.test(to)) {
    return { status: 400, body: { errors: [{ message: 'from and to must be dates' }] } };
  }
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`) + DAY_MS;
  if (start >= end || (end - start) / DAY_MS > 92) {
    return refusal(400, 'The period must be at most 92 days, from not after to', 'INVALID_PERIOD');
  }
  return { from: start, to: end };
}

/** The seconds and the energy of a run, the one going on up to now. */
function runAmounts(run: MockRun, nowWall: number): { seconds: number; energyWh?: number } {
  const seconds = Math.round(((run.end ?? nowWall) - run.start) / 1_000);
  return readText('mock-treadmill-usage') === 'no-energy'
    ? { seconds }
    : { seconds, energyWh: Math.round(seconds * run.whPerSecond * 10) / 10 };
}

/** `GET /home/media/treadmill/sessions?from=&to=` - the sessions that started in the period, earliest first. */
export function treadmillSessions(
  from: string | null,
  to: string | null,
  fresh: boolean,
  now = new Date(),
): MockReply {
  const asked = treadmillPeriod(from, to);
  if (isReply(asked)) {
    return asked;
  }
  const nowWall = wallClock(houseTime(now, 0));
  const body = (fresh ? [] : treadmillSessionsOf(now))
    .filter((run) => run.start >= asked.from && run.start < asked.to)
    .map((run) => ({
      id: run.id,
      startedAt: asText(run.start),
      ...(run.end === undefined ? {} : { endedAt: asText(run.end) }),
      ...runAmounts(run, nowWall),
    }));
  return { status: 200, body };
}

/** `GET /home/media/treadmill/days?from=&to=` - every day of the period, a session on the day it started. */
export function treadmillDays(
  from: string | null,
  to: string | null,
  fresh: boolean,
  now = new Date(),
): MockReply {
  const asked = treadmillPeriod(from, to);
  if (isReply(asked)) {
    return asked;
  }
  const nowWall = wallClock(houseTime(now, 0));
  const runs = fresh ? [] : treadmillSessionsOf(now);
  const noEnergy = readText('mock-treadmill-usage') === 'no-energy';
  const body = [];
  for (let day = asked.from; day < asked.to; day += DAY_MS) {
    const of = runs
      .filter((run) => run.start >= day && run.start < day + DAY_MS)
      .map((run) => runAmounts(run, nowWall));
    const energyWh = of.reduce((sum, run) => sum + (run.energyWh ?? 0), 0);
    body.push({
      date: asText(day).slice(0, 10),
      sessions: of.length,
      seconds: of.reduce((sum, run) => sum + run.seconds, 0),
      ...(noEnergy ? {} : { energyWh: Math.round(energyWh * 10) / 10 }),
    });
  }
  return { status: 200, body };
}

/** `PUT /home/media/treadmill/automation` `{"enabled": bool}` - 400 `INVALID_AUTOMATION` without it; answers the rule. */
export function saveTreadmillAutomation(body: unknown, now = new Date()): MockReply {
  const enabled = (body as { enabled?: unknown } | null)?.enabled;
  if (typeof enabled !== 'boolean') {
    return refusal(400, 'enabled is required', 'INVALID_AUTOMATION');
  }
  treadmillAutomation = enabled;
  return { status: 200, body: treadmillRule(now) };
}
