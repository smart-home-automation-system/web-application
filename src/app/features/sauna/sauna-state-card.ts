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
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { TranslocoDirective } from '@jsverse/transloco';

import { DeviceCommands } from '../../core/api/device-commands';
import { PollingResource } from '../../core/api/polling-resource';
import { APP_CONFIG } from '../../core/config/app-config';
import { ProfileStore } from '../../core/profile/profile-store';
import { dayAwareFormat, houseDay } from '../../core/time/house-date-time';
import { Ticker } from '../../core/time/ticker';
import { SaunaApi, SaunaState } from '../../data-access/sauna/sauna-api';
import { ApiErrorStrip } from '../../shared/api-error/api-error-strip';
import {
  CONFIRM_DIALOG_SIZE,
  ConfirmData,
  ConfirmDialog,
} from '../../shared/confirm-dialog/confirm-dialog';
import { DataFreshness } from '../../shared/data-freshness/data-freshness';
import { HouseAgePipe } from '../../shared/house-age/house-age.pipe';
import { HouseDateTimePipe } from '../../shared/house-date-time/house-date-time.pipe';
import { LocalNumberPipe } from '../../shared/local-number/local-number.pipe';
import {
  SAUNA_PHASE_ICONS,
  SAUNA_PHASE_LABELS,
  describeEndError,
  describeSaunaError,
} from './sauna-labels';
import { toSaunaStateView, toVestibuleView } from './sauna-views';

/** The one key of the commands of the card. */
const END = 'end';

const ONE_DECIMAL: Intl.NumberFormatOptions = {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
};

/**
 * The sauna now (HAS-599, `GET /sauna`), since HAS-603 in two halves - the cabin and the vestibule (its thermometer
 * with the age of its reading, information only). The cabin: idle, heating or ready with since when, the cabin with the age of its reading,
 * the peak of the open session, while heating when it is expected to be ready (HAS-602) - and while a session lasts
 * "End the session" in the bottom right corner, which asks first in a window over the page ("Keep it going" focused),
 * then sends `POST /sauna/session/end` once with the member of the profile and reads the state and the sessions again;
 * only that read moves what is on screen.
 *
 * Missing is never off: no answer is "not known", no reading is "no reading yet", never 0 °C.
 */
@Component({
  selector: 'app-sauna-state-card',
  imports: [
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    MatProgressBarModule,
    TranslocoDirective,
    ApiErrorStrip,
    DataFreshness,
    HouseAgePipe,
    HouseDateTimePipe,
    LocalNumberPipe,
  ],
  template: `
    <ng-container *transloco="let t">
      @let view = state();
      <mat-card appearance="outlined" class="sauna-card card--domain" data-testid="sauna-state">
        <mat-card-header>
          <div mat-card-avatar class="domain-badge"><mat-icon>sauna</mat-icon></div>
          <mat-card-title>{{ t('sauna.state.title') }}</mat-card-title>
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
          } @else {
            @let room = vestibule();
            <!-- HAS-603 (owner, the preview of 2026-12-21): the session in one line, then two halves of one shape -
                 the cabin and the vestibule - so their temperatures stand level -->
            <div class="session">
              <!-- the phase in words and by its icon, never by the colour alone -->
              <div class="state" data-testid="sauna-phase" [attr.data-phase]="view.phase">
                <mat-icon class="state__icon" aria-hidden="true">{{ icons[view.phase] }}</mat-icon>
                <span class="state__word">
                  @if (view.word; as word) {
                    {{ word }}
                  } @else {
                    {{ t(labels[view.phase]) }}
                  }
                </span>
                @if (view.since; as since) {
                  <span class="state__since" data-testid="sauna-since">{{
                    t('sauna.state.since', { time: since | houseDateTime: formatOf(since) })
                  }}</span>
                } @else if (view.phase === 'idle' && idleSince(); as ended) {
                  <span class="state__since" data-testid="sauna-since">{{
                    t('sauna.state.idleSince', { time: ended | houseDateTime: formatOf(ended) })
                  }}</span>
                }
              </div>
              @if (view.open) {
                <dl class="session__facts">
                  <div>
                    <dt>{{ t('sauna.state.started') }}</dt>
                    <dd data-testid="sauna-started">
                      @if (view.startedAt; as started) {
                        {{ started | houseDateTime: formatOf(started) }}
                      } @else {
                        {{ t('sauna.unknown') }}
                      }
                    </dd>
                  </div>
                  <!-- HAS-602: only while heating and while the service says it - its absence is no failure -->
                  @if (view.readyForecastAt; as forecast) {
                    <div>
                      <dt>{{ t('sauna.state.forecast') }}</dt>
                      <dd data-testid="sauna-forecast">
                        {{
                          t('sauna.state.about', {
                            time: forecast | houseDateTime: formatOf(forecast),
                          })
                        }}
                      </dd>
                    </div>
                  }
                  <div>
                    <dt>{{ t('sauna.state.peak') }}</dt>
                    <dd data-testid="sauna-peak">
                      @if (view.peak !== undefined) {
                        {{ view.peak | localNumber: oneDecimal }} °C
                      } @else {
                        {{ t('sauna.unknown') }}
                      }
                    </dd>
                  </div>
                </dl>
              }
            </div>
            <div class="halves">
              <section class="half" data-testid="sauna-cabin">
                <h3 class="half__title">{{ t('sauna.state.cabin') }}</h3>
                <div
                  class="cabin"
                  [class.cabin--stale]="view.stale"
                  data-testid="sauna-temperature"
                >
                  @if (view.temperature !== undefined) {
                    <span class="cabin__value">{{
                      view.temperature | localNumber: oneDecimal
                    }}</span>
                    <span class="cabin__unit">°C</span>
                  } @else {
                    <span class="cabin__none">{{ t('sauna.state.noReading') }}</span>
                  }
                </div>
                <dl class="facts">
                  <div>
                    <dt>{{ t('sauna.state.measured') }}</dt>
                    <dd data-testid="sauna-measured">
                      @if (view.measuredAt; as measured) {
                        {{ measured | houseAge }}
                        @if (view.stale) {
                          <span class="old">({{ t('sauna.state.old') }})</span>
                        }
                      } @else {
                        {{ t('sauna.state.notRead') }}
                      }
                    </dd>
                  </div>
                </dl>
              </section>
              <section class="half half--vestibule" data-testid="sauna-vestibule">
                <h3 class="half__title">{{ t('sauna.state.vestibule') }}</h3>
                <div
                  class="cabin"
                  [class.cabin--stale]="room.stale"
                  data-testid="vestibule-temperature"
                >
                  @if (room.temperature !== undefined) {
                    <span class="cabin__value">{{
                      room.temperature | localNumber: oneDecimal
                    }}</span>
                    <span class="cabin__unit">°C</span>
                  } @else {
                    <span class="cabin__none">{{ t('sauna.state.noReading') }}</span>
                  }
                </div>
                <dl class="facts">
                  <div>
                    <dt>{{ t('sauna.state.measured') }}</dt>
                    <dd data-testid="vestibule-measured">
                      @if (room.measuredAt; as measured) {
                        {{ measured | houseAge }}
                        @if (room.stale) {
                          <span class="old">({{ t('sauna.state.old') }})</span>
                        }
                      } @else {
                        {{ t('sauna.state.notRead') }}
                      }
                    </dd>
                  </div>
                </dl>
              </section>
            </div>
          }
          <!-- only while there is one: an empty strip is a flex item, and its gap lifted the card (HAS-603) -->
          @if (resource().error(); as failed) {
            <app-api-error-strip [error]="failed" [describeWith]="describeRead" />
          }

          <!-- the end by hand, only while a session lasts; its outcome under it -->
          @if (sending()) {
            <mat-progress-bar
              mode="indeterminate"
              data-testid="sauna-ending"
              [attr.aria-label]="t('sauna.end.sending')"
            />
          }
          @if (failure(); as failed) {
            <app-api-error-strip
              data-testid="sauna-end-failure"
              [error]="failed"
              [describeWith]="describeEnd"
            />
          }
          @if (view.open) {
            <div class="commands">
              <button
                matButton="outlined"
                type="button"
                data-testid="sauna-end"
                disabledInteractive
                [disabled]="member() === undefined || sending() || asking()"
                (click)="ask()"
              >
                <mat-icon>stop_circle</mat-icon>
                {{ t('sauna.end.button') }}
              </button>
            </div>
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

    // HAS-603: the cabin and the vestibule side by side, a line between them - one under the other on a narrow card
    .halves {
      display: grid;
      gap: 14px 24px;
    }

    @container (min-width: 340px) {
      .halves {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }

      .half--vestibule {
        padding-left: 24px;
        border-left: 1px solid var(--app-glass-edge);
      }
    }

    // both halves of one shape: the name, the temperature, the age of its reading
    .half {
      display: grid;
      gap: 8px;
      align-content: start;
    }

    .half__title {
      margin: 0;
      font: var(--mat-sys-title-small);
      color: var(--mat-sys-on-surface-variant);
    }

    // the session in one line: the phase on the left, its start, forecast and peak beside it - wrapping on a narrow card
    .session {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 4px 24px;
    }

    .session__facts {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 20px;
      margin: 0;
      font: var(--mat-sys-body-medium);

      > div {
        display: flex;
        gap: 6px;
      }

      dt {
        color: var(--mat-sys-on-surface-variant);
      }

      dd {
        margin: 0;
        color: var(--mat-sys-on-surface);
        font-variant-numeric: tabular-nums;
      }
    }

    .cabin {
      display: flex;
      align-items: baseline;
      gap: 6px;
      color: var(--mat-sys-on-surface);
    }

    .cabin__value {
      font: var(--mat-sys-display-medium);
      font-variant-numeric: tabular-nums;
    }

    .cabin__unit {
      font: var(--mat-sys-headline-small);
      color: var(--mat-sys-on-surface-variant);
    }

    .cabin__none {
      font: var(--mat-sys-title-medium);
      color: var(--mat-sys-on-surface-variant);
    }

    // an old reading is not the cabin of now: told in words beside its age, and quieter
    .cabin--stale .cabin__value {
      color: var(--mat-sys-on-surface-variant);
    }

    .old {
      color: var(--mat-sys-error);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  preserveWhitespaces: true,
})
export class SaunaStateCard {
  /** The read of the sauna, held by the page. */
  readonly resource = input.required<PollingResource<SaunaState | null>>();
  /** Reads the sessions again after an end - the list shows the ended session. */
  readonly refreshSessions = input<() => Promise<void>>(() => Promise.resolve());
  /** The end of the last session, from the sessions - the "since" of a sauna not lit; `undefined` when not known. */
  readonly idleSince = input<string | undefined>();

  private readonly api = inject(SaunaApi);
  private readonly profile = inject(ProfileStore).profile;
  private readonly dialog = inject(MatDialog);
  private readonly zone = inject(APP_CONFIG).houseTimeZone;
  private readonly ticker = inject(Ticker);
  private readonly commands = new DeviceCommands<string>();
  private questionDialog?: MatDialogRef<ConfirmDialog, boolean>;
  private destroyed = false;

  protected readonly labels = SAUNA_PHASE_LABELS;
  protected readonly icons = SAUNA_PHASE_ICONS;
  protected readonly oneDecimal = ONE_DECIMAL;
  protected readonly describeRead = describeSaunaError;
  protected readonly describeEnd = describeEndError;

  protected readonly state = computed(() => toSaunaStateView(this.resource().value()));
  protected readonly vestibule = computed(() => toVestibuleView(this.resource().value()));
  protected readonly member = computed(() => this.profile()?.name);
  private readonly command = computed(() => this.commands.stateOf(END));
  protected readonly sending = computed(() => this.command()?.sending === true);
  /** A failed end is told until the next one; one that went through is told by the state read again. */
  protected readonly failure = computed(() => this.command()?.error);

  private readonly question = signal(false);
  protected readonly asking = this.question.asReadonly();
  private readonly today = computed(() => houseDay(this.ticker.now(), this.zone));

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.questionDialog?.close();
    });
    // the question goes for good once the session it was asked about ended by itself (HAS-402)
    effect(() => {
      if (!this.state().open) {
        this.questionDialog?.close();
      }
    });
  }

  /** The time alone today, with the date on another day. */
  protected formatOf(text: string): Intl.DateTimeFormatOptions {
    return dayAwareFormat(text, this.today());
  }

  /** Asks in a window over the page, "Keep it going" focused; the end is sent only for the answer yes. */
  protected ask(): void {
    const asked = this.member();
    if (asked === undefined || this.sending() || this.question()) {
      return;
    }
    this.question.set(true);
    this.questionDialog = this.dialog.open<ConfirmDialog, ConfirmData, boolean>(ConfirmDialog, {
      ...CONFIRM_DIALOG_SIZE,
      data: {
        icon: 'stop_circle',
        title: 'sauna.end.button',
        question: 'sauna.end.question',
        confirm: 'sauna.end.confirm',
        cancel: 'sauna.end.cancel',
        testId: 'sauna-end-question',
      },
      autoFocus: 'first-tabbable',
      restoreFocus: true,
    });
    this.questionDialog.afterClosed().subscribe((confirmed) => {
      this.questionDialog = undefined;
      this.question.set(false);
      // a question asked for one member is never sent for another the profile changed to meanwhile, nor after the
      // session it was asked for ended by itself
      if (confirmed === true && this.member() === asked && this.state().open && !this.destroyed) {
        this.commands.send(END, this.api.endSession(asked), () =>
          Promise.all([this.resource().refresh(), this.refreshSessions()()]).then(() => undefined),
        );
      }
    });
  }
}
