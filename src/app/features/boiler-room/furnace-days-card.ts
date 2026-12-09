import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';

import { dateTimeFormat } from '../../core/i18n/intl-formats';
import { LanguageStore } from '../../core/i18n/language-store';
import { HistoryPreset, daysBetween, usageDays } from '../../core/time/history-range';
import { BoilerApi } from '../../data-access/boiler/boiler-api';
import { DisplayTextPipe } from '../../shared/display-text/display-text.pipe';
import { BarSeries, BarsChart } from '../../shared/history-chart/bars-chart';
import { HistoryFrame } from '../../shared/history-chart/history-frame';
import { historyPeriod, shownHistory } from '../../shared/history-chart/history-period';
import {
  burningShare,
  describeFurnaceError,
  furnaceBars,
  furnaceTotals,
  knownDays,
  minutesText,
} from './furnace-history';

/** 7 and 30 days; the service takes up to 92. */
export const FURNACE_PRESETS: readonly HistoryPreset[] = ['week', 'month'];

/**
 * How long the furnace was on and how long of that it burned, day by day (HAS-575, `GET /boiler/furnace/days` of
 * boiler-service >= 1.10.0): one bar a day - burning at the bottom in the colour of the boiler room, on and not burning
 * above it in a lighter shade, the time the Pro 4 was not read on top in grey. A day the answer leaves out - before the
 * first stored row - is no bar and "no data" in its tooltip, never zero. A click on a day picks it for the strip of its
 * course.
 */
@Component({
  selector: 'app-furnace-days-card',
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
      <mat-card appearance="outlined" class="days" data-testid="furnace-days">
        <mat-card-header>
          <div mat-card-avatar class="domain-badge"><mat-icon>bar_chart</mat-icon></div>
          <mat-card-title>{{ t('furnaceHistory.daysTitle') }}</mat-card-title>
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
                [stacked]="true"
                unit="h"
                [decimals]="1"
                [valueText]="valueText()"
                [notes]="notes()"
                [label]="t('furnaceHistory.daysLabel')"
                (picked)="pick($event)"
              />
              @let sum = totals();
              @if (sum.known === 0) {
                <p class="note" data-testid="furnace-no-days">{{ t('furnaceHistory.noDays') }}</p>
              } @else {
                <dl class="totals" data-testid="furnace-totals">
                  <div>
                    <dt>
                      {{ t('furnaceHistory.totalEnabled') }}
                      @if (sum.known < sum.days) {
                        <span class="quiet" data-testid="furnace-known">{{
                          t('furnaceHistory.known', { known: sum.known, days: sum.days })
                        }}</span>
                      }
                    </dt>
                    <dd data-testid="furnace-total-enabled">
                      {{ minutesText(sum.enabled) | displayText }}
                    </dd>
                  </div>
                  <div>
                    <dt>{{ t('furnaceHistory.burning') }}</dt>
                    <dd data-testid="furnace-total-burning">
                      <strong>{{ minutesText(sum.burning) | displayText }}</strong>
                      @if (sum.share !== undefined) {
                        <span class="quiet">
                          · {{ t('furnaceHistory.shareShort', { share: sum.share }) }}</span
                        >
                      }
                    </dd>
                  </div>
                  <div>
                    <dt>{{ t('furnaceHistory.totalStarts') }}</dt>
                    <dd data-testid="furnace-total-starts">{{ sum.starts }}</dd>
                  </div>
                  @if (sum.unknown > 0) {
                    <div>
                      <dt>{{ t('furnaceHistory.unknown') }}</dt>
                      <dd data-testid="furnace-total-unknown">
                        {{ minutesText(sum.unknown) | displayText }}
                      </dd>
                    </div>
                  }
                </dl>
                <p class="note">{{ t('furnaceHistory.pickHint') }}</p>
              }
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
      --app-domain: var(--app-domain-boiler);
      height: 100%;
      box-sizing: border-box;
    }

    .days__content {
      display: flex;
      flex: 1 1 auto;
      flex-direction: column;
    }

    app-bars-chart {
      cursor: pointer;
    }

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
      }
    }

    .quiet {
      color: var(--mat-sys-on-surface-variant);
    }

    .note {
      margin: 8px 0 0;
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FurnaceDaysCard {
  /** A day was clicked: its date, for the strip of its course. */
  readonly picked = output<string>();

  private readonly locale = inject(LanguageStore).locale;
  private readonly language = inject(LanguageStore).language;
  private readonly transloco = inject(TranslocoService);

  protected readonly describe = describeFurnaceError;
  protected readonly minutesText = minutesText;
  protected readonly presets = FURNACE_PRESETS;
  protected readonly period = historyPeriod('week');
  protected readonly days = inject(BoilerApi).watchFurnaceDays(() => this.period.range());
  protected readonly shown = shownHistory(this.days, this.period);

  /** The days of the period on screen, both ends included - those of its answer. */
  private readonly dates = computed(() => {
    const answered = this.days.value();
    if (answered === undefined || this.shown.answer() === undefined) {
      return [];
    }
    const { from, to } = usageDays(answered.query);
    return daysBetween(from, to);
  });

  private readonly known = computed(() => knownDays(this.shown.answer()));

  protected readonly categories = computed(() => {
    const week = this.dates().length <= 7;
    const format = dateTimeFormat(this.locale(), {
      timeZone: 'UTC',
      ...(week ? { weekday: 'short' } : {}),
      day: 'numeric',
      month: 'short',
    });
    return this.dates().map((day) => format.format(Date.parse(`${day}T00:00:00Z`)));
  });

  protected readonly series = computed((): readonly BarSeries[] => {
    this.language();
    const bars = furnaceBars(this.dates(), this.known());
    return [
      {
        key: 'burning',
        name: this.transloco.translate('furnaceHistory.burning'),
        color: 'domain',
        values: bars.burning,
      },
      {
        key: 'idle',
        name: this.transloco.translate('furnaceHistory.idle'),
        color: 'domain',
        faint: true,
        values: bars.idle,
      },
      {
        key: 'unknown',
        name: this.transloco.translate('furnaceHistory.unknown'),
        color: 5,
        values: bars.unknown,
      },
    ];
  });

  /** Under the bars of a day: the share of burning and the starts; "no data" for a day the answer leaves out. */
  protected readonly notes = computed(() => {
    this.language();
    const known = this.known();
    return this.dates().map((date) => {
      const day = known.get(date);
      if (day === undefined) {
        return this.transloco.translate('furnaceHistory.noData');
      }
      const share = burningShare(day.burning, day.enabled);
      return [
        ...(share === undefined
          ? []
          : [this.transloco.translate('furnaceHistory.share', { share })]),
        this.transloco.translate('furnaceHistory.starts', { starts: day.starts }),
      ];
    });
  });

  /** An amount of the tooltip - hours - in hours and minutes. */
  protected readonly valueText = computed(() => {
    this.language();
    return (hours: number) => {
      const text = minutesText(hours * 60);
      return this.transloco.translate(text.key, text.params);
    };
  });

  protected readonly totals = computed(() => furnaceTotals(this.dates(), this.known()));

  protected pick(index: number): void {
    const date = this.dates()[index];
    if (date !== undefined) {
      this.picked.emit(date);
    }
  }
}
