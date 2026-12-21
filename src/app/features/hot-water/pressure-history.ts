import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';

import { LanguageStore } from '../../core/i18n/language-store';
import { NO_MAINS_BELOW_BAR, WaterApi } from '../../data-access/water/water-api';
import {
  ChartLine,
  ChartSpread,
  summarise,
  toLine,
  toSpread,
} from '../../shared/history-chart/chart-data';
import { HistoryChart } from '../../shared/history-chart/history-chart';
import { HistoryFrame } from '../../shared/history-chart/history-frame';
import { historyPeriod, shownHistory } from '../../shared/history-chart/history-period';
import { LocalNumberPipe } from '../../shared/local-number/local-number.pipe';
import { describeWaterError } from './water-errors';

/**
 * The pressure of the water valve over the last day, week or month (HAS-620, `water-service` >= 0.20.0): the average of
 * every bucket as a line, its lowest - highest as a band behind it - the falls while water is taken -, and the bound
 * under which the service tells that the house has no water from the mains as a dashed line.
 *
 * One call, one card. The service chooses the buckets; one in which the valve was not heard has no point - one missed
 * is drawn through, a longer silence is bridged faintly and told as "no readings" (HAS-375), never drawn as 0. Against
 * an older service the call is a 404, told in the card.
 */
@Component({
  selector: 'app-pressure-history',
  imports: [
    MatCardModule,
    MatIconModule,
    TranslocoDirective,
    HistoryChart,
    HistoryFrame,
    LocalNumberPipe,
  ],
  templateUrl: './pressure-history.html',
  // the look of the history cards, and the place of its own (a two-line note)
  styleUrls: ['./water-history.scss', './pressure-history.scss'],
  // a fact is a name and two numbers side by side: without the white space between them a screen reader gets one word
  preserveWhitespaces: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PressureHistory {
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageStore).language;

  protected readonly period = historyPeriod();
  protected readonly history = inject(WaterApi).watchPressureHistory(this.period.range);
  protected readonly shown = shownHistory(this.history, this.period);
  protected readonly describeWater = describeWaterError;
  protected readonly noMainsBelow = NO_MAINS_BELOW_BAR;
  protected readonly TWO_DECIMALS: Intl.NumberFormatOptions = {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  };
  protected readonly ONE_DECIMAL: Intl.NumberFormatOptions = {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  };

  /** The average of every bucket: what was measured, and what the facts under the chart are read from. */
  private readonly average = computed((): ChartLine => {
    // read so that the name follows the language
    this.language();
    const answer = this.shown.answer();
    return {
      key: 'pressure',
      name: this.transloco.translate('water.pressureHistory.average'),
      color: 1,
      points: toLine(answer?.points, answer?.bucketSeconds, (point) => point['avg']),
    };
  });

  /** The average, and the bound of the no-mains alarm across the whole axis - only while there is a reading. */
  protected readonly lines = computed((): ChartLine[] => {
    const average = this.average();
    const axis = this.shown.axis();
    if (average.points.length === 0 || axis === undefined) {
      return [];
    }
    return [
      average,
      {
        key: 'no-mains',
        name: this.transloco.translate('water.pressureHistory.noMains'),
        color: 7,
        dashed: true,
        points: [
          [axis.from, NO_MAINS_BELOW_BAR],
          [axis.to, NO_MAINS_BELOW_BAR],
        ],
      },
    ];
  });

  /** The lowest - highest of every bucket, behind the average. */
  protected readonly spread = computed((): ChartSpread => {
    this.language();
    const answer = this.shown.answer();
    return {
      key: 'pressure',
      name: this.transloco.translate('water.pressureHistory.spread'),
      color: 1,
      points: toSpread(
        answer?.points,
        answer?.bucketSeconds,
        (point) => point['min'],
        (point) => point['max'],
      ),
    };
  });

  /** What the picture says in numbers: the lowest and the highest report of the period, and the range of its average. */
  protected readonly facts = computed(() => {
    const reports = summariseSpread(this.spread().points);
    const average = summarise(this.average().points);
    return reports === undefined || average === undefined ? undefined : { reports, average };
  });
}

/** The lowest low and the highest high of a band; `undefined` without a single bucket. */
function summariseSpread(
  points: readonly (readonly [number, number | null, number | null])[],
): { readonly lowest: number; readonly highest: number } | undefined {
  const lows = points.flatMap(([, low]) => (low === null ? [] : [low]));
  const highs = points.flatMap(([, , high]) => (high === null ? [] : [high]));
  return lows.length === 0 || highs.length === 0
    ? undefined
    : { lowest: Math.min(...lows), highest: Math.max(...highs) };
}
