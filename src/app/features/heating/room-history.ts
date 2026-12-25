import { ChangeDetectionStrategy, Component, Signal, computed, inject, input } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';

import { LanguageStore } from '../../core/i18n/language-store';
import { HeatingApi } from '../../data-access/heating/heating-api';
import {
  ChartLine,
  scheduleLine,
  solidGapOf,
  summarise,
  toLine,
} from '../../shared/history-chart/chart-data';
import { HistoryChart } from '../../shared/history-chart/history-chart';
import { HistoryFrame } from '../../shared/history-chart/history-frame';
import {
  HistoryPeriod,
  historyPeriod,
  shownHistory,
} from '../../shared/history-chart/history-period';
import { LocalNumberPipe } from '../../shared/local-number/local-number.pipe';
import { RoomView, SchedulePeriod } from '../../shared/room-heating/room-views';

/**
 * How long a room may be silent and still be drawn as one line (HAS-375): a battery thermometer -
 * a Plus H&T, a BLU H&T - reports on a change only, and what it last sent holds until the next.
 */
export const ROOM_QUIET_SECONDS = 3 * 60 * 60;

/**
 * The periods of every heater of a room, for the schedule line of its history. **The same list for
 * as long as the schedules are the same**: the rooms are read anew with every poll, and a list
 * made anew each time would have the chart drawn again every half minute, under the hand of
 * whoever reads a value off it.
 */
export function schedulesOf(
  room: () => RoomView | undefined,
): Signal<readonly (readonly SchedulePeriod[])[]> {
  return computed(() => (room()?.heaters ?? []).map((heater) => heater.periods ?? []), {
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
}

/**
 * The stored temperatures of one room over the last day, week or month, with what its
 * schedules ask for as a dashed line of steps.
 *
 * **Made anew for every room** - it lives in the window or on the card of one room - so its
 * resource is for one room for as long as it lives, and only the range can change under it.
 *
 * In the window of a room it chooses its period itself. On a card (HAS-642) the page gives it one
 * `sharedPeriod` for every room: the chart is then without the switch and its title, and asks only while the card is
 * `shown`.
 *
 * The dashed line is **the schedule the room has now**, laid over every day of the period: the
 * target of a past day is stored nowhere (owner, 2026-10-09), so it is named "current
 * schedule" and the page says once, by the period of the cards, what it is not.
 */
@Component({
  selector: 'app-room-history',
  imports: [TranslocoDirective, HistoryChart, HistoryFrame, LocalNumberPipe],
  templateUrl: './room-history.html',
  styleUrl: './room-history.scss',
  host: { '[class.history-fill]': 'fill()' },
  // a fact is a name and two numbers side by side: without the white space between them a
  // screen reader gets one word
  preserveWhitespaces: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoomHistory {
  /** The identifier of the room in the backend, as the list of rooms gives it. */
  readonly room = input.required<string>();
  /** The periods of each heater of the room that can be drawn; none for a room without one. */
  readonly schedules = input<readonly (readonly SchedulePeriod[])[]>([]);
  /** The period of the page; without it the chart has a switch of its own. */
  readonly sharedPeriod = input<HistoryPeriod>();
  /** The chart grows into the height its parent gives, instead of a height of its own. */
  readonly fill = input(false);
  /** Whether it is on the screen: only then is the history asked for. */
  readonly shown = input(true);

  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageStore).language;

  private readonly ownPeriod = historyPeriod();
  protected readonly period = computed(() => this.sharedPeriod() ?? this.ownPeriod);
  protected readonly history = inject(HeatingApi).watchRoomHistory(
    () => this.room(),
    computed(() => this.period().range()),
    this.shown,
  );
  protected readonly view = shownHistory(this.history, this.period);
  protected readonly ONE_DECIMAL: Intl.NumberFormatOptions = {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  };

  private readonly measured = computed((): ChartLine | undefined => {
    // read so that the name follows the language
    this.language();
    const answer = this.view.answer();
    const points = toLine(
      answer?.points,
      answer?.bucketSeconds,
      (point) => point['value'],
      solidGapOf(answer?.bucketSeconds, ROOM_QUIET_SECONDS),
    );
    return points.length === 0
      ? undefined
      : {
          key: 'temperature',
          name: this.transloco.translate('heating.rooms.history.temperature'),
          color: 1,
          points,
        };
  });

  private readonly scheduled = computed((): ChartLine | undefined => {
    this.language();
    const axis = this.view.axis();
    const points = axis === undefined ? [] : scheduleLine(this.schedules(), axis);
    return points.length === 0
      ? undefined
      : {
          key: 'schedule',
          name: this.transloco.translate('heating.rooms.history.schedule'),
          color: 4,
          points,
          dashed: true,
        };
  });

  /** Whether there is a reading to draw: a schedule alone is no history. */
  protected readonly hasReadings = computed(() => this.measured() !== undefined);

  protected readonly lines = computed(() =>
    [this.measured(), this.scheduled()].filter((line) => line !== undefined),
  );

  /** The lowest and the highest temperature of the period: what the picture says, in numbers. */
  protected readonly extremes = computed(() => {
    const line = this.measured();
    return line === undefined ? undefined : summarise(line.points);
  });
}
