import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { TranslocoDirective } from '@jsverse/transloco';

import { BoilerApi } from '../../data-access/boiler/boiler-api';
import { ApiErrorStrip } from '../../shared/api-error/api-error-strip';
import { DataFreshness } from '../../shared/data-freshness/data-freshness';
import { APP_CONFIG } from '../../core/config/app-config';
import { houseDay, houseInstant, parseHouseDateTime } from '../../core/time/house-date-time';
import { Ticker } from '../../core/time/ticker';
import { MessageKey } from '../../i18n/messages';
import { BoilerDevice, furnacePhase, toDeviceView, toGuardView } from './boiler-device';
import { FurnaceDayCard } from './furnace-day-card';
import { FurnaceDaysCard } from './furnace-days-card';

/**
 * A last read of the power guard older than this is older than a pass once a minute would leave it
 * (a pass may take about two minutes): the guard does not answer. The same 5 min after which the
 * service alerts that the Shelly of the furnace cannot be restarted automatically.
 */
export const GUARD_SILENT_AFTER_MS = 5 * 60_000;

/**
 * The boiler room as a schematic: the furnace and the two pumps it feeds. Every device shows
 * whether it runs and the last thing `boiler-service` noted about it; a pipe is drawn in the
 * colour of the domain while its pump runs. Read-only - the backend has nothing to set here.
 *
 * Only what the service reports is drawn. The hot-water tank and the heating circuits behind
 * the pumps once had boxes of their own, saying "heat flowing" or "no flow" by the pump next to
 * them - a second box for the same fact, and the owner had them removed (2026-10-08).
 *
 * The furnace feeds both pumps, so its pipe to a pump is "flowing" by the pump alone: a pump
 * that runs while the furnace is off still moves the water.
 *
 * The schematic is drawn once the service has answered, whatever it answered: a device the
 * answer says nothing about - also when there is no body at all - shows "no status yet".
 * Nothing here reads silence as "off".
 */
@Component({
  selector: 'app-boiler-room',
  imports: [
    MatCardModule,
    MatIconModule,
    MatProgressBarModule,
    TranslocoDirective,
    ApiErrorStrip,
    DataFreshness,
    BoilerDevice,
    FurnaceDayCard,
    FurnaceDaysCard,
  ],
  templateUrl: './boiler-room.html',
  styleUrl: './boiler-room.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoilerRoom {
  protected readonly status = inject(BoilerApi).watchStatus();

  protected readonly furnace = computed(() => toDeviceView(this.status.value()?.furnace));
  protected readonly hotWaterPump = computed(() =>
    toDeviceView(this.status.value()?.pumps?.hot_water),
  );
  protected readonly heatingPump = computed(() =>
    toDeviceView(this.status.value()?.pumps?.heating),
  );

  private readonly zone = inject(APP_CONFIG).houseTimeZone;
  private readonly ticker = inject(Ticker);

  /** Whether the enabled furnace burns or waits; `undefined` while that cannot be told. */
  protected readonly phase = computed(() =>
    furnacePhase(this.furnace(), this.ticker.now(), this.zone),
  );

  /** The day picked for the strip of its course; `undefined` - today, which moves on at midnight (HAS-575). */
  private readonly picked = signal<string | undefined>(undefined);
  protected readonly furnaceDay = computed(
    () => this.picked() ?? houseDay(this.ticker.now(), this.zone),
  );

  protected pickFurnaceDay(date: string): void {
    // today is followed past midnight, a day of the past stays
    this.picked.set(date === houseDay(this.ticker.now(), this.zone) ? undefined : date);
  }

  /** The power guard as last read; its relay state stays the last one read while it is silent. */
  protected readonly guard = computed(() => toGuardView(this.status.value()?.powerGuard));

  /**
   * Whether the guard answers: `undefined` while the service has never read it (or the answer has
   * no time of the read) - not knowing is not "silent". Nor while the answer of the service is
   * itself stale or failing: a last read that ages because nothing reaches the page says nothing
   * about the guard - the freshness and the error strip of the card say what is wrong.
   */
  protected readonly guardAnswers = computed((): boolean | undefined => {
    const read = parseHouseDateTime(this.guard().at);
    if (read === undefined || this.status.stale()) {
      return undefined;
    }
    return this.ticker.now() - houseInstant(read, this.zone) <= GUARD_SILENT_AFTER_MS;
  });

  /**
   * What the state of the guard means for a restart of the Pro 4 by its power. No remark while
   * that cannot be told: a relay the answer does not give (beside a read it dates), or a stale
   * answer of the service.
   */
  protected readonly guardRemark = computed((): MessageKey | undefined => {
    const guard = this.guard();
    const answers = this.guardAnswers();
    if (guard.working === undefined && guard.at === undefined) {
      return 'boilerRoom.guardNeverRead';
    }
    const working = guard.working;
    if (working === undefined || answers === undefined) {
      return undefined;
    }
    if (!answers) {
      return 'boilerRoom.guardSilent';
    }
    return working ? 'boilerRoom.guardReady' : 'boilerRoom.guardCut';
  });

  /** Silent, or its relay off (the Pro 4 has no power): the box asks for a look. */
  protected readonly guardAlert = computed(
    () => this.guardAnswers() === false || this.guard().working === false,
  );
}
