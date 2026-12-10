import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { TranslocoDirective } from '@jsverse/transloco';

import { LanguageStore } from '../../core/i18n/language-store';
import { SaunaApi } from '../../data-access/sauna/sauna-api';
import { ApiErrorStrip } from '../../shared/api-error/api-error-strip';
import { DataFreshness } from '../../shared/data-freshness/data-freshness';
import { DisplayTextPipe } from '../../shared/display-text/display-text.pipe';
import { LocalNumberPipe } from '../../shared/local-number/local-number.pipe';
import { durationText } from '../media/television-views';
import { describeSaunaError } from './sauna-labels';
import { toSaunaStatisticsView } from './sauna-views';

const ONE_DECIMAL: Intl.NumberFormatOptions = {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
};

/**
 * The figures of the sauna (HAS-599, `GET /sauna/statistics`): in total - how many sessions, the average time to ready,
 * the average length, the average and the highest peak - and the same per month, the newest first. The statistics
 * start with the first session sauna-service saw. A figure the service leaves out (nothing to count) is a dash.
 */
/** The months of the table, newest first - half a year, so the card never grows (owner, 2026-12-10); the total counts every one. */
export const SAUNA_MONTHS_SHOWN = 6;

@Component({
  selector: 'app-sauna-statistics-card',
  imports: [
    MatCardModule,
    MatIconModule,
    MatProgressBarModule,
    TranslocoDirective,
    ApiErrorStrip,
    DataFreshness,
    DisplayTextPipe,
    LocalNumberPipe,
  ],
  template: `
    <ng-container *transloco="let t">
      <mat-card
        appearance="outlined"
        class="sauna-card card--domain"
        data-testid="sauna-statistics"
      >
        <mat-card-header>
          <div mat-card-avatar class="domain-badge"><mat-icon>bar_chart</mat-icon></div>
          <mat-card-title>{{ t('sauna.statistics.title') }}</mat-card-title>
          <mat-card-subtitle>
            @if (!statistics.loading()) {
              <app-data-freshness
                [lastUpdated]="statistics.lastUpdated()"
                [stale]="statistics.stale()"
              />
            }
          </mat-card-subtitle>
        </mat-card-header>

        <mat-card-content>
          @if (statistics.loading()) {
            <mat-progress-bar
              mode="indeterminate"
              [attr.aria-label]="t('sauna.statistics.loading')"
            />
          } @else {
            @let figures = view();
            @if (figures?.total; as total) {
              <dl class="facts" data-testid="sauna-statistics-total">
                <div>
                  <dt>{{ t('sauna.statistics.sessions') }}</dt>
                  <dd>{{ total.sessions ?? '–' }}</dd>
                </div>
                <div>
                  <dt>{{ t('sauna.statistics.toReady') }}</dt>
                  <dd>
                    @if (total.averageSecondsToReady !== undefined) {
                      {{ durationText(total.averageSecondsToReady) | displayText }}
                    } @else {
                      –
                    }
                  </dd>
                </div>
                <div>
                  <dt>{{ t('sauna.statistics.length') }}</dt>
                  <dd>
                    @if (total.averageSeconds !== undefined) {
                      {{ durationText(total.averageSeconds) | displayText }}
                    } @else {
                      –
                    }
                  </dd>
                </div>
                <div>
                  <dt>{{ t('sauna.statistics.averagePeak') }}</dt>
                  <dd>
                    @if (total.averagePeak !== undefined) {
                      {{ total.averagePeak | localNumber: oneDecimal }} °C
                    } @else {
                      –
                    }
                  </dd>
                </div>
                <div>
                  <dt>{{ t('sauna.statistics.highestPeak') }}</dt>
                  <dd>
                    @if (total.highestPeak !== undefined) {
                      {{ total.highestPeak | localNumber: oneDecimal }} °C
                    } @else {
                      –
                    }
                  </dd>
                </div>
              </dl>
            } @else if (!statistics.error()) {
              <p class="note" data-testid="sauna-statistics-unknown">
                {{ t('sauna.statistics.notKnown') }}
              </p>
            }

            @if (figures?.months; as months) {
              @if (months.length > 0) {
                <h3 class="section-title">{{ t('sauna.statistics.byMonth') }}</h3>
                <table class="months" [attr.aria-label]="t('sauna.statistics.byMonth')">
                  <thead>
                    <tr>
                      <th scope="col">{{ t('sauna.statistics.month') }}</th>
                      <th scope="col">{{ t('sauna.statistics.sessionsShort') }}</th>
                      <th scope="col">{{ t('sauna.statistics.toReadyShort') }}</th>
                      <th scope="col">{{ t('sauna.statistics.peakShort') }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (month of months.slice(0, monthsShown); track month.month) {
                      <tr data-testid="sauna-statistics-month">
                        <td>{{ monthName(month.month!) }}</td>
                        <td>{{ month.sessions ?? '–' }}</td>
                        <td>
                          @if (month.averageSecondsToReady !== undefined) {
                            {{ durationText(month.averageSecondsToReady) | displayText }}
                          } @else {
                            –
                          }
                        </td>
                        <td>
                          @if (month.highestPeak !== undefined) {
                            {{ month.highestPeak | localNumber: oneDecimal }} °C
                          } @else {
                            –
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
                @if (months.length > monthsShown) {
                  <p class="note" data-testid="sauna-statistics-older">
                    {{ t('sauna.statistics.older', { count: months.length - monthsShown }) }}
                  </p>
                }
              }
            }
            <p class="note">{{ t('sauna.statistics.since') }}</p>
          }
          <app-api-error-strip [error]="statistics.error()" [describeWith]="describe" />
        </mat-card-content>
      </mat-card>
    </ng-container>
  `,
  styleUrl: './sauna-card.scss',
  styles: `
    .months {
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
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  preserveWhitespaces: true,
})
export class SaunaStatisticsCard {
  protected readonly monthsShown = SAUNA_MONTHS_SHOWN;
  private readonly locale = inject(LanguageStore).locale;

  protected readonly statistics = inject(SaunaApi).watchStatistics();
  protected readonly view = computed(() => toSaunaStatisticsView(this.statistics.value()));
  protected readonly oneDecimal = ONE_DECIMAL;
  protected readonly durationText = durationText;
  protected readonly describe = describeSaunaError;

  /** `yyyy-MM` as the name of the month and its year, in the language of the interface. */
  protected monthName(month: string): string {
    const [year, number] = month.split('-').map(Number);
    return new Intl.DateTimeFormat(this.locale(), {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(Date.UTC(year, number - 1, 1));
  }
}
