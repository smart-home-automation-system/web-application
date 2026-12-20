import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { TranslocoDirective } from '@jsverse/transloco';

import { QueryResource } from '../../core/api/query-resource';
import { HistoryRange } from '../../core/time/history-range';
import { SaunaSessions } from '../../data-access/sauna/sauna-api';
import { ApiErrorStrip } from '../../shared/api-error/api-error-strip';
import { DataFreshness } from '../../shared/data-freshness/data-freshness';
import { DisplayTextPipe } from '../../shared/display-text/display-text.pipe';
import { HouseDateTimePipe } from '../../shared/house-date-time/house-date-time.pipe';
import { LocalNumberPipe } from '../../shared/local-number/local-number.pipe';
import { durationText } from '../media/television-views';
import { describeSaunaError, endedByText } from './sauna-labels';
import { SaunaSessionRow } from './sauna-views';

/**
 * How many sessions are shown at first, and added by every "Show more": ten fill the card to the height of the
 * statistics beside it, with "Show more" at its bottom (owner, 2026-12-10).
 */
const PAGE = 10;

const START: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
};

const TIME: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };

const ONE_DECIMAL: Intl.NumberFormatOptions = {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
};

/**
 * The sessions of the sauna of the last 365 days (HAS-599, `GET /sauna/sessions`), the newest first, five at a time:
 * when it started, how long it took to get ready (or that it never did), its peak, and when and by what it ended - or
 * that it still lasts. The read is held by the page: the chart takes the last session from it.
 */
@Component({
  selector: 'app-sauna-sessions-card',
  imports: [
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    MatProgressBarModule,
    TranslocoDirective,
    ApiErrorStrip,
    DataFreshness,
    DisplayTextPipe,
    HouseDateTimePipe,
    LocalNumberPipe,
  ],
  template: `
    <ng-container *transloco="let t">
      <mat-card appearance="outlined" class="sauna-card card--domain" data-testid="sauna-sessions">
        <mat-card-header>
          <div mat-card-avatar class="domain-badge"><mat-icon>history</mat-icon></div>
          <mat-card-title>{{ t('sauna.sessions.title') }}</mat-card-title>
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
            <mat-progress-bar
              mode="indeterminate"
              [attr.aria-label]="t('sauna.sessions.loading')"
            />
          } @else {
            @let all = rows();
            @if (all === undefined) {
              @if (!resource().error()) {
                <p class="note" data-testid="sauna-sessions-unknown">
                  {{ t('sauna.sessions.notKnown') }}
                </p>
              }
            } @else if (all.length === 0) {
              <p class="note" data-testid="sauna-sessions-none">{{ t('sauna.sessions.none') }}</p>
            } @else {
              <table class="sessions" [attr.aria-label]="t('sauna.sessions.caption')">
                <thead>
                  <tr>
                    <th scope="col">{{ t('sauna.sessions.started') }}</th>
                    <th scope="col">{{ t('sauna.sessions.toReady') }}</th>
                    <th scope="col">{{ t('sauna.sessions.peak') }}</th>
                    <th scope="col">{{ t('sauna.sessions.ended') }}</th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of visible(); track row.startedAt) {
                    <tr data-testid="sauna-session" [class.sessions__ongoing]="row.ongoing">
                      <td>{{ row.startedAt | houseDateTime: start }}</td>
                      <td>
                        @if (row.secondsToReady !== undefined) {
                          {{ durationText(row.secondsToReady) | displayText }}
                        } @else if (row.ongoing) {
                          {{ t('sauna.sessions.heating') }}
                        } @else {
                          <span class="quiet">{{ t('sauna.sessions.neverReady') }}</span>
                        }
                      </td>
                      <td>
                        @if (row.peak !== undefined) {
                          {{ row.peak | localNumber: oneDecimal }} °C
                        } @else {
                          –
                        }
                      </td>
                      <td>
                        @if (row.ongoing) {
                          <strong>{{ t('sauna.sessions.ongoing') }}</strong>
                        } @else {
                          {{ row.endedAt! | houseDateTime: endFormat(row) }}
                          <span class="quiet">· {{ endedByText(row.endedBy) | displayText }}</span>
                          @if (row.seconds !== undefined) {
                            <span class="quiet"
                              >· {{ durationText(row.seconds) | displayText }}</span
                            >
                          }
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
              @if (all.length > visible().length) {
                <div class="more">
                  <span class="note">{{
                    t('sauna.sessions.shown', { shown: visible().length, total: all.length })
                  }}</span>
                  <button
                    mat-button
                    type="button"
                    data-testid="sauna-sessions-more"
                    (click)="showMore()"
                  >
                    {{ t('sauna.sessions.more') }}
                  </button>
                </div>
              }
            }
          }
          <app-api-error-strip [error]="resource().error()" [describeWith]="describe" />
        </mat-card-content>
      </mat-card>
    </ng-container>
  `,
  styleUrl: './sauna-card.scss',
  styles: `
    .sessions {
      width: 100%;
      border-collapse: collapse;
      font: var(--mat-sys-body-medium);
      color: var(--mat-sys-on-surface);
      font-variant-numeric: tabular-nums;

      th {
        padding: 4px 8px 6px 0;
        font: var(--mat-sys-label-medium);
        color: var(--mat-sys-on-surface-variant);
        text-align: start;
      }

      td {
        padding: 6px 8px 6px 0;
        border-top: 1px solid var(--app-glass-edge);
        vertical-align: baseline;
      }
    }

    .sessions__ongoing td:first-child {
      font-weight: 700;
    }

    .quiet {
      color: var(--mat-sys-on-surface-variant);
    }

    // the list from the top, "Show more" at the bottom of the card, level with the end of the statistics
    mat-card-content {
      flex: 1 1 auto;
      grid-template-rows: auto 1fr;
    }

    .more {
      align-self: end;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    // a phone: the table scrolls within the card rather than squeezing its columns
    @media (max-width: 599.98px) {
      mat-card-content {
        // positioned, so a .visually-hidden text inside scrolls and is clipped with it (HAS-616)
        position: relative;
        overflow-x: auto;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  preserveWhitespaces: true,
})
export class SaunaSessionsCard {
  /** The read of the sessions, held by the page. */
  readonly resource = input.required<QueryResource<HistoryRange, SaunaSessions | null>>();
  /** Its sessions as rows, the newest first; `undefined` while they are not known. */
  readonly rows = input<readonly SaunaSessionRow[] | undefined>();

  protected readonly start = START;
  protected readonly oneDecimal = ONE_DECIMAL;
  protected readonly durationText = durationText;
  protected readonly endedByText = endedByText;
  protected readonly describe = describeSaunaError;

  private readonly count = signal(PAGE);
  protected readonly visible = computed(() => (this.rows() ?? []).slice(0, this.count()));

  protected showMore(): void {
    this.count.update((shown) => shown + PAGE);
  }

  /** The end of a session: the time alone on the day it started, with the date on a later one. */
  protected endFormat(row: SaunaSessionRow): Intl.DateTimeFormatOptions {
    return row.endedAt?.slice(0, 10) === row.startedAt.slice(0, 10) ? TIME : START;
  }
}

