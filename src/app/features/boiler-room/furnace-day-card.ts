import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';

import { APP_CONFIG } from '../../core/config/app-config';
import { dateTimeFormat } from '../../core/i18n/intl-formats';
import { LanguageStore } from '../../core/i18n/language-store';
import { houseDay, houseWeekMinute } from '../../core/time/house-date-time';
import { Ticker } from '../../core/time/ticker';
import { BoilerApi, FurnaceState } from '../../data-access/boiler/boiler-api';
import { MessageKey } from '../../i18n/messages';
import { ApiErrorStrip } from '../../shared/api-error/api-error-strip';
import { DataFreshness } from '../../shared/data-freshness/data-freshness';
import { DisplayTextPipe } from '../../shared/display-text/display-text.pipe';
import {
  StripSegment,
  burningShare,
  clockText,
  describeFurnaceError,
  knownDay,
  minutesText,
  segmentAt,
  shiftDay,
  stateMinutes,
  stripSegments,
} from './furnace-history';

const DAY_MINUTES = 24 * 60;

/** The words of each state, in the order of the legend. */
export const FURNACE_STATE_LABELS: readonly { state: FurnaceState; label: MessageKey }[] = [
  { state: 'burning', label: 'furnaceHistory.burning' },
  { state: 'idle', label: 'furnaceHistory.idle' },
  { state: 'off', label: 'furnaceHistory.off' },
  { state: 'unknown', label: 'furnaceHistory.unknown' },
];

const HOURS = [0, 3, 6, 9, 12, 15, 18, 21, 24];

/**
 * The course of one day of the furnace (HAS-575, `GET /boiler/furnace/days` and `/history` of boiler-service >=
 * 1.10.0): a strip of the 24 hours in its states - burning in the colour of the boiler room, on and not burning in a
 * lighter shade, off nearly blank, not read hatched; a part of the day no period covers (before the first stored row,
 * the rest of today) is left empty, never off. While the house heats the burner cycles every few minutes, so the strip
 * is drawn by the page itself, a period a box - a pointer or a finger on it reads the period under it. The totals under
 * it are those of the service, the ones of the day's bar.
 */
@Component({
  selector: 'app-furnace-day-card',
  imports: [
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    MatProgressBarModule,
    TranslocoDirective,
    ApiErrorStrip,
    DataFreshness,
    DisplayTextPipe,
  ],
  templateUrl: './furnace-day-card.html',
  styleUrl: './furnace-day-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FurnaceDayCard {
  /** The day shown, a date of the house. */
  readonly date = input.required<string>();
  /** Another day was chosen with the arrows. */
  readonly dateChange = output<string>();

  private readonly zone = inject(APP_CONFIG).houseTimeZone;
  private readonly ticker = inject(Ticker);
  private readonly locale = inject(LanguageStore).locale;
  private readonly transloco = inject(TranslocoService);

  protected readonly describe = describeFurnaceError;
  protected readonly minutesText = minutesText;
  protected readonly clockText = clockText;
  protected readonly labels = FURNACE_STATE_LABELS;
  protected readonly hours = HOURS;

  protected readonly today = computed(() => houseDay(this.ticker.now(), this.zone));
  // the date is read when the call is made: an input is set after the fields
  protected readonly history = inject(BoilerApi).watchFurnaceDay(() => this.date());

  /** The answer for the day on screen; `undefined` while there is none for it. */
  protected readonly answer = computed(() => {
    const answered = this.history.value();
    return answered?.query === this.date() ? answered.answer : undefined;
  });

  /** Nothing of the day on screen to show or to tell yet. */
  protected readonly waiting = computed(
    () => this.answer() === undefined && this.history.settledFor()?.query !== this.date(),
  );

  protected readonly segments = computed(() => stripSegments(this.date(), this.answer()?.periods));
  protected readonly day = computed(() => knownDay(this.answer()?.day));
  protected readonly minutes = computed(() => stateMinutes(this.segments()));
  protected readonly share = computed(() => {
    const day = this.day();
    return day === undefined ? undefined : burningShare(day.burning, day.enabled);
  });

  /** Where "now" lies on the strip of today, in percent; `undefined` on any other day. */
  protected readonly nowAt = computed(() =>
    this.date() === this.today()
      ? (houseWeekMinute(this.ticker.now(), this.zone).minute / DAY_MINUTES) * 100
      : undefined,
  );

  protected readonly title = computed(() =>
    dateTimeFormat(this.locale(), {
      timeZone: 'UTC',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(Date.parse(`${this.date()}T00:00:00Z`)),
  );

  /** The period under the pointer or the finger; `undefined` off the strip or where no period lies. */
  protected readonly pointed = computed(() => {
    const minute = this.pointedMinute();
    return minute === undefined ? undefined : segmentAt(this.segments(), minute);
  });

  /**
   * The minute of the day under the pointer or the finger - forgotten with another day, however it was chosen (the
   * arrows or a bar of the days); the period is found anew in every answer, so the open one of today grows under it.
   */
  private readonly pointedMinute = linkedSignal<string, number | undefined>({
    source: this.date,
    computation: () => undefined,
  });

  protected readonly pointedText = computed(() => {
    const segment = this.pointed();
    if (segment === undefined) {
      return undefined;
    }
    const label = FURNACE_STATE_LABELS.find((entry) => entry.state === segment.state)?.label;
    const length = minutesText(segment.to - segment.from);
    return this.transloco.translate('furnaceHistory.period', {
      from: clockText(segment.from),
      to: clockText(segment.to),
      state: label === undefined ? '' : this.transloco.translate(label),
      length: this.transloco.translate(length.key, length.params),
    });
  });

  protected point(event: PointerEvent): void {
    const strip = event.currentTarget as HTMLElement;
    const box = strip.getBoundingClientRect();
    if (box.width <= 0) {
      return;
    }
    const minute = ((event.clientX - box.left) / box.width) * DAY_MINUTES;
    this.pointedMinute.set(minute);
  }

  protected leave(event: PointerEvent): void {
    // a finger lifted leaves the period it read on the screen; a mouse that leaves the strip clears it
    if (event.pointerType === 'mouse') {
      this.pointedMinute.set(undefined);
    }
  }

  protected shift(days: number): void {
    const next = shiftDay(this.date(), days);
    if (next <= this.today()) {
      this.dateChange.emit(next);
    }
  }

  protected showToday(): void {
    this.dateChange.emit(this.today());
  }

  protected left(segment: StripSegment): number {
    return (segment.from / DAY_MINUTES) * 100;
  }

  protected width(segment: StripSegment): number {
    return ((segment.to - segment.from) / DAY_MINUTES) * 100;
  }
}
