import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslocoDirective } from '@jsverse/transloco';

import { PollingResource } from '../../core/api/polling-resource';
import { Room } from '../../data-access/heating/heating-api';
import { ApiErrorStrip } from '../../shared/api-error/api-error-strip';
import { DataFreshness } from '../../shared/data-freshness/data-freshness';
import { LocalNumberPipe } from '../../shared/local-number/local-number.pipe';
import {
  LEGEND_STATES,
  ROOM_STATE_ICONS,
  ROOM_STATE_LABELS,
  roomState,
} from '../../shared/room-heating/room-state';
import { RoomView } from '../../shared/room-heating/room-views';
import { FloorView } from './floors';

/** The floor that stands apart, at the right edge of the first row (owner, 2026-12-25). */
const APART = 'outside';

/**
 * Every room of the heating at a glance (HAS-642): a tile per room with its temperature and the state of its heating,
 * floor by floor in one line on a wide screen, the rooms outside at its right edge. A tile leads to the card of its
 * room under the strip.
 *
 * The one call that feeds the rooms is told here - its freshness, its failure, a house whose heating is off - so the
 * cards say nothing of it. A room without a reading, or of an unknown state, says so: never a zero, never "off".
 */
@Component({
  selector: 'app-rooms-strip',
  imports: [
    NgTemplateOutlet,
    MatCardModule,
    MatIconModule,
    MatProgressBarModule,
    MatTooltipModule,
    TranslocoDirective,
    ApiErrorStrip,
    DataFreshness,
    LocalNumberPipe,
  ],
  templateUrl: './rooms-strip.html',
  styleUrl: './rooms-strip.scss',
  // a tile is pieces of text side by side: a screen reader needs the white space between them
  preserveWhitespaces: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoomsStrip {
  readonly rooms = input.required<PollingResource<readonly Room[] | null>>();
  readonly floors = input.required<readonly FloorView[]>();
  /** Whether the heating of the house is on; `undefined` while it is not known. */
  readonly systemOn = input<boolean | undefined>(undefined);
  /** The tile of a room was pressed. */
  readonly picked = output<RoomView>();

  /** The floors in their order, those that stand apart last - the order they are read in. */
  protected readonly inside = computed(() => this.floors().filter(({ id }) => id !== APART));
  protected readonly apart = computed(() => this.floors().filter(({ id }) => id === APART));

  /** Whether the answer is a list at all: a 200 without a body is not "no rooms". */
  protected readonly listed = computed(() => Array.isArray(this.rooms().value()));

  protected readonly ONE_DECIMAL: Intl.NumberFormatOptions = {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  };
  protected readonly stateIcons = ROOM_STATE_ICONS;
  protected readonly stateLabels = ROOM_STATE_LABELS;
  protected readonly legendStates = LEGEND_STATES;

  protected stateOf(room: RoomView) {
    return roomState(room, this.systemOn());
  }
}
