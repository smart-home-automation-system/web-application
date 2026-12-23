import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoDirective } from '@jsverse/transloco';

import { APP_CONFIG } from '../../core/config/app-config';
import { houseDateTimeAt, houseDay } from '../../core/time/house-date-time';
import { Ticker } from '../../core/time/ticker';
import { WasteStore } from '../../data-access/waste/waste-store';
import { DisplayTextPipe } from '../../shared/display-text/display-text.pipe';
import { HouseDateTimePipe } from '../../shared/house-date-time/house-date-time.pipe';
import { Source, SourcesStrip } from '../../shared/sources-strip/sources-strip';
import { WasteFractions } from '../../shared/waste/waste-fractions';
import { describeWasteError } from '../../shared/waste/waste-labels';
import {
  WasteDay,
  daysLeftText,
  failureOfDay,
  inPutOutWindow,
  pastDays,
  toWasteDays,
  upcomingDays,
} from '../../shared/waste/waste-views';

/** How many days each card shows at first, and adds with every "Show more". */
const PAGE = 5;

const WEEKDAY: Intl.DateTimeFormatOptions = { weekday: 'long' };
const DAY_AND_MONTH: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' };
const CONFIRMED_AT: Intl.DateTimeFormatOptions = {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
};

/**
 * The waste collections of the house (HAS-627), for every member: the days to come with their fractions and the days
 * left, and the past ones of this year greyed out, with who confirmed the waste was out. The one thing pressed here is
 * "Undo" - a confirmation taken back while the strip of the shell could still ask, until 07:00 of the collection day.
 * The days are the resource of the whole application (`WasteStore`), told once in the strip of sources.
 */
@Component({
  selector: 'app-waste-page',
  imports: [
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    NgTemplateOutlet,
    TranslocoDirective,
    DisplayTextPipe,
    HouseDateTimePipe,
    SourcesStrip,
    WasteFractions,
  ],
  templateUrl: './waste-page.html',
  styleUrl: './waste-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WastePage {
  private readonly zone = inject(APP_CONFIG).houseTimeZone;
  private readonly ticker = inject(Ticker);
  private readonly collections = inject(WasteStore).collections;

  protected readonly sources: readonly Source[] = [
    { id: 'collections', label: 'waste.source', resource: this.collections },
  ];
  protected readonly describeError = describeWasteError;
  protected readonly WEEKDAY = WEEKDAY;
  protected readonly DAY_AND_MONTH = DAY_AND_MONTH;
  protected readonly CONFIRMED_AT = CONFIRMED_AT;

  protected readonly today = computed(() => houseDay(this.ticker.now(), this.zone));
  protected readonly year = computed(() => this.today().slice(0, 4));
  /** Every day of the answer; `undefined` while there is none, or one that is no list. */
  protected readonly days = computed(() => toWasteDays(this.collections.value()));
  /** An answer came and holds no list - told apart from an empty schedule. */
  protected readonly unreadable = computed(
    () => this.collections.value() !== undefined && this.days() === undefined,
  );

  private readonly upcomingCount = signal(PAGE);
  private readonly pastCount = signal(PAGE);
  protected readonly upcoming = computed(() => upcomingDays(this.days() ?? [], this.today()));
  protected readonly past = computed(() =>
    pastDays(this.days() ?? [], this.today()).filter((day) => day.date.startsWith(this.year())),
  );
  protected readonly shownUpcoming = computed(() => this.upcoming().slice(0, this.upcomingCount()));
  protected readonly shownPast = computed(() => this.past().slice(0, this.pastCount()));

  protected showMoreUpcoming(): void {
    this.upcomingCount.update((shown) => shown + PAGE);
  }

  protected showMorePast(): void {
    this.pastCount.update((shown) => shown + PAGE);
  }

  protected daysLeft(day: WasteDay) {
    return daysLeftText(day.date, this.today());
  }

  protected canUndo(day: WasteDay): boolean {
    return (
      day.putOut !== undefined &&
      inPutOutWindow(day.date, houseDateTimeAt(this.ticker.now(), this.zone))
    );
  }

  /** How the last undo of this day failed, in words; the strip tells a failed confirmation itself. */
  protected undoFailure(day: WasteDay) {
    const failure = this.collections.failure();
    return failure?.kind === 'undo' ? failureOfDay(failure, day) : undefined;
  }

  protected undo(day: WasteDay): void {
    this.collections.undo(day.date);
  }
}
