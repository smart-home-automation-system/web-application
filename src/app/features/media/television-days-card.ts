import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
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
import {
  TelevisionView,
  durationText,
  hoursPerDay,
  televisionName,
  vendorWord,
  totalSeconds,
} from './television-views';

/**
 * The hours a television was on, day by day, of 7 or 30 days (HAS-536, `GET /media/televisions/{id}/days` of
 * media-service >= 0.10.0) - **a card of its own** beside the card of the television, in the row of its room (owner,
 * the preview of HAS-536: the chart apart from the history), and under it how long it was on in the period. A day the
 * service does not list is no bar - not known, never 0. Its call is told by its history frame.
 */
@Component({
  selector: 'app-television-days-card',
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
      <mat-card
        appearance="outlined"
        class="days card--domain"
        data-testid="television-days"
        [attr.data-television]="television().id"
      >
        <mat-card-header>
          <div mat-card-avatar class="domain-badge"><mat-icon>bar_chart</mat-icon></div>
          <mat-card-title>{{ t('television.days.title', { vendor: vendor() }) }}</mat-card-title>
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
                unit="h"
                [decimals]="1"
                [label]="t('television.days.label')"
              />
              <p class="total" data-testid="television-total">
                <span class="quiet">{{ t('television.days.total') }}</span>
                @if (total() === undefined) {
                  <span>{{ t('television.unknown') }}</span>
                } @else if (total() === 0) {
                  <span>{{ t('television.days.none') }}</span>
                } @else {
                  <strong>{{ durationText(total() ?? 0) | displayText }}</strong>
                }
              </p>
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

    // the chart down to the bottom of the card, as tall as the card of the television beside it (owner, the preview of
    // HAS-539)
    .days__content {
      display: flex;
      flex: 1 1 auto;
      flex-direction: column;
    }

    .total {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      margin: 8px 0 0;
      font: var(--mat-sys-body-medium);
    }

    .quiet {
      color: var(--mat-sys-on-surface-variant);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TelevisionDaysCard {
  /** The television of the chart - from the one call of the page. */
  readonly television = input.required<TelevisionView>();

  private readonly locale = inject(LanguageStore).locale;
  private readonly language = inject(LanguageStore).language;
  private readonly transloco = inject(TranslocoService);

  protected readonly describe = describeTelevisionError;
  protected readonly durationText = durationText;
  protected readonly presets = TELEVISION_PRESETS;
  protected readonly period = historyPeriod('week');
  // the id is read when the call is made: the input is set after the fields, the card is one television for life
  protected readonly days = inject(MediaApi).watchTelevisionDays(
    () => this.television().id,
    () => this.period.range(),
  );
  protected readonly shown = shownHistory(this.days, this.period);

  /** "LG" - the chart of the LG television. */
  protected readonly vendor = computed(() => {
    this.language();
    return vendorWord(this.television(), (key, params) => this.transloco.translate(key, params));
  });

  /** "LG television" - the name of its bars, in the language of the interface, which it follows. */
  protected readonly name = computed(() => {
    this.language();
    return televisionName(this.television(), (key, params) =>
      this.transloco.translate(key, params),
    );
  });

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

  protected readonly series = computed((): readonly BarSeries[] => [
    {
      key: String(this.television().id),
      name: this.name(),
      color: 1,
      values: hoursPerDay(this.dayList(), this.shown.answer()),
    },
  ]);

  protected readonly total = computed(() => totalSeconds(this.shown.answer()));
}
