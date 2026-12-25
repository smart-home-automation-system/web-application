import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslocoDirective } from '@jsverse/transloco';

import { APP_CONFIG } from '../../core/config/app-config';
import { houseWeekMinute } from '../../core/time/house-date-time';
import { Ticker } from '../../core/time/ticker';
import { MessageKey } from '../../i18n/messages';
import { HistoryPeriod } from '../../shared/history-chart/history-period';
import { HouseAgePipe } from '../../shared/house-age/house-age.pipe';
import { inView } from '../../shared/in-view/in-view';
import { LocalNumberPipe } from '../../shared/local-number/local-number.pipe';
import {
  heaterKindIcon,
  heaterKindLabel,
  heaterState,
  heaterStateLabel,
} from '../../shared/room-heating/heater-labels';
import {
  ROOM_STATE_ICONS,
  ROOM_STATE_LABELS,
  ScheduleLed,
  currentWindow,
  roomState,
  scheduleLed,
  targetDistance,
  windowTimes,
} from '../../shared/room-heating/room-state';
import { RoomView } from '../../shared/room-heating/room-views';
import { windowStateIcon, windowStateLabel } from '../../shared/room-heating/window-labels';
import { RoomHistory, schedulesOf } from './room-history';

/**
 * A room of the heating page (HAS-642): its state in a word, its temperature with what the schedule asks for, the chart
 * of its temperature over the period of the page, a line per heater, its windows - and the button of its schedule.
 *
 * **Made anew for every room**, like the history it holds. The chart is made once the card has been seen, and asks only
 * while the card is on the screen; what it last drew stays. Every line is always there, empty or not, so every card has
 * one size. How old the reading is and when a heater last reported is told in the window of the schedule (owner).
 */
@Component({
  selector: 'app-room-card',
  imports: [
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    MatTooltipModule,
    TranslocoDirective,
    HouseAgePipe,
    LocalNumberPipe,
    RoomHistory,
  ],
  templateUrl: './room-card.html',
  styleUrl: './room-card.scss',
  // a card is rows of several pieces of text side by side: stripped of the white space between
  // them a screen reader and the clipboard get one word
  preserveWhitespaces: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoomCard {
  readonly room = input.required<RoomView>();
  /** The period of the page: one for the chart of every room. */
  readonly period = input.required<HistoryPeriod>();
  /** Whether the heating of the house is on; `undefined` while it is not known. */
  readonly systemOn = input<boolean | undefined>(undefined);
  /** The lines kept for heaters: as many as the room with the most has. */
  readonly heaterLines = input(2);
  /** The schedule of the room was asked for. */
  readonly schedule = output<void>();

  private readonly ticker = inject(Ticker);
  private readonly zone = inject(APP_CONFIG).houseTimeZone;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  protected readonly onScreen = inView();
  /** Whether the card has ever been on the screen: its chart is made then, and stays. */
  protected readonly seen = linkedSignal<boolean, boolean>({
    source: this.onScreen,
    computation: (now, before) => now || (before?.value ?? false),
  });

  protected readonly state = computed(() => roomState(this.room(), this.systemOn()));
  protected readonly led = computed(() => scheduleLed(this.room()));
  protected readonly distance = computed(() =>
    this.systemOn() === false ? undefined : targetDistance(this.room()),
  );
  protected readonly schedules = schedulesOf(this.room);

  /** The period on now, by the clock of the house - only for the tooltip; the light is the service's word. */
  protected readonly scheduleNow = computed(() => {
    const room = this.room();
    return room.target === undefined
      ? undefined
      : currentWindow(room, houseWeekMinute(this.ticker.now(), this.zone));
  });

  protected readonly ONE_DECIMAL: Intl.NumberFormatOptions = {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  };
  protected readonly TARGET: Intl.NumberFormatOptions = { maximumFractionDigits: 1 };

  protected readonly kindLabel = heaterKindLabel;
  protected readonly kindIcon = heaterKindIcon;
  protected readonly heaterState = heaterState;
  protected readonly heaterStateLabel = heaterStateLabel;
  protected readonly windowIcon = windowStateIcon;
  protected readonly windowLabel = windowStateLabel;
  protected readonly times = windowTimes;
  protected readonly stateIcons = ROOM_STATE_ICONS;
  protected readonly stateLabels = ROOM_STATE_LABELS;
  protected readonly ledLabels: Readonly<Record<ScheduleLed, MessageKey>> = {
    on: 'heating.led.on',
    off: 'heating.led.off',
    unknown: 'heating.led.unknown',
  };

  /**
   * Brings the card to the top of the page and the focus to its name. At once, not in a glide: a glide would have every
   * card on the way ask for its history.
   */
  reveal(): void {
    this.host.nativeElement.scrollIntoView?.({ block: 'start' });
    this.heading().nativeElement.focus({ preventScroll: true });
  }
}
