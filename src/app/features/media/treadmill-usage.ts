import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { TranslocoDirective } from '@jsverse/transloco';

import { PollingResource } from '../../core/api/polling-resource';
import { APP_CONFIG } from '../../core/config/app-config';
import { numberFormat } from '../../core/i18n/intl-formats';
import { LanguageStore } from '../../core/i18n/language-store';
import { dayAwareFormat, houseDay } from '../../core/time/house-date-time';
import { Ticker } from '../../core/time/ticker';
import { MediaApi, TreadmillStatus } from '../../data-access/media/media-api';
import { MessageKey } from '../../i18n/messages';
import { ApiErrorStrip } from '../../shared/api-error/api-error-strip';
import { DataFreshness } from '../../shared/data-freshness/data-freshness';
import { DisplayTextPipe } from '../../shared/display-text/display-text.pipe';
import { HistoryFrame } from '../../shared/history-chart/history-frame';
import { historyPeriod, shownHistory } from '../../shared/history-chart/history-period';
import { HouseAgePipe } from '../../shared/house-age/house-age.pipe';
import { HouseDateTimePipe } from '../../shared/house-date-time/house-date-time.pipe';
import { TELEVISION_PRESETS } from './television-card';
import { describeTelevisionError, describeTreadmillError } from './television-labels';
import { durationText } from './television-views';
import {
  TreadmillSessionRow,
  TreadmillUseState,
  energyText,
  toTreadmillSessionRows,
  toTreadmillUseView,
} from './treadmill-usage-views';

/** How many sessions are shown at first, and added by every "Show more". */
const PAGE = 5;

const START: Intl.DateTimeFormatOptions = {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
};

const TIME: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };

const STATE_KEYS: Readonly<Record<TreadmillUseState, MessageKey>> = {
  working: 'treadmill.usage.state.working',
  standing: 'treadmill.usage.state.standing',
  plugOff: 'treadmill.usage.state.plugOff',
  unknown: 'treadmill.usage.state.unknown',
};

const STATE_ICONS: Readonly<Record<TreadmillUseState, string>> = {
  working: 'directions_run',
  standing: 'accessibility_new',
  plugOff: 'power_off',
  unknown: 'help',
};

/**
 * The use of the treadmill (HAS-541, media-service >= 0.8.0, HAS-540) - a card of its own in the row of the bedroom, in
 * the look of the card of a television: whether the belt works now (and since when), the time today, the draw of its
 * plug and its last reading - from `GET /media/treadmill`, the read `TelevisionCards` holds for the rule card too, so
 * this card tells its freshness and its failure as well (a card has to be true read by itself) - and its sessions of 7
 * or 30 days, the newest five first, each with its length and energy (`GET /media/treadmill/sessions`, the card's own
 * resource, told by its history frame).
 *
 * Missing is never off: a reading that did not answer is "not known", never "plug off".
 */
@Component({
  selector: 'app-treadmill-usage',
  imports: [
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    MatProgressBarModule,
    TranslocoDirective,
    ApiErrorStrip,
    DataFreshness,
    DisplayTextPipe,
    HistoryFrame,
    HouseAgePipe,
    HouseDateTimePipe,
  ],
  template: `
    <ng-container *transloco="let t">
      @let view = use();
      <mat-card appearance="outlined" class="television card--domain" data-testid="treadmill-usage">
        <mat-card-header>
          <div mat-card-avatar class="domain-badge"><mat-icon>directions_run</mat-icon></div>
          <mat-card-title>{{ t('treadmill.usage.title') }}</mat-card-title>
          <mat-card-subtitle>
            @if (!treadmill().loading()) {
              <app-data-freshness
                [lastUpdated]="treadmill().lastUpdated()"
                [stale]="treadmill().stale()"
              />
            }
          </mat-card-subtitle>
        </mat-card-header>

        <mat-card-content class="television__content">
          @if (treadmill().loading()) {
            <mat-progress-bar mode="indeterminate" [attr.aria-label]="t('treadmill.loading')" />
          } @else {
            <!-- the state in words and by its icon, never by the colour alone; not known is never off -->
            <div class="state" data-testid="treadmill-state" [attr.data-state]="view.state">
              <mat-icon class="state__icon" aria-hidden="true">{{ stateIcon() }}</mat-icon>
              <span class="state__word">{{ t(stateKey()) }}</span>
              @if (view.since; as since) {
                <span class="state__since" data-testid="treadmill-session-since">{{
                  t('treadmill.usage.since', { time: since | houseDateTime: formatOf(since) })
                }}</span>
              }
            </div>

            <dl class="facts">
              <div>
                <dt>{{ t('treadmill.usage.today') }}</dt>
                <dd data-testid="treadmill-today">
                  @if (view.todaySeconds !== undefined) {
                    {{ durationText(view.todaySeconds) | displayText }}
                  } @else {
                    {{ t('television.unknown') }}
                  }
                </dd>
              </div>
              <div>
                <dt>{{ t('treadmill.usage.power') }}</dt>
                <dd data-testid="treadmill-power">
                  @if (view.power !== undefined) {
                    {{ t('treadmill.usage.watts', { value: watts(view.power) }) }}
                  } @else {
                    {{ t('television.unknown') }}
                  }
                </dd>
              </div>
              <div>
                <dt>{{ t('treadmill.usage.readAt') }}</dt>
                <dd data-testid="treadmill-read">
                  @if (view.readAt; as read) {
                    {{ read | houseAge }}
                  } @else {
                    {{ t('treadmill.usage.notRead') }}
                  }
                </dd>
              </div>
            </dl>
          }
          <app-api-error-strip [error]="treadmill().error()" [describeWith]="describeStatus" />
          <!-- the place of the power of a television (HAS-580, owner on the preview): the sessions start level with
               those of the LG beside it -->
          <div class="power-space" aria-hidden="true"></div>

          <h3 class="sessions__title">{{ t('treadmill.usage.sessions.title') }}</h3>
          <app-history-frame
            class="television__history"
            [(preset)]="period.preset"
            [presets]="presets"
            [waiting]="shown.waiting()"
            [empty]="shown.answer() === undefined"
            [error]="sessionsResource.error()"
            [describeWith]="describe"
            [lastUpdated]="sessionsResource.lastUpdated()"
            [stale]="sessionsResource.stale()"
          >
            <ng-template>
              <div class="history-box">
                @let rows = sessions();
                @if (rows === undefined) {
                  <p class="note" data-testid="treadmill-sessions-unknown">
                    {{ t('treadmill.usage.sessions.notKnown') }}
                  </p>
                } @else if (rows.length === 0) {
                  <p class="note" data-testid="treadmill-sessions-none">
                    {{ t('treadmill.usage.sessions.none') }}
                  </p>
                } @else {
                  <ol class="history" [attr.aria-label]="t('treadmill.usage.sessions.caption')">
                    @for (row of visible(); track row.startedAt) {
                      <li class="history__item" data-testid="treadmill-session">
                        <span class="history__time">
                          {{ row.startedAt | houseDateTime: start }} –
                          @if (row.endedAt; as ended) {
                            {{ ended | houseDateTime: endFormat(row) }}
                          } @else {
                            <span class="history__ongoing">{{
                              t('treadmill.usage.sessions.ongoing')
                            }}</span>
                          }
                        </span>
                        <span class="history__energy">
                          @if (row.energyWh !== undefined) {
                            {{ energyText(row.energyWh) | displayText }}
                          } @else {
                            {{ t('treadmill.usage.energyUnknown') }}
                          }
                        </span>
                        <span class="history__state">
                          @if (row.seconds !== undefined) {
                            {{ durationText(row.seconds) | displayText }}
                          } @else {
                            {{ t('television.unknown') }}
                          }
                        </span>
                      </li>
                    }
                  </ol>
                  <!-- the newest five, five more with every press; the row is always there, so the card keeps its height -->
                  <div class="history__more">
                    @if (rows.length > visible().length) {
                      <span class="note">{{
                        t('television.sessions.shown', {
                          shown: visible().length,
                          total: rows.length,
                        })
                      }}</span>
                      <button
                        mat-button
                        type="button"
                        data-testid="treadmill-sessions-more"
                        (click)="showMore()"
                      >
                        {{ t('television.sessions.more') }}
                      </button>
                    }
                  </div>
                }
              </div>
            </ng-template>
          </app-history-frame>
        </mat-card-content>
      </mat-card>
    </ng-container>
  `,
  styleUrls: ['./television-card.scss', './treadmill-usage.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  preserveWhitespaces: true,
})
export class TreadmillUsage {
  /** The read of the treadmill, held by the page. */
  readonly treadmill = input.required<PollingResource<TreadmillStatus | null>>();

  private readonly zone = inject(APP_CONFIG).houseTimeZone;
  private readonly ticker = inject(Ticker);
  private readonly locale = inject(LanguageStore).locale;

  protected readonly describe = describeTelevisionError;
  protected readonly describeStatus = describeTreadmillError;
  protected readonly durationText = durationText;
  protected readonly presets = TELEVISION_PRESETS;
  protected readonly start = START;

  protected readonly period = historyPeriod('week');
  protected readonly sessionsResource = inject(MediaApi).watchTreadmillSessions(() =>
    this.period.range(),
  );
  protected readonly shown = shownHistory(this.sessionsResource, this.period);

  protected readonly use = computed(() => toTreadmillUseView(this.treadmill().value()));
  protected readonly stateKey = computed(() => STATE_KEYS[this.use().state]);
  protected readonly stateIcon = computed(() => STATE_ICONS[this.use().state]);

  private readonly today = computed(() => houseDay(this.ticker.now(), this.zone));

  /** `undefined` for an answer without its list: not known - not "none". */
  protected readonly sessions = computed(() =>
    toTreadmillSessionRows(this.shown.answer(), this.zone),
  );

  /** The newest five, five more with every "Show more"; back to five with another period. */
  private readonly count = linkedSignal({ source: this.period.preset, computation: () => PAGE });
  protected readonly visible = computed(() => (this.sessions() ?? []).slice(0, this.count()));

  protected showMore(): void {
    this.count.update((shown) => shown + PAGE);
  }

  /** The time alone today, with the date on another day. */
  protected formatOf(text: string): Intl.DateTimeFormatOptions {
    return dayAwareFormat(text, this.today());
  }

  /** The end of a session: the time alone on the day it started, with the date on a later one. */
  protected endFormat(row: TreadmillSessionRow): Intl.DateTimeFormatOptions {
    return row.endedAt?.slice(0, 10) === row.startedAt.slice(0, 10) ? TIME : START;
  }

  protected energyText(wh: number) {
    return energyText(wh, this.locale());
  }

  protected watts(power: number): string {
    return numberFormat(this.locale(), { maximumFractionDigits: power < 10 ? 1 : 0 }).format(power);
  }
}
