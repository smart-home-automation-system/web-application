import { Injectable, inject } from '@angular/core';

import { ApiClient } from '../../core/api/api-client';
import { PollingResource, pollingResource } from '../../core/api/polling-resource';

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

@Injectable({ providedIn: 'root' })
export class BoilerApi {
  private readonly api = inject(ApiClient);

  /** Call in an injection context: the polling lives as long as the caller. */
  watchStatus(): PollingResource<BoilerStatus> {
    return pollingResource(() => this.api.get<BoilerStatus>('/boiler/status'), {
      intervalMs: 30_000,
    });
  }
}
