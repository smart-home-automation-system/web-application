import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import type { EChartsCoreOption } from 'echarts/core';

import { numberFormat } from '../../core/i18n/intl-formats';
import { LanguageStore } from '../../core/i18n/language-store';
import { drawChart } from './chart-drawing';
import { ChartColors, escapeHtml } from './chart-option';

/** One row of bars: a value per category, `null` where it is not known - no bar, never 0. */
export interface BarSeries {
  /** A name for tests and tracking; never shown. */
  readonly key: string;
  /** The name in the legend and the tooltip, in the language of the interface. */
  readonly name: string;
  /** A line colour of the theme, or `domain` - the colour of the card's domain (HAS-575). */
  readonly color: 1 | 2 | 3 | 4 | 5 | 'domain';
  /** Drawn see-through, a lighter shade of its colour - the idle time under the burning of the furnace (HAS-575). */
  readonly faint?: boolean;
  readonly values: readonly (number | null)[];
}

/** The note of one category of bars: none, a line, or several lines. */
export type BarNote = string | readonly string[] | undefined;

export interface BarsInput {
  /** The names of the categories - days, months - in the language of the interface, in order. */
  readonly categories: readonly string[];
  readonly series: readonly BarSeries[];
  readonly unit: string;
  readonly decimals: number;
  readonly locale: string;
  /**
   * A line of our own under the bars of a category in the tooltip - the energy of a day of the treadmill (HAS-541);
   * none where it is `undefined` or the list is shorter. Escaped like every name in the tooltip.
   */
  readonly notes?: readonly BarNote[];
  /** The bars of a category stacked into one, in the order of the series (HAS-575); side by side otherwise. */
  readonly stacked?: boolean;
  /** An amount in the tooltip in words of the caller (HAS-575: `1 h 35 min`); the number and the unit otherwise. */
  readonly valueText?: (value: number) => string;
}

/** The lines of the tooltip a note of a bar adds: none, one, or several. */
function notesOf(note: BarNote): readonly string[] {
  if (note === undefined) {
    return [];
  }
  return typeof note === 'string' ? [note] : note;
}

/**
 * What ECharts is asked to draw for bars by category - the closed days of the energy (HAS-341): an
 * amount per day, side by side per series, on an axis from nothing. A pure function, read by a
 * test without a browser that draws. The tooltip is HTML: every name in it is escaped.
 */
export function barsOption(input: BarsInput, colors: ChartColors): EChartsCoreOption {
  const value = numberFormat(input.locale, {
    minimumFractionDigits: input.decimals,
    maximumFractionDigits: input.decimals,
  });
  const axisValue = numberFormat(input.locale, { maximumFractionDigits: 1 });
  const text = { color: colors.text, fontFamily: colors.fontFamily };
  const unit = escapeHtml(input.unit);
  const amountText = (amount: number) =>
    input.valueText === undefined
      ? `${value.format(amount)} ${unit}`
      : escapeHtml(input.valueText(amount));
  return {
    animation: false,
    textStyle: text,
    color: input.series.map((series) =>
      series.color === 'domain'
        ? (colors.domain ?? colors.lines[0])
        : colors.lines[series.color - 1],
    ),
    grid: { left: 52, right: 16, top: 36, bottom: 28 },
    legend: {
      top: 0,
      left: 0,
      icon: 'roundRect',
      itemWidth: 14,
      itemHeight: 8,
      textStyle: { ...text, color: colors.strongText },
      selectedMode: false,
    },
    tooltip: {
      trigger: 'axis',
      confine: true,
      backgroundColor: colors.surface,
      borderColor: colors.grid,
      textStyle: { ...text, color: colors.strongText },
      axisPointer: { type: 'shadow' },
      formatter: (hovered: unknown) => {
        const rows = (Array.isArray(hovered) ? hovered : [hovered]) as {
          readonly seriesIndex?: number;
          readonly dataIndex?: number;
          readonly marker?: string;
        }[];
        const index = rows[0]?.dataIndex;
        const head = index === undefined ? '' : escapeHtml(input.categories[index] ?? '');
        const lines = rows.flatMap((row) => {
          const series = row.seriesIndex === undefined ? undefined : input.series[row.seriesIndex];
          const amount =
            series === undefined || row.dataIndex === undefined
              ? undefined
              : series.values[row.dataIndex];
          return series === undefined || amount === null || amount === undefined
            ? []
            : [
                `${row.marker ?? ''}${escapeHtml(series.name)}: <strong>${amountText(amount)}</strong>`,
              ];
        });
        const note = index === undefined ? undefined : input.notes?.[index];
        return [head, ...lines, ...notesOf(note).map(escapeHtml)].join('<br>');
      },
    },
    xAxis: {
      type: 'category',
      data: input.categories,
      axisLine: { lineStyle: { color: colors.grid } },
      axisTick: { lineStyle: { color: colors.grid } },
      axisLabel: { ...text, hideOverlap: true },
    },
    yAxis: {
      type: 'value',
      min: 0,
      axisLabel: { ...text, formatter: (at: number) => `${axisValue.format(at)} ${input.unit}` },
      splitLine: { lineStyle: { color: colors.grid, opacity: 0.35 } },
    },
    series: input.series.map((series) => ({
      type: 'bar',
      id: series.key,
      name: series.name,
      data: series.values,
      barMaxWidth: input.stacked ? 22 : 14,
      ...(input.stacked ? { stack: 'all' } : {}),
      ...(series.faint ? { itemStyle: { opacity: 0.4 } } : {}),
      emphasis: { disabled: true },
    })),
  };
}

/**
 * Bars by category, with the colours of the theme - the counterpart of `HistoryChart` for amounts
 * per day or month, where a time axis would put a day at its midnight. The same door to the
 * library, the same reading of the colours, the same words when it could not be downloaded.
 */
@Component({
  selector: 'app-bars-chart',
  imports: [TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      <div
        #plot
        class="chart__plot"
        role="img"
        [class.chart__plot--failed]="failed()"
        [attr.aria-label]="label()"
      ></div>
      @if (failed()) {
        <p class="chart__failed" role="status" data-testid="chart-failed">
          {{ t('history.chartFailed') }}
        </p>
      }
    </ng-container>
  `,
  styleUrl: './history-chart.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.chart--fill]': 'fill()' },
})
export class BarsChart {
  /** The drawing takes the height its parent gives it, its own height the least (HAS-539: in a `HistoryFrame` with `fill`). */
  readonly fill = input(false);
  readonly categories = input.required<readonly string[]>();
  readonly series = input.required<readonly BarSeries[]>();
  readonly unit = input.required<string>();
  readonly decimals = input(1);
  /** A line under the bars of each category in the tooltip, by the index of the category (`BarsInput.notes`). */
  readonly notes = input<readonly (string | readonly string[] | undefined)[]>([]);
  /** The bars of a category stacked into one (`BarsInput.stacked`). */
  readonly stacked = input(false);
  /** An amount of the tooltip in words (`BarsInput.valueText`). */
  readonly valueText = input<((value: number) => string) | undefined>(undefined);
  /** A category was clicked - anywhere in its column, one without a bar too: its index. */
  readonly picked = output<number>();
  /** What the picture shows, for whoever cannot see it. */
  readonly label = input.required<string>();

  private readonly locale = inject(LanguageStore).locale;
  private readonly plot = viewChild.required<ElementRef<HTMLElement>>('plot');
  protected readonly failed = drawChart(
    () => this.plot().nativeElement,
    () => ({
      categories: this.categories(),
      series: this.series(),
      unit: this.unit(),
      decimals: this.decimals(),
      locale: this.locale(),
      notes: this.notes(),
      stacked: this.stacked(),
      valueText: this.valueText(),
    }),
    barsOption,
    (index) => this.picked.emit(index),
  );
}
