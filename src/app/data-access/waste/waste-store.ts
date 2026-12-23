import { Injectable, inject } from '@angular/core';

import { APP_CONFIG } from '../../core/config/app-config';
import { houseDay } from '../../core/time/house-date-time';
import { WasteApi } from './waste-api';

/**
 * The waste collections, polled once for the whole application (HAS-627, the pattern of `ApplianceStore`): the strip of
 * the shell is on every page, and the tile of the overview and the Waste page read the same resource. It lives as long
 * as the application and is created by the first reader - the notices, once a member has a profile.
 *
 * The range is the year before, this one and the next: the first days of January have a last collection to show, and
 * the last ones of December a next one.
 */
@Injectable({ providedIn: 'root' })
export class WasteStore {
  private readonly api = inject(WasteApi);
  private readonly zone = inject(APP_CONFIG).houseTimeZone;

  readonly collections = this.api.watchCollections(() => {
    const year = Number(houseDay(Date.now(), this.zone).slice(0, 4));
    return { from: `${year - 1}-01-01`, to: `${year + 2}-01-01` };
  });
  readonly recipients = this.api.watchRecipients();
}
