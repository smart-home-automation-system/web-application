import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

import { APP_CONFIG } from '../../core/config/app-config';
import { dateTimeFormat } from '../../core/i18n/intl-formats';
import { LanguageStore } from '../../core/i18n/language-store';
import { houseWeekMinute } from '../../core/time/house-date-time';
import { Ticker } from '../../core/time/ticker';
import { LocalNumberPipe } from '../../shared/local-number/local-number.pipe';
import { SchedulePeriod, clockTime, toWeek } from './room-views';

const MINUTES_OF_A_DAY = 24 * 60;
/** 1 January 2024 was a Monday: the days of that week give the names of the weekdays. */
const A_MONDAY = Date.UTC(2024, 0, 1);
const A_DAY_MS = 24 * 60 * 60 * 1_000;

/**
 * The week of one heater - or only its today - read-only: a bar from 00:00 to 24:00 per day, filled where a period
 * of the schedule is on. Today alone has the periods in words next to the bar. The seven days are drawn as rows of one
 * height over the hours (owner, 2026-12-25: the words wrapped, and every bar stood at a height of its own): the
 * temperature stands in the bar, the warmer period in the stronger colour, and the words are for a screen reader - the
 * list of the periods under the week tells them to everybody. Today's row is marked, and a line on it shows where the clock of
 * the house is now.
 *
 * The bars are a picture of the words beside them, so a screen reader is given the words only.
 */
@Component({
  selector: 'app-heater-week',
  imports: [TranslocoDirective, LocalNumberPipe],
  template: `
    <ng-container *transloco="let t">
      @let drawn = only() === 'week';
      <ul class="week" [class.week--drawn]="drawn">
        @for (day of week(); track $index) {
          @if (only() === 'week' || $index === now().day) {
            <li class="week__day" [class.week__day--today]="$index === now().day">
              <span class="week__name">
                {{ dayNames()[$index] }}
                @if ($index === now().day) {
                  <span class="visually-hidden"
                    >&ngsp;({{ t('heating.rooms.schedule.today') }})</span
                  >
                }
              </span>
              <span class="week__lane" aria-hidden="true">
                @for (period of day; track $index) {
                  <span
                    class="week__period"
                    [style.left.%]="period.offset"
                    [style.width.%]="period.width"
                    [style.--heat.%]="drawn ? heat(period.temperature) : null"
                  >
                    @if (drawn) {
                      <span class="week__degrees"
                        >{{ period.temperature | localNumber: ONE_DECIMAL }}°</span
                      >
                    }
                  </span>
                }
                @if ($index === now().day) {
                  <span class="week__now" [style.left.%]="nowOffset()"></span>
                }
              </span>
              <span class="week__periods" [class.visually-hidden]="drawn">
                @for (period of day; track $index) {
                  <span class="week__text"
                    >{{ clock(period.start) }}–{{ clock(period.end) }}&ngsp;·&ngsp;{{
                      period.temperature | localNumber: ONE_DECIMAL
                    }}&nbsp;°C</span
                  >
                } @empty {
                  <span class="week__text">{{ t('heating.rooms.schedule.noneThatDay') }}</span>
                }
              </span>
            </li>
          }
        }
      </ul>
      @if (drawn) {
        <div class="week__hours" aria-hidden="true">
          @for (hour of HOURS; track hour) {
            <span [style.left.%]="(hour / 24) * 100">{{ hour }}</span>
          }
        </div>
      }
    </ng-container>
  `,
  styleUrl: './heater-week.scss',
  // a row is a day and its periods side by side: they are read with the space between them
  preserveWhitespaces: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeaterWeek {
  readonly periods = input.required<readonly SchedulePeriod[]>();
  /** The seven days, or the row of today alone - by the clock of the house. */
  readonly only = input<'week' | 'today'>('week');

  private readonly zone = inject(APP_CONFIG).houseTimeZone;
  private readonly ticker = inject(Ticker);
  private readonly locale = inject(LanguageStore).locale;

  protected readonly ONE_DECIMAL: Intl.NumberFormatOptions = { maximumFractionDigits: 1 };
  protected readonly clock = clockTime;
  protected readonly HOURS = [0, 6, 12, 18, 24];

  private readonly temperatures = computed(() => this.periods().map((p) => p.temperature));

  /**
   * How strong the colour of a period is, in per cent: the warmest of the heater the strongest - never above 44, where
   * the temperature written in the bar is still read (`WEEK_BAR` in scripts/check-contrast.mjs).
   */
  protected heat(temperature: number): number {
    const lowest = Math.min(...this.temperatures());
    const highest = Math.max(...this.temperatures());
    return highest === lowest ? 44 : 18 + (26 * (temperature - lowest)) / (highest - lowest);
  }

  protected readonly week = computed(() => toWeek(this.periods()));

  /** Where the house is in its week - its clock, not the one of the browser. */
  protected readonly now = computed(() => houseWeekMinute(this.ticker.now(), this.zone), {
    equal: (a, b) => a.day === b.day && a.minute === b.minute,
  });
  protected readonly nowOffset = computed(() => (this.now().minute / MINUTES_OF_A_DAY) * 100);

  protected readonly dayNames = computed(() => {
    const format = dateTimeFormat(this.locale(), { weekday: 'short', timeZone: 'UTC' });
    return Array.from({ length: 7 }, (_, day) => format.format(A_MONDAY + day * A_DAY_MS));
  });
}
