import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';

import { dateTimeFormat } from '../../core/i18n/intl-formats';
import { LanguageStore } from '../../core/i18n/language-store';
import { daysBetween, usageDays } from '../../core/time/history-range';
import { MediaApi } from '../../data-access/media/media-api';
import { DisplayTextPipe } from '../../shared/display-text/display-text.pipe';
import { BarSeries, BarsChart } from '../../shared/history-chart/bars-chart';
import { HistoryFrame } from '../../shared/history-chart/history-frame';
import { historyPeriod, shownHistory } from '../../shared/history-chart/history-period';
import { TELEVISION_PRESETS } from './television-card';
import { describeTelevisionError } from './television-labels';
import { durationText } from './television-views';
import { energyPerDay, energyText, minutesPerDay, treadmillTotals } from './treadmill-usage-views';

/**
 * The minutes the belt of the treadmill worked, day by day, of 7 or 30 days (HAS-541, `GET /media/treadmill/days` of
 * media-service >= 0.8.0) - **a card of its own** beside the card of its use, as the chart of a television; the energy
 * of a day in the tooltip of its bar, and under the chart the time, the energy and the sessions of the period. A day
 * the service does not list is no bar - not known, never 0. Its call is told by its history frame.
 */
@Component({
  selector: 'app-treadmill-days-card',
  imports: [
    MatCardModule,
    MatIconModule,
    TranslocoDirective,
    BarsChart,
    DisplayTextPipe,
    HistoryFrame,
  ],
  template: `
    <ng-container *transloco="let t">
      <mat-card appearance="outlined" class="days card--domain" data-testid="treadmill-days">
        <mat-card-header>
          <div mat-card-avatar class="domain-badge"><mat-icon>bar_chart</mat-icon></div>
          <mat-card-title>{{ t('treadmill.days.title') }}</mat-card-title>
        </mat-card-header>
        <mat-card-content class="days__content">
          <app-history-frame
            [fill]="true"
            [(preset)]="period.preset"
            [presets]="presets"
            [waiting]="shown.waiting()"
            [empty]="shown.answer() === undefined"
            [error]="days.error()"
            [describeWith]="describe"
            [lastUpdated]="days.lastUpdated()"
            [stale]="days.stale()"
          >
            <ng-template>
              <app-bars-chart
                [fill]="true"
                [categories]="categories()"
                [series]="series()"
                [notes]="notes()"
                unit="min"
                [decimals]="0"
                [label]="t('treadmill.days.label')"
              />
              @let sum = totals();
              <dl class="totals" data-testid="treadmill-totals">
                <div>
                  <dt>{{ t('treadmill.days.time') }}</dt>
                  <dd data-testid="treadmill-total-time">
                    @if (sum.seconds === undefined) {
                      {{ t('television.unknown') }}
                    } @else if (sum.seconds === 0) {
                      {{ t('treadmill.days.none') }}
                    } @else {
                      <strong>{{ durationText(sum.seconds) | displayText }}</strong>
                    }
                  </dd>
                </div>
                <div>
                  <dt>{{ t('treadmill.days.energy') }}</dt>
                  <dd data-testid="treadmill-total-energy">
                    @if (sum.energyWh === undefined) {
                      {{ t('television.unknown') }}
                    } @else {
                      {{ energy(sum.energyWh) | displayText }}
                    }
                  </dd>
                </div>
                <div>
                  <dt>{{ t('treadmill.days.sessions') }}</dt>
                  <dd data-testid="treadmill-total-sessions">
                    {{ sum.sessions ?? t('television.unknown') }}
                  </dd>
                </div>
              </dl>
            </ng-template>
          </app-history-frame>
        </mat-card-content>
      </mat-card>
    </ng-container>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .days {
      --app-domain: var(--app-domain-household);
      height: 100%;
      box-sizing: border-box;
    }

    // the chart down to the bottom of the card, as tall as the card of the use beside it
    .days__content {
      display: flex;
      flex: 1 1 auto;
      flex-direction: column;
    }

    // a line each, the name at the left and the value at the right - as the total under the chart of a television, so
    // it fits the narrow column of a room whose cards stand in one row (owner, the preview of HAS-541)
    .totals {
      display: grid;
      gap: 4px;
      margin: 8px 0 0;
      font: var(--mat-sys-body-medium);

      > div {
        display: flex;
        justify-content: space-between;
        gap: 12px;
      }

      dt {
        color: var(--mat-sys-on-surface-variant);
      }

      dd {
        margin: 0;
        text-align: end;
        color: var(--mat-sys-on-surface);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TreadmillDaysCard {
  private readonly locale = inject(LanguageStore).locale;
  private readonly language = inject(LanguageStore).language;
  private readonly transloco = inject(TranslocoService);

  protected readonly describe = describeTelevisionError;
  protected readonly durationText = durationText;
  protected readonly presets = TELEVISION_PRESETS;
  protected readonly period = historyPeriod('week');
  protected readonly days = inject(MediaApi).watchTreadmillDays(() => this.period.range());
  protected readonly shown = shownHistory(this.days, this.period);

  /** The days of the period on screen, both ends included - those of its answer. */
  private readonly dayList = computed(() => {
    const answered = this.days.value();
    if (answered === undefined || this.shown.answer() === undefined) {
      return [];
    }
    const { from, to } = usageDays(answered.query);
    return daysBetween(from, to);
  });

  protected readonly categories = computed(() => {
    const format = dateTimeFormat(this.locale(), {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'short',
    });
    return this.dayList().map((day) => format.format(Date.parse(`${day}T00:00:00Z`)));
  });

  protected readonly series = computed((): readonly BarSeries[] => {
    this.language();
    return [
      {
        key: 'treadmill',
        name: this.transloco.translate('treadmill.days.series'),
        color: 2,
        values: minutesPerDay(this.dayList(), this.shown.answer()),
      },
    ];
  });

  /** "Energy: 85 Wh" under the bar of each day whose energy the answer gives. */
  protected readonly notes = computed(() => {
    this.language();
    return energyPerDay(this.dayList(), this.shown.answer()).map((wh) => {
      if (wh === undefined) {
        return undefined;
      }
      const words = energyText(wh, this.locale());
      const value =
        words.key === undefined ? words.literal : this.transloco.translate(words.key, words.params);
      return this.transloco.translate('treadmill.days.energyOf', { value });
    });
  });

  protected readonly totals = computed(() => treadmillTotals(this.shown.answer()));

  protected energy(wh: number) {
    return energyText(wh, this.locale());
  }
}
