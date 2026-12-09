import { Injectable, inject } from '@angular/core';
import { Observable, map, switchMap } from 'rxjs';

import { ApiClient } from '../../core/api/api-client';
import { PollingResource, pollingResource } from '../../core/api/polling-resource';
import { QueryResource, queryResource } from '../../core/api/query-resource';
import { HistoryRange, UsageDays, usageDays } from '../../core/time/history-range';

/**
 * A device of the boiler room as `boiler-service` reports it. Before its first status the
 * service sends `working: false` and no message at all.
 */
export interface BoilerDeviceStatus {
  /** The relay of the device is on. (The JSON name; the Java field is `isWorking`.) */
  readonly working?: boolean;
  /**
   * The furnace alone (boiler-service >= 1.8.0, HAS-571): the burner is on - the relay only enables
   * the furnace, which decides itself whether to fire. Left out while not known (before the first
   * read, after a switch-on until the next read) and never sent for a pump; `false` with the relay
   * off. Written from a read alone, so a failed read keeps it with the time of the last good one.
   */
  readonly burning?: boolean;
  readonly lastMessageReply?: {
    /** What the service last noted about the device - its own words, in English. */
    readonly message?: string;
    /** House wall-clock time of that note. */
    readonly timestamp?: string;
  };
}

/**
 * The power guard of the boiler room (boiler-service >= 1.5.0, HAS-558): a Shelly in front of the
 * Shelly Pro 4 that drives the furnace and both pumps; cutting its power for a few seconds brings a
 * hung Pro 4 back. Left out of the answer until the service read the guard once. The service reads
 * it once a minute and keeps the last read when a read fails, so a `timestamp` that stops moving
 * is a guard that does not answer.
 */
export interface BoilerPowerGuard {
  /** Its relay is on - it feeds the Pro 4. */
  readonly output?: boolean;
  readonly lastMessage?: {
    /** What the service last noted about the guard - its own words, in English. */
    readonly message?: string;
    /** House wall-clock time of the last read the guard answered. */
    readonly timestamp?: string;
  };
}

/**
 * `GET /home/boiler/status`: the furnace and the two pumps it feeds, and the guard of their power.
 * The service looks at the devices once a minute.
 */
export interface BoilerStatus {
  readonly furnace?: BoilerDeviceStatus;
  readonly pumps?: {
    readonly hot_water?: BoilerDeviceStatus;
    readonly heating?: BoilerDeviceStatus;
  };
  readonly powerGuard?: BoilerPowerGuard;
}

/**
 * One day of `GET /home/boiler/furnace/days` (boiler-service >= 1.10.0, HAS-574): whole minutes, rounded. A period
 * across midnight is split between its days and today counts up to the read. A day the stored history does not reach -
 * before its first row, after today - is left out of the answer: **not known, never zero**. The part of a day no state
 * covers is in none of the minutes.
 */
export interface FurnaceDay {
  /** The date of the house, `2026-12-09`. */
  readonly date?: string;
  /** The output of the furnace on - idle and burning together. */
  readonly enabledMinutes?: number;
  /** The burner on (a part of `enabledMinutes`). */
  readonly burningMinutes?: number;
  /** The Shelly Pro 4 did not answer its read: neither on nor off is known. */
  readonly unknownMinutes?: number;
  /** The periods of burning that started that day, each a start of the burner. */
  readonly burnerStarts?: number;
}

/** A state of the furnace as boiler-service stores it; a word this version does not know is told as unknown. */
export type FurnaceState = 'off' | 'idle' | 'burning' | 'unknown';

/**
 * One period of `GET /home/boiler/furnace/history` (boiler-service >= 1.10.0, HAS-574): local times of the house, cut
 * to the days asked for; the period still open ends at the time of the read. While the house heats the burner cycles
 * - about 2 min burning, 3 min idle - so a day has hundreds of them.
 */
export interface FurnacePeriod {
  readonly start?: string;
  readonly end?: string;
  /** `off`, `idle`, `burning` or `unknown`. */
  readonly state?: string;
}

/** One day of the furnace: its totals (`undefined` - not in the answer) and its periods. */
export interface FurnaceDayHistory {
  readonly day: FurnaceDay | undefined;
  readonly periods: readonly FurnacePeriod[] | null;
}

/** The furnace history grows by a row on a change of the state, read once a minute: so is the dashboard. */
const POLL_FURNACE_HISTORY_EVERY_MS = 60_000;

@Injectable({ providedIn: 'root' })
export class BoilerApi {
  private readonly api = inject(ApiClient);

  /** Call in an injection context: the polling lives as long as the caller. */
  watchStatus(): PollingResource<BoilerStatus> {
    return pollingResource(() => this.api.get<BoilerStatus>('/boiler/status'), {
      intervalMs: 30_000,
    });
  }

  /**
   * `GET /boiler/furnace/days` for the days of the range `range()` gives (both included, at most 92); asked again when
   * the range changes. 400 `INVALID_PERIOD` outside the bounds; a boiler-service older than 1.10.0 answers the 404 of a
   * path it does not have.
   */
  watchFurnaceDays(
    range: () => HistoryRange,
  ): QueryResource<HistoryRange, readonly FurnaceDay[] | null> {
    return queryResource(range, (asked) => this.daysOf(usageDays(asked)), {
      intervalMs: POLL_FURNACE_HISTORY_EVERY_MS,
    });
  }

  /**
   * One day of the furnace - `day()` gives its date: its totals from `GET /boiler/furnace/days`, then its periods from
   * `GET /boiler/furnace/history`, one call after the other; asked again when the day changes. The totals come from
   * the service, not summed here, so the day reads the same as its bar.
   */
  watchFurnaceDay(day: () => string): QueryResource<string, FurnaceDayHistory> {
    return queryResource(day, (asked) => this.dayOf(asked), {
      intervalMs: POLL_FURNACE_HISTORY_EVERY_MS,
    });
  }

  private dayOf(date: string): Observable<FurnaceDayHistory> {
    return this.daysOf({ from: date, to: date }).pipe(
      switchMap((days) =>
        this.periodsOf(
          date,
          days?.find((entry) => entry?.date === date),
        ),
      ),
    );
  }

  private periodsOf(date: string, day: FurnaceDay | undefined): Observable<FurnaceDayHistory> {
    return this.api
      .get<readonly FurnacePeriod[] | null>('/boiler/furnace/history', { from: date, to: date })
      .pipe(map((periods) => ({ day, periods })));
  }

  private daysOf(days: UsageDays): Observable<readonly FurnaceDay[] | null> {
    return this.api.get<readonly FurnaceDay[] | null>('/boiler/furnace/days', { ...days });
  }
}
