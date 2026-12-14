import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

import { APP_CONFIG } from '../../core/config/app-config';
import { sameRange } from '../../core/time/history-range';
import { houseDay } from '../../core/time/house-date-time';
import { Ticker } from '../../core/time/ticker';
import { SaunaApi } from '../../data-access/sauna/sauna-api';
import { MessageKey } from '../../i18n/messages';
import { CameraPlace, SAUNA_CAMERAS } from '../../shared/camera/camera-places';
import { CameraRow } from '../../shared/camera/camera-row';
import { ChartedSession, SaunaChartCard } from './sauna-chart-card';
import { SaunaLightsCard } from './sauna-lights-card';
import { SaunaPreheatCard } from './sauna-preheat-card';
import { toPreheatView } from './sauna-preheat-views';
import { SaunaSessionsCard } from './sauna-sessions-card';
import { SaunaStateCard } from './sauna-state-card';
import { SaunaStatisticsCard } from './sauna-statistics-card';
import { sessionsRange, toSaunaSessionRows, toSaunaStateView } from './sauna-views';

/**
 * The wood-fired sauna - the page of `sauna-service` (HAS-599, epic HAS-588), **the administrator's** (owner,
 * 2026-12-08: the route has no `data.access`, the entry is offered to no other profile - UI-only, as everything behind
 * the gateway). The cabin now with the end of a session by hand, the colour of its LEDs, the chart of the session, the
 * sessions and their figures, the preheat plug of the vestibule with its automation, and the camera of the sauna
 * (HAS-600, the shared camera row) - off with that plug, which feeds it.
 *
 * The page holds the read of the sauna and of the sessions: the state card, the preheat card and the chart share the
 * first (the open session, the plug), the sessions card and the chart the second (the last session). Against a sauna-service that is not there
 * each card shows the 404 and the rest of the dashboard works.
 */
@Component({
  selector: 'app-sauna-page',
  imports: [
    TranslocoDirective,
    CameraRow,
    SaunaChartCard,
    SaunaLightsCard,
    SaunaPreheatCard,
    SaunaSessionsCard,
    SaunaStateCard,
    SaunaStatisticsCard,
  ],
  template: `
    <ng-container *transloco="let t">
      <header class="page-header">
        <h1>{{ t('nav.sauna') }}</h1>
      </header>
      <div class="page" data-testid="sauna-page">
        <div class="row row--top">
          <app-sauna-state-card
            [resource]="state"
            [refreshSessions]="refreshSessions"
            [idleSince]="lastEnd()"
          />
          <app-sauna-lights-card />
          <app-sauna-preheat-card [resource]="state" />
        </div>
        <div class="row row--middle">
          <app-sauna-chart-card [open]="open()" [sessions]="rows()" />
          <!-- HAS-600: the camera of the sauna, off with the preheat plug that feeds it -->
          <app-camera-row
            class="camera"
            data-testid="sauna-camera"
            [places]="cameras"
            [off]="cameraOff()"
          />
        </div>
        <div class="row row--bottom">
          <app-sauna-sessions-card [resource]="sessions" [rows]="rows()" />
          <app-sauna-statistics-card />
        </div>
      </div>
    </ng-container>
  `,
  styles: `
    :host {
      display: block;
    }

    // two rows of two columns on a desk: the cabin and its lights beside the chart, the sessions beside their figures
    .page {
      display: grid;
      gap: 20px;
      max-width: 1800px;
      // centred on a screen wider than the page, as the other pages
      margin-inline: auto;
    }

    .row {
      display: grid;
      gap: 20px;
      align-items: stretch;
    }

    // the cabin, its light and the preheat in one row, the chart under them across the page
    .row--top {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .row--middle,
    .row--bottom {
      grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    }

    .camera {
      --app-domain: var(--app-domain-heating);
    }

    // one column below a wide screen
    @media (max-width: 1099.98px) {
      .row--top,
      .row--middle,
      .row--bottom {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SaunaPage {
  private readonly api = inject(SaunaApi);
  private readonly zone = inject(APP_CONFIG).houseTimeZone;
  private readonly ticker = inject(Ticker);

  protected readonly state = this.api.watchState();

  protected readonly cameras = SAUNA_CAMERAS;

  /**
   * The camera is fed by the preheat plug of the vestibule (until HAS-613): while the plug reads off, the relay answers
   * 503 on every path - a normal state, told calmly and not read. A plug not known (no answer, not reachable, an older
   * service) leaves the camera to be read as usual: missing is never off.
   */
  protected readonly cameraOff = computed(
    (): Partial<Record<CameraPlace, MessageKey>> =>
      toPreheatView(this.state.value()).power === 'off' ? { sauna: 'camera.offWithPreheat' } : {},
    {
      equal: (a, b) => a.sauna === b.sauna,
    },
  );

  /** The last 365 days, moved on at midnight - the same object for the whole day. */
  private readonly range = computed(() => sessionsRange(houseDay(this.ticker.now(), this.zone)), {
    equal: sameRange,
  });
  protected readonly sessions = this.api.watchSessions(() => this.range());

  /** The sessions as rows, the newest first; `undefined` while not known or answered for another range. */
  protected readonly rows = computed(() => {
    const answered = this.sessions.value();
    return answered !== undefined && sameRange(answered.query, this.range())
      ? toSaunaSessionRows(answered.answer)
      : undefined;
  });

  /** The open session, as the chart shows it. */
  protected readonly open = computed((): ChartedSession | undefined => {
    const view = toSaunaStateView(this.state.value());
    return view.open && view.startedAt !== undefined
      ? {
          startedAt: view.startedAt,
          readyAt: view.phase === 'ready' ? view.since : undefined,
          ongoing: true,
        }
      : undefined;
  });

  /** When the last session ended - none while it lasts or while the sessions are not known. */
  protected readonly lastEnd = computed(() => this.rows()?.at(0)?.endedAt);

  protected readonly refreshSessions = (): Promise<void> => this.sessions.refresh();
}
