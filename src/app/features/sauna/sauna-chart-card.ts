import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';

import { APP_CONFIG } from '../../core/config/app-config';
import { LanguageStore } from '../../core/i18n/language-store';
import { HistoryRange, historyRange, sameRange } from '../../core/time/history-range';
import { houseDateTimeAt } from '../../core/time/house-date-time';
import { Ticker } from '../../core/time/ticker';
import { SAUNA_SOLID_GAP_SECONDS, SaunaApi } from '../../data-access/sauna/sauna-api';
import { MessageKey } from '../../i18n/messages';
import {
  ChartLine,
  axisOf,
  solidGapOf,
  summarise,
  toLine,
  wallClockOf,
} from '../../shared/history-chart/chart-data';
import { HistoryChart } from '../../shared/history-chart/history-chart';
import { HistoryFrame } from '../../shared/history-chart/history-frame';
import { HouseDateTimePipe } from '../../shared/house-date-time/house-date-time.pipe';
import { LocalNumberPipe } from '../../shared/local-number/local-number.pipe';
import { describeSaunaError } from './sauna-labels';
import { SaunaSessionRow, sessionRange } from './sauna-views';

/** The periods of the chart: the session (the open one, or the last), the last 24 hours, the last 7 days. */
export type SaunaPeriod = 'session' | 'day' | 'week';

const PERIODS: readonly SaunaPeriod[] = ['session', 'day', 'week'];

const PERIOD_LABELS: Readonly<Record<SaunaPeriod, MessageKey>> = {
  session: 'sauna.chart.session',
  day: 'history.preset.day',
  week: 'history.preset.week',
};

const ONE_DECIMAL: Intl.NumberFormatOptions = {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
};

/** The session the chart of the period "session" shows: the open one, or the newest of the list. */
export interface ChartedSession {
  readonly startedAt?: string;
  readonly readyAt?: string;
  readonly endedAt?: string;
  readonly ongoing: boolean;
}

/**
 * The temperature of the cabin (HAS-599, `GET /sauna/temperature/history`): by default the session - the open one, or
 * else the last of the list - from a quarter of an hour before its start to a quarter of an hour after its end, with its
 * start and its ready marked across the chart; or the last 24 hours, or 7 days. With no session known the period
 * "session" shows the last 24 hours and says so.
 *
 * The history keeps a reading on a change of 0.2 °C or every 10 minutes, so a steady cabin is drawn through up to 10
 * minutes without a point; a longer silence is bridged faintly and told as "no readings".
 */
/** What a range was asked for: a period, or the session while none is known (the 24 hours in its place). */
type RangeTag = SaunaPeriod | 'sessionUnknown';

@Component({
  selector: 'app-sauna-chart-card',
  imports: [
    MatCardModule,
    MatIconModule,
    TranslocoDirective,
    HistoryChart,
    HistoryFrame,
    HouseDateTimePipe,
    LocalNumberPipe,
  ],
  template: `
    <ng-container *transloco="let t">
      <mat-card appearance="outlined" class="sauna-card card--domain" data-testid="sauna-chart">
        <mat-card-header>
          <div mat-card-avatar class="domain-badge"><mat-icon>show_chart</mat-icon></div>
          <mat-card-title>{{ t('sauna.chart.title') }}</mat-card-title>
        </mat-card-header>

        <mat-card-content class="chart__content">
          <app-history-frame
            [fill]="true"
            [(preset)]="period"
            [presets]="periods"
            [labels]="periodLabels"
            [waiting]="waiting()"
            [empty]="lines().length === 0"
            [error]="history.error()"
            [describeWith]="describe"
            [lastUpdated]="history.lastUpdated()"
            [stale]="history.stale()"
          >
            <ng-template>
              @let axis = axisShown();
              @if (axis !== undefined) {
                <app-history-chart
                  [lines]="lines()"
                  [from]="axis.from"
                  [to]="axis.to"
                  [marks]="marks()"
                  [label]="t('sauna.chart.label')"
                  [fill]="true"
                />
              }
              <ul class="chart__facts" data-testid="sauna-chart-facts">
                @for (fact of facts(); track fact.key) {
                  <li>
                    <span class="chart__name">{{ t('sauna.chart.range') }}</span>
                    <span
                      >{{ fact.lowest | localNumber: oneDecimal }} –
                      {{ fact.highest | localNumber: oneDecimal }} °C</span
                    >
                  </li>
                }
              </ul>
              <p class="note" data-testid="sauna-chart-note">
                @if (period() === 'session') {
                  @let shown = charted();
                  @if (shown?.startedAt; as started) {
                    @if (shown!.ongoing) {
                      {{ t('sauna.chart.ongoing', { time: started | houseDateTime }) }}
                    } @else {
                      {{ t('sauna.chart.last', { time: started | houseDateTime }) }}
                    }
                    @if (shown!.readyAt) {
                      {{ t('sauna.chart.marks') }}
                    }
                  } @else {
                    {{ t('sauna.chart.noSession') }}
                  }
                }
              </p>
            </ng-template>
          </app-history-frame>
        </mat-card-content>
      </mat-card>
    </ng-container>
  `,
  styleUrl: './sauna-card.scss',
  styles: `
    :host {
      // the chart keeps its place while another period is asked for: the chart (280 px) and the lines under it
      --app-frame-body-min-height: 340px;
    }

    // the chart down to the bottom of the card, as tall as the column of the cabin and the lights beside it (owner,
    // 2026-12-10, on the preview)
    .chart__content {
      display: flex;
      flex: 1 1 auto;
      flex-direction: column;
    }

    .chart__facts {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 24px;
      margin: 8px 0 0;
      padding: 0;
      list-style: none;
      font: var(--mat-sys-body-medium);
      color: var(--mat-sys-on-surface);
      font-variant-numeric: tabular-nums;
    }

    .chart__name {
      color: var(--mat-sys-on-surface-variant);
    }

    .note {
      margin-top: 4px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  preserveWhitespaces: true,
})
export class SaunaChartCard {
  /** The open session, from the read of the sauna; `undefined` while none is open or not known. */
  readonly open = input<ChartedSession | undefined>();
  /** The sessions of the list, the newest first; `undefined` while they are not known. */
  readonly sessions = input<readonly SaunaSessionRow[] | undefined>();

  private readonly zone = inject(APP_CONFIG).houseTimeZone;
  private readonly ticker = inject(Ticker);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageStore).language;

  protected readonly periods = PERIODS;
  protected readonly periodLabels = PERIOD_LABELS;
  protected readonly oneDecimal = ONE_DECIMAL;
  protected readonly describe = describeSaunaError;

  protected readonly period = signal<SaunaPeriod>('session');

  /** The open session, or else the newest of the list. */
  protected readonly charted = computed((): ChartedSession | undefined => {
    const open = this.open();
    if (open?.startedAt !== undefined) {
      return open;
    }
    const last = this.sessions()?.at(0);
    return last === undefined
      ? undefined
      : {
          startedAt: last.startedAt,
          readyAt: last.readyAt,
          endedAt: last.endedAt,
          ongoing: last.ongoing,
        };
  });

  /** Which period a range was made for: a range of another period is another question, never the same object. */
  private readonly made = new WeakMap<HistoryRange, RangeTag>();

  private readonly range = computed(
    () => {
      const chosen = this.period();
      const now = this.ticker.now();
      const session =
        chosen === 'session'
          ? sessionRange(this.charted(), houseDateTimeAt(now, this.zone))
          : undefined;
      const next = session ?? historyRange(chosen === 'week' ? 'week' : 'day', now, this.zone);
      // a session not known yet is a question of its own: its 24 hours are never shown as the session
      this.made.set(
        next,
        chosen === 'session' && session === undefined ? 'sessionUnknown' : chosen,
      );
      return next;
    },
    { equal: (a, b) => sameRange(a, b) && this.made.get(a) === this.made.get(b) },
  );

  protected readonly history = inject(SaunaApi).watchHistory(() => this.range());

  /** What the range on screen was made for. */
  private readonly tag = computed(() => this.made.get(this.range()));

  /** The answer for the period on screen; `undefined` while there is none - the clock moving on keeps the last. */
  private readonly shown = computed(() => {
    const answered = this.history.value();
    return answered !== undefined && this.made.get(answered.query) === this.tag()
      ? answered
      : undefined;
  });

  /** Nothing of the period on screen to show or to tell: no answer for it, and its last call not ended. */
  protected readonly waiting = computed(() => {
    const settled = this.history.settledFor();
    return (
      this.shown() === undefined &&
      (settled === undefined || this.made.get(settled.query) !== this.tag())
    );
  });

  protected readonly axisShown = computed(() => {
    const answered = this.shown();
    return answered === undefined ? undefined : axisOf(answered.query);
  });

  protected readonly lines = computed((): ChartLine[] => {
    this.language();
    const answer = this.shown()?.answer;
    const line: ChartLine = {
      key: 'cabin',
      name: this.transloco.translate('sauna.chart.cabin'),
      color: 1,
      points: toLine(
        answer?.points,
        answer?.bucketSeconds,
        (point) => point['avg'],
        solidGapOf(answer?.bucketSeconds, SAUNA_SOLID_GAP_SECONDS),
      ),
    };
    return line.points.length > 0 ? [line] : [];
  });

  protected readonly facts = computed(() =>
    this.lines().flatMap((line) => {
      const summary = summarise(line.points);
      return summary === undefined ? [] : [{ key: line.key, ...summary }];
    }),
  );

  /** The start and the ready of the session, marked across its chart. */
  protected readonly marks = computed((): readonly number[] => {
    if (this.period() !== 'session') {
      return [];
    }
    const session = this.charted();
    return [session?.startedAt, session?.readyAt]
      .map((at) => wallClockOf(at))
      .filter((at): at is number => at !== undefined);
  });
}
