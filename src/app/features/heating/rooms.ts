import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  viewChildren,
} from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { TranslocoDirective } from '@jsverse/transloco';

import { HISTORY_PRESETS } from '../../core/time/history-range';
import { HeatingApi } from '../../data-access/heating/heating-api';
import { MessageKey } from '../../i18n/messages';
import { PRESET_LABELS } from '../../shared/history-chart/history-frame';
import { historyPeriod } from '../../shared/history-chart/history-period';
import { RoomView, isHeatingRoom, toRoomViews } from '../../shared/room-heating/room-views';
import { groupByFloor } from './floors';
import { RoomCard } from './room-card';
import {
  ROOM_SCHEDULE_DIALOG_SIZE,
  RoomScheduleDialog,
  RoomScheduleDialogData,
} from './room-schedule-dialog';
import { RoomsStrip } from './rooms-strip';

/**
 * The rooms of the heating page (HAS-642): a strip of every room at a glance, and under it a card per room in one
 * grid, in the order of the floors, each with the chart of its temperature. One switch chooses the period of every
 * chart. A tile of the strip leads to the card of its room; a card opens the schedule of the room in a window.
 *
 * One call feeds the strip and the cards; its freshness and its failure are told once, in the strip. The freshness is
 * that of the call - the service answers from its memory. What the service has not measured, heard from a relay or
 * decided yet is said to be unknown, never drawn as cold or off.
 */
@Component({
  selector: 'app-heating-rooms',
  imports: [MatButtonToggleModule, TranslocoDirective, RoomCard, RoomsStrip],
  templateUrl: './rooms.html',
  styleUrl: './rooms.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Rooms {
  /**
   * Whether the heating of the house is switched on (`GET /heating`, the switch of the page): off, every room is
   * neutral (HAS-353); `undefined` while it is not known - the rooms then tell their own state.
   */
  readonly systemOn = input<boolean | undefined>(undefined);

  protected readonly rooms = inject(HeatingApi).watchRooms();
  private readonly dialog = inject(MatDialog);
  private readonly cards = viewChildren(RoomCard);

  // the sauna has a page of its own (HAS-599)
  private readonly views = computed(() =>
    toRoomViews(this.rooms.value()).filter((room) => isHeatingRoom(room.name)),
  );
  protected readonly floors = computed(() => groupByFloor(this.views()));

  /**
   * The lines every card keeps for heaters: as many as the room with the most has, two at least -
   * so that a room with three does not make its card taller than the others (review of HAS-266).
   */
  protected readonly heaterLines = computed(() =>
    Math.max(2, ...this.views().map((room) => room.heaters?.length ?? 0)),
  );

  protected readonly period = historyPeriod();
  protected readonly presets = HISTORY_PRESETS;
  protected readonly presetLabels = PRESET_LABELS;

  /** From the tile of a room to its card. */
  protected reveal(room: RoomView): void {
    this.cards()
      .find((card) => card.room() === room)
      ?.reveal();
  }

  /** The schedule of a room, in a window that follows the polled rooms. */
  protected openSchedule(name: string, floor: MessageKey): void {
    const data: RoomScheduleDialogData = {
      name,
      floor,
      rooms: this.rooms,
      room: computed(() => this.views().find((room) => room.name === name)),
    };
    this.dialog.open(RoomScheduleDialog, {
      ...ROOM_SCHEDULE_DIALOG_SIZE,
      data,
      autoFocus: 'dialog',
    });
  }
}
