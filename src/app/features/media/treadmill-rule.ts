import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import {
  MAT_SLIDE_TOGGLE_DEFAULT_OPTIONS,
  MatSlideToggleModule,
} from '@angular/material/slide-toggle';
import { TranslocoDirective } from '@jsverse/transloco';

import { ApiError, toApiError } from '../../core/api/api-error';
import { PollingResource } from '../../core/api/polling-resource';
import { APP_CONFIG } from '../../core/config/app-config';
import { dayAwareFormat, houseDay } from '../../core/time/house-date-time';
import { Ticker } from '../../core/time/ticker';
import { MediaApi, TreadmillStatus } from '../../data-access/media/media-api';
import { MessageKey } from '../../i18n/messages';
import { ApiErrorStrip } from '../../shared/api-error/api-error-strip';
import { DataFreshness } from '../../shared/data-freshness/data-freshness';
import { HouseDateTimePipe } from '../../shared/house-date-time/house-date-time.pipe';
import { describeTreadmillError } from './television-labels';
import { ruleLead, toTreadmillRuleView } from './treadmill-rule-views';

/** A switch that did not end as asked, with what it was. */
interface Failure {
  readonly summary: MessageKey;
  readonly error: ApiError;
}

/**
 * The television rule of the treadmill (HAS-539, media-service >= 0.9.0, HAS-538) - **a card of its own** in the row of
 * the bedroom, beside the cards of the LG (owner, the preview of HAS-539: not a part of the card of the television): why
 * the television is on - woken by the treadmill, switched to its input, and when it goes off unless the belt works
 * before - and the switch of the rule (`rule.automation` of `GET /media/treadmill`, written by `PUT
 * /media/treadmill/automation`). Given the read of the treadmill by `TelevisionCards` - only the administrator's - and
 * telling its freshness and its failure.
 *
 * **No optimistic state**: the switch is sent once, then the treadmill read again whatever it came to; the switch does
 * not flip itself (`disableToggleValue`) and is not offered while the answer does not say (a service before 0.9.0).
 * No question first: switched off, the rule leaves the television as it is - nothing in the house changes.
 */
@Component({
  selector: 'app-treadmill-rule',
  imports: [
    MatCardModule,
    MatIconModule,
    MatProgressBarModule,
    MatSlideToggleModule,
    TranslocoDirective,
    ApiErrorStrip,
    DataFreshness,
    HouseDateTimePipe,
  ],
  providers: [
    // the switch shows what the service stored, never a flip of its own
    { provide: MAT_SLIDE_TOGGLE_DEFAULT_OPTIONS, useValue: { disableToggleValue: true } },
  ],
  template: `
    <ng-container *transloco="let t">
      @let view = rule();
      <mat-card
        appearance="outlined"
        class="treadmill card--domain"
        data-testid="treadmill-rule"
        [attr.data-phase]="view.kind"
      >
        <mat-card-header>
          <div mat-card-avatar class="domain-badge"><mat-icon>directions_run</mat-icon></div>
          <mat-card-title>{{ t('treadmill.title') }}</mat-card-title>
          <mat-card-subtitle>
            @if (!treadmill().loading()) {
              <app-data-freshness
                [lastUpdated]="treadmill().lastUpdated()"
                [stale]="treadmill().stale()"
              />
            }
          </mat-card-subtitle>
        </mat-card-header>

        <mat-card-content class="treadmill__content">
          @if (treadmill().loading()) {
            <mat-progress-bar mode="indeterminate" [attr.aria-label]="t('treadmill.loading')" />
          } @else {
            <p class="treadmill__lead" data-testid="treadmill-lead">
              @if (lead(); as key) {
                {{ t(key) }}
              } @else {
                {{ t('treadmill.rule.other') }} {{ view.phase }}
              }
            </p>
            @if (view.since; as since) {
              <p class="treadmill__detail" data-testid="treadmill-since">
                {{ t('treadmill.since', { time: since | houseDateTime: formatOf(since) }) }}
              </p>
            }
            @if (view.offAt; as offAt) {
              <p class="treadmill__detail" data-testid="treadmill-off-at">
                {{ t('treadmill.offAt', { time: offAt | houseDateTime: formatOf(offAt) }) }}
              </p>
            }
            @if (view.automation !== undefined) {
              <div class="treadmill__switch">
                <mat-slide-toggle
                  data-testid="treadmill-switch"
                  [checked]="view.automation"
                  [disabled]="busy()"
                  (toggleChange)="toggle()"
                >
                  {{ t('treadmill.switch') }}
                </mat-slide-toggle>
                <p class="treadmill__detail">{{ t('treadmill.explain') }}</p>
              </div>
            }
          }
          @if (failure(); as failed) {
            <app-api-error-strip
              [error]="failed.error"
              [summary]="t(failed.summary)"
              [describeWith]="describe"
            />
          }
          <app-api-error-strip [error]="treadmill().error()" [describeWith]="describe" />
        </mat-card-content>
      </mat-card>
    </ng-container>
  `,
  styleUrl: './treadmill-rule.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  preserveWhitespaces: true,
})
export class TreadmillRule {
  /** The read of the treadmill, held by the page. */
  readonly treadmill = input.required<PollingResource<TreadmillStatus | null>>();

  private readonly api = inject(MediaApi);
  private readonly zone = inject(APP_CONFIG).houseTimeZone;
  private readonly ticker = inject(Ticker);

  protected readonly describe = describeTreadmillError;
  protected readonly rule = computed(() => toTreadmillRuleView(this.treadmill().value()));
  protected readonly lead = computed(() => ruleLead(this.rule()));

  protected readonly busy = signal(false);
  protected readonly failure = signal<Failure | undefined>(undefined);

  private readonly today = computed(() => houseDay(this.ticker.now(), this.zone));

  /** The time alone today, with the date on another day. */
  protected formatOf(text: string): Intl.DateTimeFormatOptions {
    return dayAwareFormat(text, this.today());
  }

  /** One write, then the treadmill read again whatever it came to - a write without an answer may have been carried out. */
  protected toggle(): void {
    const on = this.rule().automation;
    if (on === undefined || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.failure.set(undefined);
    const after = (failed?: Failure) =>
      void this.treadmill()
        .refresh()
        .catch(() => undefined)
        .then(() => {
          this.busy.set(false);
          this.failure.set(failed);
        });
    this.api.saveTreadmillAutomation(!on).subscribe({
      error: (error: unknown) => {
        const failed = toApiError(error);
        after({
          summary: failed.kind === 'network' ? 'treadmill.noAnswer' : 'treadmill.saveFailed',
          error: failed,
        });
      },
      complete: () => after(),
    });
  }
}
