import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import {
  MAT_SLIDE_TOGGLE_DEFAULT_OPTIONS,
  MatSlideToggleModule,
} from '@angular/material/slide-toggle';
import { TranslocoDirective } from '@jsverse/transloco';
import { Observable, firstValueFrom } from 'rxjs';

import { ApiError, toApiError } from '../../core/api/api-error';
import { PollingResource } from '../../core/api/polling-resource';
import { APP_CONFIG } from '../../core/config/app-config';
import { dayAwareFormat, houseDay } from '../../core/time/house-date-time';
import { Ticker } from '../../core/time/ticker';
import { SaunaApi, SaunaState } from '../../data-access/sauna/sauna-api';
import { MessageKey } from '../../i18n/messages';
import { ApiErrorStrip } from '../../shared/api-error/api-error-strip';
import {
  CONFIRM_DIALOG_SIZE,
  ConfirmData,
  ConfirmDialog,
} from '../../shared/confirm-dialog/confirm-dialog';
import { DataFreshness } from '../../shared/data-freshness/data-freshness';
import { HouseDateTimePipe } from '../../shared/house-date-time/house-date-time.pipe';
import { LocalNumberPipe } from '../../shared/local-number/local-number.pipe';
import { MediaPower } from '../media/media-power';
import {
  PREHEAT_POWER_ICONS,
  PREHEAT_POWER_LABELS,
  describePreheatError,
  describeSaunaError,
  preheatReasonText,
} from './sauna-labels';
import { toPreheatView } from './sauna-preheat-views';

/** A failed write of the switch: what to say, and the error. */
interface Failure {
  readonly summary: MessageKey;
  readonly error: ApiError;
}

const WHOLE: Intl.NumberFormatOptions = { maximumFractionDigits: 0 };

/**
 * The preheat plug of the vestibule (HAS-599 with HAS-595 / HAS-596): the output of the plug and its draw, the open
 * preheat - since when, by hand or with the session, when it ends by itself - and the safety timer of the plug; on and
 * off as the power bar of the media page, **on after a question** (a heater of the vestibule for up to two hours; off,
 * the safe way, at once), sent once with the member of the profile and read back; the switch of the automation
 * (`PUT /sauna/preheat/automation`) - sent once, read back, never flipped by itself.
 *
 * It shares `GET /sauna` with the cabin card - the read held by the page - so it tells the freshness and the failure of
 * that call too: a card has to be true read by itself. Missing is never off: a plug not reachable is "not known".
 */
@Component({
  selector: 'app-sauna-preheat-card',
  imports: [
    MatCardModule,
    MatIconModule,
    MatProgressBarModule,
    MatSlideToggleModule,
    TranslocoDirective,
    ApiErrorStrip,
    DataFreshness,
    HouseDateTimePipe,
    LocalNumberPipe,
    MediaPower,
  ],
  providers: [
    // the switch shows what the service stored, never a flip of its own
    { provide: MAT_SLIDE_TOGGLE_DEFAULT_OPTIONS, useValue: { disableToggleValue: true } },
  ],
  template: `
    <ng-container *transloco="let t">
      @let view = preheat();
      <mat-card appearance="outlined" class="sauna-card card--domain" data-testid="sauna-preheat">
        <mat-card-header>
          <div mat-card-avatar class="domain-badge"><mat-icon>heat</mat-icon></div>
          <mat-card-title>{{ t('sauna.preheat.title') }}</mat-card-title>
          <mat-card-subtitle>
            @if (!resource().loading()) {
              <app-data-freshness
                [lastUpdated]="resource().lastUpdated()"
                [stale]="resource().stale()"
              />
            }
          </mat-card-subtitle>
        </mat-card-header>

        <mat-card-content>
          @if (resource().loading()) {
            <mat-progress-bar mode="indeterminate" [attr.aria-label]="t('sauna.loading')" />
          } @else if (!view.known) {
            @if (resource().value() !== undefined && resource().value() !== null) {
              <p class="note" data-testid="preheat-missing">{{ t('sauna.preheat.missing') }}</p>
            }
          } @else {
            <div class="split">
              <div class="split__lead">
                <div class="state" data-testid="preheat-state" [attr.data-power]="view.power">
                  <mat-icon class="state__icon" aria-hidden="true">{{
                    icons[view.power]
                  }}</mat-icon>
                  <span class="state__word">{{ t(labels[view.power]) }}</span>
                  @if (view.since; as since) {
                    <span class="state__since" data-testid="preheat-since">{{
                      t('sauna.state.since', { time: since | houseDateTime: formatOf(since) })
                    }}</span>
                  }
                </div>
                @if (view.reachable !== true) {
                  <p class="note note--warn" data-testid="preheat-unreachable">
                    {{ t('sauna.preheat.unreachable') }}
                  </p>
                }
              </div>

              <div class="split__controls">
                <app-media-power
                  [state]="view.power"
                  [device]="t('sauna.preheat.title')"
                  [command]="command"
                  [readBack]="readBack"
                  [describeWith]="describeCommand"
                  [confirm]="confirm"
                  sentKey="sauna.preheat.sent"
                  [reserveOutcome]="false"
                />
              </div>
            </div>
            <!-- the facts of the plug just above the line of the automation (owner, the preview of HAS-603) -->
            <dl class="facts facts--low">
              <div>
                <dt>{{ t('sauna.preheat.draw') }}</dt>
                <dd data-testid="preheat-draw">
                  @if (view.watts !== undefined) {
                    {{ view.watts | localNumber: whole }} W
                  } @else {
                    {{ t('sauna.unknown') }}
                  }
                </dd>
              </div>
              @if (view.since) {
                <div>
                  <dt>{{ t('sauna.preheat.reason') }}</dt>
                  <dd data-testid="preheat-reason">
                    @let reason = reasonText(view.reason);
                    @if (reason.key; as key) {
                      {{ t(key) }}
                    } @else {
                      {{ reason.literal }}
                    }
                  </dd>
                </div>
              }
              @if (view.endsAt; as endsAt) {
                <div>
                  <dt>{{ t('sauna.preheat.endsAt') }}</dt>
                  <dd data-testid="preheat-ends-at">
                    {{ endsAt | houseDateTime: formatOf(endsAt) }}
                  </dd>
                </div>
              }
              @if (view.safetyOffAt; as offAt) {
                <div>
                  <dt>{{ t('sauna.preheat.safetyOffAt') }}</dt>
                  <dd data-testid="preheat-safety">
                    {{ offAt | houseDateTime: formatOf(offAt) }}
                  </dd>
                </div>
              }
            </dl>
            <!-- the automation in a row of its own under the plug (owner, 2026-12-11) -->
            <div class="automation">
              @if (view.automation; as automation) {
                @if (automation.enabled !== undefined) {
                  <mat-slide-toggle
                    data-testid="preheat-automation"
                    [checked]="automation.enabled"
                    [disabled]="saving()"
                    (toggleChange)="toggle(automation.enabled)"
                  >
                    {{ t('sauna.preheat.automation.switch') }}
                  </mat-slide-toggle>
                } @else {
                  <p class="note" data-testid="preheat-automation-unknown">
                    {{ t('sauna.preheat.automation.unknown') }}
                  </p>
                }
                <p class="note" data-testid="preheat-explain">
                  {{ t('sauna.preheat.automation.explain') }}
                </p>
                @if (automation.automatic === false) {
                  <p class="note note--warn" data-testid="preheat-dry-run">
                    {{ t('sauna.preheat.automation.dryRun') }}
                  </p>
                }
              } @else {
                <p class="note" data-testid="preheat-automation-missing">
                  {{ t('sauna.preheat.automation.missing') }}
                </p>
              }
            </div>
            @if (failure(); as failed) {
              <app-api-error-strip
                [error]="failed.error"
                [summary]="t(failed.summary)"
                [describeWith]="describeRead"
              />
            }
          }
          <!-- only while there is one: an empty strip is a flex item, and its gap lifted the commands off the corner -->
          @if (resource().error(); as failed) {
            <app-api-error-strip [error]="failed" [describeWith]="describeRead" />
          }
        </mat-card-content>
      </mat-card>
    </ng-container>
  `,
  styleUrl: './sauna-card.scss',
  styles: `
    :host {
      container-type: inline-size;
    }

    // the plug and its preheat on the left, the commands and the automation on the right - one column on a narrow card
    .split {
      display: grid;
      gap: 10px 24px;
    }

    .split__lead,
    .split__controls {
      display: grid;
      gap: 8px;
      align-content: start;
    }

    // the state and the commands side by side from 280 px (the quarter of the top row, HAS-603): a lower card
    @container (min-width: 280px) {
      .split {
        // the facts as wide as they need, so a name stands near its value; the controls at the right edge
        grid-template-columns: max-content max-content;
        justify-content: space-between;
      }
    }

    mat-slide-toggle {
      display: block;
    }

    // the facts and the automation at the bottom of the card (owner, the preview of HAS-603): the card is as tall as the
    // cabin beside it, the room left over stands between the plug and its facts
    .facts--low {
      margin-top: auto;
    }

    .automation {
      display: grid;
      gap: 4px;
      padding-top: 10px;
      border-top: 1px solid var(--app-glass-edge);
    }

    .state[data-power='on'] {
      .state__icon,
      .state__word {
        color: var(--app-domain);
      }
    }

    .note--warn {
      color: var(--mat-sys-on-surface);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  preserveWhitespaces: true,
})
export class SaunaPreheatCard {
  /** The read of the sauna, held by the page. */
  readonly resource = input.required<PollingResource<SaunaState | null>>();

  private readonly api = inject(SaunaApi);
  private readonly dialog = inject(MatDialog);
  private readonly zone = inject(APP_CONFIG).houseTimeZone;
  private readonly ticker = inject(Ticker);
  private questionDialog?: MatDialogRef<ConfirmDialog, boolean>;

  protected readonly labels = PREHEAT_POWER_LABELS;
  protected readonly icons = PREHEAT_POWER_ICONS;
  protected readonly whole = WHOLE;
  protected readonly reasonText = preheatReasonText;
  protected readonly describeRead = describeSaunaError;
  protected readonly describeCommand = describePreheatError;

  protected readonly preheat = computed(() => toPreheatView(this.resource().value()));
  protected readonly saving = signal(false);
  protected readonly failure = signal<Failure | undefined>(undefined);
  private readonly today = computed(() => houseDay(this.ticker.now(), this.zone));

  protected readonly command = (on: boolean, member: string): Observable<void> =>
    this.api.switchPreheat(on, member);
  protected readonly readBack = (): Promise<void> => this.resource().refresh();

  /** An on of a plug not on asks first in a window over the page, "Leave it off" focused; an off is sent at once. */
  protected readonly confirm = (on: boolean): Promise<boolean> => {
    // an off, and an on of a plug that reads on already (it only renews the timer), need no question
    if (!on || this.preheat().power === 'on') {
      return Promise.resolve(true);
    }
    this.questionDialog = this.dialog.open<ConfirmDialog, ConfirmData, boolean>(ConfirmDialog, {
      ...CONFIRM_DIALOG_SIZE,
      data: {
        icon: 'heat',
        title: 'sauna.preheat.question.title',
        question: 'sauna.preheat.question.text',
        confirm: 'sauna.preheat.question.confirm',
        cancel: 'sauna.preheat.question.cancel',
        testId: 'preheat-question',
      },
      autoFocus: 'first-tabbable',
      restoreFocus: true,
    });
    return firstValueFrom(this.questionDialog.afterClosed()).then((confirmed) => {
      this.questionDialog = undefined;
      return confirmed === true;
    });
  };

  constructor() {
    inject(DestroyRef).onDestroy(() => this.questionDialog?.close());
    // the question goes for good once the plug is on anyway - the automation or another hand switched it (HAS-402)
    effect(() => {
      if (this.preheat().power === 'on') {
        this.questionDialog?.close();
      }
    });
  }

  /** The time alone today, with the date on another day. */
  protected formatOf(text: string): Intl.DateTimeFormatOptions {
    return dayAwareFormat(text, this.today());
  }

  /** One write, then the sauna read again whatever it came to - a write without an answer may have been carried out. */
  protected toggle(enabled: boolean): void {
    if (this.saving()) {
      return;
    }
    this.saving.set(true);
    this.failure.set(undefined);
    const after = (failed?: Failure) =>
      void this.resource()
        .refresh()
        .catch(() => undefined)
        .then(() => {
          this.saving.set(false);
          this.failure.set(failed);
        });
    this.api.saveAutomation(!enabled).subscribe({
      error: (error: unknown) => {
        const failed = toApiError(error);
        after({
          summary:
            failed.kind === 'network'
              ? 'sauna.preheat.automation.noAnswer'
              : 'sauna.preheat.automation.saveFailed',
          error: failed,
        });
      },
      complete: () => after(),
    });
  }
}
