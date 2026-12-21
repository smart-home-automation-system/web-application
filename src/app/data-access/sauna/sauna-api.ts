import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiClient } from '../../core/api/api-client';
import { PollingResource, pollingResource } from '../../core/api/polling-resource';
import { QueryResource, queryResource } from '../../core/api/query-resource';
import { HistoryRange } from '../../core/time/history-range';

/**
 * The open session of the sauna, `session` of `GET /sauna` (sauna-service >= 0.3.0, HAS-593): `heating` until the cabin
 * first went above the ready threshold (65 °C), then `ready`. Times are local date-times of the house, to the second.
 */
export interface OpenSaunaSession {
  /** `heating` or `ready`; a word this version does not know is printed as it came. */
  readonly state?: string;
  readonly startedAt?: string;
  /** Left out while heating. */
  readonly readyAt?: string;
  /** The highest reading of the session so far, in °C. */
  readonly peak?: number;
  /**
   * When the heating session is expected to be ready (sauna-service >= 0.8.0, HAS-602): the rise of the last 5 min
   * carried on to the threshold. Left out while ready, below 20 °C, while the rise is not steady or slower than 1 °C a
   * minute, and while the cabin is out of date - nothing to say, never a guess.
   */
  readonly readyForecastAt?: string;
}

/**
 * The automation of the preheat, `preheat.automation` of `GET /sauna` (sauna-service >= 0.6.0, HAS-596) - also the
 * answer of `PUT /sauna/preheat/automation`. `enabled` is the switch (a session switches the heater on at its start,
 * renews its timer and switches it off at its end), left out until the service read it - missing is not known, never
 * off. `automatic` false: the automation only decides and logs and sends nothing, whatever the switch (production
 * until HAS-613 switched it on, 2026-12-20).
 */
export interface PreheatAutomation {
  readonly enabled?: boolean;
  readonly automatic?: boolean;
}

/**
 * The preheat plug of the vestibule, `preheat` of `GET /sauna` (sauna-service >= 0.5.0, HAS-595; always there from that
 * version). `reachable`: the plug answered its last read within 2 minutes (false before the first). `on` and `power`
 * (W) are those of that read, left out while the plug is not reachable - never off. `safetyOffAt`: when the running
 * timer of the plug switches it over. `since` and `reason` (`manual` / `session`): the open preheat of the service,
 * left out while none is open - it stays open while the plug is off (the load shedding may have cut it). `endsAt`: when
 * a preheat by hand ends by itself (no session open). Times are local date-times of the house, to the second.
 */
export interface SaunaPreheat {
  readonly reachable?: boolean;
  readonly on?: boolean;
  readonly power?: number;
  readonly safetyOffAt?: string;
  readonly since?: string;
  readonly reason?: string;
  readonly endsAt?: string;
  /** sauna-service >= 0.6.0. */
  readonly automation?: PreheatAutomation;
}

/**
 * The thermometer of the vestibule, `vestibule` of `GET /sauna` (sauna-service >= 0.10.0, HAS-603): a BLU H&T heard by a
 * Bluetooth gateway, read every minute. Left out while the service has not read it since its start (and by an older
 * service) - never a default. `measuredAt` is when the gateway heard the sensor; `stale` - nothing heard for 5 minutes.
 * Information only: nothing acts on it.
 */
export interface SaunaVestibule {
  readonly temperature?: number;
  readonly measuredAt?: string;
  readonly stale?: boolean;
}

/**
 * The sauna now, `GET /sauna` (sauna-service >= 0.2.0, HAS-592), answered from memory. `temperature` and `measuredAt`
 * are left out while the service has not read the cabin probe since its start - never a default; `stale` says the
 * reading is older than 3 minutes (or there is none). `session` is left out while the sauna is idle - and also right
 * after a start of the service, before it read its sessions back: no session is "idle", never "ended".
 */
export interface SaunaState {
  readonly temperature?: number;
  readonly measuredAt?: string;
  readonly stale?: boolean;
  readonly session?: OpenSaunaSession;
  /** sauna-service >= 0.5.0. */
  readonly preheat?: SaunaPreheat;
  /** sauna-service >= 0.10.0. */
  readonly vestibule?: SaunaVestibule;
}

/** A bucket of the history of the cabin: the average, the lowest and the highest reading in it, in °C. */
export interface SaunaHistoryPoint {
  /** The start of the bucket, aligned to the clock of the house. */
  readonly at?: string;
  readonly avg?: number;
  readonly min?: number;
  readonly max?: number;
}

/**
 * `GET /sauna/temperature/history?from=&to=` (sauna-service >= 0.2.0): the cabin over a range of at most 31 days, in
 * buckets the service chooses - 1 minute up to 12 hours, 5 minutes up to 2 days, 30 minutes up to 8, 2 hours beyond. A
 * reading is stored on a change of 0.2 °C or every 10 minutes, so **a steady cabin leaves minute buckets without a
 * point**: the chart is drawn through silences of up to 10 minutes (`SAUNA_SOLID_GAP_SECONDS`). 400 `INVALID_RANGE`.
 */
export interface SaunaHistory {
  readonly from?: string;
  readonly to?: string;
  readonly bucketSeconds?: number;
  readonly points?: readonly SaunaHistoryPoint[];
}

/** The longest silence of the history drawn as measured: a steady cabin is stored every 10 minutes. */
export const SAUNA_SOLID_GAP_SECONDS = 10 * 60 + 60;

/**
 * A session of `GET /sauna/sessions` (sauna-service >= 0.3.0): when it started and the cabin then, when it got ready
 * (left out for a session never ready), its peak and when it was first read, and when and by what it ended - both left
 * out while it lasts. `endedBy`: `dashboard`, `lights`, `door`, `cooled`, `abandoned`.
 */
export interface SaunaSession {
  readonly startedAt?: string;
  readonly startTemperature?: number;
  readonly readyAt?: string;
  readonly peak?: number;
  readonly peakAt?: string;
  readonly endedAt?: string;
  readonly endedBy?: string;
}

/** The sessions started in a range, the oldest first - the open one included. */
export interface SaunaSessions {
  readonly from?: string;
  readonly to?: string;
  readonly sessions?: readonly SaunaSession[];
}

/**
 * The figures of the sessions of a month, or of all of them (`month` left out). A figure with nothing to count is left
 * out: no session got ready, none ended.
 */
export interface SaunaFigures {
  /** `yyyy-MM` of the house. */
  readonly month?: string;
  readonly sessions?: number;
  readonly averageSecondsToReady?: number;
  readonly averageSeconds?: number;
  readonly averagePeak?: number;
  readonly highestPeak?: number;
}

/** `GET /sauna/statistics` (sauna-service >= 0.3.0): per month of the start, the oldest first, and in total. */
export interface SaunaStatistics {
  readonly months?: readonly SaunaFigures[];
  readonly total?: SaunaFigures;
}

/** The cabin probe is read every 30 s. */
const POLL_STATE_EVERY_MS = 15_000;

/** The history, the sessions and their figures: a minute is enough for what grows by the reading. */
const POLL_HISTORY_EVERY_MS = 60_000;

/**
 * The wood-fired sauna of `sauna-service` (epic HAS-588, routed by the gateway >= 0.15.0, HAS-597): the cabin now with
 * the open session (sauna-service >= 0.2.0, the session since 0.3.0), its history, the sessions, their statistics and
 * the end of a session by hand (sauna-service >= 0.3.0), the preheat plug of the vestibule (>= 0.5.0) and the switch
 * of its automation (>= 0.6.0).
 */
@Injectable({ providedIn: 'root' })
export class SaunaApi {
  private readonly api = inject(ApiClient);

  /** `GET /sauna` every 15 s (the tile of the overview asks less often): the cabin and the open session. */
  watchState(intervalMs = POLL_STATE_EVERY_MS): PollingResource<SaunaState | null> {
    return pollingResource(() => this.api.get<SaunaState | null>('/sauna'), {
      intervalMs,
    });
  }

  /** The history of the cabin for the range `range()` gives - asked again when it changes. */
  watchHistory(range: () => HistoryRange): QueryResource<HistoryRange, SaunaHistory | null> {
    return queryResource(
      range,
      (asked) => this.api.get<SaunaHistory | null>('/sauna/temperature/history', { ...asked }),
      { intervalMs: POLL_HISTORY_EVERY_MS },
    );
  }

  /** The sessions started in the range `range()` gives (at most 366 days) - asked again when it changes. */
  watchSessions(range: () => HistoryRange): QueryResource<HistoryRange, SaunaSessions | null> {
    return queryResource(
      range,
      (asked) => this.api.get<SaunaSessions | null>('/sauna/sessions', { ...asked }),
      { intervalMs: POLL_HISTORY_EVERY_MS },
    );
  }

  /** `GET /sauna/statistics` every minute. */
  watchStatistics(): PollingResource<SaunaStatistics | null> {
    return pollingResource(() => this.api.get<SaunaStatistics | null>('/sauna/statistics'), {
      intervalMs: POLL_HISTORY_EVERY_MS,
    });
  }

  /**
   * `POST /sauna/session/end?source=dashboard&member=` (sauna-service >= 0.3.0): 202 once the open session is closed
   * and stored; 409 `NO_SESSION`, 400 `UNKNOWN_MEMBER`, 503 `REGISTRY_UNAVAILABLE` - the member is checked to exist,
   * never by role. Sent once, the answer not used - the page reads again.
   */
  endSession(member: string): Observable<void> {
    return this.api
      .post<unknown>('/sauna/session/end', undefined, { source: 'dashboard', member })
      .pipe(map(() => undefined));
  }

  /**
   * `POST /sauna/preheat?state=on|off&source=dashboard&member=` (sauna-service >= 0.5.0): 202 once the plug took it and
   * the preheat is stored - an on carries the safety timer of the plug (2 h 15 min); 400 `INVALID_STATE`, 400
   * `UNKNOWN_MEMBER`, 503 `REGISTRY_UNAVAILABLE`, 503 `PREHEAT_UNREACHABLE` (the plug did not take it). Sent once, the
   * answer not used - the plug shows its new output with the next read of the service (every 30 s).
   */
  switchPreheat(on: boolean, member: string): Observable<void> {
    return this.api
      .post<unknown>('/sauna/preheat', undefined, {
        state: on ? 'on' : 'off',
        source: 'dashboard',
        member,
      })
      .pipe(map(() => undefined));
  }

  /**
   * `PUT /sauna/preheat/automation` `{"enabled": bool}` (sauna-service >= 0.6.0): the switch of the automation of the
   * preheat; 400 `INVALID_AUTOMATION` without the value, 404 against an older service. The answer is not used - the card
   * reads the sauna again.
   */
  saveAutomation(enabled: boolean): Observable<void> {
    return this.api
      .put<unknown>('/sauna/preheat/automation', { enabled })
      .pipe(map(() => undefined));
  }
}
