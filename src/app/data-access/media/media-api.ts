import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiClient } from '../../core/api/api-client';
import { PollingResource, pollingResource } from '../../core/api/polling-resource';
import { QueryResource, queryResource } from '../../core/api/query-resource';
import { HistoryRange } from '../../core/time/history-range';

/**
 * A television as `GET /media/televisions` gives it (HAS-535, media-service >= 0.10.0). The service leaves `state`,
 * `since` and `input` out before its first reading and while its latest reading is older than 5 minutes - **never
 * off**; `checkedAt` is the latest reading that answered, left out before the first. `input` only while on, the LG
 * only (`HDMI_2` or the id of an application). Times are local date-times of the house.
 */
export interface Television {
  readonly id: number;
  /** `lg` or `samsung` - the name of the card; a word this version does not know is printed as it came. */
  readonly vendor?: string;
  /** `bedroom` or `sanctum` - a room of the registry. */
  readonly room?: string;
  /** `on` or `off`; left out while it is not known. */
  readonly state?: string;
  /** While on the start of the session, while off the reading that saw the change. */
  readonly since?: string;
  readonly checkedAt?: string;
  readonly input?: string;
  /** The time it has been on since the midnight of the house. */
  readonly todaySeconds?: number;
}

/** A session of a television with time in the period asked for: on from `startedAt` to `endedAt`. */
export interface TelevisionSession {
  readonly id: number;
  readonly startedAt?: string;
  /** Left out while the session lasts. */
  readonly endedAt?: string;
  /** The whole session, also the part outside the period; while it lasts, up to its latest reading. */
  readonly seconds?: number;
}

/** A day of the house in a period: how many sessions had time in it and how long it was on - split at midnight. */
export interface TelevisionDay {
  readonly date?: string;
  readonly sessions?: number;
  readonly seconds?: number;
}

/**
 * The television rule of the treadmill (HAS-538, media-service >= 0.9.0), `rule` of `GET /media/treadmill`: its switch
 * and where it is - `idle`, `waking`, `switching input`, `following`, `input failed`, and since media-service 0.11.0
 * `switching plug off`: the television is off and the plug of the treadmill goes off next (a word this version does not
 * know is printed as it came). `since` (the switch-on of the plug the rule follows) while the rule is in progress;
 * `offAt` (when the television goes off unless the belt works before) only while a television follows the treadmill.
 */
export interface TreadmillRule {
  readonly automation?: boolean;
  readonly phase?: string;
  readonly since?: string;
  readonly offAt?: string;
}

/**
 * The treadmill as `GET /media/treadmill` gives it (HAS-540, media-service >= 0.8.0). `powered`, `working`, `power` and
 * `readAt` only while the latest reading of its plug answered - never off; `rule` since 0.9.0.
 */
export interface TreadmillStatus {
  readonly powered?: boolean;
  readonly working?: boolean;
  readonly power?: number;
  readonly readAt?: string;
  readonly since?: string;
  readonly todaySeconds?: number;
  readonly rule?: TreadmillRule;
}

/**
 * A session of the treadmill (`GET /media/treadmill/sessions`, HAS-540, media-service >= 0.8.0): the belt worked from
 * `startedAt` to `endedAt` - a pause up to 3 minutes does not split one. Times are local date-times of the house.
 */
export interface TreadmillSession {
  readonly id: number;
  readonly startedAt?: string;
  /** Left out while the session lasts. */
  readonly endedAt?: string;
  /** From the start to the end, or to its last sight while it lasts - its pauses included. */
  readonly seconds?: number;
  /** What the plug counted during the session (Wh, one decimal). */
  readonly energyWh?: number;
}

/**
 * A day of the house of `GET /media/treadmill/days` (HAS-540) - every day of the period, one without a session
 * included; a session belongs to the day it started on (never split at midnight, unlike a television).
 */
export interface TreadmillDay {
  readonly date?: string;
  readonly sessions?: number;
  readonly seconds?: number;
  readonly energyWh?: number;
}

/**
 * An amplifier as `GET /media/amplifiers` gives it (HAS-579, media-service >= 0.13.0) - the Denon AV receiver, read
 * from it on every call. `state` is left out while it is not known (not reached, no answer in time) - **never off**.
 */
export interface Amplifier {
  readonly id: number;
  /** `denon` - the name of the card; a word this version does not know is printed as it came. */
  readonly vendor?: string;
  /** `on` or `off` (standby); left out while it is not known. */
  readonly state?: string;
}

/** The dates of the house a period is asked for, both included. */
export interface UsageDays {
  readonly from: string;
  readonly to: string;
}

/** The state of the televisions: media-service reads them every 30 s. */
const POLL_TELEVISIONS_EVERY_MS = 30_000;

/** The amplifiers: the service asks the receiver itself on every call - a few milliseconds. */
const POLL_AMPLIFIERS_EVERY_MS = 15_000;

/** Their days and sessions: a minute is enough for a history whose today grows by the reading. */
const POLL_USAGE_EVERY_MS = 60_000;

/** The treadmill: its rule makes a pass every 15 s on a plug read every 10 s. */
const POLL_TREADMILL_EVERY_MS = 15_000;

const DAY_MS = 24 * 60 * 60 * 1_000;

/**
 * The days a range of a history covers, as media-service asks for them: dates of the house, both included. A history
 * range ends at the midnight after its last day (not included), so `to` is the day before it.
 */
export function usageDays(range: HistoryRange): UsageDays {
  const end = Date.parse(`${range.to.slice(0, 10)}T00:00:00Z`) - DAY_MS;
  return { from: range.from.slice(0, 10), to: new Date(end).toISOString().slice(0, 10) };
}

/**
 * The audio and video equipment of `media-service` (epic HAS-508, the service >= 0.2.0 behind the gateway >= 0.14.0):
 * the unlock of the amplifier that hangs after every loss of the grid, since HAS-536 the usage of the televisions
 * (media-service >= 0.10.0), since HAS-539 the television rule of the treadmill (media-service >= 0.9.0) and since
 * HAS-541 the use of the treadmill - its sessions and days (media-service >= 0.8.0); since HAS-580 the power of the
 * televisions and of the Denon AV receiver (media-service >= 0.13.0). The Harman Kardon has no state the service could
 * ask for (HAS-515), so its unlock has no `watch`.
 */
@Injectable({ providedIn: 'root' })
export class MediaApi {
  private readonly api = inject(ApiClient);

  /**
   * `POST /media/amplifier/unlock?source=dashboard&member=`: the service sends the amplifier the file of its firmware
   * form that unhangs it, once. 202 once the amplifier took it - it should work again; the service refuses a member
   * without `amplifier_unlock` and a second unlock while one is on its way. Sent once: never repeated by the caller.
   */
  unlockAmplifier(member: string): Observable<void> {
    return this.api
      .post<unknown>('/media/amplifier/unlock', undefined, { source: 'dashboard', member })
      .pipe(map(() => undefined));
  }

  /**
   * `POST /media/televisions/{id}/power?state=on|off&source=dashboard&member=` (HAS-537, the Samsung since media-service
   * 0.12.2, HAS-578): 202 once the television carried it out - for on of the LG once the Television master took the
   * wake; the next reading of the service shows the new state. Sent once, the answer not used - the card reads again.
   */
  televisionPower(id: number, on: boolean, member: string): Observable<void> {
    return this.api
      .post<unknown>(`/media/televisions/${id}/power`, undefined, {
        state: on ? 'on' : 'off',
        source: 'dashboard',
        member,
      })
      .pipe(map(() => undefined));
  }

  /** `GET /media/amplifiers` every 15 s (HAS-579, media-service >= 0.13.0): every amplifier with its power state. */
  watchAmplifiers(): PollingResource<readonly Amplifier[] | null> {
    return pollingResource(() => this.api.get<readonly Amplifier[] | null>('/media/amplifiers'), {
      intervalMs: POLL_AMPLIFIERS_EVERY_MS,
    });
  }

  /**
   * `POST /media/amplifiers/{id}/power?state=on|off&source=dashboard&member=` (HAS-579, media-service >= 0.13.0): 202
   * once the amplifier answered the state it was sent. Sent once, the answer not used - the card reads again.
   */
  amplifierPower(id: number, on: boolean, member: string): Observable<void> {
    return this.api
      .post<unknown>(`/media/amplifiers/${id}/power`, undefined, {
        state: on ? 'on' : 'off',
        source: 'dashboard',
        member,
      })
      .pipe(map(() => undefined));
  }

  /**
   * `GET /media/televisions` every 30 s: every television with its state and its time today, in the order of the
   * configuration of the service. One call for every card: the page holds it and gives each card its television.
   */
  watchTelevisions(): PollingResource<readonly Television[] | null> {
    return pollingResource(() => this.api.get<readonly Television[] | null>('/media/televisions'), {
      intervalMs: POLL_TELEVISIONS_EVERY_MS,
    });
  }

  /**
   * `GET /media/televisions/{id}/sessions` for the days of the range `range()` gives - asked again when it changes.
   * `id` is read when the call is made (an input of the card, set after its fields). 404 `UNKNOWN_TELEVISION`, 400
   * `INVALID_PERIOD` (more than 92 days).
   */
  watchTelevisionSessions(
    id: () => number,
    range: () => HistoryRange,
  ): QueryResource<HistoryRange, readonly TelevisionSession[] | null> {
    return queryResource(range, (asked) => this.sessionsOf(id(), usageDays(asked)), {
      intervalMs: POLL_USAGE_EVERY_MS,
    });
  }

  /**
   * `GET /media/televisions/{id}/days` for the days of the range `range()` gives - every day, a session split at
   * midnight; asked again when the range changes. `id` is read when the call is made.
   */
  watchTelevisionDays(
    id: () => number,
    range: () => HistoryRange,
  ): QueryResource<HistoryRange, readonly TelevisionDay[] | null> {
    return queryResource(range, (asked) => this.daysOf(id(), usageDays(asked)), {
      intervalMs: POLL_USAGE_EVERY_MS,
    });
  }

  /** `GET /media/treadmill` every 15 s: its plug and the television rule with its switch (HAS-539). */
  watchTreadmill(): PollingResource<TreadmillStatus | null> {
    return pollingResource(() => this.api.get<TreadmillStatus | null>('/media/treadmill'), {
      intervalMs: POLL_TREADMILL_EVERY_MS,
    });
  }

  /**
   * `PUT /media/treadmill/automation` `{"enabled": bool}`: the switch of the television rule (media-service >= 0.9.0);
   * switched off, a rule in progress ends and the television is left as it is. 400 `INVALID_AUTOMATION` without
   * `enabled`. The answer - the rule after the switch - is not used: the card reads again.
   */
  saveTreadmillAutomation(enabled: boolean): Observable<void> {
    return this.api
      .put<unknown>('/media/treadmill/automation', { enabled })
      .pipe(map(() => undefined));
  }

  /**
   * `GET /media/treadmill/sessions` for the days of the range `range()` gives (HAS-541, media-service >= 0.8.0) - a
   * session by the day it started on; asked again when the range changes. 400 `INVALID_PERIOD` (more than 92 days).
   */
  watchTreadmillSessions(
    range: () => HistoryRange,
  ): QueryResource<HistoryRange, readonly TreadmillSession[] | null> {
    return queryResource(
      range,
      (asked) =>
        this.api.get<readonly TreadmillSession[] | null>('/media/treadmill/sessions', {
          ...usageDays(asked),
        }),
      { intervalMs: POLL_USAGE_EVERY_MS },
    );
  }

  /** `GET /media/treadmill/days` for the days of the range `range()` gives - every day, its time and its energy. */
  watchTreadmillDays(
    range: () => HistoryRange,
  ): QueryResource<HistoryRange, readonly TreadmillDay[] | null> {
    return queryResource(
      range,
      (asked) =>
        this.api.get<readonly TreadmillDay[] | null>('/media/treadmill/days', {
          ...usageDays(asked),
        }),
      { intervalMs: POLL_USAGE_EVERY_MS },
    );
  }

  private sessionsOf(id: number, days: UsageDays): Observable<readonly TelevisionSession[] | null> {
    return this.api.get<readonly TelevisionSession[] | null>(`/media/televisions/${id}/sessions`, {
      ...days,
    });
  }

  private daysOf(id: number, days: UsageDays): Observable<readonly TelevisionDay[] | null> {
    return this.api.get<readonly TelevisionDay[] | null>(`/media/televisions/${id}/days`, {
      ...days,
    });
  }
}
